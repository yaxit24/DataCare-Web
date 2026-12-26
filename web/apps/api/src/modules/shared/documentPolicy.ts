import { createHash } from 'node:crypto';

/**
 * The browser policy of the HTML documents the API prints (vouchers, bills, cheques, labels, reports). They open on the
 * app's own address, so they may run only the two scripts we write ourselves: the Print button and the automatic print
 * of a cheque. Each is allowed by its hash; no other script, address, form or frame works in a document, whatever text a
 * party name or remark holds. A new script in a document must be added here (documentPolicy.test.ts reads the sources).
 */
export const PRINT_HANDLER = 'window.print()';
const AUTO_PRINT =
  'window.addEventListener("load",function(){setTimeout(function(){window.print();},50);});';
export const AUTO_PRINT_TAG = `<script>${AUTO_PRINT}</script>`;

const hash = (script: string) =>
  `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`;

export const DOCUMENT_CSP = [
  "default-src 'none'",
  `script-src 'unsafe-hashes' ${hash(PRINT_HANDLER)} ${hash(AUTO_PRINT)}`,
  "style-src 'unsafe-inline'",
  "img-src 'self' data: blob:",
  'font-src data:',
  "base-uri 'none'",
  "form-action 'none'",
  // The app shows a document inside its own pages (the cheque preview); another site cannot.
  "frame-ancestors 'self'",
].join('; ');

export const isHtmlDocument = (contentType: unknown): boolean =>
  /^text\/html\b/i.test(String(contentType ?? ''));
