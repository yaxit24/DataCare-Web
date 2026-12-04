import { blankHallmarkLine, type HallmarkLine } from '@datacare/core';

/**
 * G16: one approval line imported through Apr No (TR_SALE_HM.cs:14563-14660) as a Hallmark Sale grid line.
 *
 * SaleApprovalImport builds the line in the Sales Invoice's names (lib/saleResidual.ts saleLineFromView). The names
 * that differ are mapped here: labour % (`lbrPct`), other amount (`othAmt`). The issue references (isuNo, isuYrcd,
 * isuDbcd, isuSrno) travel with the line, so the save closes the approval line (APR_DETL.ISU_REC = 'Y',
 * TR_SALE_HM.cs:11628). Everything else that is not a Hallmark grid field is dropped.
 */
export function approvalHallmarkLine(importedLine: object): HallmarkLine {
  const imported = importedLine as Record<string, unknown>;
  const line = blankHallmarkLine();
  const text = (v: unknown) => (v == null ? '' : String(v));
  for (const key of Object.keys(line) as Array<keyof HallmarkLine>) {
    if (key === 'loaded') continue;
    if (key in imported) (line as unknown as Record<string, string>)[key] = text(imported[key]);
  }
  if (!line.labourPct) line.labourPct = text(imported.lbrPct);
  if (!line.otherAmount) line.otherAmount = text(imported.othAmt);
  if (!line.pcs) line.pcs = '1';
  return line;
}
