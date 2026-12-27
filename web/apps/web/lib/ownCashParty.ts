import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { get } from './api';

/**
 * C13: the counter party a new voucher opens with, under the code this company has (WALKIN or 00045). A screen starts on
 * WALKIN; once the server answered, a party still untouched becomes the company's own. Read the ref to clear the form.
 */
export function useOwnCashParty(setAcCode: Dispatch<SetStateAction<string>>) {
  const cashParty = useRef('WALKIN');
  useEffect(() => {
    get<{ cashParty?: string | null }>('/sales/entry-helps')
      .then((r) => {
        cashParty.current = r.cashParty ?? '';
        setAcCode((code) => (code === 'WALKIN' ? cashParty.current : code));
      })
      .catch(() => {});
  }, [setAcCode]);
  return cashParty;
}
