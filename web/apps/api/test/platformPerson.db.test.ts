import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { LOGIN_BACKOFF_THRESHOLD } from '../src/modules/auth/sessionContextLogin.js';
import { signInByName } from '../src/modules/platform/signIn.js';
import { backupCompany, restoreCompany } from '../src/modules/ops/backup.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Phase B, S1: in a shop of the service a user name is one person. A password, a reset and a pause hold in every company
 * the name stands in, rights and user type stay with the company, and the wait after wrong passwords falls on the browser
 * that typed them. A shop of its own (APP_MODE=single) keeps one password per company.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const SHOP = 's1p-shop';
const OTHER = 's1p-other';
const ALONE = 's1p-alone';
const TENANTS = [SHOP, OTHER, ALONE];
const ONE = 'first-door-Kesar-1';
const TWO = 'second-door-Kesar-2';
const NEW = 'third-door-Kesar-3';

(enabled ? describe : describe.skip)('one person in several companies (APP_MODE=saas)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let saas: FastifyInstance;
  let single: FastifyInstance;
  let hashes: Record<string, string>;
  let address = 0;

  const rows = (sql: string, ...values: unknown[]) => owner.$queryRawUnsafe<any[]>(sql, ...values);
  const wipeUsers = async () => {
    await owner.$executeRawUnsafe(
      `DELETE FROM auth_session WHERE tenant_id=ANY($1::text[])`,
      TENANTS,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM "LOGIN_MAST" WHERE tenant_id=ANY($1::text[])`,
      TENANTS,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM platform.login WHERE tenant_id=ANY($1::text[])`,
      TENANTS,
    );
  };
  const wipe = async () => {
    await wipeUsers();
    for (const { table_name } of await rows(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    ))
      await owner.$executeRawUnsafe(
        `DELETE FROM "${table_name}" WHERE tenant_id=ANY($1::text[])`,
        TENANTS,
      );
    await owner.$executeRawUnsafe(
      `DELETE FROM platform.shop WHERE tenant_id=ANY($1::text[])`,
      TENANTS,
    );
  };
  const addUser = (name: string, coCode: string, catg = 'U', password = ONE, tenant = SHOP) =>
    owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT")
       VALUES($1,$2,$3,$4,$5,'Y','Y','Y')`,
      tenant,
      coCode,
      name,
      hashes[password],
      catg,
    );
  const setUser = (name: string, coCode: string, change: string, tenant = SHOP) =>
    owner.$executeRawUnsafe(
      `UPDATE "LOGIN_MAST" SET ${change} WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LOGIN_NAME"=$3`,
      tenant,
      coCode,
      name,
    );
  const users = (name: string) =>
    rows(
      `SELECT "CO_CODE"::text AS co,"LOGIN_CATG"::text AS catg,"LOGIN_PWD" AS pwd,"PASSWORD_RESET_REQUIRED"::text AS must,
              coalesce("LOGIN_BLOCKED_UNTIL">now()+interval '1 year',false) AS paused
         FROM "LOGIN_MAST" WHERE tenant_id=$1 AND upper("LOGIN_NAME")=$2 AND "LOGIN_ACTIVE"='Y' ORDER BY 1`,
      SHOP,
      name,
    );

  /** A browser with its cookies; every one has an address of its own, so that the limits stay out of the way. */
  const browser = (app = saas) => {
    const jar: Record<string, string> = {};
    const remoteAddress = `10.1.${Math.floor(++address / 250)}.${(address % 250) + 1}`;
    const send = async (method: 'GET' | 'POST', url: string, payload?: object) => {
      const answer = await app.inject({
        method,
        url,
        remoteAddress,
        headers: {
          cookie: Object.entries(jar)
            .map(([name, value]) => `${name}=${value}`)
            .join('; '),
        },
        ...(payload && { payload }),
      });
      for (const { name, value } of answer.cookies) jar[name] = value;
      return answer;
    };
    const signIn = async (loginName: string, password = ONE, coCode?: string) =>
      (await send('POST', '/auth/login', { loginName, password, coCode })).statusCode;
    return { jar, send, signIn };
  };
  /** Signed in, with this company open. */
  const at = async (loginName: string, coCode: string, password = ONE) => {
    const who = browser();
    expect(await who.signIn(loginName, password)).toBe(200);
    const { context, coCode: open } = (await who.send('GET', '/me')).json();
    if (open === coCode) return who;
    const moved = await who.send('POST', '/context/select', {
      coCode,
      selectionId: crypto.randomUUID(),
      expectedContextEpoch: context.contextEpoch,
    });
    expect(moved.statusCode, moved.body).toBe(200);
    return who;
  };
  const wrong = async (
    who: ReturnType<typeof browser>,
    name: string,
    times = LOGIN_BACKOFF_THRESHOLD,
  ) => {
    for (let i = 0; i < times; i++) expect(await who.signIn(name, 'not-the-password')).toBe(401);
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    hashes = Object.fromEntries(
      await Promise.all([ONE, TWO, NEW].map(async (plain) => [plain, await hashPassword(plain)])),
    );
    for (const tenant of TENANTS) await seedCompany(runtime, tenant, '01');
    for (const tenant of [SHOP, ALONE]) await seedCompany(runtime, tenant, '02');
    await owner.$executeRawUnsafe(
      `INSERT INTO platform.shop(tenant_id,shop_name) VALUES ($1,'Shop'),($2,'Other')`,
      SHOP,
      OTHER,
    );
    const common = { prisma: runtime, secret: 's1-platform-person-test-secret-over-32-chars' };
    saas = await buildApp({ ...common, mode: 'saas', allowTenantHeader: false });
    single = await buildApp({ ...common, defaultTenantId: ALONE, allowTenantHeader: false });
  }, 120_000);
  beforeEach(async () => {
    await wipeUsers();
    await addUser('BOSS', '01', 'A'); // administers both companies
    await addUser('BOSS', '02', 'A');
    await addUser('SECOND', '02', 'A'); // administers company 02 only
    await addUser('CLERK', '01');
    await addUser('CLERK', '02');
  });
  afterAll(async () => {
    await saas?.close();
    await single?.close();
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('a reset holds in both companies, signs out everywhere and leaves the user type alone', async () => {
    await setUser('CLERK', '02', `"LOGIN_CATG"='A'`);
    const clerk = await at('clerk', '01');
    const boss = await at('boss', '02');
    const reset = await boss.send('POST', '/admin/users/CLERK/password-reset', {
      newPassword: NEW,
    });
    expect(reset.statusCode, reset.body).toBe(200);
    const [one, two] = await users('CLERK');
    expect(one).toMatchObject({ co: '01', catg: 'U', must: 'Y' });
    expect(two).toMatchObject({ co: '02', catg: 'A', must: 'Y', pwd: one.pwd });
    expect((await clerk.send('GET', '/me')).statusCode).toBe(401);
    expect(await browser().signIn('clerk')).toBe(401);
    expect(await browser().signIn('clerk', NEW)).toBe(200);
  });

  it('refuses a reset, a pause and a new user over a company the administrator does not administer, and names it', async () => {
    const second = await at('second', '02');
    const before = await users('BOSS');
    const answers = [
      await second.send('POST', '/admin/users/BOSS/password-reset', { newPassword: NEW }),
      await second.send('POST', '/admin/users/BOSS/pause', { paused: true }),
      await second.send('POST', '/admin/users/CLERK/pause', { paused: true }),
      await second.send('POST', '/admin/users/BOSS/update', {
        oldPassword: ONE,
        newPassword: NEW,
        confirmPassword: NEW,
        userType: 'Admin',
      }),
    ];
    // Deleted in company 02 and made again there: no way around it either.
    await setUser('BOSS', '02', `"LOGIN_ACTIVE"='N'`);
    answers.push(
      await second.send('POST', '/admin/users', {
        loginName: 'boss',
        password: NEW,
        confirmPassword: NEW,
        userType: 'User',
      }),
    );
    for (const answer of answers) {
      expect(answer.statusCode, answer.body).toBe(403);
      expect(answer.json().message).toMatch(
        /also works in company 01 .*This needs somebody who is an administrator there too\./,
      );
    }
    await setUser('BOSS', '02', `"LOGIN_ACTIVE"='Y'`);
    expect(await users('BOSS')).toEqual(before);
    expect((await users('CLERK')).some((user) => user.paused)).toBe(false);
  });

  it("one's own password is one's own: changed for both companies by somebody who administers neither", async () => {
    const clerk = await at('clerk', '02');
    const elsewhere = await at('clerk', '01');
    const changed = await clerk.send('POST', '/auth/password/change', {
      currentPassword: ONE,
      newPassword: NEW,
      confirmPassword: NEW,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    const [one, two] = await users('CLERK');
    expect(two.pwd).toBe(one.pwd);
    expect((await clerk.send('GET', '/me')).statusCode).toBe(200);
    expect((await elsewhere.send('GET', '/me')).statusCode).toBe(401);
    expect(await browser().signIn('clerk', NEW)).toBe(200);
  });

  it('a pause holds in both companies, and so does letting in again', async () => {
    const clerk = await at('clerk', '01');
    const boss = await at('boss', '02');
    const pause = (paused: boolean) => boss.send('POST', '/admin/users/CLERK/pause', { paused });
    expect((await pause(true)).statusCode).toBe(200);
    expect((await users('CLERK')).map((user) => user.paused)).toEqual([true, true]);
    expect((await clerk.send('GET', '/me')).statusCode).toBe(401);
    // The browser that knows the name gets no further than a strange one, and a reset does not let in.
    expect(await clerk.signIn('clerk')).toBe(401);
    await boss.send('POST', '/admin/users/CLERK/password-reset', { newPassword: NEW });
    expect(await clerk.signIn('clerk', NEW)).toBe(401);
    expect((await pause(false)).statusCode).toBe(200);
    expect(await clerk.signIn('clerk', NEW)).toBe(200);
  });

  it('a user made in a second company is the same person: one password, and a pause stays', async () => {
    await addUser('ASHA', '01');
    const boss = await at('boss', '02');
    await setUser('ASHA', '01', `"LOGIN_BLOCKED_UNTIL"='9999-12-31T00:00:00Z'`);
    const made = await boss.send('POST', '/admin/users', {
      loginName: 'asha',
      password: NEW,
      confirmPassword: NEW,
      userType: 'Admin',
    });
    expect(made.statusCode, made.body).toBe(201);
    const [one, two] = await users('ASHA');
    expect(one).toMatchObject({ co: '01', catg: 'U', paused: true });
    expect(two).toMatchObject({ co: '02', catg: 'A', paused: true, pwd: one.pwd });
  });

  it('switched off where the password was kept, the name goes on with the other company, and the list says so', async () => {
    await setUser('CLERK', '02', `"LOGIN_PWD"='${hashes[TWO]}'`); // as a shop that moved in may have it
    const boss = await at('boss', '02');
    const listed = async () =>
      (await boss.send('GET', '/admin/users'))
        .json()
        .find((user: any) => user.loginName === 'CLERK');
    expect(await browser().signIn('clerk')).toBe(200);
    expect(await listed()).toMatchObject({ signInCompany: '01' });
    await setUser('CLERK', '01', `"LOGIN_ACTIVE"='N'`);
    expect(await browser().signIn('clerk')).toBe(401);
    expect(await browser().signIn('clerk', TWO)).toBe(200);
    expect((await listed()).signInCompany).toBeUndefined();
  });

  it('a stranger who types the name makes only strangers wait', async () => {
    const mine = browser();
    expect(await mine.signIn('clerk')).toBe(200);
    await wrong(browser(), 'clerk');
    expect(await browser().signIn('clerk')).toBe(401); // the right password, from a browser nobody knows
    expect(await mine.signIn(' Clerk ')).toBe(200);
    expect(await browser().signIn('clerk')).toBe(401); // the owner's sign-in did not open the door for the others
  });

  it('a known browser has its own count, in the same words, and it does not reach the others', async () => {
    const mine = browser();
    await mine.signIn('clerk');
    await wrong(mine, 'clerk');
    const waiting = await mine.send('POST', '/auth/login', { loginName: 'clerk', password: ONE });
    const unknown = await mine.send('POST', '/auth/login', { loginName: 'nobody', password: ONE });
    expect([waiting.statusCode, waiting.body]).toEqual([401, unknown.body]);
    expect(await browser().signIn('clerk')).toBe(200);
    await owner.$executeRawUnsafe(
      `UPDATE platform.browser SET blocked_until=now()-interval '1 second' WHERE login='clerk'`,
    );
    expect(await mine.signIn('clerk')).toBe(200);
    await wrong(mine, 'clerk', 1); // counted from the beginning again
    expect(await mine.signIn('clerk')).toBe(200);
  });

  it('a browser is known for the name it signed in with and for no other', async () => {
    const mine = browser();
    await mine.signIn('clerk');
    await wrong(browser(), 'second');
    expect(await mine.signIn('second')).toBe(401);
    const made = browser();
    made.jar.browser = 'x'.repeat(43); // made up
    expect(await made.signIn('second')).toBe(401);
    const kept = JSON.stringify(await rows(`SELECT * FROM platform.browser`));
    expect(kept).not.toContain(mine.jar.browser);
  });

  it('a pause given while the password is being checked still keeps out', async () => {
    const issueTokens = async () => ({ accessToken: 'a', refreshToken: 'r' });
    let transactions = 0;
    const slow = new Proxy(runtime, {
      get: (target, key) =>
        key === '$transaction'
          ? async (work: any, options: any) => {
              if (++transactions === 3)
                // the name, the password, then the session
                await setUser('CLERK', '01', `"LOGIN_BLOCKED_UNTIL"='9999-12-31T00:00:00Z'`);
              return target.$transaction(work, options);
            }
          : (target as any)[key],
    });
    await expect(
      signInByName(slow as any, { loginName: 'clerk', password: ONE }, { issueTokens }),
    ).rejects.toThrow('invalid-credentials');
    expect((await users('CLERK'))[0].paused).toBe(true);
  });

  it('slows one address over all names, and the asking for free names', async () => {
    const one = browser();
    const answers = [];
    for (let i = 0; i < 61; i++) answers.push(await one.signIn(`nobody${i}`, 'x'));
    expect(answers.slice(0, 60).every((status) => status === 401)).toBe(true);
    expect(answers[60]).toBe(429);
    expect(await browser().signIn('clerk')).toBe(200);

    await addUser('TAKEN', '01', 'U', ONE, OTHER);
    const boss = await at('boss', '01');
    const asked = [];
    for (let i = 0; i < 40 && asked.at(-1) !== 429; i++)
      asked.push(
        (
          await boss.send('POST', '/admin/users', {
            loginName: 'taken',
            password: NEW,
            confirmPassword: NEW,
            userType: 'User',
          })
        ).statusCode,
      );
    expect(asked[0]).toBe(409);
    expect(asked.at(-1)).toBe(429);
  }, 60_000);

  it('a restore says once which users got another sign-in name', async () => {
    await addUser('KEEPER', '01');
    const archive = await backupCompany(runtime, SHOP, '01');
    await setUser('KEEPER', '01', `"LOGIN_NAME"='GONE'`);
    await owner.$executeRawUnsafe(`DELETE FROM platform.login WHERE login='keeper'`);
    await addUser('KEEPER', '01', 'U', ONE, OTHER);
    const target = { tenantId: SHOP, companyCode: '01' };
    expect((await restoreCompany(runtime, target, archive)).newSignInNames).toEqual([
      { loginName: 'KEEPER', signInName: 'keeper2' },
    ]);
    expect((await restoreCompany(runtime, target, archive)).newSignInNames).toEqual([]);
  }, 120_000);

  it('a shop of its own keeps one password and one pause per company', async () => {
    for (const co of ['01', '02']) {
      await addUser('BOSS', co, 'A', ONE, ALONE);
      await addUser('CLERK', co, 'U', co === '01' ? ONE : TWO, ALONE);
    }
    await addUser('ONLY02', '02', 'A', ONE, ALONE);
    const admin = browser(single);
    expect(await admin.signIn('ONLY02', ONE, '02')).toBe(200);
    expect(admin.jar.browser).toBeUndefined();
    const reset = await admin.send('POST', '/admin/users/CLERK/password-reset', {
      newPassword: NEW,
    });
    expect(reset.statusCode, reset.body).toBe(200);
    expect(await browser(single).signIn('CLERK', NEW, '02')).toBe(200);
    expect(await browser(single).signIn('CLERK', ONE, '01')).toBe(200);
    expect(
      (await admin.send('POST', '/admin/users/CLERK/pause', { paused: true })).statusCode,
    ).toBe(200);
    expect(await browser(single).signIn('CLERK', NEW, '02')).toBe(401);
    expect(await browser(single).signIn('CLERK', ONE, '01')).toBe(200);
    // The wait falls on the account, as before.
    await admin.send('POST', '/admin/users/CLERK/pause', { paused: false });
    const own = browser(single);
    expect(await own.signIn('CLERK', NEW, '02')).toBe(200);
    for (let i = 0; i < LOGIN_BACKOFF_THRESHOLD; i++)
      expect(await browser(single).signIn('CLERK', 'not-the-password', '02')).toBe(401);
    expect(await own.signIn('CLERK', NEW, '02')).toBe(401);
  });
});
