'use client';
import type { Ref } from 'react';
import {
  extendedHeaderFields,
  readonlyHeaderFields,
  salesOrderTenderFields,
} from '../lib/salesOrderForm';
import { SalesOrderHeaderField, isSalesOrderHeaderField } from './SalesOrderHeaderField';

/** The header fields with a cell of their own: the totals grid's, Employee and Description beside it, Ref No above. */
const placedHeaderFields = new Set<string>([
  ...['taxCode', 'billNo', 'rateCutRate', 'rateCutFine', 'bankAc', 'chequeNo', 'chequeAmount'],
  ...['cardAc', 'cardAmount', 'upiAmount', 'oldGoldAmount', 'oldGoldFine', 'oldSilverAmount'],
  ...['oldSilverFine', 'schemeAmount', 'empCode', 'vchDesc'],
  ...['bankName', 'deliveryDate', 'functionDate'],
]);

/** The order's other header fields (SL_ORD_DATA, TR_SALE_ORD.cs:9120-9161), folded under the grid. */
export function SalesOrderDetails({
  header,
  coYear,
  onField,
  detailsRef,
}: {
  header: Record<string, string>;
  coYear: string;
  onField: (field: string, value: string) => void;
  detailsRef: Ref<HTMLDetailsElement>;
}) {
  return (
    <details style={{ marginTop: 8 }} ref={detailsRef}>
      <summary>Order details</summary>
      <div className="row">
        {[...extendedHeaderFields, ...salesOrderTenderFields]
          .filter(([key]) => !placedHeaderFields.has(key))
          .map(([key, label]) => (
            <div className="field" key={key}>
              <label htmlFor={`sales-header-${key}`}>
                {key === 'netAmount' ? 'Saved Net Amount' : label}
                {readonlyHeaderFields.has(key) && (
                  <span aria-hidden="true" className="muted">
                    {' '}
                    · Read only
                  </span>
                )}
              </label>
              {isSalesOrderHeaderField(key) ? (
                <SalesOrderHeaderField
                  id={`sales-header-${key}`}
                  field={key}
                  label={label}
                  value={String(header[key] ?? '')}
                  coYear={coYear}
                  onChange={(value) => onField(key, value)}
                />
              ) : (
                <input
                  id={`sales-header-${key}`}
                  value={header[key] ?? ''}
                  readOnly={readonlyHeaderFields.has(key)}
                  style={
                    readonlyHeaderFields.has(key)
                      ? {
                          backgroundColor: '#eef2f6',
                          color: 'var(--muted)',
                          borderStyle: 'dashed',
                          cursor: 'default',
                        }
                      : undefined
                  }
                  aria-description={
                    key === 'netAmount'
                      ? 'Saved calculated amount; update the item values to change the order.'
                      : readonlyHeaderFields.has(key)
                        ? 'Saved value; settlement workflow is not available here'
                        : undefined
                  }
                  onChange={(e) => onField(key, e.target.value)}
                />
              )}
            </div>
          ))}
      </div>
    </details>
  );
}
