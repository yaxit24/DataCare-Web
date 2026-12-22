import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { businessToday, businessWallClock } from '../src/modules/shared/businessClock.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * U216 (review of PR 391): the Time box of the Contra and Fine Jv header is what the voucher stores.
 *
 * Desktop authority: CLEAR_DATA fills `mTime` with `Now` as "HH:mm:ss" when the form opens (TR_CONTRA.cs:2367-2368);
 * the save writes `VCH_TIME = mVchDate.Text + " " + mTime.Text` on every CONTRA_DATA row (:2800-2801, :2868-2869);
 * the ledger legs copy it as ENTRY_TIME (Ac_Ledr.cs:64); a reopened voucher shows the clock it was saved with and an
 * edit writes it back (:2447-2449). The server is the one clock (B37, B41): `GET /contra/clock` and
 * `GET /fine-jv/clock` issue the shop's clock for a blank form, a create keeps that clock with the voucher date the
 * operator chose, and an edit keeps the saved one.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'entry-clock-db';
const PASSWORD = 'Entry-Clock!2026';
const SECRET = 'entry-clock-test-signing-secret-over-thirty-two-chars';
const ADMIN = 'ecadmin';
const VIEWER = 'ecviewer';
const STRANGER = 'ecstranger';
const TODAY = businessToday();
const startYear = Number(TODAY.slice(0, 4)) - (Number(TODAY.slice(5, 7)) < 4 ? 1 : 0);
const YEAR = `${startYear}-${startYear + 1}`;
// A day inside the year that is not today in the shop, so the clock of "a day that is not today" is kept as sent.
const DAY = TODAY === `${startYear}-06-15` ? `${startYear}-06-16` : `${startYear}-06-15`;
const CLOCK = '09:41:07';
const CONTRA_BOOK = 'CON';
const FINE_BOOK = 'FJV';
const BANK = 'ECBANK';
const CASH = 'ECCASH';
const FROM = 'ECFROM';
const TO = 'ECTO';

const SCREENS = [
  {
    name: 'Contra',
    path: 'contra',
    book: CONTRA_BOOK,
    body: (extra: Record<string, unknown> = {}, amount = 250) => ({
      coBook: CONTRA_BOOK,
      lcCode: '01',
      coYear: YEAR,
      vchDate: DAY,
      lines: [
        { crdr: 'DR', acCode: BANK, amount },
        { crdr: 'CR', acCode: CASH, amount },
      ],
      ...extra,
    }),
  },
  {
    name: 'Fine Jv',
    path: 'fine-jv',
    book: FINE_BOOK,
    body: (extra: Record<string, unknown> = {}, amount = 1.25) => ({
      coBook: FINE_BOOK,
      lcCode: '01',
      coYear: YEAR,
      vchDate: DAY,
      metal: 'G',
      lines: [
        { crdr: 'DR', acCode: FROM, fine: amount },
        { crdr: 'CR', acCode: TO, fine: amount },
      ],
      ...extra,
    }),
  },
] as const;

/** Seconds into the day of an HH:mm:ss clock. */
const secondsOf = (clock: string) => {
  const [h = 0, m = 0, s = 0] = clock.split(':').map(Number);
  return h * 3600 + m * 60 + s;
};

(enabled ? describe : describe.skip)('U216 the entry clock of Contra and Fine Jv', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};

  const exec = (sql: string, ...p: unknown[]) => owner.$executeRawUnsafe(sql, ...p);
  const query = <T = Array<Record<string, any>>>(sql: string, ...p: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...p) as Promise<T>;
  const as = (who: string | null, method: string, url: string, payload?: unknown) =>
    app.inject({
      method: method as never,
      url,
      ...(who === null ? {} : { headers: { cookie: cookies[who]! } }),
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const login = async (user: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const c = response.headers['set-cookie'];
    cookies[user] = (Array.isArray(c) ? c : [c ?? '']).map((p) => p.split(';', 1)[0]).join('; ');
  };

  /** The voucher's date and clock where the desktop keeps them: every CONTRA_DATA row and every ledger leg. */
  const stamps = async (book: string, vchNo: string) => {
    const read = async (table: 'CONTRA_DATA' | 'AC_DATA', column: 'VCH_TIME' | 'ENTRY_TIME') =>
      (
        await query<Array<{ t: string }>>(
          `SELECT DISTINCT to_char("${column}",'YYYY-MM-DD HH24:MI:SS') t FROM "${table}"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4`,
          tenantId,
          book,
          vchNo,
          YEAR,
        )
      ).map((r) => r.t);
    return {
      source: await read('CONTRA_DATA', 'VCH_TIME'),
      ledger: await read('AC_DATA', 'ENTRY_TIME'),
    };
  };
  const versionOf = async (path: string, book: string, vchNo: string) => {
    const r = await as(ADMIN, 'GET', `/${path}/${vchNo}?coBook=${book}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json().version as string;
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    // This suite reads the legs, so it states the outward book it needs (B108; the seeded CON is outward, CON-066).
    await exec(
      `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='O' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
      tenantId,
      CONTRA_BOOK,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01',$2,'Entry Clock Bank','10'),($1,'01','01',$3,'Entry Clock Cash','10'),
              ($1,'01','01',$4,'Entry Clock From','10'),($1,'01','01',$5,'Entry Clock To','10')`,
      tenantId,
      BANK,
      CASH,
      FROM,
      TO,
    );
    const hash = await hashPassword(PASSWORD);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N'),($1,'01',$4,$3,'USER','N','N','N','N'),($1,'01',$5,$3,'USER','N','N','N','N')`,
      tenantId,
      ADMIN,
      hash,
      VIEWER,
      STRANGER,
    );
    // The viewer may open both forms; the stranger has no right to either.
    for (const subMenu of ['Fine JV (metal transfer)', 'Contra'])
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Cash / Bank',$3,'Y','N','N','N')`,
        tenantId,
        VIEWER,
        subMenu,
      );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const user of [ADMIN, VIEWER, STRANGER]) await login(user);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  beforeEach(async () => {
    for (const t of ['CONTRA_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA', 'TEMP_BOOK_DATA'])
      await exec(`DELETE FROM "${t}" WHERE tenant_id=$1`, tenantId);
  });

  describe.each(SCREENS)('$name', (screen) => {
    const post = (extra: Record<string, unknown> = {}) =>
      as(ADMIN, 'POST', `/${screen.path}?coBook=${screen.book}`, screen.body(extra));

    it('issues the shop clock for a blank form, to the second, to a user who may open the form', async () => {
      const before = businessWallClock().seconds;
      const issued = await as(VIEWER, 'GET', `/${screen.path}/clock`);
      const after = businessWallClock().seconds;
      expect(issued.statusCode, issued.body).toBe(200);
      // FJV-016: Fine Jv answers the user's own employee beside the clock, as CLEAR_DATA fills both (TR_CONTRA.cs:2388-2391).
      expect(Object.keys(issued.json())).toEqual(
        screen.path === 'fine-jv' ? ['time', 'employee'] : ['time'],
      );
      const { time } = issued.json() as { time: string };
      expect(time).toMatch(/^\d{2}:\d{2}:\d{2}$/);
      // Between the shop's clock before and after the request (a day turn inside the request is not worth a case).
      if (secondsOf(before) <= secondsOf(after)) {
        expect(secondsOf(time)).toBeGreaterThanOrEqual(secondsOf(before));
        expect(secondsOf(time)).toBeLessThanOrEqual(secondsOf(after));
      }
    });

    it('refuses the clock to a stranger and to nobody', async () => {
      const stranger = await as(STRANGER, 'GET', `/${screen.path}/clock`);
      expect(stranger.statusCode, stranger.body).toBe(403);
      expect(stranger.json()).toMatchObject({ error: 'forbidden', action: 'read' });
      expect((await as(null, 'GET', `/${screen.path}/clock`)).statusCode).toBe(401);
    });

    it('creates the voucher on the voucher date with the clock the form showed, on every row and leg', async () => {
      const created = await post({ vchTime: CLOCK });
      expect(created.statusCode, created.body).toBe(201);
      const vchNo = String(created.json().vchNo).padStart(5, '0');
      expect(await stamps(screen.book, vchNo)).toEqual({
        source: [`${DAY} ${CLOCK}`],
        ledger: [`${DAY} ${CLOCK}`],
      });
      // Reopened, the voucher says the same clock (TR_CONTRA.cs:2448-2449).
      const reopened = await as(ADMIN, 'GET', `/${screen.path}/${vchNo}?coBook=${screen.book}`);
      expect(reopened.json().vchTime).toBe(CLOCK);
    });

    it('stamps the shop clock at the save when the request carries none, as before', async () => {
      const before = businessWallClock().seconds;
      const created = await post();
      const after = businessWallClock().seconds;
      expect(created.statusCode, created.body).toBe(201);
      const vchNo = String(created.json().vchNo).padStart(5, '0');
      const { source, ledger } = await stamps(screen.book, vchNo);
      expect(source).toHaveLength(1);
      expect(ledger).toEqual(source);
      expect(source[0]!.slice(0, 10)).toBe(DAY);
      if (secondsOf(before) <= secondsOf(after)) {
        const clock = source[0]!.slice(11);
        expect(secondsOf(clock)).toBeGreaterThanOrEqual(secondsOf(before));
        expect(secondsOf(clock)).toBeLessThanOrEqual(secondsOf(after));
      }
    });

    it("never stamps the future on today's date: a clock ahead of the shop's now is the shop's now", async () => {
      const before = businessWallClock().seconds;
      const created = await post({ vchDate: TODAY, vchTime: '23:59:59' });
      const after = businessWallClock().seconds;
      expect(created.statusCode, created.body).toBe(201);
      const vchNo = String(created.json().vchNo).padStart(5, '0');
      const { source } = await stamps(screen.book, vchNo);
      expect(source).toHaveLength(1);
      expect(source[0]!.slice(0, 10)).toBe(TODAY);
      if (secondsOf(before) <= secondsOf(after) && secondsOf(after) < secondsOf('23:59:59')) {
        const clock = source[0]!.slice(11);
        expect(secondsOf(clock)).toBeGreaterThanOrEqual(secondsOf(before));
        expect(secondsOf(clock)).toBeLessThanOrEqual(secondsOf(after));
      }
    });

    it('refuses a clock that is not HH:mm:ss, and writes nothing', async () => {
      for (const bad of ['24:00:00', '9:41:07', '09:41', '09:41:07.5', 'noon', '']) {
        const refused = await post({ vchTime: bad });
        // '' is a blank form field: the schema allows no empty clock either.
        expect(refused.statusCode, `${bad} => ${refused.body}`).toBe(400);
      }
      expect(
        await query(
          `SELECT 1 FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
          tenantId,
          screen.book,
        ),
      ).toEqual([]);
    });

    it('keeps the saved clock through an edit, and refuses an edit that names one', async () => {
      const created = await post({ vchTime: CLOCK });
      expect(created.statusCode, created.body).toBe(201);
      const vchNo = String(created.json().vchNo).padStart(5, '0');
      const edited = await as(
        ADMIN,
        'PUT',
        `/${screen.path}/${vchNo}?coBook=${screen.book}`,
        screen.body({ expectedVersion: await versionOf(screen.path, screen.book, vchNo) }, 2),
      );
      expect(edited.statusCode, edited.body).toBe(200);
      expect(await stamps(screen.book, vchNo)).toEqual({
        source: [`${DAY} ${CLOCK}`],
        ledger: [`${DAY} ${CLOCK}`],
      });
      const named = await as(
        ADMIN,
        'PUT',
        `/${screen.path}/${vchNo}?coBook=${screen.book}`,
        screen.body(
          {
            expectedVersion: await versionOf(screen.path, screen.book, vchNo),
            vchTime: '10:00:00',
          },
          3,
        ),
      );
      expect(named.statusCode, named.body).toBe(400);
      expect(named.json().message).toMatch(/vchTime/);
      expect(await stamps(screen.book, vchNo)).toEqual({
        source: [`${DAY} ${CLOCK}`],
        ledger: [`${DAY} ${CLOCK}`],
      });
    });
  });
});
