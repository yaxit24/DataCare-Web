import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import { loginAccountKey, loginRateLimitKey } from '../src/modules/auth/loginRateLimitKey.js';

const request = (body: unknown, ip = '198.51.100.1') => ({ body, ip }) as unknown as FastifyRequest;

// Web security contract (what the sign-in brakes count), not a desktop business rule.
describe('the account a sign-in is counted on', () => {
  it('with many shops, is the user name alone, as platform.find_login compares it (lower, spaces trimmed)', () => {
    const many = { saas: true, tenantId: 'ignored' };
    expect(loginAccountKey(request({ loginName: '  Owner ', coCode: '01' }), many)).toBe(
      loginAccountKey(request({ loginName: 'OWNER', coCode: '77', lcCode: '02' }), many),
    );
    expect(loginAccountKey(request({ loginName: 'Owner' }), many)).toBe('saas|owner');
    expect(loginAccountKey(request({ loginName: 'owner2' }), many)).not.toBe('saas|owner');
    expect(loginRateLimitKey(request({ loginName: 'Owner', coCode: '05' }), many)).toBe(
      '198.51.100.1|saas|owner',
    );
  });

  it('in a single shop, is the shop, the company code and the name, as before', () => {
    const single = { saas: false, tenantId: 'shop-a' };
    expect(loginAccountKey(request({ loginName: ' Owner ', coCode: ' 01 ' }), single)).toBe(
      'shop-a|01|owner',
    );
    expect(loginAccountKey(request({ loginName: 'owner', coCode: '02' }), single)).toBe(
      'shop-a|02|owner',
    );
    expect(loginRateLimitKey(request({ loginName: 'owner', coCode: '01' }), single)).toBe(
      '198.51.100.1|shop-a|01|owner',
    );
  });
});
