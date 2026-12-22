'use client';
import { useEffect, useState } from 'react';
import { get } from '../../../../lib/api';
import type { Line } from './saleLine';

const FACTS_DELAY_MS = 250;
interface ItemStock {
  itName: string;
  stock: { pcs: number; grossWt: string; netWt: string } | null;
}
type Picture = { mimeType: string; data: string };

/** The answer for `path`, and nothing while another one is on the screen. */
function useAnswer<T>(path: string): T | null {
  const [answer, setAnswer] = useState<{ path: string; value: T } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    const timer = setTimeout(() => {
      get<T>(path)
        .then((value) => live && setAnswer({ path, value }))
        .catch(() => live && setAnswer(null));
    }, FACTS_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path]);
  return answer?.path === path ? answer.value : null;
}

/**
 * The labels and the picture of the item row the cursor is on: "Itm : name Hu2 : ..." (SAL-097, TR_SALE.cs:16575-16589),
 * the item's stock on the bill date (SAL-098 to 100, :13043-13063) and the row's picture (SAL-101, :16666-16767), which a
 * double click shows over the form until the next one (SAL-456, :16998-17013).
 */
export function SaleItemFacts({ line, vchDate }: { line: Line | undefined; vchDate: string }) {
  const itCode = line?.itCode.trim() ?? '';
  const tagNo = line?.tagNo.trim() ?? '';
  const design = [line?.designNo.trim() ?? '', line?.designImageId.trim() ?? ''] as const;
  const item = useAnswer<ItemStock>(
    itCode && vchDate
      ? `/sales/item-stock?${new URLSearchParams({ itCode, vchDate, tagged: tagNo && tagNo !== 'N' ? 'Y' : 'N' })}`
      : '',
  );
  const hasPicture = (tagNo && tagNo !== 'N') || (design[0] && design[1] && design[1] !== 'N');
  const picture = useAnswer<{ image: Picture | null }>(
    hasPicture
      ? `/sales/row-image?${new URLSearchParams({ tagNo, vchSrno: String(line?.vchSrno ?? 0), designNo: design[0], designImageId: design[1] })}`
      : '',
  )?.image;
  const [large, setLarge] = useState(false);
  useEffect(() => setLarge(false), [picture]);
  const huids = [line?.hallmarkId2, line?.hallmarkId3, line?.hallmarkId4];
  // The last filled HuId decides how many are named (:16575-16587).
  const last = huids.reduce((at, id, i) => (id?.trim() ? i + 1 : at), 0);
  const name = [
    `Itm : ${item?.itName ?? ''}`,
    ...huids.slice(0, last).map((id, i) => `Hu${i + 2} : ${id ?? ''}`),
  ].join(' ');
  const stock = item?.stock
    ? `P= ${item.stock.pcs} G= ${item.stock.grossWt} N= ${item.stock.netWt}`
    : 'Itm Stk :';
  const source = picture ? `data:${picture.mimeType};base64,${picture.data}` : '';
  return (
    <>
      <span data-testid="sales-item-label">{name}</span>
      <span data-testid="sales-item-stock">{stock}</span>
      {source && (
        <img
          data-testid="sales-row-picture"
          src={source}
          alt={`Picture of ${tagNo || design[0]}`}
          title="Double click to enlarge"
          style={{ height: 22, cursor: 'zoom-in' }}
          onDoubleClick={() => setLarge(true)}
        />
      )}
      {large && source && (
        <img
          data-testid="sales-row-picture-large"
          src={source}
          alt={`Picture of ${tagNo || design[0]}, large`}
          style={{
            ...{ position: 'fixed', inset: 0, zIndex: 40, width: '100vw', height: '100vh' },
            ...{ objectFit: 'contain', background: 'var(--panel, #fff)', cursor: 'zoom-out' },
          }}
          onDoubleClick={() => setLarge(false)}
        />
      )}
    </>
  );
}
