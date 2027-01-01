// The production web server: `next start`, with the caller's address set from the connection before Next sees the
// request (server/clientAddress.mjs). Usage: node server.mjs [-p <port>] [-H <hostname>]; PORT is read when -p is not
// given, and the port defaults to 4001. TRUSTED_PROXIES names the proxies in front whose X-Forwarded-For is taken.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import next from 'next';
import { createClientAddressServer, parseTrustedProxies } from './server/clientAddress.mjs';

const option = (short, long) => {
  const args = process.argv.slice(2);
  const index = args.findIndex((arg) => arg === short || arg === long);
  return index >= 0 ? args[index + 1] : undefined;
};

const port = Number(option('-p', '--port') ?? process.env.PORT ?? 4001);
const hostname = option('-H', '--hostname');
const trusted = parseTrustedProxies(process.env.TRUSTED_PROXIES);

const app = next({ dev: false, dir: dirname(fileURLToPath(import.meta.url)), port, hostname });
await app.prepare();
const handle = app.getRequestHandler();
const server = createClientAddressServer((req, res) => handle(req, res), trusted);
server.listen(port, hostname, () => {
  console.log(`[datacare-web] listening on ${hostname ?? 'all interfaces'}:${port}`);
});
const stop = () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
