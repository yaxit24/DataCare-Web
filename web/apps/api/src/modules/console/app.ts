import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import type { PrismaClient } from '@datacare/db';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';
import { TOO_MANY, tooMany } from '../platform/tooMany.js';
import {
  operatorOf,
  signInOperator,
  signOutOperator,
  SESSION_HOURS,
  type Operator,
} from './operators.js';
import { newPasswordPage, plainPage, shopPage, shopsPage, signInPage, STYLE } from './pages.js';
import { givePassword, listShops, setShopState, shopDetail } from './shops.js';

/**
 * Our own console (S5): the list of shops, suspend and open again, a new password for an administrator. A server of its
 * own, with its own address, cookie and database role (`platform_user`), which has no right on any table of a shop.
 */
const COOKIE = 'console';
const STYLE_HASH = createHash('sha256').update(STYLE).digest('base64');
type Form = Record<string, string>;

/** Refuses a role that can read a shop's books: the console must not run as the owner or as app_user. */
export async function assertConsoleRole(db: PrismaClient): Promise<void> {
  const [role] = await db.$queryRawUnsafe<Array<{ books: boolean }>>(
    `SELECT EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p','v')
        AND has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE')) AS books`,
  );
  if (role!.books)
    throw new Error(
      'PLATFORM_DATABASE_URL must name the role platform_user: this one can reach the books of the shops.',
    );
}

export async function buildConsole(options: {
  db: PrismaClient;
  secureCookies: boolean;
  logger?: boolean;
  /** Where the log goes instead of the output of the process. */
  logStream?: { write(line: string): void };
}): Promise<FastifyInstance> {
  const { db } = options;
  await assertConsoleRole(db);
  const app = Fastify({
    // What is searched for (a mobile, an e-mail) stands in the address and stays out of the log.
    logger: options.logger && {
      stream: options.logStream,
      serializers: {
        req: (req: FastifyRequest) => ({ method: req.method, path: req.url.split('?', 1)[0] }),
      },
    },
    bodyLimit: 16 * 1024,
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  const signIns = app.createRateLimit({ max: 10, timeWindow: '5 minutes' });
  const cookieOptions = {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure: options.secureCookies,
  } as const;

  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_req, body, done) => done(null, Object.fromEntries(new URLSearchParams(body as string))),
  );
  app.addHook('onRequest', async (req, reply) => {
    reply
      .header('Cache-Control', 'no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'same-origin')
      .header(
        'Content-Security-Policy',
        `default-src 'none'; style-src 'sha256-${STYLE_HASH}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      );
    if (req.method === 'GET' || req.method === 'HEAD') return;
    // A form of another site never gets through, whatever the browser does with the cookie.
    const from = URL.canParse(req.headers.origin ?? '') ? new URL(req.headers.origin!).host : null;
    if (from !== req.headers.host)
      return html(
        reply.code(403),
        plainPage('Not done', 'This form was not sent from the console.'),
      );
  });
  app.setNotFoundHandler((_req, reply) =>
    html(reply.code(404), plainPage('Not found', 'There is no such page.')),
  );
  app.setErrorHandler((error, req, reply) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error(error);
    return html(
      reply.code(status),
      plainPage('Not done', 'This did not work. Nothing was changed. Please try again.'),
    );
  });

  const html = (reply: FastifyReply, text: string) =>
    reply.type('text/html; charset=utf-8').send(text);
  const form = (req: FastifyRequest): Form => (req.body ?? {}) as Form;
  const tokenOf = (req: FastifyRequest) => req.cookies[COOKIE];
  /** A route for a signed-in operator; anybody else is sent to the sign-in. */
  const signedIn =
    (work: (operator: Operator, req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      const operator = await operatorOf(db, tokenOf(req));
      return operator ? work(operator, req, reply) : reply.redirect('/sign-in', 303);
    };
  const tenantOf = (req: FastifyRequest) => (req.params as { shop: string }).shop;
  const showShop = async (
    operator: Operator,
    req: FastifyRequest,
    reply: FastifyReply,
    error?: string,
  ) => {
    const detail = await shopDetail(db, tenantOf(req));
    return detail
      ? html(reply.code(error ? 409 : 200), shopPage(operator.name, detail, error))
      : html(reply.code(404), plainPage('Not found', 'There is no such shop.', operator.name));
  };

  app.get('/health', async () => ({ ok: true }));
  app.get('/sign-in', async (_req, reply) => html(reply, signInPage()));
  app.post('/sign-in', async (req, reply) => {
    if (await tooMany(signIns, req)) return html(reply.code(429), signInPage(TOO_MANY));
    const { name = '', password = '' } = form(req);
    const token = await signInOperator(db, name, password);
    if (!token) return html(reply.code(401), signInPage('Wrong name or password.'));
    return reply
      .setCookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_HOURS * 3600 })
      .redirect('/', 303);
  });
  app.post(
    '/sign-out',
    signedIn(async (_operator, req, reply) => {
      await signOutOperator(db, tokenOf(req)!);
      return reply.clearCookie(COOKIE, cookieOptions).redirect('/sign-in', 303);
    }),
  );

  app.get(
    '/',
    signedIn(async (operator, req, reply) => {
      const query = req.query as Record<string, unknown>;
      const search = typeof query.search === 'string' ? query.search.slice(0, 100) : '';
      const page = Math.min(Math.max(Math.trunc(Number(query.page)) || 1, 1), 100_000);
      const { shops, more, total } = await listShops(db, search, page);
      return html(reply, shopsPage(operator.name, shops, { search, page, more, total }));
    }),
  );
  app.get('/shops/:shop', signedIn(showShop));
  for (const [step, to] of [
    ['suspend', 'suspended'],
    ['reopen', 'active'],
  ] as const)
    app.post(
      `/shops/:shop/${step}`,
      signedIn(async (operator, req, reply) => {
        const { seen = '', reason = '' } = form(req);
        if (to === 'suspended' && !reason.trim())
          return showShop(operator, req, reply, 'Please give the reason.');
        const done = await setShopState(db, {
          tenantId: tenantOf(req),
          seen,
          to,
          actor: operator.name,
          reason: to === 'suspended' ? reason.trim().slice(0, 200) : undefined,
        });
        return done
          ? reply.redirect(`/shops/${encodeURIComponent(tenantOf(req))}`, 303)
          : showShop(operator, req, reply, 'The state was changed meanwhile. Please look again.');
      }),
    );
  app.post(
    '/shops/:shop/password',
    signedIn(async (operator, req, reply) => {
      const { login = '', reason = '' } = form(req);
      if (!reason.trim())
        return showShop(
          operator,
          req,
          reply,
          'Please say who asked, and how you made sure. Nothing was changed.',
        );
      const tenantId = tenantOf(req);
      const password = await givePassword(db, {
        tenantId,
        login,
        actor: operator.name,
        reason: reason.trim().slice(0, 200),
      });
      return password
        ? html(reply, newPasswordPage(operator.name, { tenantId, login, password }))
        : showShop(operator, req, reply, 'This shop has no such administrator any more.');
    }),
  );
  return app;
}
