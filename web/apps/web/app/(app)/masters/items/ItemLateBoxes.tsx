'use client';
import type { ReactNode } from 'react';
import { lineOf, typed, type Fields } from './itemModel';

/**
 * The boxes the desktop draws beside another one but reaches late in its tab order (tab index 106-143, after Bag Weight):
 * Item Type beside Item Code, Trade Type beside Group and Stk Display beside Safe Name, then the check boxes a company
 * setting shows (tab index 142-143). They come late in the markup, so Tab, Shift+Tab and the Enter that moves on from a
 * lookup follow the desktop's order, and the form's grid draws each on the row of the box it sits beside, at the right edge
 * (U205).
 */
export function ItemLateBoxes({
  fields,
  set,
  settings,
}: {
  fields: Fields;
  set: <K extends keyof Fields>(key: K, value: Fields[K]) => void;
  settings: { othItmWtRemove: boolean; lotStock: boolean };
}) {
  const beside = (
    onRowOf: string,
    label: string,
    htmlFor: string,
    labelWidth: number,
    control: ReactNode,
  ) => (
    <div
      className="row"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        gridColumn: 1,
        gridRow: lineOf(onRowOf),
        alignItems: 'center',
        gap: 6,
      }}
    >
      <label htmlFor={htmlFor} style={{ width: labelWidth }}>
        {label}
      </label>
      {control}
    </div>
  );
  return (
    <>
      {beside(
        'item-code',
        'Item Type',
        'item-itType',
        62,
        <input
          id="item-itType"
          value={fields.itType}
          maxLength={1}
          style={{ width: 28 }}
          onChange={(e) => set('itType', typed(e.target.value))}
        />,
      )}
      {beside(
        'item-groupCode',
        'Trade Type',
        'item-tradeType',
        72,
        <input
          id="item-tradeType"
          value={fields.tradeType}
          maxLength={2}
          style={{ width: 44 }}
          onChange={(e) => set('tradeType', typed(e.target.value))}
        />,
      )}
      {beside(
        'item-safe',
        'Stk Display',
        'item-stockDisplay',
        76,
        <select
          id="item-stockDisplay"
          value={fields.stockDisplay}
          style={{ width: 70 }}
          onChange={(e) => set('stockDisplay', e.target.value)}
        >
          <option value="Y">Yes</option>
          <option value="N">No</option>
        </select>,
      )}
      {/* The check boxes a company setting shows, as the desktop reaches them late in its tab order (tab index 142-143). */}
      {(settings.lotStock || settings.othItmWtRemove) && (
        <div
          className="row"
          style={{ alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}
        >
          {settings.lotStock && (
            <label className="row" style={{ gap: 4 }}>
              <input
                type="checkbox"
                checked={fields.lotStock}
                onChange={(e) => set('lotStock', e.target.checked)}
              />
              Lot Wise Stock
            </label>
          )}
          {settings.othItmWtRemove && (
            <label className="row" style={{ gap: 4, marginLeft: 12 }}>
              <input
                type="checkbox"
                checked={fields.othItmWtRemove}
                onChange={(e) => set('othItmWtRemove', e.target.checked)}
              />
              Oth Item Wt Less In Wh Sal
            </label>
          )}
        </div>
      )}
    </>
  );
}
