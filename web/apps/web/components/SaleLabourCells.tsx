'use client';

/**
 * The Sales grid's LType (column 25) and LbrAmt (column 27) cells (G107, B120; TR_SALE.cs:8850-8866). LType is the labour
 * basis (G gross, N net, K per kg, P pieces); a blank row shows the company LBR_TYPE it takes (:9135). LbrAmt typed with
 * no Making/g is a fixed labour amount; otherwise it shows the computed amount as its placeholder.
 */
export function SaleLabourCells({
  row,
  lbrType,
  lbrAmt,
  companyType,
  computed,
  cellProps,
  onChange,
}: {
  row: number;
  lbrType: string;
  lbrAmt: string;
  companyType: string;
  computed: number;
  cellProps: (row: number, column: number) => Record<string, number>;
  onChange: (key: 'lbrType' | 'lbrAmt', value: string) => void;
}) {
  return (
    <>
      <td {...cellProps(row, 13)}>
        <select
          aria-label={`LType line ${row + 1}`}
          value={lbrType || companyType}
          onChange={(e) => onChange('lbrType', e.target.value)}
        >
          <option value="">-</option>
          {['G', 'N', 'K', 'P'].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </td>
      <td className="num" {...cellProps(row, 14)}>
        <input
          aria-label={`LbrAmt line ${row + 1}`}
          style={{ width: 64, textAlign: 'right' }}
          value={lbrAmt}
          placeholder={computed ? String(computed) : ''}
          onChange={(e) => onChange('lbrAmt', e.target.value)}
        />
      </td>
    </>
  );
}
