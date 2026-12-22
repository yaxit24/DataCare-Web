'use client';
import { formatDesktopDate } from '@datacare/core';
import {
  DRILL_COLUMNS,
  type Column,
  type MovementResult,
  type MovementRow,
  type StockResult,
  type StockRow,
} from './types';

const wt = (n: number): string =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const pcs = (n: number): string =>
  Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
/** Zero shows blank in every figure column (RP_STOCK.cs:3790). */
const blankZero = (n: number, f: (v: number) => string): string => (Number(n) === 0 ? '' : f(n));

/** The empty line over "Total :": two AddNew rows, both numbered by the serial loop (RP_STOCK.cs:4989-5040, :3156-3219), U150. */
function BlankRow({ serial, cells }: { serial: number; cells: number }) {
  return (
    <tr data-blank="1">
      <td>{serial}</td>
      {Array.from({ length: cells }, (_, i) => (
        <td key={i} />
      ))}
    </tr>
  );
}

export function SummaryGrid({
  result,
  rows,
  onDrill,
  gridRef,
  searching = false,
}: {
  result: StockResult;
  rows: StockRow[];
  onDrill: (row: StockRow, column: Column) => void;
  gridRef: React.RefObject<HTMLTableElement | null>;
  /**
   * A name search binds the filtered rows as they are (NextDm RP_STOCK.cs:3813-3889): no serial numbers, no empty line and no
   * "Total :" row, and the outward pair reads OutPcs / OutWt.
   */
  searching?: boolean;
}) {
  const t = result.totals;
  return (
    <div className="panel" style={{ overflow: 'auto', maxHeight: '60vh' }}>
      <table className="grid dense" ref={gridRef} data-testid="stock-grid">
        <thead>
          <tr style={{ position: 'sticky', top: 0 }}>
            <th>SrNo</th>
            <th>Item Name</th>
            {DRILL_COLUMNS.flatMap((c) => [
              <th key={`${c.column}p`} className="num">
                {searching ? (c.searchCaption ?? c.caption)[0] : c.caption[0]}
              </th>,
              <th key={`${c.column}w`} className="num">
                {searching ? (c.searchCaption ?? c.caption)[1] : c.caption[1]}
              </th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.code}|${r.itType}`} data-row={r.code}>
              <td>{searching ? '' : i + 1}</td>
              <td>{r.name}</td>
              {DRILL_COLUMNS.flatMap((c) => [
                <td
                  key={`${c.column}p`}
                  className="num"
                  tabIndex={0}
                  data-col={`${c.column}-pcs`}
                  onDoubleClick={() => onDrill(r, c.column)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onDrill(r, c.column);
                  }}
                >
                  {blankZero(r[c.pcs], pcs)}
                </td>,
                <td
                  key={`${c.column}w`}
                  className="num"
                  tabIndex={0}
                  data-col={`${c.column}-wt`}
                  onDoubleClick={() => onDrill(r, c.column)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onDrill(r, c.column);
                  }}
                >
                  {blankZero(r[c.wt], wt)}
                </td>,
              ])}
            </tr>
          ))}
          {!searching && result.rows.length > 0 && (
            <BlankRow serial={rows.length + 1} cells={1 + DRILL_COLUMNS.length * 2} />
          )}
          {!searching && result.rows.length > 0 && (
            <tr data-total="1" style={{ fontWeight: 600 }}>
              <td>{rows.length + 2}</td>
              <td>Total :</td>
              {DRILL_COLUMNS.flatMap((c) => [
                <td key={`${c.column}p`} className="num" data-col={`${c.column}-pcs`}>
                  {blankZero(t[c.pcs], pcs)}
                </td>,
                <td key={`${c.column}w`} className="num" data-col={`${c.column}-wt`}>
                  {blankZero(t[c.wt], wt)}
                </td>,
              ])}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function MovementGrid({
  data,
  lotCaption,
  onZoom,
}: {
  data: MovementResult;
  lotCaption: boolean;
  /** Double click on a row opens its voucher (RP_STOCK.cs:5218). */
  onZoom?: (row: MovementRow) => void;
}) {
  const t = data.totals;
  return (
    <div className="panel" style={{ overflow: 'auto', maxHeight: '60vh' }}>
      <table className="grid dense" data-testid="stock-movements">
        <thead>
          <tr>
            <th>SrNo</th>
            <th>Vchtype</th>
            <th>Party Name</th>
            <th>VchNo</th>
            <th>VchDate</th>
            <th>{lotCaption ? 'Itm Lot' : 'TagNo'}</th>
            <th>ItName</th>
            <th className="num">Pcs</th>
            <th className="num">GrWt</th>
            <th className="num">NetWt</th>
            <th className="num">Fine</th>
            <th>Sign</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={i} data-vch={r.vchNo ?? ''} onDoubleClick={() => onZoom?.(r)}>
              <td>{i + 1}</td>
              <td>{r.vchType ?? ''}</td>
              <td>{r.partyName}</td>
              <td>{r.vchNo ?? ''}</td>
              <td>{formatDesktopDate(r.vchDate)}</td>
              <td>{lotCaption ? (r.itLot ?? '') : (r.tagNo ?? '')}</td>
              <td>{r.itName}</td>
              {/* DGV_VCH_CellFormatting: a zero in Pcs, GrWt, NetWt and Fine shows blank (RP_STOCK.cs:5062-5112), U150. */}
              <td className="num">{blankZero(r.pcs, pcs)}</td>
              <td className="num">{blankZero(r.gwt, wt)}</td>
              <td className="num">{blankZero(r.nwt, wt)}</td>
              <td className="num">{blankZero(r.fine, wt)}</td>
              <td>{r.sign}</td>
            </tr>
          ))}
          {data.rows.length > 0 && <BlankRow serial={data.rows.length + 1} cells={11} />}
          {data.rows.length > 0 && (
            <tr data-total="1" style={{ fontWeight: 600 }}>
              <td>{data.rows.length + 2}</td>
              {/* "Total :" stands in Party Name (RP_STOCK.cs:3219). */}
              <td />
              <td>Total :</td>
              <td colSpan={4} />
              <td className="num">{blankZero(t.pcs, pcs)}</td>
              <td className="num">{blankZero(t.gwt, wt)}</td>
              <td className="num">{blankZero(t.nwt, wt)}</td>
              <td className="num">{blankZero(t.fine, wt)}</td>
              <td />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
