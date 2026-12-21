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
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';
import {
  countsOf,
  diffTenant,
  snapshotTenant,
  type TenantDiff,
  type TenantSnapshot,
} from './tenantSnapshot.js';

/**
 * Data Refresh repairs, their undo and the read-only checks, driven through the real Fastify routes on the isolated
 * database with forced row-level security (WP-D3, G48). Every case compares the WHOLE tenant before and after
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

export function dataRefreshUndoRouteSuite(tenant: string, sentinelTenant: string): void {
  const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (enabled ? describe : describe.skip)(
    `Data Refresh repair, undo and checks over HTTP (process zone ${process.env.TZ ?? 'default'})`,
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
      // The snapshot returns audit rows in no guaranteed order; the trail is read in request order (audit_log.id).
      const trail = (d: TenantDiff) =>
        [...(d.added.audit_log ?? [])]
          .sort((a, b) => (BigInt(String(a.id)) < BigInt(String(b.id)) ? -1 : 1))
          .map((row) => `${row.action} ${row.path} ${row.status}`);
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
        (await call('GET', '/utilities/data-refresh/runs'))
          .json()
          .runs.filter((run: Json) => !state || run.state === state) as Json[];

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

        const preview = await call('POST', `/utilities/data-refresh/${FAMILY}/preview`);
        expect(preview.statusCode, preview.body).toBe(200);
        expect(preview.json().clean).toBe(false);
        const applied = await call('POST', `/utilities/data-refresh/${FAMILY}/apply`, {
          previewHash: preview.json().previewHash,
          confirmation: `${FAMILY} ${CO}`,
          reason: 'repair contra postings after a fault',
          operatorPassword: PASSWORD,
          backupReference: reference,
        });
        expect(applied.statusCode, applied.body).toBe(200);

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
        const undone = await call('POST', `/utilities/data-refresh/runs/${run!.run_id}/undo`, {
          confirmation: `undo ${FAMILY} ${CO}`,
          reason: 'put the postings back as they were',
          operatorPassword: PASSWORD,
          backupReference: reference,
        });
        expect(undone.statusCode, undone.body).toBe(200);
        expect(undone.json()).toMatchObject({ runId: run!.run_id, operationId: FAMILY });

        // Undo restores every row exactly, row ids included: only the run ledger grew, by the three runs.
        const net = business(diffTenant(before, await snap()));
        expect(net.removed).toEqual({});
        expect(countsOf(net.added)).toEqual({ data_repair_run: 3 });
        expect(net.added.data_repair_run!.map((row) => row.state).sort()).toEqual(EXPECTED_STATES);
        expect(await snap(sentinelTenant)).toEqual(sentinelBefore);

        // The history now says so, and the applied run cannot be undone twice.
        expect((await runsOf('applied'))[0]).toMatchObject({ can_undo: false, was_undone: true });
        const again = await call('POST', `/utilities/data-refresh/runs/${run!.run_id}/undo`, {
          confirmation: `undo ${FAMILY} ${CO}`,
          reason: 'put the postings back as they were',
          operatorPassword: PASSWORD,
          backupReference: reference,
        });
        expect(again.statusCode, again.body).toBe(409);
        expect(again.json()).toMatchObject({ error: 'already-undone' });
      });

      it('refuses an undo after the voucher was edited, and changes nothing', async () => {
        const vchNo = await saveContra(500);
        await damage(vchNo);
        const reference = await backup();
        const preview = await call('POST', `/utilities/data-refresh/${FAMILY}/preview`);
        await call('POST', `/utilities/data-refresh/${FAMILY}/apply`, {
          previewHash: preview.json().previewHash,
          confirmation: `${FAMILY} ${CO}`,
          reason: 'repair contra postings after a fault',
          operatorPassword: PASSWORD,
          backupReference: reference,
        });
        await exec(
          `UPDATE "AC_DATA" SET "IT_DESC"='edited' WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_BOOK"='CON'`,
          tenant,
          vchNo,
        );
        const [run] = await runsOf('applied');
        const before = await snap();
        const refused = await call('POST', `/utilities/data-refresh/runs/${run!.run_id}/undo`, {
          confirmation: `undo ${FAMILY} ${CO}`,
          reason: 'put the postings back as they were',
          operatorPassword: PASSWORD,
          backupReference: reference,
        });
        expect(refused.statusCode, refused.body).toBe(409);
        expect(refused.json()).toMatchObject({ error: 'changed-since' });
        const net = diffTenant(before, await snap());
        expect(business(net)).toEqual({ added: {}, removed: {} });
        expect(trail(net)).toEqual(['POST /utilities/data-refresh/runs/:runId/undo 409']);
      });

      it('asks for the destructive authority over HTTP, in the typed taxonomy', async () => {
        const vchNo = await saveContra(500);
        await damage(vchNo);
        const reference = await backup();
        const preview = await call('POST', `/utilities/data-refresh/${FAMILY}/preview`);
        await call('POST', `/utilities/data-refresh/${FAMILY}/apply`, {
          previewHash: preview.json().previewHash,
          confirmation: `${FAMILY} ${CO}`,
          reason: 'repair contra postings after a fault',
          operatorPassword: PASSWORD,
          backupReference: reference,
        });
        const [run] = await runsOf('applied');
        const url = `/utilities/data-refresh/runs/${run!.run_id}/undo`;
        const full = {
          confirmation: `undo ${FAMILY} ${CO}`,
          reason: 'put the postings back as they were',
          operatorPassword: PASSWORD,
          backupReference: reference,
        };
        const before = await snap();
        const refusals: Array<[Json, number, string]> = [
          [{ ...full, confirmation: 'yes' }, 422, 'confirmation-required'],
          [{ ...full, reason: 'short' }, 422, 'reason-required'],
          [{ ...full, operatorPassword: undefined }, 403, 'reauthentication-required'],
          [{ ...full, operatorPassword: 'wrong-password' }, 403, 'reauthentication-failed'],
          [{ ...full, backupReference: undefined }, 422, 'backup-reference-required'],
          [{ ...full, backupReference: 'f'.repeat(64) }, 422, 'backup-reference-unknown'],
        ];
        for (const [payload, status, code] of refusals) {
          const res = await call('POST', url, payload);
          expect(res.statusCode, `${code}: ${res.body}`).toBe(status);
          expect(res.json()).toMatchObject({ error: code });
        }
        const net = diffTenant(before, await snap());
        expect(business(net)).toEqual({ added: {}, removed: {} });
        expect(trail(net)).toEqual(
          refusals.map(([, status]) => `POST /utilities/data-refresh/runs/:runId/undo ${status}`),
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

        const preview = await call(
          'POST',
          '/utilities/data-refresh/data-refresh-field-update/preview',
        );
        expect(preview.statusCode, preview.body).toBe(200);
        const applied = await call(
          'POST',
          '/utilities/data-refresh/data-refresh-field-update/apply',
          {
            previewHash: preview.json().previewHash,
          },
        );
        expect(applied.statusCode, applied.body).toBe(200);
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
        const undone = await call('POST', `/utilities/data-refresh/runs/${run!.run_id}/undo`, {});
        expect(undone.statusCode, undone.body).toBe(200);
        expect(await field()).toEqual(accountsBefore);
        const net = business(diffTenant(before, await snap()));
        expect(net.removed).toEqual({});
        expect(countsOf(net.added)).toEqual({ data_repair_run: 3 });
        expect(await snap(sentinelTenant)).toEqual(sentinelBefore);
      });

      it('Field Update: a column changed after the repair stops its undo, and nothing is written', async () => {
        await plantFieldUpdate();
        const preview = await call(
          'POST',
          '/utilities/data-refresh/data-refresh-field-update/preview',
        );
        await call('POST', '/utilities/data-refresh/data-refresh-field-update/apply', {
          previewHash: preview.json().previewHash,
        });
        // FU1 was repaired to main group 2; an operator moves it again.
        await exec(
          `UPDATE "AC_MAST" SET "AC_MAIN_GR"='1' WHERE tenant_id=$1 AND "AC_CODE"='FU1' AND "CO_CODE"='01' AND "LC_CODE"='01'`,
          tenant,
        );
        const [run] = await runsOf('applied');
        const before = await snap();
        const refused = await call('POST', `/utilities/data-refresh/runs/${run!.run_id}/undo`, {});
        expect(refused.statusCode, refused.body).toBe(409);
        expect(refused.json()).toMatchObject({ error: 'changed-since' });
        expect(business(diffTenant(before, await snap()))).toEqual({ added: {}, removed: {} });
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
        for (const runId of [otherLocation, otherYear, otherTenant, '999999999']) {
          const refused = await call('POST', `/utilities/data-refresh/runs/${runId}/undo`, {});
          expect(refused.statusCode, `${runId}: ${refused.body}`).toBe(404);
          expect(refused.json()).toMatchObject({ error: 'run-not-found' });
        }
        const refusedNet = diffTenant(before, await snap());
        expect(business(refusedNet)).toEqual({ added: {}, removed: {} });
        expect(trail(refusedNet)).toEqual(
          Array(4).fill('POST /utilities/data-refresh/runs/:runId/undo 404'),
        );
        expect(await snap(sentinelTenant)).toEqual(sentinelBefore);

        const done = await call('POST', `/utilities/data-refresh/runs/${mine}/undo`, {});
        expect(done.statusCode, done.body).toBe(200);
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

      it('the Stock and Old Field checks, and the Stock voucher list, write no row at all', async () => {
        const before = await snap();
        for (const id of ['data-refresh-stock', 'data-refresh-old-field']) {
          const res = await call('GET', `/utilities/data-refresh/checks/${id}`);
          expect(res.statusCode, `${id}: ${res.body}`).toBe(200);
          expect(res.json()).toMatchObject({ operationId: id, applyAvailable: false });
        }
        const list = await call('GET', '/utilities/data-refresh/stock/sales/vouchers?limit=5');
        expect(list.statusCode, list.body).toBe(200);
        // A GET is not an audited mutation: not one row of the tenant moved, the request trail included.
        expect(diffTenant(before, await snap())).toEqual({ added: {}, removed: {} });
        // An apply of a check is refused, as before.
        const refused = await call('POST', '/utilities/data-refresh/data-refresh-stock/apply', {
          previewHash: 'x'.repeat(64),
        });
        expect(refused.statusCode).toBe(400);
        expect(business(diffTenant(before, await snap()))).toEqual({ added: {}, removed: {} });
      });

      it('answers a check that is not one, or a field it does not know, 400 invalid-request', async () => {
        for (const url of [
          '/utilities/data-refresh/checks/approval-reconcile',
          '/utilities/data-refresh/checks/data-refresh-stock?limit=5',
          '/utilities/data-refresh/checks/nothing',
        ]) {
          const res = await call('GET', url);
          expect(res.statusCode, `${url}: ${res.body}`).toBe(400);
          expect(res.json()).toMatchObject({ error: 'invalid-request' });
        }
      });

      // ---- The comparison is not vacuous ----------------------------------------------------------------------------

      it('catches a restore that lost a row (the broken variant of this write-set test)', async () => {
        const vchNo = await saveContra(500);
        await damage(vchNo);
        const reference = await backup();
        const before = await snap();
        const preview = await call('POST', `/utilities/data-refresh/${FAMILY}/preview`);
        await call('POST', `/utilities/data-refresh/${FAMILY}/apply`, {
          previewHash: preview.json().previewHash,
          confirmation: `${FAMILY} ${CO}`,
          reason: 'repair contra postings after a fault',
          operatorPassword: PASSWORD,
          backupReference: reference,
        });
        const [run] = await runsOf('applied');
        await call('POST', `/utilities/data-refresh/runs/${run!.run_id}/undo`, {
          confirmation: `undo ${FAMILY} ${CO}`,
          reason: 'put the postings back as they were',
          operatorPassword: PASSWORD,
          backupReference: reference,
        });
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
