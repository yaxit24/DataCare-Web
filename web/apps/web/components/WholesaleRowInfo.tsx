'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import type { VoucherLine } from '../lib/wholesaleVoucher';

/**
 * The two labels over the grid for the row the cursor is on: the tag's remark when it has one, else the item's name with the
 * tag's further HUIDs (`lblItem`, TR_WH_SALE.cs:13925-13943) and its stock up to the voucher date (`lblItStock`, :11368-11422).
 */
export function WholesaleRowInfo({
  endpoint,
  line,
  received,
  date,
  testId,
}: {
  endpoint: string;
  line: VoucherLine | undefined;
  received: boolean;
  date: string;
  testId: string;
}) {
  const [stock, setStock] = useState('');
  const [remark, setRemark] = useState('');
  const item = line?.itCode.trim() ?? '';
  const tagged = !received && !!line?.tagNo.trim() && line.tagNo.trim().toUpperCase() !== 'N';
  const lot = received || tagged ? '' : (line?.itemLot.trim() ?? '');
  const tagNo = tagged ? line!.tagNo.trim() : '';
  const serial = tagged ? line!.vchSrno.trim() : '';
  useEffect(() => {
    setStock('');
    setRemark('');
    if (!item || !date) return;
    let live = true;
    const query = new URLSearchParams({
      stockOf: item,
      upTo: date,
      ...(tagNo ? { tagged: '1', tagNo, vchSrno: serial } : {}),
      ...(lot ? { lot } : {}),
    });
    // A code still being typed is not looked up at every key.
    const timer = setTimeout(() => {
      get<{
        stock: { pcs: number; grossWt: number; netWt: number } | null;
        tagRemark?: string;
      }>(`${endpoint}/entry-helps?${query}`)
        .then(({ stock: found, tagRemark }) => {
          if (live) setRemark(tagRemark ?? '');
          if (live && found)
            setStock(
              `P = ${found.pcs}  G = ${found.grossWt.toFixed(2)}  N = ${found.netWt.toFixed(2)}`,
            );
        })
        .catch(() => {});
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [endpoint, item, tagNo, serial, lot, date]);
  if (!item) return null;
  const huids = [line?.hallmarkId2, line?.hallmarkId3, line?.hallmarkId4]
    .map((id, i) => (id?.trim() ? `Hu${i + 2} : ${id.trim()}` : ''))
    .filter(Boolean);
  return (
    <span className="muted" style={{ fontSize: 12 }}>
      <span data-testid={`${testId}-row-item`}>
        {remark
          ? `Tag Remark : ${remark}`
          : ['Itm : ' + (line?.itemName || item), ...huids].join('  ')}
      </span>
      {' · '}
      <span data-testid={`${testId}-row-stock`}>{stock || 'Itm Stk :'}</span>
    </span>
  );
}
