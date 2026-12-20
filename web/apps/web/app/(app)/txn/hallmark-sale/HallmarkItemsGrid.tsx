'use client';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { recalcSaleGridRow } from '../../../../lib/lineRecalc';
import {
  blankHallmarkLine as blankLine,
  lineNet as lineNetAmount,
  type HallmarkLine as Line,
} from '@datacare/core';
import { LookupPicker } from '../../../../components/LookupPicker';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import {
  ExtendedBodyCells,
  ExtendedHeaderCells,
  GridModeToggle,
} from '../../../../components/ExtendedGrid';

type RecalcOptions = NonNullable<Parameters<typeof recalcSaleGridRow>[1]>;
/** Editing one of these on a loaded line invalidates its loaded fine and metal amount. */
const DERIVATION_INPUT_KEYS = new Set<keyof Line>([
  'itCode',
  'pcs',
  'grossWt',
  'netWt',
  'lessWt',
  'touch',
  'ghtWt',
  'ghtPct',
  'westPct',
  'rate',
  'rateWith',
  'rateType',
]);

/** The company settings the line preview needs (as the Sales Invoice passes them, txn/sales/page.tsx). */
export interface HallmarkCalcOptions {
  roundingPolicy: RecalcOptions['roundingPolicy'];
  labourWithGhat: boolean;
  /** CO_SET.SL_AMT_TYPE: the basis a line without its own RtWith is priced on (blank = N). */
  saleAmountType: string;
}

/**
 * The live line preview, from the shared Sale line kernel the API posts with (lib/lineRecalc.ts recalcSaleGridRow,
 * core computeSaleLine): fine at three decimals with wastage, the item amount on the company's SL_AMT_TYPE basis, the
 * per-gram making. G84: the line net is metal + labour + other, as the server's computeLine composes it.
 */
export function lineCalc(l: Line, o: HallmarkCalcOptions) {
  const r = recalcSaleGridRow(l, {
    roundingPolicy: o.roundingPolicy,
    labourIncludesGhat: o.labourWithGhat,
    saleAmountType: o.saleAmountType,
  });
  const net = lineNetAmount({ metal: r.metalAmount, labour: r.labourAmount, other: r.otherAmount });
  return { fine: r.fineWt, metal: r.metalAmount, mk: r.labourAmount, net };
}

/** The hallmarked items grid (TR_SALE_HM MSG), keyboard-driven like the desktop grid (TR_SALE.cs:12250-12320). */
export function HallmarkItemsGrid({
  lines,
  setLines,
  calcOptions,
  extendedFields,
}: {
  lines: Line[];
  setLines: Dispatch<SetStateAction<Line[]>>;
  calcOptions: HallmarkCalcOptions;
  extendedFields: Array<[keyof Line, string]>;
}) {
  const [fullGrid, setFullGrid] = useState(false);
  const handleGridKey = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: () => setLines((rows) => [...rows, blankLine()]),
    onRemoveRow: (row) => {
      setLines((rows) =>
        rows.length === 1 ? [blankLine()] : rows.filter((_, index) => index !== row),
      );
      return true;
    },
    onEscape: () => {},
  });
  const setLine = (i: number, k: keyof Line, v: string) =>
    setLines((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l;
        const next = { ...l, [k]: v };
        // A loaded fine or metal amount is the server's derivation from the loaded inputs. Once an input
        // changes, show it blank (the server derives it again) unless the operator overrides it.
        if (l.loaded && DERIVATION_INPUT_KEYS.has(k)) {
          for (const derived of ['fineWt', 'metalAmount'] as const)
            if (next[derived] === l.loaded.editor[derived]) next[derived] = '';
        }
        return next;
      }),
    );
  const num = (l: Line, i: number, k: keyof Line, width: number) => (
    <td className="num">
      <input
        style={{ width, textAlign: 'right' }}
        value={String(l[k] ?? '')}
        onChange={(e) => setLine(i, k, e.target.value)}
      />
    </td>
  );
  return (
    <div className="panel" style={{ overflow: 'auto' }} data-testid="hallmark-items">
      <h2>Hallmarked Items</h2>
      <GridModeToggle
        full={fullGrid}
        setFull={setFullGrid}
        extendedCount={extendedFields.length}
        testId="hallmark-sale-grid-mode"
      />
      {/* U02: the item grid (TR_SALE_HM MSG) scrolls in its own box. */}
      <div className="desk-items">
        <table className="grid" onKeyDown={handleGridKey}>
          <thead>
            <tr>
              <th>Item</th>
              <th>Tag</th>
              <th>HUID</th>
              <th className="num">Pcs</th>
              <th className="num">Gross</th>
              <th className="num">Net Wt</th>
              <th className="num">Touch%</th>
              <th className="num">Rate</th>
              <th className="num">Making/g</th>
              <th className="num" title="TR_SALE_HM grid column 32, SL_DETL.HM_AMT">
                HmAmt
              </th>
              <th className="num">Fine</th>
              <th className="num">Amount</th>
              <ExtendedHeaderCells full={fullGrid} fields={extendedFields} />
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const c = lineCalc(l, calcOptions);
              return (
                <tr key={i}>
                  <td>
                    <LookupPicker
                      entity="items"
                      value={l.itCode}
                      onChange={(v) => setLine(i, 'itCode', v)}
                      style={{ width: 80 }}
                    />
                  </td>
                  <td>
                    <LookupPicker
                      entity="tags"
                      value={l.tagNo}
                      onChange={(v) => setLine(i, 'tagNo', v)}
                      style={{ width: 110 }}
                      onPick={(r) =>
                        setLines((ls) =>
                          ls.map((x, j) =>
                            j === i
                              ? {
                                  ...x,
                                  tagNo: String(r.code),
                                  itCode: String(r.name || x.itCode),
                                  netWt: String(r.ITM_NWT ?? x.netWt),
                                  grossWt: String(r.ITM_GWT ?? x.grossWt),
                                  touch: String(r.ITM_TOUCH ?? x.touch),
                                  rate: String(r.ITM_RATE ?? x.rate),
                                }
                              : x,
                          ),
                        )
                      }
                    />
                  </td>
                  <td>
                    <input
                      style={{ width: 110 }}
                      value={l.huid}
                      onChange={(e) => setLine(i, 'huid', e.target.value)}
                      placeholder="6-char HUID"
                    />
                  </td>
                  {num(l, i, 'pcs', 44)}
                  {num(l, i, 'grossWt', 64)}
                  {num(l, i, 'netWt', 64)}
                  {num(l, i, 'touch', 56)}
                  {num(l, i, 'rate', 72)}
                  {num(l, i, 'making', 64)}
                  {num(l, i, 'hallmarkCharge', 56)}
                  <td className="num">{c.fine.toLocaleString('en-IN')}</td>
                  <td className="num">{c.net.toLocaleString('en-IN')}</td>
                  <ExtendedBodyCells
                    full={fullGrid}
                    fields={extendedFields}
                    line={l}
                    row={i}
                    baseColumns={12}
                    setValue={(row, key, value) => setLine(row, key, value)}
                  />
                  <td>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="toolbar" style={{ marginTop: 10 }}>
        <button
          type="button"
          className="ghost"
          onClick={() => setLines((ls) => [...ls, blankLine()])}
        >
          + Add line
        </button>
      </div>
    </div>
  );
}
