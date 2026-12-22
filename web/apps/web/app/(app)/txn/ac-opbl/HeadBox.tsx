'use client';

/**
 * One of the three opening boxes (nOpAmt, nOpGoldFine, nOpSilverFine): digits and a point only (TR_AC_OPBL.cs:3221-3241), 12
 * characters (:1312, :1336, :1362); Enter shows the figure with its places and goes on to the Cr/Dr list (:3101-3150).
 */
export function HeadBox({
  id,
  value,
  places,
  readOnly,
  onChange,
  next,
}: {
  id: string;
  value: string;
  places: number;
  readOnly: boolean;
  onChange: (value: string) => void;
  /** The label of the Cr/Dr list after the box. */
  next: string;
}) {
  return (
    <input
      id={id}
      inputMode="decimal"
      maxLength={12}
      value={value}
      readOnly={readOnly}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ''))}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        e.preventDefault();
        if (!readOnly && value && Number.isFinite(Number(value)))
          onChange(Number(value).toFixed(places));
        document.querySelector<HTMLElement>(`select[aria-label="${next}"]`)?.focus();
      }}
      style={{ textAlign: 'right' }}
    />
  );
}
