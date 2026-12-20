'use client';
import { LookupPicker } from './LookupPicker';
import { useGridKeyboard } from './GridKeyboard';
import {
  blankIssuedLine,
  editIssuedLine,
  issuedLineFromTag,
  type IssuedLine,
  type IssuedPreview,
} from '../lib/saleReturnIssued';

/**
 * G202: the Sales Return's top grid, the items handed out on the same voucher (TR_SALE_RTN MSG_CLEAR,
 * TR_SALE_RTN.cs:5867-6050), in the Lite column order of the desktop screen: TagNo, ItCode, ItName, Design, Size, HmId,
 * Pcs, GrWt, OthWt, NetWt, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt, and the row's net. A tag picked from stock
 * fills the row (:8861-9097); a typed item takes its name from the item master. The Total row sums what the desktop's
 * MSG_TOT sums (:6051-6113). Arrows move between cells; Enter in the last cell adds a row (the shared grid keyboard).
 */
// Narrow cells so most of the desktop's columns fit at 1366 x 768; the panel scrolls sideways like the desktop grid.
const WIDTHS: Record<string, number> = { sm: 40, md: 54, lg: 64 };
const num = (value: string) => Number(value || 0) || 0;
const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const weight = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function SaleReturnIssuedGrid({
  lines,
  previews,
  onChange,
  companyLabourCode,
}: {
  lines: IssuedLine[];
  previews: IssuedPreview[];
  onChange: (lines: IssuedLine[]) => void;
  /** CO_SET.LBR_TYPE, the LType a new row starts with (MSG CommPassAdd). */
  companyLabourCode: string;
}) {
  const set = (row: number, next: IssuedLine) =>
    onChange(lines.map((line, index) => (index === row ? next : line)));
  const edit = (row: number, key: keyof IssuedLine, value: string) =>
    set(row, editIssuedLine(lines[row]!, key, value));
  const handleKey = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: () => onChange([...lines, blankIssuedLine(companyLabourCode)]),
    onRemoveRow: (row) => {
      onChange(
        lines.length === 1
          ? [blankIssuedLine(companyLabourCode)]
          : lines.filter((_, index) => index !== row),
      );
      return true;
    },
    onEscape: () => {},
  });
  const input = (row: number, key: keyof IssuedLine, label: string, size = 'md', right = true) => (
    <input
      aria-label={`${label} given row ${row + 1}`}
      value={String(lines[row]![key] ?? '')}
      onChange={(event) => edit(row, key, event.target.value)}
      style={{ width: WIDTHS[size], textAlign: right ? 'right' : 'left' }}
      inputMode={right ? 'decimal' : undefined}
    />
  );
  const total = (pick: (line: IssuedLine, index: number) => number) =>
    lines.reduce((sum, line, index) => sum + pick(line, index), 0);
  return (
    <div className="panel" style={{ overflow: 'auto' }} data-testid="sale-return-issued">
      <h2>
        Items Given{' '}
        <span className="muted">— new items handed out on this voucher (Ac Dr Amt)</span>
      </h2>
      {/* U02: MSG (TR_SALE_RTN.cs:2542, 1158x84) scrolls in its own box (with its Total row, at least 108 px). */}
      <div className="desk-items">
        <table
          className="grid"
          onKeyDown={handleKey}
          aria-label="Items given"
          style={{ fontSize: 13 }}
        >
          <thead>
            <tr>
              <th>Sr</th>
              <th>TagNo</th>
              <th>ItCode</th>
              <th>ItName</th>
              <th>Design</th>
              <th>Size</th>
              <th>HmId</th>
              <th className="num">Pcs</th>
              <th className="num">GrWt</th>
              <th className="num">OthWt</th>
              <th className="num">NetWt</th>
              <th className="num">ItRate</th>
              <th className="num">ItAmt</th>
              <th>LType</th>
              <th className="num">LbrRate</th>
              <th className="num">LbrAmt</th>
              <th className="num">OthAmt</th>
              <th className="num">NetAmt</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, row) => {
              const preview = previews[row] ?? { metal: 0, labour: 0, labourRate: 0, net: 0 };
              return (
                <tr key={row}>
                  <td>{row + 1}</td>
                  <td>
                    {/* A tag must be in stock now (the desktop's tag help lists the location's stock, :8842). */}
                    <LookupPicker
                      entity="available-tags"
                      value={line.tagNo}
                      onChange={(value) => set(row, { ...line, tagNo: value, vchSrno: '' })}
                      onPick={(tag) =>
                        set(
                          row,
                          issuedLineFromTag(
                            line,
                            tag as unknown as Record<string, unknown>,
                            companyLabourCode,
                          ),
                        )
                      }
                      ariaLabel={`TagNo given row ${row + 1}`}
                      placeholder="loose"
                      style={{ width: 76 }}
                    />
                  </td>
                  <td>
                    <LookupPicker
                      entity="items"
                      value={line.itCode}
                      onChange={(value) => set(row, { ...line, itCode: value })}
                      onPick={(item) =>
                        set(row, {
                          ...line,
                          itCode: String(item.code),
                          itName: String(item.name ?? ''),
                        })
                      }
                      ariaLabel={`ItCode given row ${row + 1}`}
                      style={{ width: 58 }}
                    />
                  </td>
                  <td>{input(row, 'itName', 'ItName', 'lg', false)}</td>
                  <td>{input(row, 'designNo', 'Design', 'sm', false)}</td>
                  <td>{input(row, 'itmSize', 'Size', 'sm', false)}</td>
                  <td>{input(row, 'huid', 'HmId', 'sm', false)}</td>
                  <td className="num">{input(row, 'pcs', 'Pcs', 'sm')}</td>
                  <td className="num">{input(row, 'grossWt', 'GrWt')}</td>
                  <td className="num">{input(row, 'otherWt', 'OthWt', 'sm')}</td>
                  <td className="num">{input(row, 'netWt', 'NetWt')}</td>
                  <td className="num">{input(row, 'rate', 'ItRate')}</td>
                  <td className="num">
                    <input
                      aria-label={`ItAmt given row ${row + 1}`}
                      value={line.metalAmount}
                      placeholder={preview.metal ? String(preview.metal) : ''}
                      onChange={(event) => edit(row, 'metalAmount', event.target.value)}
                      style={{ width: WIDTHS.lg, textAlign: 'right' }}
                      inputMode="decimal"
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`LType given row ${row + 1}`}
                      value={line.labourCode}
                      onChange={(event) => edit(row, 'labourCode', event.target.value)}
                    >
                      <option value="">-</option>
                      <option value="G">G</option>
                      <option value="N">N</option>
                      <option value="K">K</option>
                      <option value="P">P</option>
                    </select>
                  </td>
                  <td className="num">
                    <input
                      aria-label={`LbrRate given row ${row + 1}`}
                      value={line.labourRate}
                      placeholder={preview.labourRate ? String(preview.labourRate) : ''}
                      onChange={(event) => edit(row, 'labourRate', event.target.value)}
                      style={{ width: WIDTHS.md, textAlign: 'right' }}
                      inputMode="decimal"
                    />
                  </td>
                  <td className="num">
                    <input
                      aria-label={`LbrAmt given row ${row + 1}`}
                      value={line.labourAmount}
                      placeholder={preview.labour ? String(preview.labour) : ''}
                      onChange={(event) => edit(row, 'labourAmount', event.target.value)}
                      style={{ width: WIDTHS.md, textAlign: 'right' }}
                      inputMode="decimal"
                    />
                  </td>
                  <td className="num">{input(row, 'otherAmount', 'OthAmt', 'sm')}</td>
                  <td className="num" data-testid={`issued-net-${row + 1}`}>
                    {money(preview.net)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="danger"
                      aria-label={`Remove given row ${row + 1}`}
                      onClick={() =>
                        onChange(
                          lines.length === 1
                            ? [blankIssuedLine(companyLabourCode)]
                            : lines.filter((_, index) => index !== row),
                        )
                      }
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={7} className="num">
                Total :
              </td>
              <td className="num">{total((line) => num(line.pcs))}</td>
              <td className="num">{weight(total((line) => num(line.grossWt)))}</td>
              <td className="num">{weight(total((line) => num(line.otherWt)))}</td>
              <td className="num">{weight(total((line) => num(line.netWt)))}</td>
              <td></td>
              <td className="num">{money(total((_, index) => previews[index]?.metal ?? 0))}</td>
              <td></td>
              <td></td>
              <td className="num">{money(total((_, index) => previews[index]?.labour ?? 0))}</td>
              <td className="num">{money(total((line) => num(line.otherAmount)))}</td>
              <td className="num" data-testid="issued-net-total">
                {money(total((_, index) => previews[index]?.net ?? 0))}
              </td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="toolbar" style={{ marginTop: 6 }}>
        <button
          type="button"
          className="ghost"
          onClick={() => onChange([...lines, blankIssuedLine(companyLabourCode)])}
        >
          + Add item given
        </button>
      </div>
    </div>
  );
}
