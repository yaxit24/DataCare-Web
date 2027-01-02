'use client';
import { useRef } from 'react';
import { saleRateWithCode, vbVal } from '@datacare/core';
import { get } from '../../../../lib/api';
import { useNoFirstQuestion } from '../../../../components/useNoFirstQuestion';
import { focusSaleGridCell } from '../../../../components/SaleItemRowExtras';
import { SALE_GRID_COLUMN } from '../../../../components/SaleItemsGrid';
import { confirmNoRate, noRateSignature, type NoRateLine } from '../../../../lib/noRateQuestion';
import type { Line } from './saleLine';

const n = (v: string | undefined) => vbVal(v ?? '');
const figures = (l: Line) => ({
  itCode: l.itCode,
  tagNo: l.tagNo,
  netWt: n(l.netWt),
  rate: n(l.rate),
  metalAmount: n(l.metalAmount),
  // G505: a row an MRP tag prices is an Mrp line, also when the Lite walk moved the MRP into LbrAmt (B157).
  mrp: n(l.mrp) || (l.mrpTag && l.mrpTag === l.tagNo ? 1 : 0),
});

/**
 * G505 (lib/noRateQuestion.ts): the Sales save's one question when a gold or silver row has no rate because its group has
 * none that day. `loaded` keeps an opened bill's rows as they were, so an unchanged row does not ask again; `confirm`
 * runs before the save and answers whether to go on; `question` goes in the page.
 */
export function useSaleNoRate() {
  const noFirst = useNoFirstQuestion();
  const opened = useRef(new Set<string>());
  return {
    question: noFirst.question,
    loaded(lines: readonly Line[]) {
      opened.current = new Set(lines.map((l) => noRateSignature(figures(l))));
    },
    confirm(
      lines: readonly Line[],
      bill: { vchDate: string; rateUnfix: boolean; amountType: string },
    ): Promise<boolean> {
      const rows: NoRateLine[] = lines.map((l, row) => ({
        row,
        ...figures(l),
        byPiece: saleRateWithCode(l.rateWith || bill.amountType) === 'P',
        unchanged: !!l.storedRow && opened.current.has(noRateSignature(figures(l))),
      }));
      // An Estimate book asks too: it takes the tag out of stock and posts to the party as a tax invoice does.
      return confirmNoRate(rows, { rateUnfix: bill.rateUnfix }, bill.vchDate, {
        read: (path) => get(path),
        ask: noFirst.ask,
        // After the save's busy state ends, so the Rate cell takes the cursor.
        toRate: (row) => window.setTimeout(() => focusSaleGridCell(row, SALE_GRID_COLUMN.rate), 0),
      });
    },
  };
}
