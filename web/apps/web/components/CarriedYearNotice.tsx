'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { onYearCarried } from '../lib/carriedYear';

const BALANCE_TRFR = '/company/balance-transfer';

/**
 * B326: said after a voucher of a year that was already carried is saved, changed or deleted. It stays until it is
 * closed or Balance TrFr is opened, and it never takes the cursor from the entry.
 */
export function CarriedYearNotice({ coYear }: { coYear: string | null }) {
  const [year, setYear] = useState<string | null>(null);
  const pathname = usePathname();
  useEffect(() => onYearCarried(setYear), []);
  useEffect(() => {
    if (pathname === BALANCE_TRFR) setYear(null);
  }, [pathname]);
  if (!year) return null;
  return (
    <div className="msg" role="status" data-testid="carried-year-notice">
      The balances of {coYear} were already carried to {year}. Run Company &gt; Balance TrFr again,
      so that {year} opens with this change.{' '}
      <button type="button" tabIndex={-1} onClick={() => setYear(null)}>
        Close
      </button>
    </div>
  );
}
