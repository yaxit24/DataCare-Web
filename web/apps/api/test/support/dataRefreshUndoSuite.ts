import { createHash } from 'node:crypto';
import { PrismaClient, withTenant } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import {
  applyRepair,
  diff,
  previewRepair,
  registerRepair,
  registerUndoAdapter,
} from '../../src/modules/utilities/dataRepair.js';
import '../../src/modules/utilities/dataRepairOps.js';
import {
  parseDataRefreshArgs,
  runDataRefreshCommand,
} from '../../src/modules/utilities/dataRefreshCommand.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';
import {
  countsOf,
  diffTenant,
  snapshotTenant,
  type TenantDiff,
  type TenantSnapshot,
} from './tenantSnapshot.js';

/**
 * Data Refresh repairs, their undo and the read-only checks, driven through the server command that keeps them since the
 * screen left the web (owner decision, 2 Jan 2027; src/data-refresh.ts, dataRefreshCommand.ts), on the isolated database
 * with forced row-level security (WP-D3, G48). A voucher is still saved over HTTP, as a shop saves it. Every case compares the WHOLE tenant before and after
 * (`snapshotTenant` / `diffTenant`), so a row written, changed or removed anywhere shows up, and plants sentinel rows in
 * another tenant, company, location and year that must never move.
 *
 * The clock is fixed, not read: 00:53 on 1 December 2026 in India is still 30 November in UTC, so the same suite runs
 * once with the API process in UTC and once in Asia/Kolkata (the `*Tz` file) and sees the same fiscal year and dates.
 * Synthetic data only.
 */
const FROZEN = new Date('2026-11-30T19:23:45.678Z');
export const CO = '01';
export const LC = '01';
export const YEAR = '2026-2027';
const DAY = '2026-12-01';
const OTHER_CO = '02';
const OTHER_LC = '02';
const OTHER_YEAR = '2025-2026';
const PASSWORD = 'Undo-Refresh-Route-1!';
const SECRET = 'data-refresh-undo-route-signing-secret-over-thirty-two-chars';
const ADMIN = 'undoadmin';
const FAMILY = 'data-refresh-account-contra';
const EXPECTED_STATES = ['applied', 'previewed', 'undone'];

type Json = Record<string, any>;

export function dataRefreshUndoCommandSuite(tenant: string, sentinelTenant: string): void {
  const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (enabled ? describe : describe.skip)(
    `Data Refresh repair, undo and checks by the server command (process zone ${process.env.TZ ?? 'default'})`,
    () => {
      let owner: PrismaClient;
      let runtime: PrismaClient;
      let app: FastifyInstance;
      let cookie = '';

      const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
      const query = <R = Json>(sql: string, ...params: unknown[]) =>
        owner.$queryRawUnsafe(sql, ...params) as Promise<R[]>;
      const call = (method: 'GET' | 'POST', url: string, payload?: unknown) =>
        app.inject({
          method,
          url,
          headers: { cookie },
          ...(payload === undefined ? {} : { payload: payload as never }),
        });
      /**
       * The server command, as `node dist/data-refresh.js <words>` runs it, for this shop and company in the session's
       * location and year unless the words name others; the password comes from the environment, as on the server.
       */
      const cmd = async (words: string[], password: string | undefined = PASSWORD) => {
        const out: string[] = [];
        const [command, ...rest] = words;
        const code = await runDataRefreshCommand(
          runtime,
          parseDataRefreshArgs([
            command!,
            ...['--tenant', tenant, '--company', CO, '--location', LC, '--year', YEAR],
            ...rest,
            '--json',
          ]),
          { DATACARE_OPERATOR_PASSWORD: password },
          (line) => out.push(line),
        );
        return { code, json: JSON.parse(out.at(-1) ?? 'null') as Json };
      };
      const authority = (reference: string) => [
        '--user',
        ADMIN,
        '--reason',
        'repair contra postings after a fault',
        '--backup',
        reference,
        '--yes',
      ];
      const snap = (which = tenant) => snapshotTenant(owner, which);
      /**
       * The platform records every authenticated POST in `audit_log` (who, which route, which status) whether it succeeds
       * or is refused (app.ts onResponse). That is the request trail, not a change a repair makes, so the write set of a
       * repair is the diff without it, and the trail is asserted on its own.
       */
      const business = (d: TenantDiff): TenantDiff => {
        const strip = (side: TenantDiff['added']) =>
          Object.fromEntries(Object.entries(side).filter(([table]) => table !== 'audit_log'));
        return { added: strip(d.added), removed: strip(d.removed) };
      };
      const touched = (d: TenantDiff) =>
        [
          ...new Set([...Object.keys(business(d).added), ...Object.keys(business(d).removed)]),
        ].sort();

      const wipe = async () => {
        const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
          `SELECT DISTINCT table_name FROM information_schema.columns
            WHERE table_schema='public' AND column_name='tenant_id'`,
        );
        for (const id of [tenant, sentinelTenant])
          await withTenant(owner, id, async (tx: any) => {
            await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
            for (const { table_name } of tables)
              await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, id);
          });
      };

      const login = async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-tenant-id': tenant },
          payload: { coCode: CO, lcCode: LC, coYear: YEAR, loginName: ADMIN, password: PASSWORD },
        });
        expect(response.statusCode, response.body).toBe(200);
        const set = response.headers['set-cookie'];
        cookie = (Array.isArray(set) ? set : [set ?? ''])
          .map((part) => part.split(';', 1)[0])
          .join('; ');
      };

      beforeAll(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(FROZEN);
        assertIsolatedTestDatabase();
        owner = new PrismaClient({
          datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
        });
        runtime = new PrismaClient();
        app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      });
      afterAll(async () => {
        if (owner) await wipe();
        if (app) await app.close();
        await runtime?.$disconnect();
        await owner?.$disconnect();
        vi.useRealTimers();
      });
      beforeEach(async () => {
        await wipe();
        for (const id of [tenant, sentinelTenant]) {
          await seedCompany(runtime, id, CO);
          // B108: Contra_Ledr posts a Contra book's ledger legs only when BOOK_INOUT is 'O' (Ac_Ledr.cs:842, :844), and
          // these cases damage and repair those legs; seedCompany's CON is inward, so the fixture makes it outward.
          await withTenant(owner, id, (tx: any) =>
            tx.$executeRawUnsafe(
              `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='O' WHERE tenant_id=$1 AND "CO_BOOK"='CON'`,
              id,
            ),
          );
          for (const code of ['UCASH', 'UBANK'])
            await withTenant(owner, id, (tx: any) =>
              tx.$executeRawUnsafe(
                `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,$2,$3,$4,$4,'10')`,
                id,
                CO,
                LC,
                code,
              ),
            );
        }
        await exec(
          `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
           VALUES ($1,$2,$3,$4,'ADMIN','Y','Y','Y','N')`,
          tenant,
          CO,
          ADMIN,
          await hashPassword(PASSWORD),
        );
        await login();
      });

      const backup = async () => {
        const checksum = createHash('sha256').update(`${tenant}:${Math.random()}`).digest('hex');
        await exec(
          `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
           VALUES ($1,$2,$3,1,now(),1,0,$4)`,
          tenant,
          CO,
          checksum,
          ADMIN,
        );
        return checksum;
      };
      const runsOf = async (state?: string) =>
        ((await cmd(['runs'])).json as unknown as Json[]).filter(
          (run: Json) => !state || run.state === state,
        );

      /** Rows planted in another company, location, year and tenant that no repair or undo may touch. */
      const sentinelScopes = (columns: string) =>
        (
          [
            [tenant, OTHER_CO, LC, YEAR],
            [tenant, CO, OTHER_LC, YEAR],
            [tenant, CO, LC, OTHER_YEAR],
            [sentinelTenant, CO, LC, YEAR],
          ] as Array<[string, string, string, string]>
        ).map(([t, co, lc, yr], index) => ({ t, co, lc, yr, key: `${columns}${index}` }));
      const inSentinelScope = (row: Json) =>
        row.CO_CODE === OTHER_CO || row.LC_CODE === OTHER_LC || row.CO_YEAR === OTHER_YEAR;
      const noSentinelMoved = (d: TenantDiff) => {
        for (const side of [d.added, d.removed])
          for (const [table, rows] of Object.entries(side))
            if (table !== 'data_repair_run')
              for (const row of rows)
                expect(inSentinelScope(row), `${table} ${JSON.stringify(row)}`).toBe(false);
      };

      // ---- Account repair (a voucher's ledger, day book and GST rows) ---------------------------------------------

      const saveContra = async (amount: number) => {
        const response = await call('POST', '/contra?coBook=CON', {
          coBook: 'CON',
          lcCode: LC,
          coYear: YEAR,
          vchDate: DAY,
          lines: [
            { crdr: 'DR', acCode: 'UCASH', amount },
            { crdr: 'CR', acCode: 'UBANK', amount },
          ],
        });
        expect(response.statusCode, response.body).toBe(201);
        return String(response.json().vchNo).padStart(5, '0');
      };
      const damage = (vchNo: string) =>
        exec(
          `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+7 WHERE tenant_id=$1 AND "CO_BOOK"='CON' AND "VCH_NO"=$2 AND "DR_AMT">0`,
          tenant,
          vchNo,
        );
      /** The same book and voucher number in another company, location and year, and in another tenant. */
      const plantLedgerSentinels = async (vchNo: string) => {
        for (const { t, co, lc, yr, key } of sentinelScopes('LEDGER'))
          await withTenant(owner, t, (tx: any) =>
            tx.$executeRawUnsafe(
              `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","DR_AMT","CR_AMT","LEDR_KEY")
               VALUES ($1,$2,$3,$4,'CON',$5,$6::date,'UCASH',9,0,$7)`,
              t,
              co,
              lc,
              yr,
              vchNo,
              DAY,
              `${key}-${vchNo}`,
            ),
          );
      };

      it('repairs a voucher and undoes the repair: whole-tenant write set, sentinels untouched', async () => {
        const vchNo = await saveContra(500);
        await damage(vchNo);
        await plantLedgerSentinels(vchNo);
        const reference = await backup();
        const before = await snap();
        const sentinelBefore = await snap(sentinelTenant);

        const check = await cmd(['check', '--area', FAMILY]);
        expect(check.code).toBe(2);
        expect(check.json.findings).toMatchObject([{ id: FAMILY, clean: false }]);
        const applied = await cmd(['apply', '--area', FAMILY, ...authority(reference)]);
        expect(applied.json).toMatchObject({ operationId: FAMILY, deduplicated: false });

        // The apply's write set: the voucher's posting tables and the run ledger, nothing else.
        const afterApply = await snap();
        const writeSet = diffTenant(before, afterApply);
        expect(touched(writeSet).filter((table) => table !== 'data_repair_run')).toEqual(
          expect.arrayContaining(['AC_DATA']),
        );
        for (const table of touched(writeSet))
          expect(['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA', 'data_repair_run'], table).toContain(
            table,
          );
        noSentinelMoved(writeSet);

        const [run] = await runsOf('applied');
        expect(run).toMatchObject({ operation_id: FAMILY, can_undo: true, was_undone: false });
        const undone = await cmd(['undo', '--run', run!.run_id, ...authority(reference)]);
        expect(undone.json).toMatchObject({ runId: run!.run_id, operationId: FAMILY });

        // Undo restores every row exactly, row ids included: only the run ledger grew, by the check, the apply's own
        // preview, the apply and the undo.
        const net = business(diffTenant(before, await snap()));
        expect(net.removed).toEqual({});
        expect(countsOf(net.added)).toEqual({ data_repair_run: 4 });
        expect([...new Set(net.added.data_repair_run!.map((row) => row.state))].sort()).toEqual(
          EXPECTED_STATES,
        );
        expect(await snap(sentinelTenant)).toEqual(sentinelBefore);

        // The history now says so, and the applied run cannot be undone twice.
        expect((await runsOf('applied'))[0]).toMatchObject({ can_undo: false, was_undone: true });
        await expect(
          cmd(['undo', '--run', run!.run_id, ...authority(reference)]),
        ).rejects.toMatchObject({ code: 'already-undone' });
      });

      it('refuses an undo after the voucher was edited, and changes nothing', async () => {
        const vchNo = await saveContra(500);
        await damage(vchNo);
        const reference = await backup();
        await cmd(['apply', '--area', FAMILY, ...authority(reference)]);
        await exec(
          `UPDATE "AC_DATA" SET "IT_DESC"='edited' WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_BOOK"='CON'`,
          tenant,
          vchNo,
        );
        const [run] = await runsOf('applied');
        const before = await snap();
        await expect(
          cmd(['undo', '--run', run!.run_id, ...authority(reference)]),
        ).rejects.toMatchObject({ code: 'changed-since' });
        expect(diffTenant(before, await snap())).toEqual({ added: {}, removed: {} });
      });

      it('asks the server command for the same destructive authority, in the typed taxonomy', async () => {
        const vchNo = await saveContra(500);
        await damage(vchNo);
        const reference = await backup();
        await cmd(['apply', '--area', FAMILY, ...authority(reference)]);
        const [run] = await runsOf('applied');
        const undo = (words: string[], password?: string) =>
          cmd(['undo', '--run', run!.run_id, '--user', ADMIN, ...words], password);
        const reason = ['--reason', 'put the postings back as they were'];
        const before = await snap();
        // --yes stands for the typed confirmation; without it nothing is asked of the database.
        await expect(undo([...reason, '--backup', reference], PASSWORD)).rejects.toThrow(/--yes/);
        // Each is asked in its turn: a refusal nobody waits for yet counts as an unhandled error.
        const refusals: Array<[() => Promise<unknown>, string]> = [
          [
            () => undo(['--reason', 'short', '--backup', reference, '--yes'], PASSWORD),
            'reason-required',
          ],
          [
            () => undo([...reason, '--backup', reference, '--yes'], ''),
            'reauthentication-required',
          ],
          [
            () => undo([...reason, '--backup', reference, '--yes'], 'wrong-password'),
            'reauthentication-failed',
          ],
          [() => undo([...reason, '--yes'], PASSWORD), 'backup-reference-required'],
          [
            () => undo([...reason, '--backup', 'f'.repeat(64), '--yes'], PASSWORD),
            'backup-reference-unknown',
          ],
        ];
        for (const [attempt, code] of refusals)
          await expect(attempt()).rejects.toMatchObject({ code });
        // An apply asks the same: no password, no backup.
        await damage(vchNo);
        await expect(
          cmd(
            ['apply', '--area', FAMILY, '--user', ADMIN, ...reason, '--backup', reference, '--yes'],
            '',
          ),
        ).rejects.toMatchObject({ code: 'reauthentication-required' });
        await expect(
          cmd(['apply', '--area', FAMILY, '--user', ADMIN, ...reason, '--yes']),
        ).rejects.toMatchObject({ code: 'backup-reference-required' });
        const net = business(diffTenant(before, await snap()));
        // The damage and the refused apply's own preview only: no repair, no undo.
        expect(
          Object.keys(net.added).filter((t) => t !== 'AC_DATA' && t !== 'data_repair_run'),
        ).toEqual([]);
        expect((net.added.data_repair_run ?? []).map((row) => row.state)).toEqual(
          Array((net.added.data_repair_run ?? []).length).fill('previewed'),
        );
      });

      // ---- Field Update (two account columns) ---------------------------------------------------------------------

      /** Accounts of group 20 (main group 2): FU1 stale group only, FU2 blank defaulter only, FU3 both. */
      const plantFieldUpdate = async () => {
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","DEFAULTER_AC")
           VALUES ($1,'01','01','FU1','FU1','20','Z','Y'),($1,'01','01','FU2','FU2','20','2',NULL),($1,'01','01','FU3','FU3','20','Z',NULL)`,
          tenant,
        );
        // Other location of the company: its stale group is outside the session location, its defaulter is set.
        // Other company and other tenant: never in scope.
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","DEFAULTER_AC")
           VALUES ($1,'01',$2,'FU4','FU4','20','Z','Y'),($1,$3,'01','FU5','FU5','20','Z',NULL)`,
          tenant,
          OTHER_LC,
          OTHER_CO,
        );
        await withTenant(owner, sentinelTenant, (tx: any) =>
          tx.$executeRawUnsafe(
            `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","DEFAULTER_AC")
             VALUES ($1,'01','01','FU1','FU1','20','Z',NULL)`,
            sentinelTenant,
          ),
        );
      };
      const field = async () =>
        query<Json>(
          `SELECT "AC_CODE" code,"AC_MAIN_GR" gr,"DEFAULTER_AC" df FROM "AC_MAST"
            WHERE tenant_id=$1 AND "AC_CODE" LIKE 'FU%' ORDER BY "CO_CODE","LC_CODE","AC_CODE"`,
          tenant,
        );

      it('Field Update: apply writes two account columns, undo puts every one back, nothing else moves', async () => {
        await plantFieldUpdate();
        const before = await snap();
        const sentinelBefore = await snap(sentinelTenant);
        const accountsBefore = await field();

        const applied = await cmd([
          'apply',
          '--area',
          'data-refresh-field-update',
          '--user',
          ADMIN,
          '--reason',
          'align the main groups',
        ]);
        expect(applied.json.applied).toEqual([expect.objectContaining({ table: 'AC_MAST' })]);
        const afterApply = await snap();
        const writeSet = diffTenant(before, afterApply);
        expect(touched(writeSet)).toEqual(['AC_MAST', 'data_repair_run']);
        expect(await field()).not.toEqual(accountsBefore);
        noSentinelMoved(writeSet);
        // The other location keeps its stale group, the other company is never read.
        const outside = await query<Json>(
          `SELECT "AC_CODE" code,"AC_MAIN_GR" gr,"DEFAULTER_AC" df FROM "AC_MAST"
            WHERE tenant_id=$1 AND "AC_CODE" IN ('FU4','FU5') ORDER BY 1`,
          tenant,
        );
        expect(outside).toEqual([
          { code: 'FU4', gr: 'Z', df: 'Y' },
          { code: 'FU5', gr: 'Z', df: null },
        ]);

        const [run] = await runsOf('applied');
        expect(run).toMatchObject({
          operation_id: 'data-refresh-field-update',
          can_undo: true,
          was_undone: false,
        });
        await cmd([
          'undo',
          '--run',
          run!.run_id,
          '--user',
          ADMIN,
          '--reason',
          'put the groups back',
        ]);
        expect(await field()).toEqual(accountsBefore);
        const net = business(diffTenant(before, await snap()));
        expect(net.removed).toEqual({});
        expect(countsOf(net.added)).toEqual({ data_repair_run: 3 });
        expect(await snap(sentinelTenant)).toEqual(sentinelBefore);
      });

      it('Field Update: a column changed after the repair stops its undo, and nothing is written', async () => {
        await plantFieldUpdate();
        await cmd([
          'apply',
          '--area',
          'data-refresh-field-update',
          '--user',
          ADMIN,
          '--reason',
          'align the main groups',
        ]);
        // FU1 was repaired to main group 2; an operator moves it again.
        await exec(
          `UPDATE "AC_MAST" SET "AC_MAIN_GR"='1' WHERE tenant_id=$1 AND "AC_CODE"='FU1' AND "CO_CODE"='01' AND "LC_CODE"='01'`,
          tenant,
        );
        const [run] = await runsOf('applied');
        const before = await snap();
        await expect(
          cmd(['undo', '--run', run!.run_id, '--user', ADMIN, '--reason', 'put the groups back']),
        ).rejects.toMatchObject({ code: 'changed-since' });
        expect(diffTenant(before, await snap())).toEqual({ added: {}, removed: {} });
      });

      it('an apply that changes rows but leaves nothing to undo it with is refused and rolled back', async () => {
        // A repair with an undo adapter must leave what the adapter needs; this one returns no before-image.
        registerUndoAdapter({
          handles: (operationId) => operationId === 'test-irreversible',
          capture: async () => ({ kind: 'test' }),
          restore: async () => [],
        });
        registerRepair({
          id: 'test-irreversible',
          title: 'Test only',
          description: 'A repair that writes a row and keeps no before-image.',
          desktopSource: 'test',
          risk: 'low',
          tables: ['AC_MAST'],
          preview: async () => ({ diffs: [diff('AC_MAST', { update: 1 })], samples: ['x'] }),
          apply: async (tx: any, scope) => {
            await tx.$executeRawUnsafe(
              `UPDATE "AC_MAST" SET "AC_NAME"='changed' WHERE tenant_id=current_setting('app.tenant_id',true) AND "CO_CODE"=$1 AND "AC_CODE"='UCASH'`,
              scope.coCode,
            );
            return [diff('AC_MAST', { update: 1 })];
          },
        });
        const scope = { tenantId: tenant, coCode: CO, lcCode: LC, coYear: YEAR };
        const preview = await previewRepair(runtime, 'test-irreversible', scope, ADMIN);
        const before = await snap();
        await expect(
          applyRepair(runtime, 'test-irreversible', scope, {
            previewHash: preview.previewHash,
            operator: ADMIN,
          }),
        ).rejects.toMatchObject({ code: 'not-reversible' });
        expect(diffTenant(before, await snap())).toEqual({ added: {}, removed: {} });
      });

      // ---- Scope: a run belongs to one company, location and year ---------------------------------------------------

      const plantApproval = (t: string, lc: string, year: string, tag: string) =>
        withTenant(owner, t, async (tx: any) => {
          await tx.$executeRawUnsafe(
            `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","BOOK_NAME","TAG_NO","VCH_SRNO","ISU_REC")
             VALUES ($1,'01',$2,$3,'TUR','00001',1,1,'APR ISU',$4,1,'Y')`,
            t,
            lc,
            year,
            tag,
          );
          await tx.$executeRawUnsafe(
            `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","VCH_SRNO")
             VALUES ($1,'01',$2,$3,'TGN','00001',1,$4,1)`,
            t,
            lc,
            year,
            tag,
          );
        });
      const approvalRun = async (t: string, lc: string, year: string) => {
        const scope = { tenantId: t, coCode: CO, lcCode: lc, coYear: year };
        const preview = await previewRepair(runtime, 'approval-reconcile', scope, ADMIN);
        await applyRepair(runtime, 'approval-reconcile', scope, {
          previewHash: preview.previewHash,
          operator: ADMIN,
        });
        const rows = await withTenant(owner, t, (tx: any) =>
          tx.$queryRawUnsafe(
            `SELECT row_id::text id FROM "data_repair_run"
              WHERE tenant_id=$1 AND state='applied' AND lc_code=$2 AND co_year=$3 ORDER BY row_id DESC LIMIT 1`,
            t,
            lc,
            year,
          ),
        );
        return (rows as Json[])[0]!.id as string;
      };

      it('undoes a run of the session scope, and refuses a run of another location, year or tenant', async () => {
        await plantApproval(tenant, LC, YEAR, 'AT1');
        await plantApproval(tenant, OTHER_LC, YEAR, 'AT2');
        await plantApproval(sentinelTenant, LC, YEAR, 'AT4');
        const mine = await approvalRun(tenant, LC, YEAR);
        const otherLocation = await approvalRun(tenant, OTHER_LC, YEAR);
        // Approval Adj re-marks every year of the location (B154), so the other year's row is planted after the
        // session's run: the other year's run is then the one that repairs it.
        await plantApproval(tenant, LC, OTHER_YEAR, 'AT3');
        const otherYear = await approvalRun(tenant, LC, OTHER_YEAR);
        const otherTenant = await approvalRun(sentinelTenant, LC, YEAR);

        // The history offers an undo only for the run the session can undo.
        const listed = await runsOf('applied');
        expect(listed.map((run) => [run.run_id, run.can_undo])).toEqual(
          expect.arrayContaining([
            [mine, true],
            [otherLocation, false],
            [otherYear, false],
          ]),
        );
        expect(listed.map((run) => run.run_id)).not.toContain(otherTenant);

        const before = await snap();
        const sentinelBefore = await snap(sentinelTenant);
        const undo = (runId: string) =>
          cmd(['undo', '--run', runId, '--user', ADMIN, '--reason', 'put the flags back']);
        for (const runId of [otherLocation, otherYear, otherTenant, '999999999'])
          await expect(undo(runId), runId).rejects.toMatchObject({ code: 'run-not-found' });
        expect(diffTenant(before, await snap())).toEqual({ added: {}, removed: {} });
        expect(await snap(sentinelTenant)).toEqual(sentinelBefore);

        await undo(mine);
        const net = diffTenant(before, await snap());
        expect(touched(net)).toEqual(['APR_DETL', 'BAR_DETL', 'data_repair_run']);
        // Only the session scope's two flags moved back; the other location's and year's rows stayed repaired.
        const flags = await query<Json>(
          `SELECT "TAG_NO" tag,"ISU_REC" f FROM "APR_DETL" WHERE tenant_id=$1 ORDER BY 1`,
          tenant,
        );
        expect(flags).toEqual([
          { tag: 'AT1', f: 'Y' },
          { tag: 'AT2', f: 'N' },
          { tag: 'AT3', f: 'N' },
        ]);
      });

      // ---- Checks never write --------------------------------------------------------------------------------------

      it('the Stock and Old Field checks write no row at all, and are refused an apply', async () => {
        const before = await snap();
        for (const id of ['data-refresh-stock', 'data-refresh-old-field']) {
          const { json } = await cmd(['check', '--area', id]);
          expect(json.findings).toMatchObject([{ id, applyAvailable: false }]);
        }
        // A pure check records nothing: not one row of the tenant moved.
        expect(diffTenant(before, await snap())).toEqual({ added: {}, removed: {} });
        await expect(
          cmd([
            'apply',
            '--area',
            'data-refresh-stock',
            '--user',
            ADMIN,
            '--reason',
            'x'.repeat(20),
          ]),
        ).rejects.toThrow(/check only/);
        expect(diffTenant(before, await snap())).toEqual({ added: {}, removed: {} });
      });

      it('refuses an operation that is not one, a flag it does not know and a missing value, writing nothing', async () => {
        const before = await snap();
        await expect(cmd(['check', '--area', 'nothing'])).rejects.toMatchObject({
          code: 'unknown-operation',
        });
        expect(() =>
          parseDataRefreshArgs(['check', '--tenant', tenant, '--company', CO, '--limit', '5']),
        ).toThrow(/unknown argument --limit/);
        expect(() => parseDataRefreshArgs(['apply', '--tenant', tenant, '--company', CO])).toThrow(
          /--area/,
        );
        expect(() => parseDataRefreshArgs(['check', '--tenant'])).toThrow(/needs a value/);
        expect(() => parseDataRefreshArgs(['serve'])).toThrow(/first word/);
        expect(diffTenant(before, await snap())).toEqual({ added: {}, removed: {} });
      });

      // ---- The comparison is not vacuous ----------------------------------------------------------------------------

      it('catches a restore that lost a row (the broken variant of this write-set test)', async () => {
        const vchNo = await saveContra(500);
        await damage(vchNo);
        const reference = await backup();
        const before = await snap();
        await cmd(['apply', '--area', FAMILY, ...authority(reference)]);
        const [run] = await runsOf('applied');
        await cmd(['undo', '--run', run!.run_id, ...authority(reference)]);
        const sound: TenantSnapshot = await snap();
        expect(diffTenant(before, sound).removed).toEqual({});
        await exec(
          `DELETE FROM "AC_DATA" WHERE row_id=(SELECT min(row_id) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='CON')`,
          tenant,
        );
        const broken = diffTenant(before, await snap());
        expect(Object.keys(broken.removed)).toEqual(['AC_DATA']);
      });
    },
  );
}
