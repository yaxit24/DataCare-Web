import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DEV_SECRET,
  RuntimeConfigError,
  resolveRuntimeConfig,
} from '../src/modules/ops/runtimeConfig.js';

describe('runtime configuration', () => {
  it('keeps explicit development defaults local-only', () => {
    const cfg = resolveRuntimeConfig({ NODE_ENV: 'development' });
    expect(cfg.isProduction).toBe(false);
    expect(cfg.jwtSecret).toBe(DEFAULT_DEV_SECRET);
    expect(cfg.port).toBe(3000);
    expect(cfg.secureCookies).toBe(false);
    expect(cfg.logger).toBe(false);
    expect(cfg.seedDemo).toBe(false);
    expect(cfg.demoPassword).toBeUndefined();
  });

  it('lets a request name its tenant only on a development server that asks for it', () => {
    const allowed = (env: NodeJS.ProcessEnv) => resolveRuntimeConfig(env).allowTenantHeader;
    expect(allowed({ NODE_ENV: 'development' })).toBe(false);
    expect(allowed({ NODE_ENV: 'development', ALLOW_TENANT_HEADER: '1' })).toBe(true);
    expect(
      allowed({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://app_user:strong@db:5432/datacare',
        JWT_SECRET: 'a-random-production-key-with-more-than-32-characters',
        ALLOW_TENANT_HEADER: '1',
      }),
    ).toBe(false);
  });

  it('accepts a complete production configuration', () => {
    const cfg = resolveRuntimeConfig({
      NODE_ENV: 'production',
      PORT: '4000',
      DATABASE_URL: 'postgresql://app_user:strong@db:5432/datacare',
      JWT_SECRET: 'a-random-production-key-with-more-than-32-characters',
      APP_TENANT_ID: 'tenant-1',
      DEMO_TENANT: 'demo-tenant',
      SEED_DEMO: '0',
    });
    expect(cfg.isProduction).toBe(true);
    expect(cfg.port).toBe(4000);
    expect(cfg.secureCookies).toBe(true);
    expect(cfg.logger).toBe(true);
    expect(cfg.seedDemo).toBe(false);
    expect(cfg.tenantId).toBe('tenant-1');
    expect(cfg.demoTenant).toBe('demo-tenant');
  });

  it.each([
    [{ NODE_ENV: 'production' }, 'DATABASE_URL is required'],
    [
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db',
        JWT_SECRET: DEFAULT_DEV_SECRET,
      },
      'known weak/default',
    ],
    [
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db',
        JWT_SECRET: 'short',
      },
      'at least 32',
    ],
    [
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db',
        JWT_SECRET: 'a-random-production-key-with-more-than-32-characters',
        SEED_DEMO: '1',
      },
      'SEED_DEMO',
    ],
    [
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://db',
        JWT_SECRET: 'a-random-production-key-with-more-than-32-characters',
        MESSAGING_FAKE_MODE: '1',
      },
      'MESSAGING_FAKE_MODE',
    ],
  ])('rejects unsafe production input %#', (env, expected) => {
    expect(() => resolveRuntimeConfig(env)).toThrow(RuntimeConfigError);
    expect(() => resolveRuntimeConfig(env)).toThrow(expected);
  });

  it('rejects an invalid port in every environment', () => {
    expect(() => resolveRuntimeConfig({ NODE_ENV: 'development', PORT: 'not-a-port' })).toThrow(
      'PORT',
    );
  });

  it('rejects a deployment tenant outside the tenant_id database contract', () => {
    expect(() =>
      resolveRuntimeConfig({
        NODE_ENV: 'development',
        APP_TENANT_ID: 'tenant-id-that-is-longer-than-twenty-four-characters',
      }),
    ).toThrow('APP_TENANT_ID');
  });

  it('requires an external password when development demo seeding is enabled', () => {
    expect(() => resolveRuntimeConfig({ NODE_ENV: 'development', SEED_DEMO: '1' })).toThrow(
      'DEMO_PASSWORD',
    );
    expect(
      resolveRuntimeConfig({
        NODE_ENV: 'development',
        SEED_DEMO: '1',
        DEMO_PASSWORD: 'provided-at-runtime',
      }).seedDemo,
    ).toBe(true);
  });
});

describe('desktop edition (N171)', () => {
  it('defaults to Lite with Beta off (D33: Lite is completed first)', () => {
    expect(resolveRuntimeConfig({ NODE_ENV: 'development' }).edition).toEqual({
      code: 'L',
      beta: false,
    });
  });
  it('reads APP_EDITION (any case) and APP_EDITION_BETA', () => {
    expect(
      resolveRuntimeConfig({ NODE_ENV: 'development', APP_EDITION: 'e', APP_EDITION_BETA: '1' })
        .edition,
    ).toEqual({ code: 'E', beta: true });
  });
  it('refuses an unknown edition', () => {
    expect(() => resolveRuntimeConfig({ NODE_ENV: 'development', APP_EDITION: 'X' })).toThrow(
      /APP_EDITION must be one of L, B, S, U, P, A, E/,
    );
  });
});

describe('business time zone (B37, WP-X3)', () => {
  it('defaults to Asia/Kolkata and reads BUSINESS_TIME_ZONE, then PRINT_TIME_ZONE', () => {
    expect(resolveRuntimeConfig({ NODE_ENV: 'development' }).businessTimeZone).toBe('Asia/Kolkata');
    expect(
      resolveRuntimeConfig({ NODE_ENV: 'development', PRINT_TIME_ZONE: 'Asia/Kathmandu' })
        .businessTimeZone,
    ).toBe('Asia/Kathmandu');
    expect(
      resolveRuntimeConfig({
        NODE_ENV: 'development',
        BUSINESS_TIME_ZONE: 'Asia/Dubai',
        PRINT_TIME_ZONE: 'Asia/Kathmandu',
      }).businessTimeZone,
    ).toBe('Asia/Dubai');
  });

  it.each([
    ['BUSINESS_TIME_ZONE', 'Mars/Olympus'],
    ['PRINT_TIME_ZONE', 'UTC+5:30'],
  ])('refuses to start with an unknown %s instead of falling back', (name, zone) => {
    for (const NODE_ENV of ['development', 'production']) {
      const env = {
        NODE_ENV,
        DATABASE_URL: 'postgresql://db',
        JWT_SECRET: 'a-random-production-key-with-more-than-32-characters',
        [name]: zone,
      };
      expect(() => resolveRuntimeConfig(env)).toThrow(RuntimeConfigError);
      expect(() => resolveRuntimeConfig(env)).toThrow(
        `${name} must be an IANA time zone the runtime knows (got ${zone})`,
      );
    }
  });

  it('makes no new shop unless SIGNUP_MODE says so, and only so many in a day', () => {
    expect(resolveRuntimeConfig({})).toMatchObject({
      signUp: 'closed',
      signUpLimits: { perAddress: 10, perDay: 200 },
    });
    expect(
      resolveRuntimeConfig({
        SIGNUP_MODE: 'open',
        SIGNUP_MAX_PER_ADDRESS: '3',
        SIGNUP_MAX_PER_DAY: '50',
      }),
    ).toMatchObject({ signUp: 'open', signUpLimits: { perAddress: 3, perDay: 50 } });
    expect(() => resolveRuntimeConfig({ SIGNUP_MODE: 'yes' })).toThrow('SIGNUP_MODE');
    expect(() => resolveRuntimeConfig({ SIGNUP_MAX_PER_DAY: 'many' })).toThrow(
      'SIGNUP_MAX_PER_DAY',
    );
  });

  it('serves one shop unless APP_MODE=saas, and then takes no shop from a request', () => {
    expect(resolveRuntimeConfig({}).mode).toBe('single');
    const saas = resolveRuntimeConfig({ APP_MODE: 'saas', ALLOW_TENANT_HEADER: '1' });
    expect(saas).toMatchObject({ mode: 'saas', allowTenantHeader: false });
    expect(resolveRuntimeConfig({ ALLOW_TENANT_HEADER: '1' }).allowTenantHeader).toBe(true);
    expect(() => resolveRuntimeConfig({ APP_MODE: 'many' })).toThrow('APP_MODE');
  });
});
