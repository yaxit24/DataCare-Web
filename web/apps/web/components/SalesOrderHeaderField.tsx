'use client';
import { LookupPicker } from './LookupPicker';
import { DesktopDateInput } from './DesktopDateInput';
import { focusNext } from './focus';

const ACCOUNTS: Record<string, string> = { bankAc: 'bank', cardAc: 'card' };
const DATES = new Set(['deliveryDate', 'functionDate']);

/** The Order details fields that are more than a text box on TR_SALE_ORD. */
export const isSalesOrderHeaderField = (field: string): boolean =>
  field in ACCOUNTS || DATES.has(field) || field === 'empCode';

/**
 * One of those fields: the cheque and card account with the list of the desktop's groups (TR_SALE_ORD.cs:10930-10966),
 * the employee with its help (:10510-10543), and the delivery and function dates, checked on Enter (:11388-11406,
 * :11933-11951).
 */
export function SalesOrderHeaderField({
  id,
  field,
  label,
  value,
  coYear,
  onChange,
}: {
  id: string;
  field: string;
  label: string;
  value: string;
  coYear: string;
  onChange: (value: string) => void;
}) {
  if (DATES.has(field)) {
    const next = () => focusNext(document.getElementById(id)!);
    return (
      // A good date and a blank one go to the next box (SendKeys {TAB}, :11406, :11951).
      <span
        style={{ display: 'contents' }}
        onKeyDownCapture={(event) => {
          if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey) return;
          if (!(event.target instanceof HTMLInputElement) || /\d/.test(event.target.value)) return;
          event.preventDefault();
          event.stopPropagation();
          next();
        }}
      >
        <DesktopDateInput
          id={id}
          label={label}
          bare
          coYear={coYear}
          value={value}
          onChange={onChange}
          onAdvance={next}
        />
      </span>
    );
  }
  if (field === 'empCode')
    return (
      <LookupPicker
        id={id}
        entity="employees"
        ariaLabel={label}
        value={value}
        onChange={onChange}
        required
        resolveTypedCode
      />
    );
  return (
    <LookupPicker
      id={id}
      entity="accounts"
      searchPath={`/sales-orders/settlement-accounts?kind=${ACCOUNTS[field]}`}
      ariaLabel={label}
      value={value}
      onChange={onChange}
      resolveTypedCode
    />
  );
}
