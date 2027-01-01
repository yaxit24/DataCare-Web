import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  clientAddress,
  createClientAddressServer,
  parseTrustedProxies,
} from '../server/clientAddress.mjs';

// Web security contract (the caller's address the web passes to the API), not a desktop business rule.
describe('the caller address the web server passes on', () => {
  const none = parseTrustedProxies('');

  it('uses the connection address and ignores a header from a peer that is not a named proxy', () => {
    expect(
      clientAddress({ peer: '192.168.1.20', forwardedFor: '203.0.113.7', trusted: none }),
    ).toBe('192.168.1.20');
    expect(clientAddress({ peer: '192.168.1.20', forwardedFor: undefined, trusted: none })).toBe(
      '192.168.1.20',
    );
  });

  it('writes an IPv4-mapped IPv6 connection address in its IPv4 form', () => {
    expect(clientAddress({ peer: '::ffff:192.168.1.20', forwardedFor: 'x', trusted: none })).toBe(
      '192.168.1.20',
    );
    expect(clientAddress({ peer: '2001:db8::5', forwardedFor: undefined, trusted: none })).toBe(
      '2001:db8::5',
    );
  });

  it('takes the nearest address in the header that is not a named proxy when the peer is one', () => {
    const trusted = parseTrustedProxies('172.31.252.11, 10.0.0.0/8');
    expect(
      clientAddress({
        peer: '::ffff:172.31.252.11',
        forwardedFor: '198.51.100.1, 203.0.113.9, 10.1.2.3',
        trusted,
      }),
    ).toBe('203.0.113.9');
    expect(
      clientAddress({ peer: '172.31.252.11', forwardedFor: '::ffff:203.0.113.9', trusted }),
    ).toBe('203.0.113.9');
  });

  it('falls back to the last named proxy when the header is empty, all proxies, or not an address', () => {
    const trusted = parseTrustedProxies('172.31.252.11,10.0.0.0/8');
    expect(clientAddress({ peer: '172.31.252.11', forwardedFor: undefined, trusted })).toBe(
      '172.31.252.11',
    );
    expect(clientAddress({ peer: '172.31.252.11', forwardedFor: '10.0.0.4', trusted })).toBe(
      '10.0.0.4',
    );
    expect(
      clientAddress({
        peer: '172.31.252.11',
        forwardedFor: '198.51.100.1, junk, 10.0.0.4',
        trusted,
      }),
    ).toBe('10.0.0.4');
  });

  it('accepts IPv6 addresses and ranges, and refuses a list entry that is not an address or range', () => {
    const trusted = parseTrustedProxies('2001:db8::/32');
    expect(clientAddress({ peer: '2001:db8::1', forwardedFor: '2001:db9::7', trusted })).toBe(
      '2001:db9::7',
    );
    expect(() => parseTrustedProxies('caddy')).toThrow(/TRUSTED_PROXIES/);
    expect(() => parseTrustedProxies('10.0.0.0/40')).toThrow(/TRUSTED_PROXIES/);
  });
});

describe('the web server in front of the app', () => {
  const servers: Server[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => new Promise((done) => s.close(done))));
  });

  const listen = async (server: Server) => {
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    return (server.address() as AddressInfo).port;
  };

  /** The app behind the server: records the headers it is handed, as Next's forwarding to the API passes them on. */
  const start = async (trustedProxies: string) => {
    const seen: IncomingHttpHeaders[] = [];
    const server = createClientAddressServer((req, res) => {
      seen.push({ ...req.headers });
      res.end('ok');
    }, parseTrustedProxies(trustedProxies));
    return { seen, port: await listen(server) };
  };

  const send = (port: number, headers: Record<string, string>, localAddress = '127.0.0.1') =>
    new Promise<void>((done, fail) => {
      const req = request({
        host: '127.0.0.1',
        port,
        path: '/api/auth/login',
        method: 'POST',
        headers,
        localAddress,
      });
      req.on('response', (res) => res.resume().on('end', done));
      req.on('error', fail);
      req.end('{}');
    });

  it('with no named proxy, replaces a caller-sent address header by the connection address', async () => {
    const { seen, port } = await start('');
    for (let i = 1; i <= 12; i++) {
      await send(port, {
        'x-forwarded-for': `198.51.100.${i}, 203.0.113.${i}`,
        'x-real-ip': `192.0.2.${i}`,
      });
    }
    expect(new Set(seen.map((h) => h['x-forwarded-for']))).toEqual(new Set(['127.0.0.1']));
    expect(seen.every((h) => h['x-real-ip'] === undefined)).toBe(true);
  });

  it('names each caller apart by its own connection', async () => {
    const { seen, port } = await start('');
    await send(port, {}, '127.0.0.1');
    await send(port, { 'x-forwarded-for': '127.0.0.1' }, '127.0.0.2');
    expect(seen.map((h) => h['x-forwarded-for'])).toEqual(['127.0.0.1', '127.0.0.2']);
  });

  it('takes the caller from the header only when the connection comes from a named proxy', async () => {
    const { seen, port } = await start('127.0.0.2');
    await send(port, { 'x-forwarded-for': '198.51.100.7' }, '127.0.0.2');
    await send(port, { 'x-forwarded-for': '198.51.100.8' }, '127.0.0.1');
    expect(seen.map((h) => h['x-forwarded-for'])).toEqual(['198.51.100.7', '127.0.0.1']);
  });
});
