// The caller's address that this server passes on to the API (the /api rewrite in next.config.mjs forwards the request
// headers as they are). The API takes X-Forwarded-For only from this server (TRUST_PROXY), so this server sets it:
// from its own connection, or, when the connection comes from a proxy named in TRUSTED_PROXIES, from that proxy's
// header. TRUSTED_PROXIES is a comma list of addresses and ranges (10.0.0.0/8, 2001:db8::/32); empty names none.
import { BlockList, isIP } from 'node:net';
import { createServer } from 'node:http';

/** `::ffff:192.0.2.1` -> `192.0.2.1`; `[2001:db8::1]` -> `2001:db8::1`; anything that is no address -> undefined. */
function plainAddress(text) {
  let value = String(text ?? '').trim();
  if (value.startsWith('[') && value.endsWith(']')) value = value.slice(1, -1);
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(value);
  if (mapped) value = mapped[1];
  return isIP(value) ? value : undefined;
}

/** The proxies named in TRUSTED_PROXIES. An entry that is no address or range stops the server at start. */
export function parseTrustedProxies(text) {
  const list = new BlockList();
  for (const entry of String(text ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)) {
    const [base, bits, extra] = entry.split('/');
    const address = plainAddress(base);
    const family = address && isIP(address) === 6 ? 'ipv6' : 'ipv4';
    const prefix = bits === undefined ? undefined : Number(bits);
    const valid =
      address &&
      extra === undefined &&
      (prefix === undefined || (/^\d+$/.test(bits) && prefix <= (family === 'ipv6' ? 128 : 32)));
    if (!valid) {
      throw new Error(`TRUSTED_PROXIES: "${entry}" is not an address or an address range`);
    }
    if (prefix === undefined) list.addAddress(address, family);
    else list.addSubnet(address, prefix, family);
  }
  return {
    has(text) {
      const address = plainAddress(text);
      return Boolean(address) && list.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
    },
  };
}

/**
 * The caller: the connection's address, unless the connection comes from a named proxy. Then the header is read from
 * its right end, past the named proxies, and the first other address is the caller. An entry that is no address ends
 * the walk at the last named proxy.
 */
export function clientAddress({ peer, forwardedFor, trusted }) {
  let caller = plainAddress(peer) ?? String(peer ?? '');
  if (!trusted.has(caller)) return caller;
  const hops = String(forwardedFor ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  for (let index = hops.length - 1; index >= 0; index--) {
    const hop = plainAddress(hops[index]);
    if (!hop) break;
    caller = hop;
    if (!trusted.has(hop)) break;
  }
  return caller;
}

/** Sets the request's X-Forwarded-For to the caller alone and drops X-Real-IP, before the app sees the request. */
export function setClientAddress(req, trusted) {
  const forwarded = req.headers['x-forwarded-for'];
  req.headers['x-forwarded-for'] = clientAddress({
    peer: req.socket.remoteAddress,
    forwardedFor: Array.isArray(forwarded) ? forwarded.join(',') : forwarded,
    trusted,
  });
  delete req.headers['x-real-ip'];
}

/**
 * An HTTP server that sets the caller's address on every request, then hands it to `handle` (Next's handler).
 * @param {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => unknown} handle
 * @param {{ has(address: string): boolean }} trusted
 */
export function createClientAddressServer(handle, trusted) {
  return createServer((req, res) => {
    setClientAddress(req, trusted);
    handle(req, res);
  });
}
