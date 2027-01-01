import { isEditionCode, isSignUpMode, type EditionPolicy, type SignUpMode } from '@datacare/core';
import { businessTimeZone, businessTimeZoneProblems } from '../shared/businessClock.js';
import { pdfRenderLimitProblems } from '../reports/render.js';

export interface SignUpLimits {
  perAddress: number;
  perDay: number;
}
/** Many shops can share one address (a mobile network, a market's Wi-Fi), so it is not as small as one shop needs. */
export const SIGN_UP_LIMITS: Readonly<SignUpLimits> = Object.freeze({
  perAddress: 10,
  perDay: 200,
});

export interface RuntimeConfig {
  /**
   * `single`: one shop, whose tenant is APP_TENANT_ID, signing in with its company code. `saas`: many shops in one
   * database; the username alone finds the shop (modules/platform).
   */
  mode: 'single' | 'saas';
  /** Who may make a new shop on the page (APP_MODE=saas): nobody, somebody with an invitation, anybody. */
  signUp: SignUpMode;
  /** How many shops may be made in a day without an invitation: from one address, and over all. */
  signUpLimits: SignUpLimits;
  isProduction: boolean;
  /** Whether a request may name its tenant (x-tenant-id) at sign-in: only a development server that asks for it. */
  allowTenantHeader: boolean;
  port: number;
  jwtSecret: string;
  databaseUrl?: string;
  tenantId: string;
  demoTenant: string;
  demoPassword?: string;
  seedDemo: boolean;
  secureCookies: boolean;
  logger: boolean;
  /**
   * The desktop edition this deployment runs (APP_EDITION) and whether Beta is on (N171). The default is Lite (D33):
   * Lite is the edition being completed, so the menus of Basic and above stay behind Beta until their turn.
   */
  edition: EditionPolicy;
  /**
   * The IANA zone of the shop's clock (B37, WP-X3): BUSINESS_TIME_ZONE, else PRINT_TIME_ZONE, else Asia/Kolkata. Every
   * voucher date, VCH_TIME and audit stamp is read in it (modules/shared/businessClock.ts). An unknown zone refuses
   * start-up in every environment, so the server never stamps a shifted clock.
   */
  businessTimeZone: string;
}

const DEFAULT_DEV_SECRET = 'dev-secret-change-me';
const WEAK_SECRET_PATTERNS = [DEFAULT_DEV_SECRET, 'change-me', 'changeme', 'secret', 'password'];

const isEnabled = (value: string | undefined): boolean =>
  ['1', 'true', 'yes', 'on'].includes(
    String(value ?? '')
      .trim()
      .toLowerCase(),
  );

export class RuntimeConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(`unsafe runtime configuration: ${problems.join('; ')}`);
    this.name = 'RuntimeConfigError';
  }
}

/**
 * Resolve process configuration before creating clients or opening a port.
 * Production deliberately fails closed; development retains the historical local defaults.
 */
export function resolveRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const isProduction = env.NODE_ENV === 'production';
  const port = Number(env.PORT ?? (isProduction ? '4000' : '3000'));
  const suppliedSecret = env.JWT_SECRET?.trim();
  const jwtSecret = suppliedSecret || DEFAULT_DEV_SECRET;
  const seedDemo = isEnabled(env.SEED_DEMO);
  const demoPassword = env.DEMO_PASSWORD?.trim();
  const tenantId = env.APP_TENANT_ID?.trim() || env.DEMO_TENANT?.trim() || 'default';
  const problems: string[] = [];
  const mode = env.APP_MODE?.trim() || 'single';
  const signUp = env.SIGNUP_MODE?.trim() || 'closed';
  if (mode !== 'single' && mode !== 'saas') problems.push('APP_MODE must be single or saas');
  if (!isSignUpMode(signUp)) problems.push('SIGNUP_MODE must be closed, invite or open');

  const limit = (name: string, standard: number) => {
    const given = env[name]?.trim();
    if (!given) return standard;
    if (!/^\d{1,6}$/.test(given)) problems.push(`${name} must be a whole number`);
    return Number(given);
  };
  const signUpLimits = {
    perAddress: limit('SIGNUP_MAX_PER_ADDRESS', SIGN_UP_LIMITS.perAddress),
    perDay: limit('SIGNUP_MAX_PER_DAY', SIGN_UP_LIMITS.perDay),
  };

  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(tenantId)) {
    problems.push('APP_TENANT_ID must be 1-24 letters, numbers, underscores or hyphens');
  }

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    problems.push('PORT must be an integer between 1 and 65535');
  }

  if (seedDemo && !demoPassword)
    problems.push('DEMO_PASSWORD is required when SEED_DEMO is enabled');

  const editionCode = env.APP_EDITION?.trim().toUpperCase() || 'L';
  if (!isEditionCode(editionCode)) problems.push('APP_EDITION must be one of L, B, S, U, P, A, E');

  problems.push(...businessTimeZoneProblems(env));
  problems.push(...pdfRenderLimitProblems(env));

  if (isProduction) {
    if (!env.DATABASE_URL?.trim()) problems.push('DATABASE_URL is required');
    if (!suppliedSecret) problems.push('JWT_SECRET is required');
    if (jwtSecret.length < 32) problems.push('JWT_SECRET must contain at least 32 characters');
    const normalized = jwtSecret.toLowerCase();
    if (WEAK_SECRET_PATTERNS.some((value) => normalized === value || normalized.includes(value))) {
      problems.push('JWT_SECRET uses a known weak/default value');
    }
    if (seedDemo) problems.push('SEED_DEMO cannot be enabled in production');
    // N54 step 4 / G33: the simulating message sender is test-only. senderFromEnv already ignores the flag in
    // production; refusing to start makes the misconfiguration visible instead of silently refusing sends.
    if (env.MESSAGING_FAKE_MODE === '1')
      problems.push('MESSAGING_FAKE_MODE cannot be enabled in production');
  }

  if (problems.length) throw new RuntimeConfigError(problems);

  return {
    mode: mode === 'saas' ? 'saas' : 'single',
    signUp: isSignUpMode(signUp) ? signUp : 'closed',
    signUpLimits,
    isProduction,
    allowTenantHeader: mode !== 'saas' && !isProduction && isEnabled(env.ALLOW_TENANT_HEADER),
    port,
    jwtSecret,
    databaseUrl: env.DATABASE_URL?.trim() || undefined,
    tenantId,
    demoTenant: env.DEMO_TENANT?.trim() || tenantId,
    demoPassword,
    seedDemo,
    secureCookies: isProduction,
    logger: isProduction,
    edition: {
      code: isEditionCode(editionCode) ? editionCode : 'L',
      beta: isEnabled(env.APP_EDITION_BETA),
    },
    businessTimeZone: businessTimeZone(env),
  };
}

export { DEFAULT_DEV_SECRET };
