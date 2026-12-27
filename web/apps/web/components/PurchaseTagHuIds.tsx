'use client';

import type { KeyboardEvent } from 'react';
import { round } from '@datacare/core';
import type { LookupRow } from './LookupPicker';
import type { PurchaseTagRow } from './PurchaseTagGrid';

/** The hallmark weights and further HuIds of a tag, and the order it was made for (TR_PURC `MSG` columns 1, 43, 66-79). */
export interface PurchaseTagExtras {
  huid2: string;
  huid3: string;
  huid4: string;
  huidWt: string;
  huid2Wt: string;
  huid3Wt: string;
  huid4Wt: string;
  empCode: string;
  ordNo: string;
  ordSrno?: number;
  ordYrcd?: string;
  ordDbcd?: string;
  ordAc?: string;
  ordLcCode?: string;
}

export const blankTagExtras = (): PurchaseTagExtras => ({
  ...{ huid2: '', huid3: '', huid4: '', huidWt: '', huid2Wt: '', huid3Wt: '', huid4Wt: '' },
  ...{ empCode: '', ordNo: '' },
});

const s = (v: unknown) => (v == null ? '' : String(v));
const n = (v: unknown) => Number(v || 0) || 0;
const weight = (v: unknown) => (n(v) ? n(v).toFixed(3) : '');

/** A stored tag's extras (GET /purchases/:vchNo). */
export function tagExtrasFromView(t: any): PurchaseTagExtras {
  return {
    ...{ huid2: s(t.huid2), huid3: s(t.huid3), huid4: s(t.huid4) },
    ...{ huidWt: weight(t.huidWt), huid2Wt: weight(t.huid2Wt) },
    ...{ huid3Wt: weight(t.huid3Wt), huid4Wt: weight(t.huid4Wt) },
    empCode: s(t.empCode),
    ordNo: s(t.ordNo),
    ordSrno: n(t.ordSrno) || undefined,
    ordYrcd: s(t.ordYrcd),
    ordDbcd: s(t.ordDbcd),
    ordAc: s(t.ordAc),
    ordLcCode: s(t.ordLcCode),
  };
}

/** The extras of a row for the request; the order's own key goes only with its number. */
export function tagExtrasBody(r: PurchaseTagExtras) {
  return {
    huid2: r.huid2 || undefined,
    huid3: r.huid3 || undefined,
    huid4: r.huid4 || undefined,
    huidWt: n(r.huidWt) || undefined,
    huid2Wt: n(r.huid2Wt) || undefined,
    huid3Wt: n(r.huid3Wt) || undefined,
    huid4Wt: n(r.huid4Wt) || undefined,
    empCode: r.empCode || undefined,
    ...(r.ordNo.trim()
      ? {
          ordNo: r.ordNo.trim(),
          ordSrno: r.ordSrno,
          ordYrcd: r.ordYrcd || undefined,
          ordDbcd: r.ordDbcd || undefined,
          ordAc: r.ordAc || undefined,
          ordLcCode: r.ordLcCode || undefined,
        }
      : {}),
  };
}

/** An order line picked in the F1 help fills the item, design, size, karigar and the order's key (TR_PURC.cs:10040-10053). */
export function withOrder(row: PurchaseTagRow, picked: LookupRow): PurchaseTagRow {
  return {
    ...row,
    ordNo: s(picked.code),
    itCode: s(picked.itCode),
    ordSrno: n(picked.srNo) || undefined,
    ordYrcd: s(picked.year),
    ordDbcd: s(picked.book),
    ordAc: s(picked.acCode),
    ordLcCode: s(picked.lcCode),
    designNo: s(picked.design),
    itmSize: s(picked.size),
    krCode: s(picked.krCode),
  };
}

/** F1 in GrWt: the HuId weights added up, when the first one is typed (TR_PURC.cs:9992-9995); null leaves the cell. */
export function grossFromHuIds(r: PurchaseTagExtras): string | null {
  if (!n(r.huidWt)) return null;
  return String(round(n(r.huidWt) + n(r.huid2Wt) + n(r.huid3Wt) + n(r.huid4Wt), 3));
}

export type HuIdKey = 'huidWt' | 'huid2' | 'huid2Wt' | 'huid3' | 'huid3Wt' | 'huid4' | 'huid4Wt';
const BOXES: ReadonlyArray<readonly [HuIdKey, string]> = [
  ['huidWt', 'HuWt'],
  ['huid2', 'HuId2'],
  ['huid2Wt', 'HuId2 weight'],
  ['huid3', 'HuId3'],
  ['huid3Wt', 'HuId3 weight'],
  ['huid4', 'HuId4'],
  ['huid4Wt', 'HuId4 weight'],
];

/**
 * The boxes under the tag grid for the row the cursor was last on (TR_PURC.cs:13837-13842). Enter on a filled HuId of the
 * grid comes here (:10330-10335); a filled box goes to the next one and an empty box goes back to the row's Pcs
 * (:15867-16042). Tag Opening has the same boxes (TR_TAG_OPBL.cs:3599-3670, :8773-8779, :12358-12541).
 */
export function PurchaseTagHuIds({
  row,
  onChange,
  onDone,
  zeroMovesOn = false,
  testId = 'purchase-tag-huids',
}: {
  row: Record<HuIdKey, string>;
  onChange: (cells: Partial<Record<HuIdKey, string>>) => void;
  testId?: string;
  /** Tag Opening's weight boxes hold 0.000, not a blank, and Enter there goes to the next box (TR_TAG_OPBL.cs:11494, :12364). */
  zeroMovesOn?: boolean;
  /** Back to the row's Pcs. */
  onDone: () => void;
}) {
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>, i: number) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    const [key] = BOXES[i]!;
    const isWeight = key.endsWith('Wt');
    const typed = isWeight ? n(row[key]) !== 0 : row[key].trim() !== '';
    const filled = typed || (isWeight && zeroMovesOn);
    if (isWeight && !filled && i > 0 && row[BOXES[i - 1]![0]].trim()) {
      window.alert(`Please Insert HmId${key.charAt(4)} Weight and try...`);
      return;
    }
    if (isWeight && typed) onChange({ [key]: weight(row[key]) });
    if (!filled || i === BOXES.length - 1) return onDone();
    const boxes = event.currentTarget.closest('[data-testid]')!.querySelectorAll('input');
    boxes[i + 1]?.focus();
    boxes[i + 1]?.select();
  }
  return (
    <div className="toolbar" data-testid={testId} style={{ margin: 0 }}>
      {BOXES.map(([key, label], i) => {
        const isWeight = key.endsWith('Wt');
        return (
          <label key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {isWeight && i > 0 ? '' : label}
            <input
              aria-label={`Tag ${label}`}
              maxLength={isWeight ? undefined : 10}
              style={{ width: 65, textAlign: isWeight ? 'right' : undefined }}
              value={row[key]}
              onChange={(e) => onChange({ [key]: e.target.value })}
              onKeyDown={(e) => onKeyDown(e, i)}
            />
          </label>
        );
      })}
    </div>
  );
}
