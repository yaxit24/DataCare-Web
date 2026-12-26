'use client';

import { useEffect, useState } from 'react';
import {
  deliveryDateIso,
  deliveryDateMayLeave,
  deliveryDateShown,
  deliveryDateText,
} from '../lib/salesOrderEntry';

/**
 * U222: the order line's DelDate cell (TR_SALE_ORD grid column 26). The '/' goes in after the day and the month
 * (TEXT_ENTRY_KeyUp, :12001-12013), and Enter leaves the cell only once it holds a whole date: with fewer characters
 * the cursor stays, with no message (:7900-7905). The row keeps the ISO date (ORD_DEL_DATE, :9290).
 */
export function SalesOrderDeliveryCell({
  value,
  label,
  onChange,
  onReissue,
}: {
  value: string;
  label: string;
  onChange: (iso: string) => void;
  /** F1: "This Design Re Isu For Ghat...?" (:7297-7303; SOR-073). */
  onReissue: () => void;
}) {
  const [text, setText] = useState(() => deliveryDateShown(value));
  useEffect(() => {
    // A reload or a new row replaces the text; the cell's own edits arrive here as the same ISO.
    if (deliveryDateIso(text) !== value) setText(deliveryDateShown(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      autoComplete="off"
      placeholder="dd/mm/yyyy"
      value={text}
      style={{ width: 86 }}
      onChange={(event) => {
        const next = deliveryDateText(event.target.value);
        setText(next);
        onChange(deliveryDateIso(next));
      }}
      onKeyDown={(event) => {
        if (event.key === 'F1') {
          event.preventDefault();
          event.stopPropagation();
          onReissue();
          return;
        }
        // The input's own text: a key typed just before Enter may not have re-rendered the state yet.
        if (
          event.key !== 'Enter' ||
          deliveryDateMayLeave(deliveryDateText(event.currentTarget.value))
        )
          return;
        event.preventDefault();
        event.stopPropagation();
      }}
    />
  );
}
