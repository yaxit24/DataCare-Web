import { registerCarriedYearNotice } from './modules/ops/carriedYear.js';
import { createHash } from 'node:crypto';
import { outsideCommand } from './modules/shared/idempotencyContext.js';
import { utilityRefusalText } from './modules/rbac/utilityRefusal.js';
import { registerDataTypeRoute } from './routes/dataType.js';
import { registerSignUpRoutes } from './routes/signUp.js';
import { SIGN_UP_LIMITS, type SignUpLimits } from './modules/ops/runtimeConfig.js';
import {
  assertBooksMatchSessionType,
  BOOK_DATA_TYPE_MISMATCH_BODY,
  BookDataTypeMismatchError,
  booksOfRequest,
  requestedBooks,
  runWithSessionDataType,
} from './modules/auth/bookDataType.js';
import { sessionDataType } from './modules/auth/dataTypeAccess.js';
import { CASH_BANK_CARD_UPI, tenantFeatureEnabledTx } from './modules/rbac/tenantFeatures.js';
import { withTxBudget } from './modules/shared/txBudget.js';
import { sessionReportQuery } from './modules/auth/dataTypePolicy.js';
import { isLimitedShopState, type EditionPolicy, type SignUpMode } from '@datacare/core';
import {
  assertFormClassified,
  EDITION_EXEMPT_ROUTES,
  editionDescriptor,
  editionRefusal,
  outsideMenusRefusal,
  ledgerAgeingRefusal,
} from './modules/rbac/editionGate.js';
import { LastDayLockConfigurationError } from './modules/shared/lastDayLock.js';
// The generic /reports/:report/export.* routes have no local catch, so an RP_ALL request error (a refused
// selector such as reportLcCode on a non-head-office session) must keep its own 400 here, not become a 500.
import { RpAllRequestError } from './modules/reports/rpAll/filters.js';
import { loginSessionContext } from './modules/auth/sessionContextLogin.js';
import {
  refreshSessionContext,
  type RefreshContextDependencies,
} from './modules/auth/sessionContextRefresh.js';
import {
  selectSessionContext,
  ContextSelectionError,
} from './modules/auth/sessionContextSelection.js';
import { validateAccessSessionContext } from './modules/auth/sessionContextAccess.js';
import type { UnknownSessionLedgerContext } from './modules/auth/sessionContextValue.js';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { withTenant } from '@datacare/db';
import type { UserRights } from '@datacare/types';
import { AuthError } from './modules/auth/auth.service.js';
import {
  issueAccess,
  issueRefresh,
  verifyAccessToken,
  verifyRefreshToken,
  type SessionClaims,
} from './modules/auth/jwt.js';
import { revokeSession, SessionRejectedError } from './modules/auth/session.js';
import { changeOwnPassword, PasswordChangeError } from './modules/auth/passwordAccount.js';
import { PasswordPolicyError } from './modules/auth/password.js';
import {
  enforceRequestScope,
  listScopeBooks,
  bookFamilyMainBooks,
  listScopeCompanies,
  listScopeLocations,
  listScopeYears,
  openYearDates,
  ScopeError,
  type BusinessScope,
} from './modules/auth/businessScope.js';
import { resolveAllowedForms, resolveFormActions } from './modules/rbac/formRights.js';
import {
  authorizeForm,
  FormForbiddenError,
  loadPrincipal,
  PrincipalUnavailableError,
  type Principal,
} from './modules/rbac/authorization.js';
import { formsRequired } from './modules/rbac/cashBankRights.js';
import { imageForms, isImageRoute } from './modules/rbac/imageRights.js';
import { voucherRightFlag } from './modules/shared/saveGuards.js';
import {
  isRouteAuthorizedMarker,
  MASTER_FORM_BY_NAME,
  resolvePolicyForm,
  routePolicyFor,
  type RoutePolicy,
} from './modules/rbac/routePolicy.js';
import { MASTERS } from './modules/masters/configs.js';
import { GENERATED_FORM_FIELDS } from './modules/masters/generated-formfields.js';
import { ColumnSettingsError, listColumnSettings } from './modules/masters/columnSettings.js';
import { resolveFormFields, withGroups } from './modules/masters/master.service.js';
import {
  createMaster,
  updateMaster,
  deleteMaster,
  listMaster,
  importMaster,
  UnknownColumnsError,
  ValidationError,
  DedicatedWriterError,
  DuplicateKeyError,
  ReferencedError,
  DataError,
  NotFoundError,
  type MasterScope,
} from './modules/masters/master.service.js';
import { DOCUMENT_CSP, isHtmlDocument } from './modules/shared/documentPolicy.js';
import { refusalPageFor } from './modules/shared/refusalPage.js';
import { logRefusal } from './modules/shared/databaseFault.js';
import { numberBoxRefusal } from './modules/shared/numberBoxes.js';
import { registerTxnRoutes } from './routes/txn.js';
import { registerIdempotency } from './modules/shared/idempotency.js';
import { logAudit, listAudit } from './modules/ops/audit.js';
import { registerBackupDownloadRoute } from './routes/backupDownload.js';
import { healthPayload, readiness, type PdfRendererProbe } from './modules/ops/health.js';
import type { PdfRenderer } from './modules/reports/render.js';
import { correlationId, requestCompletedFields } from './modules/ops/requestContext.js';
import { collectDatabaseMetrics, MetricsRegistry, type RouteClass } from './modules/ops/metrics.js';
import { CompanyBusyError, isTransactionTimeout } from './modules/shared/txBudget.js';
import { loadRoundingFlags } from './modules/shared/roundingPolicyLoader.js';
import { operationalInvariants } from './modules/ops/invariants.js';
import {
  REPORT_FILTER_BINDINGS,
  REPORT_FILTER_KEYS,
  supportedFilters,
} from './modules/reports/reportFilters.js';
import { reportFormForSlug } from './modules/reports/reportAuthorization.js';
import { finePrintRefusalText } from './modules/reports/ledgerFinePrints.js';
import { tagOpeningRefusalText } from './modules/stock/tagOpeningPrint.js';
import { loginAccountKey, loginRateLimitKey } from './modules/auth/loginRateLimitKey.js';
import { LoginNameBrake, type LoginNameBrakeOptions } from './modules/auth/loginNameBrake.js';
import { callerAddress } from './modules/auth/callerAddress.js';
import type { ShopConfig } from './modules/platform/shopConfig.js';
import { ShopNotOpenError, shopStateRefusal } from './modules/platform/shopState.js';
import { TOO_MANY, tooMany } from './modules/platform/tooMany.js';
import { isKnownBrowser, signInByName } from './modules/platform/signIn.js';
import { runWithCompanyWriteScope } from './modules/shared/companyWriteScope.js';
import { NO_VOUCHER_DATE, validationWords, voucherDateEmptied } from './validationWords.js';

export interface BuildOpts {
  prisma: any;
  /** The running desktop edition (N171). Absent = no edition gate (tests run every edition's routes). */
  edition?: EditionPolicy | null;
  secret: string;
  logger?: boolean;
  secureCookies?: boolean;
  rendererProbe?: PdfRendererProbe;
  /** Renderer for server-built PDFs; defaults to Playwright Chromium. Tests inject a capturing one. */
  pdfRenderer?: PdfRenderer;
  /** Tenant bound to this deployment when no trusted gateway selects one. */
  defaultTenantId?: string;
  /** `saas`: many shops, found by the username alone. Absent = `single`: this deployment's one shop. */
  mode?: 'single' | 'saas';
  /** Who may make a new shop on the page; closed when absent. */
  signUp?: SignUpMode;
  signUpLimits?: SignUpLimits;
  /** Only the forms of the Lite menus answer. Absent = where many shops share the service. */
  menusOnly?: boolean;
  /** Enable only when x-tenant-id is supplied by a trusted gateway (enabled by default in tests). */
  allowTenantHeader?: boolean;
  /** Proxy addresses allowed to supply the real client IP. Defaults to the local Next server. */
  trustProxy?: string | string[];
  /** The sign-in brake per account (loginNameBrake.ts); its defaults when left out. */
  loginNameBrake?: LoginNameBrakeOptions;
}

interface Session extends SessionClaims {
  rights: UserRights;
  principal: Principal;
  ledgerContext: UnknownSessionLedgerContext;
}

interface RequestState extends FastifyRequest {
  shop?: ShopConfig;
  session?: Session;
  principal?: Principal;
  businessScope?: BusinessScope;
  routeAuthorized?: boolean;
  requestStartedAt?: bigint;
}

const ACCESS_COOKIE_SECONDS = 15 * 60;
const REFRESH_COOKIE_SECONDS = 7 * 24 * 60 * 60;
const BROWSER_COOKIE_SECONDS = 400 * 24 * 60 * 60;

export async function buildApp(opts: BuildOpts): Promise<FastifyInstance> {
  const { prisma, secret } = opts;
  const startedAt = Date.now();
  const saas = opts.mode === 'saas';
  const menusOnly = opts.menusOnly ?? saas;
  const metrics = new MetricsRegistry();
  const loginNameBrake = new LoginNameBrake(opts.loginNameBrake);
  const app = Fastify({
    logger: opts.logger ?? false,
    trustProxy: opts.trustProxy ?? '127.0.0.1',
    disableRequestLogging: true,
    genReqId: (rawRequest) => correlationId(rawRequest.headers['x-request-id']),
  });
  const unmappedMasters = Object.keys(MASTERS).filter((name) => !MASTER_FORM_BY_NAME[name]);
  const orphanedMasterPolicies = Object.keys(MASTER_FORM_BY_NAME).filter((name) => !MASTERS[name]);
  if (unmappedMasters.length || orphanedMasterPolicies.length) {
    throw new Error(
      `master-route-policy-mismatch: unmapped=${unmappedMasters.join(',') || 'none'}; ` +
        `orphaned=${orphanedMasterPolicies.join(',') || 'none'}`,
    );
  }
  app.decorate('editionPolicy', opts.edition ?? null);
  const cookieBase = {
    httpOnly: true as const,
    sameSite: 'strict' as const,
    path: '/',
    secure: opts.secureCookies ?? false,
  };
  const accessCookie = { ...cookieBase, maxAge: ACCESS_COOKIE_SECONDS };
  const refreshCookie = { ...cookieBase, maxAge: REFRESH_COOKIE_SECONDS };
  /** Which browser this is, for its own count of wrong passwords (platform/signIn.ts). */
  const browserCookie = { ...cookieBase, maxAge: BROWSER_COOKIE_SECONDS };
  await app.register(cookie);
  await app.register(rateLimit, { global: false, hook: 'preHandler' });
  // Many shops on one server: an address tries so many sign-ins a minute, over all names. It slows, it never locks.
  const signInsOfAddress = app.createRateLimit({
    max: 60,
    timeWindow: '1 minute',
    keyGenerator: (req: FastifyRequest) => `sign-in|${callerAddress(req)}`,
  });
  app.decorate('manyShops', saas);

  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    (req as RequestState).requestStartedAt = process.hrtime.bigint();
    reply.header('X-Request-Id', req.id);
  });

  // Every declared route must have a registry policy. A newly added route cannot start unless it is
  // deliberately classified public/system/form with an action.
  app.addHook('onRoute', (routeOptions) => {
    const methods = Array.isArray(routeOptions.method)
      ? routeOptions.method
      : [routeOptions.method];
    const policies = methods.map((method) => routePolicyFor(String(method), routeOptions.url));
    const policy = policies[0];
    if (
      !policy ||
      policies.some((candidate) => JSON.stringify(candidate) !== JSON.stringify(policy))
    ) {
      throw new Error(
        `unmapped-or-ambiguous-route-policy: ${methods.join(',')} ${routeOptions.url}`,
      );
    }
    if (opts.edition && policy.kind === 'form' && policy.form) assertFormClassified(policy.form);
    routeOptions.config = {
      ...(routeOptions.config ?? {}),
      authorizationPolicy: policy,
    } as any;
    // The handler runs inside the session's data-type context, so the shared book resolvers and posting refuse a
    // book of the other type whichever route chose it (modules/auth/bookDataType.ts). The session is read when the
    // handler runs, after the preHandler hook has authenticated the request.
    const original = routeOptions.handler as (this: unknown, ...args: unknown[]) => unknown;
    routeOptions.handler = function (this: unknown, req: FastifyRequest, reply: FastifyReply) {
      const session = (req as RequestState).session as any;
      // ...and in the session company's write scope: its write transactions yield to a reset of that company
      // (modules/shared/companyWriteScope.ts).
      return runWithCompanyWriteScope(session, () =>
        runWithSessionDataType(session, () => original.call(this, req, reply), requestedBooks(req)),
      );
    } as any;
  });

  // A refusal of a page the browser opened (a print in a new tab) is a plain HTML page with the same status and the
  // screens' sentence, not its JSON (refusalPage.ts, Z10b). One place for every route and every refusal, the error
  // handler's included; a fetch of the app keeps its JSON. Before the next hook, which gives the page its CSP.
  app.addHook('onSend', async (req: FastifyRequest, reply: FastifyReply, payload: unknown) => {
    const page = refusalPageFor(req, reply.statusCode, reply.getHeader('content-type'), payload);
    if (page === null) return payload;
    reply.header('content-type', 'text/html; charset=utf-8');
    reply.removeHeader('content-length');
    reply.header('Cache-Control', 'no-store');
    return page;
  });

  app.addHook('onSend', async (_req: FastifyRequest, reply: FastifyReply, payload: unknown) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    const document = isHtmlDocument(reply.getHeader('content-type'));
    reply.header('X-Frame-Options', document ? 'SAMEORIGIN' : 'DENY');
    if (document && !reply.hasHeader('content-security-policy'))
      reply.header('Content-Security-Policy', DOCUMENT_CSP);
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-XSS-Protection', '0');
    return payload;
  });

  // A transaction that ran past its budget, or could not start in time, has already rolled back completely.
  // Say so with a retryable 503 instead of an opaque 500 (N53). Nothing retries automatically: a manual retry
  // becomes safe once N52 adds idempotency keys. Every other error goes on to Fastify's default handler.
  app.setErrorHandler((error, req, reply) => {
    // A write to a company while it is being reset: rolled back before writing, retry once the reset ends.
    if (error instanceof CompanyBusyError)
      return reply
        .code(503)
        .header('Retry-After', '2')
        .send({ error: 'company-busy', retryable: true, message: error.message });
    if (isTransactionTimeout(error)) {
      req.log.warn({ err: error }, 'transaction budget exceeded; rolled back');
      return reply
        .code(503)
        .header('Retry-After', '1')
        .send({ error: 'transaction-timeout', retryable: true });
    }
    if (error instanceof BookDataTypeMismatchError)
      return reply.code(403).send(BOOK_DATA_TYPE_MISMATCH_BODY);
    if (error instanceof RpAllRequestError) {
      return reply
        .code(error.statusCode)
        .send({ error: error.code, message: error.message, ...error.details });
    }
    const status = Number((error as { statusCode?: unknown }).statusCode ?? 500);
    const words = validationWords(error);
    if (words)
      return reply.code(status).send({ statusCode: status, error: 'Bad Request', message: words });
    if (status < 500) return reply.send(error);
    // A fault of the server: its own words (SQL, a stack) belong in the log, not on a cashier's screen.
    req.log.error({ err: error }, 'request failed');
    return reply.code(status).send({
      statusCode: status,
      error: 'Internal Server Error',
      message: 'The server could not finish this. Try again; report it if it happens again.',
    });
  });

  // The audit row is written before the reply leaves, not after it: onResponse runs once the client already has the
  // reply, so a caller that reads the trail right after its response (a test, a follow-up request) could miss the row.
  app.addHook('onSend', async (req: FastifyRequest, reply: FastifyReply, payload: unknown) => {
    const state = req as RequestState;
    const method = req.method;
    const route = req.routeOptions.url || (req.url || '').split('?')[0] || 'unknown';
    const mutation = ['POST', 'DELETE', 'PUT', 'PATCH'].includes(method);
    const s = state.session;
    if (mutation && s && !route.startsWith('/audit')) {
      // Outside the request's idempotent command: the audit row must not claim (or complete) its receipt.
      // Outside the company's write lock too: a restore or a reset that is still running holds it, and its own request
      // (answered "running") would lose its row. The trail is no part of the company's data.
      const result = await outsideCommand(() =>
        runWithCompanyWriteScope(undefined, () =>
          logAudit(prisma, s.tenantId, {
            loginName: s.sub,
            coCode: s.coCode,
            action: method,
            path: route,
            status: reply.statusCode,
          }),
        ),
      );
      if (!result.logged) {
        metrics.recordAuditWriteFailure();
        req.log.error(
          {
            event: result.error,
            correlationId: req.id,
            tenantId: s.tenantId,
            action: method,
            path: route,
          },
          'audit persistence failed',
        );
      }
    }
    return payload;
  });

  registerCarriedYearNotice(app, prisma);

  app.addHook('onResponse', async (req: FastifyRequest, reply: FastifyReply) => {
    const state = req as RequestState;
    const method = req.method;
    const route = req.routeOptions.url || (req.url || '').split('?')[0] || 'unknown';
    const policy = (req.routeOptions.config as any)?.authorizationPolicy as RoutePolicy | undefined;
    const routeClass = (policy?.kind ?? 'unknown') as RouteClass;
    const mutation = ['POST', 'DELETE', 'PUT', 'PATCH'].includes(method);

    metrics.recordRequest(routeClass, reply.statusCode);
    const voucherWrite =
      mutation &&
      policy?.kind === 'form' &&
      policy.form !== '@master' &&
      !String(policy.form ?? '').startsWith('Utilities/') &&
      !String(policy.form ?? '').startsWith('Masters/') &&
      !String(policy.form ?? '').startsWith('Reports/');
    if (voucherWrite) {
      metrics.recordVoucherWrite(
        reply.statusCode < 400 ? 'success' : reply.statusCode < 500 ? 'rejected' : 'server_error',
      );
    }

    const s = state.session;

    const elapsed = state.requestStartedAt
      ? Number(process.hrtime.bigint() - state.requestStartedAt) / 1_000_000
      : 0;
    req.log.info(
      requestCompletedFields({
        correlationId: req.id,
        method,
        route,
        status: reply.statusCode,
        durationMs: elapsed,
        tenantId: s?.tenantId,
        companyCode: s?.coCode,
        locationCode: s?.lcCode,
        user: s?.sub,
      }),
      'request completed',
    );
  });

  /** The edition belongs to the shop where there are many, and to the deployment where there is one. */
  const editionOf = (req: FastifyRequest): EditionPolicy | null | undefined =>
    (req as RequestState).shop?.edition ?? opts.edition;

  const tenantOf = (req: FastifyRequest): string => {
    const rawHeader = req.headers['x-tenant-id'];
    const headerTenant = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (opts.allowTenantHeader !== false && headerTenant?.trim()) return headerTenant.trim();
    return opts.defaultTenantId?.trim() || 'default';
  };

  const contextDescriptor = (session: {
    sessionId: string;
    contextEpoch: string;
    coCode: string;
    lcCode: string;
    coYear?: string;
  }) => ({
    sessionId: session.sessionId,
    contextEpoch: session.contextEpoch,
    coCode: session.coCode,
    lcCode: session.lcCode,
    coYear: session.coYear ?? null,
  });
  const issueContextTokens: RefreshContextDependencies['issueTokens'] = async ({
    session,
    principal,
    refreshJti,
  }) => {
    const accessToken = await issueAccess(
      {
        dataType: session.dataType,
        sub: session.loginName,
        tenantId: session.tenantId,
        sid: session.sessionId,
        loginCoCode: session.loginCoCode,
        coCode: session.coCode,
        lcCode: session.lcCode,
        coYear: session.coYear,
        contextEpoch: session.contextEpoch,
        rights: principal.rights,
        passwordResetRequired: principal.passwordResetRequired,
      },
      secret,
    );
    const refreshToken = await issueRefresh(
      {
        sub: session.loginName,
        tenantId: session.tenantId,
        sid: session.sessionId,
        jti: refreshJti,
      },
      secret,
    );
    return { accessToken, refreshToken };
  };

  const sess = (req: FastifyRequest): Session => (req as RequestState).session as Session;
  const principalOf = (req: FastifyRequest): Principal =>
    (req as RequestState).principal as Principal;
  const scopeOfRequest = (req: FastifyRequest): BusinessScope =>
    (req as RequestState).businessScope ?? {
      tenantId: sess(req).tenantId,
      coCode: sess(req).coCode,
      lcCode: sess(req).lcCode,
      coYear: sess(req).coYear,
    };

  async function requireAuth(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const route = req.routeOptions.url ?? '';
    if (route === '/me' || route.startsWith('/auth/') || route.startsWith('/context/')) {
      reply.header('Cache-Control', 'no-store');
    }
    const state = req as RequestState;
    if (state.session) return;
    const token = (req as any).cookies?.access as string | undefined;
    if (!token) {
      await reply.code(401).send({ error: 'unauthenticated' });
      return;
    }
    try {
      const claims = await verifyAccessToken(token, secret);
      const stored = await validateAccessSessionContext(prisma, claims, saas);
      state.shop = stored.shop;
      const pageSession = req.headers['x-session-context-id'];
      const pageEpoch = req.headers['x-session-context-epoch'];
      if (
        (pageSession !== undefined || pageEpoch !== undefined) &&
        (pageSession !== stored.sessionId || pageEpoch !== stored.contextEpoch)
      ) {
        await reply.code(409).send({ error: 'context-stale' });
        return;
      }
      const principal = await loadPrincipal(prisma, {
        tenantId: claims.tenantId,
        loginName: claims.sub,
        coCode: stored.coCode,
        loginCoCode: stored.loginCoCode,
      });
      const dataTypes = await sessionDataType(prisma, claims);
      if (route.startsWith('/reports/'))
        req.query = sessionReportQuery(
          (req.query ?? {}) as Record<string, unknown>,
          dataTypes.dataType,
        );
      state.principal = principal;
      state.session = {
        ...claims,
        ...dataTypes,
        contextEpoch: stored.contextEpoch,
        ledgerContext: stored.ledgerContext,
        coCode: stored.coCode,
        lcCode: stored.lcCode,
        coYear: stored.coYear,
        loginCoCode: stored.loginCoCode,
        rights: principal.rights,
        passwordResetRequired: principal.passwordResetRequired,
        principal,
      };
    } catch (error) {
      const code =
        error instanceof SessionRejectedError || error instanceof PrincipalUnavailableError
          ? 'session-invalid'
          : 'invalid-token';
      await reply.code(401).send({ error: code });
    }
  }

  // Central authorization executes before report-filter validation and every route-local preHandler. Existing
  // `requireAuth` declarations remain as defense in depth and become no-ops once this hook loaded the session.
  /**
   * Refuse a shared report filter unless the authorized report actually applies it.
   *
   * Only bound reports call `applyFilters`. Live verification showed `GET /reports/day-book?city=Surat`
   * returning 200 with an UNFILTERED result set — the exact failure this refusal prevents. This function is
   * called only after authentication and per-form authorization, so an invalid filter cannot reveal report
   * capabilities or replace the required 401/403 response for an unauthenticated or unauthorized caller.
   */
  const enforceReportFilters = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const url = req.routeOptions.url ?? '';
    if (!url.startsWith('/reports/') || req.routeOptions.config?.ownsReportFilters) return;
    // The Account Ledger (RP_LEDR) owns a typed query parser (accountLedgerReport.ts) in which acCode, city,
    // area and state are first-class selectors, not the shared RP_ALL dimensions this guard polices. Its own
    // parser validates and fails closed, so exempt its routes rather than refusing their selectors here.
    if (url.startsWith('/reports/account-ledger')) return;
    // The HuId Report (WP-18, RP_HUID) likewise owns a typed parser (modules/reports/huidTagReport.ts) in
    // which the account code is a first-class selector (RP_HUID.cs:1788 `AND C.AC_CODE =  '`), so this
    // shared-panel guard must not refuse it.
    if (url.startsWith('/reports/huid')) return;
    // The Sales Report (RP_ALL) likewise owns its parser (modules/reports/rpAll/filters.ts): party, city, area,
    // employ, product and group are its own selectors (RP_ALL.cs:7629-7631 `{SL_DATA.AC_CODE}`), and the engine
    // refuses one its template lacks with `filter-not-in-template` (rpAll/index.ts), so this guard must not.
    if (url.startsWith('/reports/sales-report')) return;
    // Purchase Rpt shares the RP_ALL parser and its refusals (modules/reports/purchaseReport.ts).
    if (url.startsWith('/reports/purchase-report')) return;
    // Tag Stock (RP_TAG) likewise owns a typed parser (tagStock.ts parseTagStockQuery) with its own location and
    // item selectors (lcCode, itType, tblCode); it validates, refuses unknown keys and fails closed itself.
    if (url.startsWith('/reports/tag-stock')) return;
    // The Stock Report (RP_STOCK) owns a typed parser (modules/reports/stockReport/parse.ts): group, product, item,
    // design, safe, counter, tag and account are its own selectors (RP_STOCK.cs:4287-4327), and it refuses any
    // other key itself (400 unknown-filter), so this guard, which only knows the shared RP_ALL panel, must not.
    if (url.startsWith('/reports/stock-report')) return;
    // WP-14: the Order Report (RP_ALL) shares that parser; its handlers append party, city, area and name
    // (RP_ALL.cs:8391-8403, :12620-12631).
    if (url.startsWith('/reports/order-report')) return;
    const q = (req.query ?? {}) as Record<string, string | undefined>;
    const asked = REPORT_FILTER_KEYS.filter((k) => String(q[k] ?? '').trim());
    if (!asked.length) return;
    // The slug is the first path segment after /reports/, which is how every report route is shaped.
    const dynamicReport = (req.params as any)?.report;
    const slug = String(dynamicReport ?? url.split('/')[2] ?? '').replace(
      /\.(csv|xlsx|pdf|print)$/,
      '',
    );
    // Unknown dynamic slugs have already failed central @report resolution. Keep this defensive return so
    // this validation helper can never classify an unresolved slug as a filter-capability error.
    if (dynamicReport != null && !reportFormForSlug(slug)) return;
    const binding = REPORT_FILTER_BINDINGS[slug];
    const allowed = new Set(binding ? supportedFilters(binding) : []);
    const bad = asked.filter((k) => !allowed.has(k));
    if (bad.length) {
      await reply.code(400).send({
        error: 'ReportFilterError',
        message: `this report cannot filter by: ${bad.join(', ')}`,
      });
    }
  };

  /** G22: the per-voucher USER_UPDATE / USER_DELETE override of a refused update or delete (saveGuards.ts). */
  const voucherOverrideAllows = async (
    req: FastifyRequest,
    policy: RoutePolicy,
    form: string,
    principal: Principal,
  ): Promise<boolean> => {
    const action = policy.action;
    if (action !== 'update' && action !== 'delete') return false;
    const params = (req.params as Record<string, unknown> | undefined) ?? {};
    const vchNo = params.vchNo;
    const scope = (req as RequestState).businessScope;
    if (vchNo == null || !scope?.coBook || !scope.coYear) return false;
    // The flag is read from the scope's book. A handler that takes its book from the path (for example
    // PUT /utilities/user-requests/:coBook/:vchNo) must name that same book, or the flag of one voucher would
    // authorise a write to another. Fail closed on any difference.
    for (const key of ['coBook', 'CO_BOOK', 'book'])
      if (key in params && String(params[key] ?? '').trim() !== scope.coBook) return false;
    try {
      await authorizeForm(prisma, {
        tenantId: scope.tenantId,
        coCode: scope.coCode,
        lcCode: scope.lcCode,
        principal,
        form,
        action: 'read',
        adminOnly: policy.adminOnly,
      });
    } catch (error) {
      if (error instanceof FormForbiddenError) return false;
      throw error;
    }
    return voucherRightFlag(
      prisma,
      {
        tenantId: scope.tenantId,
        coCode: scope.coCode,
        lcCode: scope.lcCode,
        coYear: scope.coYear,
        coBook: scope.coBook,
      },
      vchNo,
      action,
    );
  };

  /** One of the forms must grant the policy's action (cashBankRights.ts gives a route more than one). */
  const authorizeAnyForm = async (
    req: FastifyRequest,
    policy: RoutePolicy,
    forms: readonly string[],
    principal: Principal,
  ): Promise<void> => {
    const s = (req as RequestState).session!;
    let refusal: unknown;
    for (const form of forms)
      try {
        await authorizeForm(prisma, {
          tenantId: s.tenantId,
          coCode: s.coCode,
          lcCode: s.lcCode,
          principal,
          form,
          action: policy.action!,
          adminOnly: policy.adminOnly,
        });
        return;
      } catch (error) {
        // G22 / X02: TR_SALE.cs:15070 (save) and :16310 (delete), the same in every voucher form: a user without
        // the form's Edit / Delete right may still save or delete a voucher whose own USER_UPDATE / USER_DELETE
        // is 'Y'. The form itself must still be open to the user (View).
        if (!(error instanceof FormForbiddenError)) throw error;
        if (await voucherOverrideAllows(req, policy, form, principal)) return;
        refusal ??= error;
      }
    throw refusal;
  };

  app.addHook('preHandler', async (req: FastifyRequest, reply: FastifyReply) => {
    const policy = (req.routeOptions.config as any)?.authorizationPolicy as RoutePolicy | undefined;
    if (!policy) {
      // An UNMATCHED path has no route options at all, and that is a client error, not a server fault.
      // Previously every unknown URL returned 500 `route-policy-missing`, which would make ordinary 404 noise
      // indistinguishable from real server faults in production alerting.
      if (!req.routeOptions.url) {
        return reply.code(404).send({ error: 'not-found' });
      }
      // A route that IS registered but carries no policy remains a hard 500. That fail-closed behaviour is
      // what forces every new route into routePolicy.ts, so it must not be softened.
      return reply.code(500).send({ error: 'route-policy-missing' });
    }
    if (policy.kind === 'public') return;
    await requireAuth(req, reply);
    if (reply.sent) return;

    const state = req as RequestState;
    const s = state.session!;
    const principal = state.principal!;
    const routeUrl = req.routeOptions.url;
    if (
      principal.passwordResetRequired &&
      routeUrl !== '/auth/password/change' &&
      routeUrl !== '/me'
    ) {
      return reply.code(403).send({ error: 'password-reset-required' });
    }
    const routeKey = `${req.method} ${req.routeOptions.url}`;
    const closed = shopStateRefusal(state.shop?.status, routeKey, principal.isAdmin);
    if (closed) return reply.code(403).send(closed);
    // N171: a route of a higher desktop edition is refused before any rights or scope check.
    const edition = editionOf(req);
    if (edition && policy.kind === 'form' && !EDITION_EXEMPT_ROUTES.has(routeKey)) {
      const form = resolvePolicyForm(policy, req.params as Record<string, unknown>);
      const refusal = form
        ? (editionRefusal(form, edition) ??
          (menusOnly ? outsideMenusRefusal(form, routeKey, edition) : null) ??
          ledgerAgeingRefusal(req.routeOptions.url, req.query, edition))
        : null;
      if (refusal) return reply.code(403).send(refusal);
    }

    try {
      if (policy.businessScope) {
        state.businessScope = await enforceRequestScope(prisma, req, {
          tenantId: s.tenantId,
          coCode: s.coCode,
          lcCode: s.lcCode,
          coYear: s.coYear,
        });
      }
      if (policy.kind === 'form') {
        const form = resolvePolicyForm(policy, req.params as Record<string, unknown>);
        if (!form) {
          return reply
            .code(403)
            .send({ error: 'forbidden', form: 'unresolved', action: policy.action });
        }
        const { params, query, body } = req;
        const required = principal.isAdmin
          ? [[form]]
          : isImageRoute(req.routeOptions.url)
            ? // The part of the request the handler reads the record from.
              [
                imageForms(
                  ((req.method === 'POST' ? body : query) as any)?.entityType,
                  policy.action!,
                ),
              ]
            : await formsRequired(prisma, s, { routeUrl, params, query, body }, form);
        for (const anyOf of required) await authorizeAnyForm(req, policy, anyOf, principal);
      }
      if (policy.kind === 'form' || policy.businessScope)
        await assertBooksMatchSessionType(prisma, s as any, booksOfRequest(req));
      state.routeAuthorized = true;
      await enforceReportFilters(req, reply);
    } catch (error) {
      if (error instanceof BookDataTypeMismatchError)
        return reply.code(403).send(BOOK_DATA_TYPE_MISMATCH_BODY);
      if (error instanceof ScopeError) {
        return reply.code(error.statusCode).send({ error: error.code });
      }
      if (error instanceof FormForbiddenError) {
        const message =
          utilityRefusalText(req.routeOptions.url ?? '', error.action) ??
          finePrintRefusalText(req.routeOptions.url ?? '', error.action) ??
          tagOpeningRefusalText(req.routeOptions.url ?? '', error.action) ??
          // What every desktop form says, e.g. TR_PURC.cs:12441 (save), :13431 (delete), :13956 (print).
          (error.action === 'print' ? 'You Have No Print Rights.....' : 'You Have No Rights.....');
        return reply.code(403).send({
          error: 'forbidden',
          form: error.form,
          action: error.action,
          message,
        });
      }
      throw error;
    }
  });

  // After the rights: an emptied voucher date, and a number box of any voucher that holds a word (numberBoxes.ts). A PDF
  // request saves nothing and its route names the box itself.
  app.addHook('preHandler', async (req: FastifyRequest, reply: FastifyReply) => {
    if (reply.sent || (req.method !== 'POST' && req.method !== 'PUT')) return;
    if (req.routeOptions.url?.endsWith('/pdf')) return;
    if (voucherDateEmptied(req.body))
      return reply.code(400).send({ error: 'no-voucher-date', message: NO_VOUCHER_DATE });
    const message = numberBoxRefusal(req.body);
    if (message) return reply.code(400).send({ error: 'not-a-number', message });
  });

  app.get('/health', async () => healthPayload(Date.now(), startedAt));
  // Public, so it says only yes or no; the parts are in the log and in the administrators' /ops/invariants.
  app.get('/ready', async (req: FastifyRequest, reply: FastifyReply) => {
    const result = await readiness(prisma, 'readiness', opts.rendererProbe);
    if (!result.ready) req.log.error({ readiness: result }, 'not ready');
    return reply.code(result.ready ? 200 : 503).send({ ready: result.ready });
  });
  app.get('/ops/metrics', { preHandler: requireAuth }, async (_req, reply) => {
    await collectDatabaseMetrics(prisma, metrics);
    return reply
      .header('content-type', 'text/plain; version=0.0.4; charset=utf-8')
      .send(metrics.prometheus());
  });
  app.get('/ops/invariants', { preHandler: requireAuth }, async (_req, reply) => {
    try {
      const result = await operationalInvariants(prisma);
      const parts = await readiness(prisma, 'readiness', opts.rendererProbe);
      return reply.code(result.healthy ? 200 : 503).send({ ...result, readiness: parts });
    } catch {
      return reply.code(503).send({ healthy: false, error: 'invariant-check-failed' });
    }
  });

  app.post(
    '/auth/login',
    {
      // A shared Redis store is deferred to the operations phase (WP-52).
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
          keyGenerator: (req: FastifyRequest) =>
            loginRateLimitKey(req, { saas, tenantId: tenantOf(req) }),
        },
      },
    },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const b = (req.body ?? {}) as Record<string, string | undefined>;
      reply.header('Cache-Control', 'no-store');
      const { coCode, loginName, password } = b;
      if (!loginName || !password || (!saas && !coCode)) {
        return reply.code(400).send({ error: 'missing-fields' });
      }
      if (saas && (await tooMany(signInsOfAddress, req)))
        return reply.code(429).send({ error: 'too-many', message: TOO_MANY });
      const account = loginAccountKey(req, { saas, tenantId: tenantOf(req) });
      // One shop: an address the account signed in from passes. Many shops: a browser known for the name passes, and
      // its own count applies (platform/signIn.ts); an address changes too often on a mobile network.
      const brake = loginNameBrake.check(account, saas ? undefined : callerAddress(req));
      const browserNumber = (req as any).cookies?.browser as string | undefined;
      if (!brake.allowed && !(saas && (await isKnownBrowser(prisma, loginName, browserNumber)))) {
        const minutes = Math.ceil(brake.retryAfterSeconds / 60);
        return reply
          .code(429)
          .header('Retry-After', String(brake.retryAfterSeconds))
          .send({
            statusCode: 429,
            error: 'Too Many Requests',
            message: `Rate limit exceeded, retry in ${minutes} minute${minutes === 1 ? '' : 's'}`,
          });
      }
      try {
        const created = saas
          ? await signInByName(
              prisma,
              { loginName, password, browser: (req as any).cookies?.browser },
              { issueTokens: issueContextTokens },
            )
          : await loginSessionContext(
              prisma,
              {
                tenantId: tenantOf(req),
                coCode: coCode!,
                loginName,
                password,
                lcCode: b.lcCode,
                coYear: b.coYear,
              },
              { issueTokens: issueContextTokens },
            );
        if (!saas) loginNameBrake.succeeded(account, callerAddress(req));
        reply
          .setCookie('access', created.accessToken, accessCookie)
          .setCookie('refresh', created.refreshToken, refreshCookie);
        const { browser } = created as { browser?: string };
        if (browser) reply.setCookie('browser', browser, browserCookie);
        return {
          dataType: created.session.dataType,
          allowedDataTypes: created.session.allowedDataTypes,
          features: created.session.features,
          user: created.session.loginName,
          rights: created.principal.rights,
          forcedReset: created.principal.passwordResetRequired,
          scope: {
            coCode: created.session.coCode,
            lcCode: created.session.lcCode,
            coYear: created.session.coYear ?? null,
          },
          context: contextDescriptor(created.session),
          ledgerContext: created.session.ledgerContext,
        };
      } catch (error) {
        // The client response stays deliberately generic so it cannot be used to enumerate users or
        // probe configuration. The server log DOES distinguish the two causes, because a missing
        // company/location/year configuration is an operator problem, not a wrong password, and
        // reporting both identically sends operators hunting credentials for hours.
        if (error instanceof ScopeError) {
          req.log?.warn(
            { reason: 'scope-unresolved' },
            'login rejected: company/location/year configuration could not be resolved',
          );
          return reply.code(401).send({ error: 'invalid-credentials' });
        }
        if (error instanceof AuthError) {
          loginNameBrake.failed(account);
          return reply.code(401).send({ error: 'invalid-credentials' });
        }
        if (error instanceof LastDayLockConfigurationError)
          return reply.code(409).send({ error: 'last-day-lock-invalid' });
        if (error instanceof ShopNotOpenError) return reply.code(403).send(error.refusal);
        throw error;
      }
    },
  );

  app.post('/auth/refresh', async (req: FastifyRequest, reply: FastifyReply) => {
    reply.header('Cache-Control', 'no-store');
    const token = (req as any).cookies?.refresh as string | undefined;
    if (!token) return reply.code(401).send({ error: 'invalid-refresh' });
    try {
      const claims = await verifyRefreshToken(token, secret);
      const refreshed = await refreshSessionContext(
        prisma,
        claims,
        { issueTokens: issueContextTokens },
        req.headers['x-refresh-attempt'],
      );
      reply
        .setCookie('access', refreshed.accessToken, accessCookie)
        .setCookie('refresh', refreshed.refreshToken, refreshCookie);
      return {
        refreshed: true,
        context: contextDescriptor(refreshed.session),
        ledgerContext: refreshed.session.ledgerContext,
      };
    } catch {
      reply.clearCookie('access', cookieBase).clearCookie('refresh', cookieBase);
      return reply.code(401).send({ error: 'invalid-refresh' });
    }
  });

  app.post('/auth/logout', async (req: FastifyRequest, reply: FastifyReply) => {
    const token = (req as any).cookies?.refresh as string | undefined;
    if (token) {
      try {
        const claims = await verifyRefreshToken(token, secret);
        await revokeSession(prisma, claims.tenantId, claims.sid, 'logout');
      } catch {
        // Always clear cookies; an invalid/expired refresh token is already unusable.
      }
    }
    reply.clearCookie('access', cookieBase).clearCookie('refresh', cookieBase);
    return { ok: true };
  });

  app.post(
    '/auth/password/change',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const s = sess(req);
      const b = (req.body ?? {}) as Record<string, string | undefined>;
      try {
        await changeOwnPassword(prisma, {
          tenantId: s.tenantId,
          loginCoCode: s.loginCoCode,
          loginName: s.sub,
          currentPassword: b.currentPassword ?? '',
          newPassword: b.newPassword ?? '',
          confirmPassword: b.confirmPassword ?? '',
          currentSessionId: s.sid,
        });
        return { changed: true };
      } catch (error) {
        if (error instanceof PasswordPolicyError) {
          return reply.code(400).send({ error: 'weak-password', reasons: error.reasons });
        }
        if (error instanceof PasswordChangeError) {
          return reply.code(400).send({ error: error.code });
        }
        throw error;
      }
    },
  );

  registerSignUpRoutes(app, {
    prisma,
    secret,
    mode: saas ? (opts.signUp ?? 'closed') : null,
    limits: opts.signUpLimits ?? SIGN_UP_LIMITS,
  });
  registerDataTypeRoute(app, {
    prisma,
    requireAuth,
    session: sess,
    sign: (s) => issueAccess(s, secret),
    cookie: accessCookie,
  });
  app.get('/me', { preHandler: requireAuth }, async (req: FastifyRequest, reply: FastifyReply) => {
    reply.header('Cache-Control', 'no-store');
    const s = sess(req);
    const principal = principalOf(req);
    const shopStatus = (req as RequestState).shop?.status;
    const allowedForms = await resolveAllowedForms(
      prisma,
      { tenantId: s.tenantId, coCode: s.coCode, lcCode: s.lcCode },
      s.sub,
      principal.isAdmin,
    );
    // The company rounding flags let a screen preview a document's totals with the exact arithmetic the
    // server posts (G102/G84). Null when no company is selected yet or settings are ambiguous.
    const roundingFlags = s.coCode ? await loadRoundingFlags(prisma, s.tenantId, s.coCode) : null;
    const dataTypes = await sessionDataType(prisma, s);
    const cashBankCardUpi = await withTxBudget(prisma, s.tenantId, 'read', (tx) =>
      tenantFeatureEnabledTx(tx, s.tenantId, CASH_BANK_CARD_UPI),
    );
    return {
      ...dataTypes,
      features: { ...dataTypes.features, cashBankCardUpi },
      user: s.sub,
      // Which shop this is, without naming it: a page that goes on after a new sign-in checks that it is the same one.
      tenantKey: createHash('sha256').update(`tenant|${s.tenantId}`).digest('hex').slice(0, 16),
      context: contextDescriptor({
        sessionId: s.sid,
        contextEpoch: s.contextEpoch,
        coCode: s.coCode,
        lcCode: s.lcCode,
        coYear: s.coYear,
      }),
      ledgerContext: s.ledgerContext,
      coCode: s.coCode,
      lcCode: s.lcCode,
      coYear: s.coYear ?? null,
      year: await openYearDates(prisma, s),
      roundingFlags,
      rights: principal.rights,
      role: principal.role,
      isAdmin: principal.isAdmin,
      passwordResetRequired: principal.passwordResetRequired,
      allowedForms,
      formActions: principal.isAdmin
        ? null
        : await resolveFormActions(
            prisma,
            { tenantId: s.tenantId, coCode: s.coCode, lcCode: s.lcCode },
            s.sub,
          ),
      edition: editionDescriptor(editionOf(req)),
      ...(isLimitedShopState(shopStatus) ? { shopState: shopStatus } : {}),
    };
  });

  app.get('/audit', { preHandler: requireAuth }, async (req: FastifyRequest) =>
    listAudit(prisma, sess(req).tenantId),
  );

  registerBackupDownloadRoute(app, { prisma, sess, requireAuth, filenameClock: () => new Date() });

  app.get('/context/companies', { preHandler: requireAuth }, async (req: FastifyRequest) => {
    const s = sess(req);
    const principal = principalOf(req);
    return listScopeCompanies(prisma, {
      tenantId: s.tenantId,
      loginName: s.sub,
      isAdmin: principal.isAdmin,
    });
  });

  // MS_OPNCOMP.cs:487-493, :4391-4454: the Location and Year boxes list the company just chosen, so the select page
  // may ask for another company's choices; only companies this login may open are answered.
  const choiceCompany = async (req: FastifyRequest, reply: FastifyReply) => {
    const s = sess(req);
    const asked = (req.query as Record<string, unknown>)?.coCode;
    if (asked === undefined || asked === '' || asked === s.coCode) return s.coCode;
    const allowed = await listScopeCompanies(prisma, {
      tenantId: s.tenantId,
      loginName: s.sub,
      isAdmin: principalOf(req).isAdmin,
    });
    if (typeof asked === 'string' && allowed.some((row) => row.CO_CODE === asked)) return asked;
    reply.code(404).send({ error: 'company-unavailable' });
    return null;
  };

  app.get(
    '/context/locations',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const coCode = await choiceCompany(req, reply);
      if (coCode === null) return reply;
      return listScopeLocations(prisma, { tenantId: sess(req).tenantId, coCode });
    },
  );

  app.get(
    '/context/years',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const coCode = await choiceCompany(req, reply);
      if (coCode === null) return reply;
      return listScopeYears(prisma, { tenantId: sess(req).tenantId, coCode });
    },
  );

  app.get('/context/books', { preHandler: requireAuth }, async (req: FastifyRequest, reply) => {
    const s = sess(req);
    // WP-28: `?family=purchase` filters by MAIN_BOOK on the server (DC_Main.cs:1503).
    const mainBooks = bookFamilyMainBooks((req.query as Record<string, unknown>)?.family);
    if (mainBooks === null) return reply.code(400).send({ error: 'unknown-book-family' });
    return listScopeBooks(prisma, {
      tenantId: s.tenantId,
      coCode: s.coCode,
      lcCode: s.lcCode,
      mainBooks,
      dataType: s.dataType,
    });
  });

  app.post(
    '/context/select',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      reply.header('Cache-Control', 'no-store');
      const s = sess(req);
      try {
        const selected = await selectSessionContext(
          prisma,
          {
            identity: {
              tenantId: s.tenantId,
              sessionId: s.sid,
              loginName: s.sub,
              loginCoCode: s.loginCoCode,
              coCode: s.coCode,
              lcCode: s.lcCode,
              coYear: s.coYear,
              contextEpoch: s.contextEpoch,
            },
            request: req.body,
          },
          {
            signAccess: (descriptor) =>
              issueAccess({ ...descriptor, dataType: s.dataType }, secret),
          },
        );
        reply.setCookie('access', selected.accessToken, accessCookie);
        return {
          coCode: selected.session.coCode,
          lcCode: selected.session.lcCode,
          coYear: selected.session.coYear,
          scoped: true,
          replayed: selected.replayed,
          // MS_OPNCOMP.cs:1503-1505: whether opening this company just set yesterday's lock (null on a replay).
          lastDayLock: selected.lastDayLock,
          ledgerContext: selected.session.ledgerContext,
          context: contextDescriptor(selected.session),
        };
      } catch (error) {
        if (error instanceof ScopeError)
          return reply.code(error.statusCode).send({ error: error.code });
        if (error instanceof ContextSelectionError) {
          const status =
            error.code === 'invalid-context-selection-request'
              ? 400
              : ['password-reset-required', 'target-password-reset-required'].includes(error.code)
                ? 403
                : ['session-invalid', 'session-revoked', 'session-expired'].includes(error.code)
                  ? 401
                  : error.code === 'context-signing-failed'
                    ? 500
                    : 409;
          return reply.code(status).send({ error: error.code });
        }
        if (error instanceof PrincipalUnavailableError)
          return reply.code(401).send({ error: 'session-invalid' });
        if (error instanceof LastDayLockConfigurationError)
          return reply.code(409).send({ error: 'last-day-lock-invalid' });
        throw error;
      }
    },
  );

  const masterOf = (req: FastifyRequest, reply: FastifyReply) => {
    const name = (req.params as Record<string, string | undefined>).name ?? '';
    const cfg = MASTERS[name];
    if (!cfg) {
      reply.code(404).send({ error: 'unknown-master' });
      return null;
    }
    return cfg;
  };
  const masterScope = (req: FastifyRequest): MasterScope => {
    const scope = scopeOfRequest(req);
    return { tenantId: scope.tenantId, coCode: scope.coCode, lcCode: scope.lcCode };
  };

  app.get(
    '/masters/:name',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const cfg = masterOf(req, reply);
      if (!cfg) return;
      if (cfg.table === 'COL_MAST') {
        const query = req.query as Record<string, unknown>;
        reply.header('Cache-Control', 'no-store');
        try {
          return await listColumnSettings(prisma, masterScope(req), {
            offset: query.offset,
            limit: query.limit,
            family: query.family,
            search: query.search,
          });
        } catch (error) {
          if (error instanceof ColumnSettingsError)
            return reply.code(error.statusCode).send({ error: error.code, message: error.message });
          throw error;
        }
      }
      return listMaster(prisma, masterScope(req), cfg);
    },
  );

  app.get(
    '/masters/:name/meta',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const cfg = masterOf(req, reply);
      if (!cfg) return;
      const ff = resolveFormFields(cfg, GENERATED_FORM_FIELDS[cfg.table]);
      let columnCapabilities:
        { canCreate: boolean; canUpdate: boolean; canDelete: boolean } | undefined;
      if (cfg.table === 'COL_MAST') {
        const scope = masterScope(req);
        reply.header('Cache-Control', 'no-store');
        const allowed = await Promise.all(
          (['create', 'update', 'delete'] as const).map(async (action) => {
            try {
              await authorizeForm(prisma, {
                tenantId: scope.tenantId,
                coCode: scope.coCode,
                lcCode: scope.lcCode!,
                principal: principalOf(req),
                form: 'Masters/Styles / Columns',
                action,
              });
              return true;
            } catch (error) {
              if (error instanceof FormForbiddenError) return false;
              throw error;
            }
          }),
        );
        columnCapabilities = {
          canCreate: allowed[0]!,
          canUpdate: allowed[1]!,
          canDelete: allowed[2]!,
        };
      }
      return {
        table: cfg.table,
        keyColumns: cfg.keyColumns,
        requiredColumns: cfg.requiredColumns,
        formFields: ff ? withGroups(ff) : null,
        ...(columnCapabilities ? { capabilities: columnCapabilities } : {}),
      };
    },
  );

  /** The screen's own words in `detail`; what the database said, if it was the database, stays in the log. */
  const refusedMasterWrite = (req: FastifyRequest, reply: FastifyReply, error: DataError) => {
    if (error.cause) logRefusal(req, error.cause, 'the database refused a master entry');
    return reply
      .code(400)
      .send({ error: 'invalid-data', message: error.detail, detail: error.detail });
  };

  app.post(
    '/masters/:name',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const cfg = masterOf(req, reply);
      if (!cfg) return;
      try {
        await createMaster(
          prisma,
          masterScope(req),
          cfg,
          (req.body ?? {}) as Record<string, unknown>,
          { user: sess(req).sub },
        );
        return reply.code(201).send({ created: true });
      } catch (e) {
        if (e instanceof ColumnSettingsError)
          return reply.code(e.statusCode).send({ error: e.code, message: e.message });
        if (e instanceof DedicatedWriterError)
          return reply.code(400).send({ error: e.code, message: e.message });
        if (e instanceof UnknownColumnsError)
          return reply.code(400).send({ error: 'unknown-columns', columns: e.columns });
        if (e instanceof ValidationError)
          return reply.code(400).send({ error: 'missing-required', missing: e.missing });
        if (e instanceof DuplicateKeyError)
          return reply.code(409).send({ error: 'duplicate-key', message: e.message });
        if (e instanceof ReferencedError)
          return reply.code(409).send({ error: 'referenced', ref: e.ref });
        if (e instanceof DataError) return refusedMasterWrite(req, reply, e);
        throw e;
      }
    },
  );

  app.put(
    '/masters/:name',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const cfg = masterOf(req, reply);
      if (!cfg) return;
      try {
        await updateMaster(
          prisma,
          masterScope(req),
          cfg,
          (req.body ?? {}) as Record<string, unknown>,
        );
        return { updated: true };
      } catch (e) {
        if (e instanceof ColumnSettingsError)
          return reply.code(e.statusCode).send({ error: e.code, message: e.message });
        if (e instanceof DedicatedWriterError)
          return reply.code(400).send({ error: e.code, message: e.message });
        if (e instanceof UnknownColumnsError)
          return reply.code(400).send({ error: 'unknown-columns', columns: e.columns });
        if (e instanceof ValidationError)
          return reply.code(400).send({ error: 'missing-required', missing: e.missing });
        if (e instanceof NotFoundError) return reply.code(404).send({ error: 'not-found' });
        if (e instanceof DuplicateKeyError)
          return reply.code(409).send({ error: 'duplicate-key', message: e.message });
        if (e instanceof DataError) return refusedMasterWrite(req, reply, e);
        throw e;
      }
    },
  );

  app.delete(
    '/masters/:name',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const cfg = masterOf(req, reply);
      if (!cfg) return;
      try {
        await deleteMaster(
          prisma,
          masterScope(req),
          cfg,
          (req.body ?? {}) as Record<string, unknown>,
        );
        return { deleted: true };
      } catch (e) {
        if (e instanceof ColumnSettingsError)
          return reply.code(e.statusCode).send({ error: e.code, message: e.message });
        if (e instanceof DedicatedWriterError)
          return reply.code(400).send({ error: e.code, message: e.message });
        if (e instanceof ReferencedError)
          return reply.code(409).send({ error: 'referenced', ref: e.ref });
        throw e;
      }
    },
  );

  app.post(
    '/masters/:name/import',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const cfg = masterOf(req, reply);
      if (!cfg) return;
      const rows = ((req.body as Record<string, unknown> | undefined)?.rows ?? []) as Record<
        string,
        unknown
      >[];
      if (!Array.isArray(rows)) return reply.code(400).send({ error: 'rows-array-required' });
      return importMaster(prisma, masterScope(req), cfg, rows, {
        user: sess(req).sub,
        onRefused: (row, error) =>
          logRefusal(
            req,
            (error as Error).cause ?? error,
            `the database refused row ${row} of a master import`,
          ),
      });
    },
  );

  // N52: Idempotency-Key replay guard on the voucher creates it lists (wraps them as txn.ts registers them).
  registerIdempotency(app, prisma, {
    session: (req) => (req as RequestState).session,
    authorized: (req) => isRouteAuthorizedMarker((req as RequestState).routeAuthorized),
  });
  registerTxnRoutes(app, {
    prisma,
    pdfRenderer: opts.pdfRenderer,
    requireAuth,
    sess,
    scopeOfRequest,
    metrics,
    routeAuthorized: (req) => isRouteAuthorizedMarker((req as RequestState).routeAuthorized),
  });

  return app;
}
