import { txt, type LedgerScope } from './accountLedgerShared.js';

/** The account's city, for the layouts' @AcName (name & " ," & city, JmUdFineHzSummVch.xml). */
export async function accountCity(tx: any, s: LedgerScope, acCode: string): Promise<string | null> {
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT m."AC_CITY" AS c FROM "AC_MAST" m WHERE m."CO_CODE"=$1 AND m."AC_CODE"=$2 ORDER BY m."LC_CODE" NULLS LAST LIMIT 1`,
    s.coCode,
    acCode,
  );
  return txt(raw[0]?.c);
}

export async function companyHeader(
  tx: any,
  s: LedgerScope,
): Promise<{ name: string; address: string }> {
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "CO_NAME" AS n, "CO_ADD1" AS a1, "CO_ADD2" AS a2, "CO_ADD3" AS a3, "CO_CITY" AS city, "CO_PIN" AS pin
       FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    s.tenantId,
    String(s.coCode),
  );
  const r = raw[0] ?? {};
  const t = (v: unknown): string => String(v ?? '').trim();
  // Co_Add1 = ADD1 + ' ' + ADD2 + ' ' + ADD3 + CITY + ' ' + PIN (rpt_xml/JmUdFineHzSummVch.xml @Co_Add1)
  return {
    name: t(r.n),
    address: [t(r.a1), t(r.a2), t(r.a3), t(r.city), t(r.pin)].filter(Boolean).join(' '),
  };
}
