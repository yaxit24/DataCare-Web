'use client';
import { useEffect, useRef, useState } from 'react';
import { get } from '../lib/api';

/**
 * Under the Sales Order's item grid, for the current row: the item's name (lblItem, TR_SALE_ORD.cs:10099) and its Remark
 * (tItRemark, 100 characters, :3183, :10100). Enter in Size comes to the Remark (:7802-7806); Enter there keeps it on the
 * row and goes to the row's Pcs (:11742-11751).
 */
export function SalesOrderRowStrip({
  index,
  itCode,
  remark,
  onRemark,
}: {
  index: number;
  itCode: string;
  remark: string;
  onRemark: (remark: string) => void;
}) {
  const names = useRef(new Map<string, string>());
  const [name, setName] = useState('');
  const code = itCode.trim();
  useEffect(() => {
    let current = true;
    setName(names.current.get(code) ?? '');
    if (!code || names.current.has(code)) return;
    const timer = setTimeout(() => {
      get<Array<{ code: string; name: string }>>(
        `/lookup/items?q=${encodeURIComponent(code)}&limit=20`,
      )
        .then((rows) => {
          const found = rows.find((row) => String(row.code).trim() === code);
          if (!found) return;
          names.current.set(code, String(found.name ?? ''));
          if (current) setName(String(found.name ?? ''));
        })
        .catch(() => undefined); // The label stays blank; the row's code is checked when the order is saved.
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [code]);
  return (
    <div className="row" style={{ alignItems: 'center' }}>
      <output data-testid="sales-order-item-name" style={{ flex: '1 1 200px' }}>
        {name ? `${name} : It Name` : ''}
      </output>
      <div className="field" style={{ flex: '2 1 320px' }}>
        <label htmlFor="sales-order-remark">Remark</label>
        <input
          id="sales-order-remark"
          aria-label={`Remark item ${index + 1}`}
          maxLength={100}
          style={{ width: 420 }}
          value={remark}
          onChange={(event) => onRemark(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            event.stopPropagation();
            const cell = ['Pieces', 'Gross weight']
              .map((label) =>
                document.querySelector<HTMLInputElement>(
                  `input[aria-label="${label} item ${index + 1}"]`,
                ),
              )
              .find((input) => input);
            cell?.focus();
            cell?.select();
          }}
        />
      </div>
    </div>
  );
}
