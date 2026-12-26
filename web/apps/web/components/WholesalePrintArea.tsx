'use client';
import { openDocument } from '../lib/openDocument';
import type { WholesaleWorkflow } from '../lib/wholesaleVoucher';
import { WholesaleNewPrint } from './WholesaleHeaderBoxes';
import { WholesalePrintBar } from './WholesalePrintBar';

/**
 * The print controls in the action bar of the Wh Sales form. Wh Sales and Rate Cut (the same form on a RATE CUT book,
 * MDI_FORM.cs:8112-8118, WP-W1) have the print files, Set and the Print Menu (G14: TR_WH_SALE.cs:11929-11990,
 * :13654-13845), the box for a new print name and the Itm Img box; Wh Quotation prints its one layout.
 */
export function WholesalePrintArea({
  workflow,
  endpoint,
  coBook,
  vchNo,
  canPrint,
  busy,
  newPrint,
  pictures,
  onMessage,
}: {
  workflow: WholesaleWorkflow;
  endpoint: string;
  coBook: string;
  /** The saved voucher that is open, or blank. */
  vchNo: string;
  canPrint: boolean;
  busy: boolean;
  /** The box a double click on the form opens is showing (:17308-17312). */
  newPrint: boolean;
  /** The Itm Img box; null where the company does not have it (WH_BILL_IMG, :11830). */
  pictures: { on: boolean; set: (on: boolean) => void } | null;
  onMessage: (text: string, error?: boolean) => void;
}) {
  if (workflow === 'wholesale-quotation')
    return vchNo ? (
      <button
        type="button"
        className="ghost"
        onClick={() => {
          // TR_WH_SALE.cs:13658-13660. Server independently enforces the print right.
          if (!canPrint) return onMessage('You Have No Print Rights.....', true);
          openDocument(
            `/api/wholesale-quotations/${encodeURIComponent(vchNo)}/print?coBook=${encodeURIComponent(coBook)}&format=html`,
          );
        }}
        disabled={busy}
      >
        Print
      </button>
    ) : null;
  if (workflow === 'tour-sale') return null;
  return (
    <>
      {newPrint ? (
        <WholesaleNewPrint endpoint={endpoint} coBook={coBook} onMessage={onMessage} />
      ) : null}
      {pictures ? (
        <label>
          <input
            type="checkbox"
            checked={pictures.on}
            onChange={(event) => pictures.set(event.target.checked)}
          />{' '}
          Itm Img
        </label>
      ) : null}
      {vchNo ? (
        <WholesalePrintBar
          endpoint={workflow === 'rate-cut' ? '/rate-cut' : '/wholesale-sales'}
          coBook={coBook}
          vchNo={vchNo}
          canPrint={canPrint}
          pictures={pictures ? { on: pictures.on, clear: () => pictures.set(false) } : null}
          busy={busy}
          onMessage={onMessage}
        />
      ) : null}
    </>
  );
}
