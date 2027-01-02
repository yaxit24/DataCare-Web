import {
  applyRepair,
  getRepair,
  listRepairs,
  previewRepair,
  repairHistory,
  type RepairPreview,
  type RepairScope,
} from './dataRepair.js';
import './dataRepairOps.js';
import { dataRefreshOperationIds } from './dataRefreshOps.js';
import { undoAuthorityFor, undoRun } from './dataRefreshUndo.js';
import { refreshFindings } from './refreshFindings.js';
import { withTxBudget } from '../shared/txBudget.js';

/**
 * The server command that keeps the checks and repairs of the desktop's Data Refresh (`MS_UPDATE`) for us, after the
 * screen left the web (owner decision, 2 Jan 2027: "the checks and repairs themselves stay in the code, for us: a command
 * on the server, one shop and company at a time, same preview, same record of the run, same undo; no new way in over the
 * network"). It calls the same `previewRepair`, `applyRepair` and `undoRun` the screen called, so a run is recorded in
 * `data_repair_run` as before, and an apply demands the same authority: a written reason, the operator's own password
 * (read from `DATACARE_OPERATOR_PASSWORD`, never from the command line), a company backup checksum, and for a destructive
 * repair `--yes`, which stands for the typed confirmation.
 *
 *   node dist/data-refresh.js list
 *   node dist/data-refresh.js check --tenant <t> --company <co> [--location <lc>] [--year <yyyy-yyyy>] [--area <id>]
 *   node dist/data-refresh.js apply --tenant <t> --company <co> [--location] [--year] --area <id> --user <login>
 *                                   --reason "<why>" [--backup <checksum>] [--yes]
 *   node dist/data-refresh.js undo  --tenant <t> --company <co> [--location] [--year] --run <id> --user <login>
 *                                   --reason "<why>" [--backup <checksum>] [--yes]
 *   node dist/data-refresh.js runs  --tenant <t> --company <co>
 *
 * `check` without `--area` asks what Data Refresh would still put right (refreshFindings.ts: the six actions, the three
 * steps, the two of Ctrl+O, each Account family and each Stock area, leaving out by name what the web does not need) and
 * exits 2 when anything is found; the whole-day tests prove it finds nothing after a day of normal use. `--area` takes any
 * registered operation, the advanced Data Repair ones included. The location defaults to the company's only location and
 * the year to its latest.
 */

export interface DataRefreshArgs {
  command: 'list' | 'check' | 'apply' | 'undo' | 'runs';
  tenant: string;
  company: string;
  location?: string;
  year?: string;
  area?: string;
  run?: string;
  user?: string;
  reason?: string;
  backup?: string;
  yes: boolean;
  json: boolean;
}

export class DataRefreshCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataRefreshCommandError';
  }
}

const COMMANDS = ['list', 'check', 'apply', 'undo', 'runs'] as const;
const VALUE_FLAGS = [
  'tenant',
  'company',
  'location',
  'year',
  'area',
  'run',
  'user',
  'reason',
  'backup',
] as const;

/** The command line, strictly: an unknown flag or a missing value is refused, nothing is guessed. */
export function parseDataRefreshArgs(argv: readonly string[]): DataRefreshArgs {
  const [command, ...rest] = argv;
  if (!COMMANDS.includes(command as (typeof COMMANDS)[number]))
    throw new DataRefreshCommandError(`the first word must be one of ${COMMANDS.join(', ')}`);
  const values: Record<string, string> = {};
  let yes = false;
  let json = false;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i]!;
    if (flag === '--yes') yes = true;
    else if (flag === '--json') json = true;
    else if (flag.startsWith('--') && VALUE_FLAGS.includes(flag.slice(2) as never)) {
      const value = rest[++i];
      if (value === undefined || value.startsWith('--'))
        throw new DataRefreshCommandError(`${flag} needs a value`);
      values[flag.slice(2)] = value;
    } else throw new DataRefreshCommandError(`unknown argument ${flag}`);
  }
  const args: DataRefreshArgs = {
    command: command as DataRefreshArgs['command'],
    tenant: values.tenant ?? '',
    company: values.company ?? '',
    ...values,
    yes,
    json,
  };
  if (args.command === 'list') return args;
  if (!args.tenant || !args.company)
    throw new DataRefreshCommandError('--tenant and --company are required');
  if (args.command === 'apply' && !args.area)
    throw new DataRefreshCommandError('apply repairs one operation: give --area');
  if (args.command === 'undo' && !args.run)
    throw new DataRefreshCommandError('undo needs --run <id> (see the runs command)');
  if ((args.command === 'apply' || args.command === 'undo') && (!args.user || !args.reason))
    throw new DataRefreshCommandError(`${args.command} needs --user <login> and --reason "<why>"`);
  return args;
}

/** The company's only location and its latest year, unless given. */
export async function dataRefreshScope(prisma: any, args: DataRefreshArgs): Promise<RepairScope> {
  return withTxBudget(prisma, args.tenant, 'read', async (tx: any) => {
    const company: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      args.tenant,
      args.company,
    );
    if (!company.length)
      throw new DataRefreshCommandError(`shop ${args.tenant} has no company ${args.company}`);
    let location = args.location;
    if (!location) {
      const rows: Array<{ lc: string }> = await tx.$queryRawUnsafe(
        `SELECT DISTINCT "LC_CODE" AS lc FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY 1`,
        args.tenant,
        args.company,
      );
      if (rows.length !== 1)
        throw new DataRefreshCommandError(
          `company ${args.company} has ${rows.length} locations: give --location`,
        );
      location = rows[0]!.lc;
    }
    let year = args.year;
    if (!year) {
      const rows: Array<{ y: string }> = await tx.$queryRawUnsafe(
        `SELECT "CO_YEAR" AS y FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY "OP_DATE" DESC NULLS LAST LIMIT 1`,
        args.tenant,
        args.company,
      );
      if (!rows.length) throw new DataRefreshCommandError(`company ${args.company} has no year`);
      year = rows[0]!.y;
    }
    return { tenantId: args.tenant, coCode: args.company, lcCode: location, coYear: year };
  });
}

export interface CheckFinding {
  id: string;
  title: string;
  clean: boolean;
  changes: number;
  diffs: RepairPreview['diffs'];
  samples: string[];
  applyAvailable: boolean;
}

const OPERATOR = 'server-command';

/**
 * Without an area: what Data Refresh would still put right (refreshFindings.ts, which names what it leaves out and why),
 * one entry per operation that finds something. With an area: that one operation's preview, found or not.
 */
export async function checkDataRefresh(
  prisma: any,
  scope: RepairScope,
  area?: string,
): Promise<CheckFinding[]> {
  if (!area)
    return (await refreshFindings(prisma, scope, OPERATOR)).map((finding) => ({
      id: finding.id,
      title: finding.id.startsWith('stock:') ? 'Stock check' : getRepair(finding.id).title,
      clean: false,
      changes: finding.diffs.reduce((n, d) => n + d.insert + d.update + d.delete, 0),
      diffs: finding.diffs,
      samples: finding.samples,
      applyAvailable:
        !finding.id.startsWith('stock:') && getRepair(finding.id).applyAvailable !== false,
    }));
  const id = getRepair(area).id;
  const preview = await previewRepair(prisma, id, scope, OPERATOR);
  return [
    {
      id,
      title: getRepair(id).title,
      clean: preview.clean,
      changes: preview.diffs.reduce((n, d) => n + d.insert + d.update + d.delete, 0),
      diffs: preview.diffs,
      samples: preview.samples.slice(0, 5),
      applyAvailable: preview.applyAvailable,
    },
  ];
}

const describeDiffs = (diffs: RepairPreview['diffs']) =>
  diffs
    .map(
      (d) =>
        `${d.table} ${[
          d.insert ? `+${d.insert}` : '',
          d.update ? `~${d.update}` : '',
          d.delete ? `-${d.delete}` : '',
        ]
          .filter(Boolean)
          .join(' ')}`,
    )
    .join(', ');

/** Runs one command; `print` takes each output line. Returns the exit code: 0 done or clean, 2 a check found something. */
export async function runDataRefreshCommand(
  prisma: any,
  args: DataRefreshArgs,
  env: Record<string, string | undefined>,
  print: (line: string) => void,
): Promise<number> {
  const emit = (value: unknown, text: string[]) =>
    args.json ? print(JSON.stringify(value)) : text.forEach((line) => print(line));
  if (args.command === 'list') {
    const screen = new Set(dataRefreshOperationIds());
    const rows = listRepairs().map((op) => ({
      id: op.id,
      title: op.title,
      checkedByDefault: screen.has(op.id),
      applies: op.applyAvailable !== false,
      risk: op.risk,
    }));
    emit(
      rows,
      rows.map(
        (r) =>
          `${r.id}\t${r.title}${r.checkedByDefault ? '' : '\t(only with --area)'}${r.applies ? '' : '\t(check only)'}`,
      ),
    );
    return 0;
  }
  const scope = await dataRefreshScope(prisma, args);
  const where = `shop ${scope.tenantId}, company ${scope.coCode}, location ${scope.lcCode}, year ${scope.coYear}`;
  if (args.command === 'runs') {
    const runs = await repairHistory(prisma, {
      tenantId: scope.tenantId,
      coCode: scope.coCode,
      canUndoIn: { lcCode: scope.lcCode ?? null, coYear: scope.coYear ?? null },
    });
    emit(
      runs,
      runs.map(
        (r: any) =>
          `${r.run_id}\t${r.operation_id}\t${r.state}${r.can_undo ? '\tcan be undone here' : ''}\t${r.operator ?? ''}`,
      ),
    );
    return 0;
  }
  if (args.command === 'check') {
    const findings = await checkDataRefresh(prisma, scope, args.area);
    const found = findings.filter((f) => !f.clean);
    emit({ scope, findings }, [
      `Data Refresh check, ${where}: ${found.length ? `${found.length} found something` : 'nothing found'}`,
      ...findings.map(
        (f) =>
          `${f.clean ? 'clean' : 'FOUND'}\t${f.id}\t${f.clean ? '' : describeDiffs(f.diffs)}${f.clean ? '' : `\t${f.samples.join(' | ')}`}`,
      ),
    ]);
    return found.length ? 2 : 0;
  }
  const password = env.DATACARE_OPERATOR_PASSWORD;
  if (args.command === 'apply') {
    const preview = await previewRepair(prisma, args.area!, scope, args.user!);
    if (!preview.applyAvailable)
      throw new DataRefreshCommandError(
        `${args.area} is a check only here: ${preview.blockedReason ?? 'it has nothing to apply'}`,
      );
    if (preview.clean) {
      emit({ scope, operationId: args.area, applied: [] }, [
        `${args.area}: nothing to repair (${where})`,
      ]);
      return 0;
    }
    if (preview.requiresConfirmation && !args.yes)
      throw new DataRefreshCommandError(
        `${args.area} changes ${describeDiffs(preview.diffs)}; run it again with --yes to apply`,
      );
    const applied = await applyRepair(prisma, args.area!, scope, {
      previewHash: preview.previewHash,
      confirmation: preview.requiresConfirmation ?? undefined,
      operator: args.user!,
      reason: args.reason,
      operatorPassword: password,
      backupReference: args.backup,
    });
    emit({ scope, ...applied }, [
      `${args.area}: applied ${describeDiffs(applied.applied) || 'nothing'} (${where})`,
      ...(preview.completionText ? [preview.completionText] : []),
    ]);
    return 0;
  }
  const runs = await repairHistory(prisma, { tenantId: scope.tenantId, coCode: scope.coCode }, 200);
  const run: any = runs.find((r: any) => String(r.run_id) === args.run);
  const authority = run ? undoAuthorityFor(String(run.operation_id), scope) : null;
  if (authority?.confirmation && !args.yes)
    throw new DataRefreshCommandError(`undoing run ${args.run} needs --yes`);
  const undone = await undoRun(prisma, args.run!, scope, {
    operator: args.user!,
    reason: args.reason,
    confirmation: authority?.confirmation ?? undefined,
    operatorPassword: password,
    backupReference: args.backup,
  });
  emit({ scope, ...undone }, [`run ${args.run}: undone (${where})`]);
  return 0;
}
