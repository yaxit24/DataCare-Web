import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { RIGHT_PASSWORD, YESTERDAYS_BROWSER, signedIn } = vi.hoisted(() => ({
  RIGHT_PASSWORD: 'the-right-test-password',
  /** The cookie of a browser that signed in with the name before (platform.known_browser has a row for it). */
  YESTERDAYS_BROWSER: 'b'.repeat(43),
  signedIn: (loginName: string, coCode: string) => ({
    session: {
      dataType: 'A',
      allowedDataTypes: ['A'],
      features: {},
      loginName,
      sessionId: 's',
      contextEpoch: '1',
      coCode,
      lcCode: '01',
      coYear: '2026-2027',
      ledgerContext: null,
    },
    principal: { rights: {}, passwordResetRequired: false },
    accessToken: 'access',
    refreshToken: 'refresh',
  }),
}));

// The sign-in itself is not under test here: a right password opens a session, any other is refused.
vi.mock('../src/modules/auth/sessionContextLogin.js', async () => {
  const { AuthError: Refused } = await import('../src/modules/auth/auth.service.js');
  return {
    loginSessionContext: vi.fn(
      async (_prisma: unknown, input: { loginName: string; password: string; coCode: string }) => {
        if (input.password !== RIGHT_PASSWORD) throw new Refused('invalid-credentials');
        return signedIn(input.loginName, input.coCode);
      },
    ),
  };
});
vi.mock('../src/modules/platform/signIn.js', async () => {
  const { AuthError: Refused } = await import('../src/modules/auth/auth.service.js');
  return {
    signInByName: vi.fn(
      async (_prisma: unknown, input: { loginName: string; password: string }) => {
        if (input.password !== RIGHT_PASSWORD) throw new Refused('invalid-credentials');
        return { ...signedIn(input.loginName, '01'), browser: YESTERDAYS_BROWSER };
      },
    ),
    isKnownBrowser: vi.fn(
      async (_prisma: unknown, _loginName: string, browser?: string) =>
        browser === YESTERDAYS_BROWSER,
    ),
  };
});

const { buildApp } = await import('../src/app.js');

const SECRET = 'login-name-brake-test-secret-with-more-than-thirty-two-characters';

function fakePrisma() {
  const tx = {
    $executeRawUnsafe: vi.fn(async () => 1),
    $queryRawUnsafe: vi.fn(async () => []),
  };
  return { $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
}

// Web security contract (sign-in brake per account), not a desktop business rule.
describe('sign-in brake per account, through the login route', () => {
  let app: FastifyInstance;
  let now = 5_000_000;

  const start = async () => {
    app = await buildApp({
      prisma: fakePrisma() as never,
      secret: SECRET,
      secureCookies: false,
      defaultTenantId: 'login-name-brake',
      allowTenantHeader: false,
      loginNameBrake: { max: 30, windowMs: 15 * 60_000, now: () => now },
    });
  };

  afterEach(async () => {
    await app.close();
  });

  // The web server is the trusted proxy (127.0.0.1); it names the caller in X-Forwarded-For.
  const login = (loginName: string, caller: string, password = 'a-wrong-test-password') =>
    app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': caller },
      payload: { coCode: '01', loginName, password },
    });

  it('slows the account after 30 wrong passwords from a new address each time, with a wait to retry', async () => {
    await start();
    for (let i = 1; i <= 30; i++) {
      expect((await login('owner', `198.51.100.${i}`)).statusCode, `attempt ${i}`).toBe(401);
    }
    const braked = await login('owner', '198.51.100.31');
    expect(braked.statusCode).toBe(429);
    expect(Number(braked.headers['retry-after'])).toBeGreaterThan(0);
    // Another account behind the same addresses is not slowed.
    expect((await login('clerk', '198.51.100.31')).statusCode).toBe(401);
  });

  it('never locks the owner out: the usual address signs in while braked, any address after the window', async () => {
    await start();
    expect((await login('owner', '192.168.1.20', RIGHT_PASSWORD)).statusCode).toBe(200);
    for (let i = 1; i <= 30; i++) await login('owner', `198.51.100.${i}`);
    expect((await login('owner', '198.51.100.99', RIGHT_PASSWORD)).statusCode).toBe(429);
    expect((await login('owner', '192.168.1.20', RIGHT_PASSWORD)).statusCode).toBe(200);
    now += 15 * 60_000 + 1;
    expect((await login('owner', '198.51.100.99', RIGHT_PASSWORD)).statusCode).toBe(200);
  });
});

// Many shops (APP_MODE=saas): the account is the user name alone, and a browser known for it passes.
describe('sign-in brakes with many shops, through the login route', () => {
  let app: FastifyInstance;

  afterEach(async () => {
    await app.close();
  });

  const start = async () => {
    app = await buildApp({
      prisma: fakePrisma() as never,
      secret: SECRET,
      secureCookies: false,
      mode: 'saas',
      loginNameBrake: { max: 30, windowMs: 15 * 60_000 },
    });
  };

  const login = (payload: Record<string, string>, caller: string, browser?: string) =>
    app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': caller, ...(browser ? { cookie: `browser=${browser}` } : {}) },
      payload: { password: 'a-wrong-test-password', ...payload },
    });

  it('counts one user name per address whatever company code or spelling comes with it', async () => {
    await start();
    for (let i = 1; i <= 10; i++) {
      const name = i % 2 ? ' Owner ' : 'OWNER';
      expect((await login({ loginName: name, coCode: `0${i}` }, '198.51.100.1')).statusCode).toBe(
        401,
      );
    }
    expect((await login({ loginName: 'owner', coCode: '99' }, '198.51.100.1')).statusCode).toBe(
      429,
    );
  });

  it('lets the browser of yesterday in while the name is braked; a made-up cookie is not enough', async () => {
    await start();
    for (let i = 1; i <= 30; i++) {
      await login({ loginName: 'owner', coCode: String(i) }, `198.51.100.${i}`);
    }
    const right = { loginName: 'Owner', password: RIGHT_PASSWORD };
    expect((await login(right, '203.0.113.50')).statusCode).toBe(429);
    expect((await login(right, '203.0.113.51', 'x'.repeat(43))).statusCode).toBe(429);
    expect((await login(right, '203.0.113.52', YESTERDAYS_BROWSER)).statusCode).toBe(200);
  });
});
