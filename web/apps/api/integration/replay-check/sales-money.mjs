/**
 * Money-level comparison for Sales over a replay tenant (see account-check.mjs for how to load it): for each stored
 * sale, are its AC_DATA postings (account, contra, debit, credit) the derived ones, ignoring LEDR_KEY? Separates
 * "only the older build's leg numbering differs" from real money differences. Prints counts only.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const API = process.env.API_ROOT;
const require = createRequire(API + '/package.json');
const { PrismaClient, withTenant } = require('@datacare/db');
const { deriveSalePostingsTx } = await import(
  pathToFileURL(API + '/dist/modules/sales/saleRefresh.js').href
);
const { materializeVoucherRowsTx } = await import(
  pathToFileURL(API + '/dist/modules/posting/posting.js').href
);
const prisma = new PrismaClient();
const tenantId = process.env.ORACLE_TENANT || 'replay-oracle';
const base = { tenantId, coCode: '01', lcCode: '00', coYear: '2024-2025' };
const r2 = (n) => Math.round(Number(n ?? 0) * 100) / 100;
const t = (v) => String(v ?? '').trim();
const legs = (rows) =>
  rows
    .filter((r) => r.FINE_WT == null || Number(r.FINE_WT) === 0 || r2(r.DR_AMT) || r2(r.CR_AMT))
    .map((r) => `${t(r.AC_CODE)}|${t(r.LD_CODE)}|${r2(r.DR_AMT)}|${r2(r.CR_AMT)}`)
    .sort();
const tally = {};
const bump = (k) => (tally[k] = (tally[k] ?? 0) + 1);
await withTenant(
  prisma,
  tenantId,
  async (tx) => {
    const vs = await tx.$queryRawUnsafe(
      `SELECT "CO_BOOK" b,"VCH_NO" v FROM "SL_DATA" WHERE tenant_id=$1 ORDER BY 1,2`,
      tenantId,
    );
    for (const { b, v } of vs) {
      const scope = { ...base, coBook: t(b) };
      const cand = await deriveSalePostingsTx(tx, scope, t(v));
      if (cand.unverifiedReason) {
        bump('unverified');
        continue;
      }
      const exp = (await materializeVoucherRowsTx(tx, tenantId, cand)).get('AC_DATA') ?? [];
      const sto = await tx.$queryRawUnsafe(
        `SELECT * FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='00' AND "CO_YEAR"='2024-2025' AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        t(b),
        t(v),
      );
      const a = legs(sto),
        e = legs(exp);
      if (JSON.stringify(a) === JSON.stringify(e)) {
        bump('same money, keys differ only');
        continue;
      }
      const sum = (xs) =>
        xs.reduce((s, k) => s + Number(k.split('|')[2]) + Number(k.split('|')[3]), 0);
      const ac = (xs) => [...new Set(xs.map((k) => k.split('|')[0]))].sort().join(',');
      if (Math.abs(sum(a) - sum(e)) < 0.01 && ac(a) === ac(e))
        bump('same totals and accounts, split differs');
      else if (Math.abs(sum(a) - sum(e)) < 0.01) bump('same totals, accounts differ');
      else bump('totals differ');
    }
  },
  { timeout: 600000, maxWait: 60000 },
);
console.log('SALEMONEY ' + JSON.stringify(tally));
await prisma.$disconnect();
