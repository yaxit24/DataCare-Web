/**
 * The sign-in brake per account, beside the one per address and account (loginRateLimitKey.ts). After `max` wrong
 * passwords for one account within `windowMs`, a sign-in for that account from an address it has not signed in from
 * waits until the oldest of them leaves the window (429 with Retry-After). It slows; it never locks: the account's own
 * addresses (a right password within `knownForMs`) still sign in, and every address may again once the window moves on.
 * With many shops the route lets a browser known for the name pass instead (platform.known_browser, app.ts).
 * Held in memory, like the brake per address (a shared store is deferred to the operations phase, WP-52).
 */
export interface LoginNameBrakeOptions {
  max?: number;
  windowMs?: number;
  knownForMs?: number;
  /** Accounts held at most, in each of the two maps; the oldest is dropped first. */
  maxAccounts?: number;
  now?: () => number;
}

export type LoginNameBrakeDecision =
  { allowed: true } | { allowed: false; retryAfterSeconds: number };

const KNOWN_ADDRESSES_PER_ACCOUNT = 20;

export class LoginNameBrake {
  private readonly max: number;
  private readonly windowMs: number;
  private readonly knownForMs: number;
  private readonly maxAccounts: number;
  private readonly now: () => number;
  /** Per account: the times of its recent wrong passwords, oldest first, at most `max`. */
  private readonly failures = new Map<string, number[]>();
  /** Per account: the addresses it signed in from, with the time of the last sign-in. */
  private readonly known = new Map<string, Map<string, number>>();

  constructor(options: LoginNameBrakeOptions = {}) {
    this.max = options.max ?? 30;
    this.windowMs = options.windowMs ?? 15 * 60_000;
    this.knownForMs = options.knownForMs ?? 30 * 24 * 60 * 60_000;
    this.maxAccounts = options.maxAccounts ?? 10_000;
    this.now = options.now ?? Date.now;
  }

  /** `address` undefined: no address passes by having signed in (many shops pass known browsers instead, app.ts). */
  check(account: string, address?: string): LoginNameBrakeDecision {
    const now = this.now();
    const times = this.recentFailures(account, now);
    if (times.length < this.max) return { allowed: true };
    const signedIn = address === undefined ? undefined : this.known.get(account)?.get(address);
    if (signedIn !== undefined && now - signedIn <= this.knownForMs) return { allowed: true };
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((times[0]! + this.windowMs - now) / 1000)),
    };
  }

  failed(account: string): void {
    const times = this.recentFailures(account, this.now());
    times.push(this.now());
    if (times.length > this.max) times.splice(0, times.length - this.max);
    this.remember(this.failures, account, times);
  }

  succeeded(account: string, address: string): void {
    const addresses = this.known.get(account) ?? new Map<string, number>();
    addresses.delete(address);
    addresses.set(address, this.now());
    while (addresses.size > KNOWN_ADDRESSES_PER_ACCOUNT) {
      addresses.delete(addresses.keys().next().value!);
    }
    this.remember(this.known, account, addresses);
  }

  private recentFailures(account: string, now: number): number[] {
    const times = this.failures.get(account) ?? [];
    while (times.length && now - times[0]! >= this.windowMs) times.shift();
    return times;
  }

  /** Stores the value as the newest entry, dropping the oldest accounts beyond the bound. */
  private remember<T>(map: Map<string, T>, account: string, value: T): void {
    map.delete(account);
    map.set(account, value);
    while (map.size > this.maxAccounts) map.delete(map.keys().next().value!);
  }
}
