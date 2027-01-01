import { describe, expect, it } from 'vitest';
import { LoginNameBrake } from '../src/modules/auth/loginNameBrake.js';

// Web security contract (sign-in brake per account), not a desktop business rule.
describe('the sign-in brake per account', () => {
  const clock = () => {
    let now = 1_000_000;
    return { now: () => now, advance: (ms: number) => (now += ms) };
  };

  it('lets the set number of wrong passwords through, then slows new addresses with a wait in seconds', () => {
    const time = clock();
    const brake = new LoginNameBrake({ max: 3, windowMs: 60_000, now: time.now });
    for (let i = 1; i <= 3; i++) {
      expect(brake.check('t|01|owner', `198.51.100.${i}`)).toEqual({ allowed: true });
      brake.failed('t|01|owner');
    }
    time.advance(10_000);
    expect(brake.check('t|01|owner', '198.51.100.9')).toEqual({
      allowed: false,
      retryAfterSeconds: 50,
    });
  });

  it('opens again once the oldest wrong password leaves the window: it slows, it never locks', () => {
    const time = clock();
    const brake = new LoginNameBrake({ max: 2, windowMs: 60_000, now: time.now });
    brake.failed('t|01|owner');
    brake.failed('t|01|owner');
    expect(brake.check('t|01|owner', '198.51.100.1').allowed).toBe(false);
    time.advance(60_001);
    expect(brake.check('t|01|owner', '198.51.100.1')).toEqual({ allowed: true });
  });

  it('keeps an address the account signed in from open while the account is braked', () => {
    const time = clock();
    const brake = new LoginNameBrake({ max: 2, windowMs: 60_000, now: time.now });
    brake.succeeded('t|01|owner', '192.168.1.20');
    brake.failed('t|01|owner');
    brake.failed('t|01|owner');
    expect(brake.check('t|01|owner', '198.51.100.1').allowed).toBe(false);
    expect(brake.check('t|01|owner', '192.168.1.20')).toEqual({ allowed: true });
  });

  it('forgets an address that has not signed in within the remembered time', () => {
    const time = clock();
    const brake = new LoginNameBrake({
      max: 1,
      windowMs: 60_000,
      knownForMs: 120_000,
      now: time.now,
    });
    brake.succeeded('t|01|owner', '192.168.1.20');
    time.advance(120_001);
    brake.failed('t|01|owner');
    expect(brake.check('t|01|owner', '192.168.1.20').allowed).toBe(false);
  });

  it('counts each account apart', () => {
    const brake = new LoginNameBrake({ max: 1, windowMs: 60_000 });
    brake.failed('t|01|owner');
    expect(brake.check('t|01|owner', '198.51.100.1').allowed).toBe(false);
    expect(brake.check('t|01|clerk', '198.51.100.1')).toEqual({ allowed: true });
    expect(brake.check('t|02|owner', '198.51.100.1')).toEqual({ allowed: true });
  });

  it('holds a bounded number of accounts, dropping the oldest', () => {
    const brake = new LoginNameBrake({ max: 1, windowMs: 60_000, maxAccounts: 2 });
    brake.failed('a');
    brake.failed('b');
    brake.failed('c');
    expect(brake.check('a', '198.51.100.1')).toEqual({ allowed: true });
    expect(brake.check('c', '198.51.100.1').allowed).toBe(false);
  });
});
