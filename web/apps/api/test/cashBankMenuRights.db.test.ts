import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * CPY-116, CRC-119, BPY-132, BRC-129: the desktop reads USER_SET under the caption of each of the four Cash/Bank menus
 * (MDI_FORM.cs:13963, :13992, :15882, :15911; TR_CASH.cs:2378). Migration 20261222180000_cash_bank_menu_rights copies the
 * right the two menus of a direction shared; afterwards the book of a request decides which right it needs.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-bank-menu-rights';
const PASSWORD = 'Cash-Bank-Rights!2026';
const YEAR = '2026-2027';
const NAMES = ['Cash Received', 'Bank Received', 'Cash Payment', 'Bank Payment'];
const statements = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261222180000_cash_bank_menu_rights/migration.sql',
    import.meta.url,
  ),
  'utf8',
)
  .replace(/^\s*--.*$/gm, '')
  .replace(/DO \$preflight\$[\s\S]*?\n\$preflight\$;/, '')
  .split(';')
  .map((part) => part.trim())
  .filter((part) => part && part !== 'BEGIN' && part !== 'COMMIT');

(enabled ? describe : describe.skip)('one right for each Cash/Bank menu', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let hash = '';
  const exec = (sql: string, ...args: unknown[]) =>
    withTenant(owner, tenantId, (tx: any) => tx.$executeRawUnsafe(sql, ...args));
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, tenantId, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
    });
  };
  /** `flags`: view, edit, delete, print. */
  const grant = (user: string, main: string, sub: string, flags: string) =>
    exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES ($1,'01','01',$2,$3,$4,$5,$6,$7,$8)`,
      tenantId,
      user,
      main,
      sub,
      ...flags,
    );
  const rightsOf = async (user: string) =>
    (
      (await withTenant(owner, tenantId, (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT "MAIN_MENU" AS main, "SUB_MENU" AS sub,
                  concat("FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT") AS flags
             FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 ORDER BY row_id`,
          tenantId,
          user,
        ),
      )) as Array<{ main: string; sub: string; flags: string }>
    ).map((r) => `${r.main}/${r.sub} ${r.flags}`);
  const migrate = () =>
    withTenant(owner, tenantId, async (tx: any) => {
      for (const statement of statements) await tx.$executeRawUnsafe(statement);
    });
  const login = async (user: string) => {
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
      tenantId,
      user,
      hash,
    );
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const set = response.headers['set-cookie'];
    const cookie = (Array.isArray(set) ? set : [set ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
    return async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) => {
      const answer = await app.inject({
        method,
        url,
        headers: { cookie, origin: 'http://localhost:3000' },
        ...(payload ? { payload } : {}),
      });
      return { status: answer.statusCode, body: answer.json() };
    };
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T05:00:00.000Z'));
    try {
      await seedCompany(runtime, tenantId, '01');
    } finally {
      vi.useRealTimers();
    }
    hash = await hashPassword(PASSWORD);
    app = await buildApp({ prisma: runtime, secret: 'cash-bank-rights-signing-secret-thirty-two' });
    for (const [book, main] of [
      ['Q1', 'CASH REC'],
      ['Q2', 'BANK REC'],
      ['Q3', 'CASH PAY'],
      ['Q4', 'BANK PAY'],
    ])
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TBL_NAME","CUR_USE")
         VALUES ($1,'01','01',$2,$3::text,$3::text,'CASH_DATA','Y')`,
        tenantId,
        book,
        main,
      );
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('copies the shared right to both menus, once', async () => {
    await grant('web', 'Cash / Bank', 'Receipt', 'YYNY');
    await grant('web', 'Cash / Bank', 'Payment', 'YNNN');
    await grant('web', 'Cash / Bank', 'Contra', 'YNNN');
    // A desktop user: the row read first decided for both menus, whatever the other one said.
    await grant('desk', 'Transaction', 'Cash Received', 'YNNN');
    await grant('desk', 'Transaction', 'Bank Received', 'YYYY');
    await grant('desk', 'Transaction', 'Bank Payment', 'NNNN');
    // Both kinds of rows, and one already separated.
    await grant('both', 'Transaction', 'Cash Payment', 'YYYY');
    await grant('both', 'Cash / Bank', 'Payment', 'NNNN');
    await grant('split', 'Cash / Bank', 'Cash Received', 'YYYY');
    const expected = {
      web: [
        'Cash / Bank/Cash Received YYNY',
        'Cash / Bank/Bank Received YYNY',
        'Cash / Bank/Cash Payment YNNN',
        'Cash / Bank/Bank Payment YNNN',
        'Cash / Bank/Contra YNNN',
      ],
      desk: [
        'Cash / Bank/Cash Received YNNN',
        'Cash / Bank/Bank Received YNNN',
        'Cash / Bank/Cash Payment NNNN',
        'Cash / Bank/Bank Payment NNNN',
      ],
      both: ['Cash / Bank/Cash Payment YYYY', 'Cash / Bank/Bank Payment YYYY'],
      split: ['Cash / Bank/Cash Received YYYY'],
    };
    for (let run = 1; run <= 2; run += 1) {
      await migrate();
      for (const [user, rows] of Object.entries(expected))
        expect((await rightsOf(user)).sort(), `${user}, run ${run}`).toEqual([...rows].sort());
    }
  });

  it('asks the right of the menu that owns the book', async () => {
    await grant('cashier', 'Cash / Bank', 'Cash Received', 'YYYY');
    await grant('cashier', 'Cash / Bank', 'Bank Payment', 'YNNN');
    const ask = await login('cashier');
    const refused = (form: string) =>
      expect.objectContaining({ status: 403, body: expect.objectContaining({ form }) });
    expect((await ask('GET', '/receipts/entry-state?coBook=Q1')).status).toBe(200);
    expect(await ask('GET', '/receipts/entry-state?coBook=Q2')).toEqual(
      refused('Cash / Bank/Bank Received'),
    );
    expect(await ask('GET', '/payments/entry-state?coBook=Q3')).toEqual(
      refused('Cash / Bank/Cash Payment'),
    );
    expect((await ask('GET', '/payments/entry-state?coBook=Q4')).status).toBe(200);

    const receipt = { partyAc: '00050', amount: 10, vchDate: '2026-12-01' };
    const saved = await ask('POST', '/receipts', { ...receipt, coBook: 'Q1', mode: 'cash' });
    expect(saved.status, JSON.stringify(saved.body)).not.toBe(403);
    expect(await ask('POST', '/receipts', { ...receipt, coBook: 'Q2', mode: 'bank' })).toEqual(
      refused('Cash / Bank/Bank Received'),
    );
    // The mode cannot talk a bank book into the cash right, and a request naming two books is refused as before.
    expect(await ask('POST', '/receipts', { ...receipt, coBook: 'Q2', mode: 'cash' })).toEqual(
      refused('Cash / Bank/Bank Received'),
    );
    expect((await ask('DELETE', '/receipts/00001?coBook=Q1', { book: 'Q2' })).status).toBe(409);
    // The payment right is View only: a new voucher, no edit and no print.
    expect(
      await ask('PUT', '/payments/00001?coBook=Q4', { ...receipt, coBook: 'Q4', mode: 'bank' }),
    ).toEqual(refused('Cash / Bank/Bank Payment'));
    expect(await ask('GET', '/finance/payment-voucher?coBook=Q4&vchNo=00001')).toEqual(
      refused('Cash / Bank/Bank Payment'),
    );
    expect((await ask('GET', '/finance/receipt-voucher?coBook=Q1&vchNo=00099')).status).not.toBe(
      403,
    );

    // The web's own books take either kind: the mode decides a save, either right opens the list.
    expect(await ask('POST', '/receipts', { ...receipt, coBook: 'RCT', mode: 'bank' })).toEqual(
      refused('Cash / Bank/Bank Received'),
    );
    expect(
      (await ask('POST', '/receipts', { ...receipt, coBook: 'RCT', mode: 'cash' })).status,
    ).not.toBe(403);
    expect((await ask('GET', '/receipts/entry-state?coBook=RCT')).status).toBe(200);

    // The menu follows: the two menus of the user's rights, and their actions.
    const me = (await ask('GET', '/me')).body;
    expect(me.allowedForms.filter((f: string) => NAMES.some((n) => f.endsWith(n))).sort()).toEqual([
      'Cash / Bank/Bank Payment',
      'Cash / Bank/Cash Received',
    ]);
    expect(me.formActions['Cash / Bank/Cash Received']).toEqual({
      canDelete: true,
      canPrint: true,
    });
    expect(me.formActions['Cash / Bank/Bank Payment']).toEqual({
      canDelete: false,
      canPrint: false,
    });
  });

  it('a receipt grid needs the right of its menu and no other', async () => {
    // The desktop's grid is the form itself: USER_SET of the open menu decides (TR_CASH.cs:2378).
    await grant('grid', 'Cash / Bank', 'Cash Received', 'YYYY');
    const ask = await login('grid');
    const body = { coBook: 'Q1', mode: 'cash', vchDate: '2026-12-01', lines: [] };
    expect((await ask('POST', '/receipts/multi', body)).status).not.toBe(403);
    expect(
      (await ask('POST', '/receipts/multi', { ...body, coBook: 'Q2', mode: 'bank' })).body.form,
    ).toBe('Cash / Bank/Bank Received');
    // The separate Multi-Party Receipt screen keeps its own right.
    expect((await ask('POST', '/receipts/batch', body)).body.form).toBe(
      'Cash / Bank/Multi-Party Receipt',
    );
  });
});
