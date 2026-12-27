/**
 * Read-only connections for the cutover tools. `query(sql)` resolves to an array of row objects; with `query(sql, onRow)`
 * each row is handed over as it arrives and none is kept, so a large table is never in memory. Nothing here logs, and
 * no driver message leaves this module: errors become `InventoryError` with SQL Server's error number.
 *
 *  - Windows login (default): a small PowerShell process using .NET's own SQL client, because the Node driver has no
 *    integrated login and SQL Express often listens on shared memory only.
 *  - SQL login: the `mssql` package.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { InventoryError, sqlErrorNumber } from './safe-output.mjs';

/** Connection settings from the environment. Values are checked but never repeated in a message. */
export function connectionFromEnvironment(env, platform = process.platform) {
  const read = (name) => String(env[name] ?? '').trim();
  const host = read('CUTOVER_SOURCE_HOST');
  const auth = read('CUTOVER_SOURCE_AUTH').toLowerCase() || 'windows';
  if (!host) throw new InventoryError('environment-incomplete');
  if (auth === 'windows') {
    if (platform !== 'win32') throw new InventoryError('windows-login-needs-windows');
    return { auth, host };
  }
  if (auth !== 'sql') throw new InventoryError('environment-invalid');
  const user = read('CUTOVER_SOURCE_USER');
  const password = env.CUTOVER_SOURCE_PASSWORD;
  if (!user || !password) throw new InventoryError('environment-incomplete');
  const port = read('CUTOVER_SOURCE_PORT');
  if (port && !/^\d{1,5}$/.test(port)) throw new InventoryError('environment-invalid');
  const flag = (name, fallback) => {
    const value = read(name).toLowerCase();
    if (!value) return fallback;
    if (!['true', 'false'].includes(value)) throw new InventoryError('environment-invalid');
    return value === 'true';
  };
  return {
    auth,
    host,
    user,
    password,
    port: port ? Number(port) : undefined,
    encrypt: flag('CUTOVER_SOURCE_ENCRYPT', true),
    trustServerCertificate: flag('CUTOVER_SOURCE_TRUST_SERVER_CERTIFICATE', false),
  };
}

export function openAdapter(connection, database) {
  return connection.auth === 'windows'
    ? openWindowsAdapter(connection, database)
    : openSqlLoginAdapter(connection, database);
}

async function openSqlLoginAdapter(connection, database) {
  let sql;
  try {
    ({ default: sql } = await import('mssql'));
  } catch {
    throw new InventoryError('driver-missing');
  }
  const [server, instanceName] = connection.host.split('\\');
  const pool = new sql.ConnectionPool({
    server,
    database,
    user: connection.user,
    password: connection.password,
    ...(connection.port ? { port: connection.port } : {}),
    connectionTimeout: 15_000,
    requestTimeout: 600_000,
    pool: { max: 1, min: 0 },
    options: {
      ...(instanceName && !connection.port ? { instanceName } : {}),
      encrypt: connection.encrypt,
      trustServerCertificate: connection.trustServerCertificate,
      readOnlyIntent: true,
    },
  });
  pool.on('error', () => {});
  try {
    await pool.connect();
  } catch (error) {
    throw new InventoryError('connection-failed', { sqlError: sqlErrorNumber(error) });
  }
  return {
    async query(text, onRow) {
      if (onRow)
        return new Promise((resolve, reject) => {
          const request = pool.request();
          request.stream = true;
          let failure = null;
          request.on('row', (row) => {
            try {
              if (!failure) onRow(row);
            } catch (error) {
              failure = error;
              request.cancel();
            }
          });
          request.on('error', (error) => {
            failure ??= new InventoryError('query-failed', { sqlError: sqlErrorNumber(error) });
          });
          request.on('done', () => (failure ? reject(failure) : resolve([])));
          request.query(text);
        });
      try {
        return (await pool.request().query(text)).recordset;
      } catch (error) {
        throw new InventoryError('query-failed', { sqlError: sqlErrorNumber(error) });
      }
    },
    close: () => pool.close().catch(() => {}),
  };
}

const encode = (text) => Buffer.from(text, 'utf8').toString('base64');
const decode = (text) => Buffer.from(text, 'base64').toString('utf8');

const spawnBridge = (connection, database) =>
  spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      fileURLToPath(new URL('./windows-sql.ps1', import.meta.url)),
    ],
    {
      env: {
        ...process.env,
        CUTOVER_BRIDGE_HOST: connection.host,
        CUTOVER_BRIDGE_DATABASE: database,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );

/**
 * The line protocol of windows-sql.ps1. We write one base64 statement per line; it answers `C` with the column names,
 * `R` per row (`=` + base64, or `-` for NULL), then `E`, or `X <error number>`. The first answer is for the login.
 */
export async function openWindowsAdapter(connection, database, start = spawnBridge) {
  const child = start(connection, database);
  let pending = null;
  let ended = false;
  let buffer = '';
  const settle = (error) => {
    const current = pending;
    pending = null;
    if (!current) return;
    if (error) current.reject(error);
    else current.resolve(current.rows);
  };
  const receive = (failure, onRow) =>
    new Promise((resolve, reject) => {
      if (ended) reject(new InventoryError(failure));
      else pending = { rows: [], columns: [], failure, onRow, resolve, reject };
    });
  const onLine = (line) => {
    if (!pending) return;
    const [kind, ...cells] = line.trimEnd().split(' ');
    if (kind === 'C') pending.columns = cells.map((cell) => decode(cell.slice(1)));
    else if (kind === 'R') {
      const row = Object.fromEntries(
        pending.columns.map((name, i) => [
          name,
          cells[i]?.startsWith('=') ? decode(cells[i].slice(1)) : null,
        ]),
      );
      if (!pending.onRow) pending.rows.push(row);
      else
        try {
          pending.onRow(row);
        } catch (error) {
          // The rest of the answer still has to be read; it is dropped, and the query ends with this error.
          pending.onRow = () => {};
          pending.stopped = error;
        }
    } else if (kind === 'E') settle(pending.stopped);
    else if (kind === 'X')
      settle(new InventoryError(pending.failure, { sqlError: Number.parseInt(cells[0], 10) }));
  };
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    lines.forEach(onLine);
  });
  // PowerShell's own error text can quote the server or the login: read it so the pipe drains, and drop it.
  child.stderr.on('data', () => {});
  child.stdin.on('error', () => {});
  const stop = () => {
    ended = true;
    settle(new InventoryError(pending?.failure ?? 'connection-failed'));
  };
  child.on('error', stop);
  child.on('close', stop);
  await receive('connection-failed');
  return {
    query(text, onRow) {
      const answer = receive('query-failed', onRow);
      child.stdin.write(`${encode(text)}\n`);
      return answer;
    },
    async close() {
      child.stdin.end();
    },
  };
}
