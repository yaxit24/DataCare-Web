import { insertRowTx } from '../posting/posting.js';

const num = (v: unknown): number => (v == null ? 0 : Number(v));
const text = (value: unknown): string => String(value ?? '').trim();

/**
 * The DELETE_DATA rows of an operator's purchase delete (TR_PURC BtnDelete_Click): one header row (SR_NO 0, the tender
 * debit, the bill total, the party fine and the description cut to 149 characters, TR_PURC.cs:13861) and one
 * credit/fine row per PR_DETL line (`ItCode/<code>`, :13863). `common` carries the key, dates, book and users.
 *
 * B263: the sale / order delete cascade does not call this; it removes its linked URD purchases with plain DELETEs
 * (NextDm TR_SALE.cs:16159-16176, TR_SALE_ORD.cs:9708-9722).
 */
export async function writePurchaseDeleteAuditTx(
  tx: any,
  tenantId: string,
  common: Record<string, unknown>,
  header: Record<string, unknown>,
  details: Array<Record<string, unknown>>,
  tenderDr: number,
): Promise<void> {
  await insertRowTx(tx, 'DELETE_DATA', tenantId, {
    ...common,
    SR_NO: 0,
    VCH_VAL_DR: tenderDr,
    VCH_VAL_CR: num(header.TOT_AMT),
    FINE_TYPE: text(header.IT_TYPE),
    VCH_FINE_DR: 0,
    VCH_FINE_CR: num(header.PARTY_FINE),
    VCH_DESC: text(header.VCH_DESC).slice(0, 149),
  });
  for (const detail of details) {
    await insertRowTx(tx, 'DELETE_DATA', tenantId, {
      ...common,
      SR_NO: num(detail.SR_NO),
      VCH_VAL_DR: 0,
      VCH_VAL_CR: num(detail.NET_AMT),
      FINE_TYPE: text(detail.IT_TYPE),
      VCH_FINE_DR: 0,
      VCH_FINE_CR: num(detail.ITM_FINE),
      VCH_DESC: `ItCode/${text(detail.IT_CODE)}`.slice(0, 150),
    });
  }
}
