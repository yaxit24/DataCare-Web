'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, get, post } from '../../../../lib/api';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';

/**
 * Company → Balance TrFr: the desktop BtmSchm form. Title is the menu caption (BtmSchm.cs:1947); "Transfer Year" shows
 * the first later YEAR_MAST year (:2085-2105), computed by the server and not typed; the Lite dataset buttons in the
 * desktop tab order (Ac Balence 1, Item Stock 2, Tag Stock 3, Sales Order 1155, Approval 1159; study §Screen; Bill Os
 * Trfr 1160, G207; Bill Orna Isu 1163, G208; Item Lot Trfr 1168, G209); Exit and Cancel. The first five ask "Are You Sure
 * To Data Transfer to Next Year ?" (:2729); the other three ask nothing (:4651-4671, :4987-4991, :5415-5419). Each answers
 * "Process Are Complete...." (:2755, :4849, :5443), except Bill Orna Isu, which shows only its caption "Orna Isu Panding"
 * (:4995). Esc closes (:2692-2695). The desktop's Delete and Print are empty (:2699-2723) and its other buttons belong to
 * menus outside Lite, so none is shown.
 *
 * With no later year the form says "There Are Not Found New Year Please Creat New Year And Try...." (Activated,
 * NextDm BtmSchm.cs:2033-2066) and the buttons stay live with the focus on Ac Balence, as on the desktop (U275). A
 * button then asks its question as usual; Yes repeats the no-year message and writes nothing, where the desktop would
 * run its statements against a year database that does not exist (desktop-adaptations.md, "Balance TrFr with no later
 * year").
 *
 * Deliberate differences: Cancel clears the messages but never blanks the Transfer Year (the desktop blanks it,
 * :2641-2652); a failed run shows its error instead of the completion text (weakness 9).
 */
const CONFIRM = 'Are You Sure To Data Transfer to Next Year ?';
const NO_YEAR = 'There Are Not Found New Year Please Creat New Year And Try....';

interface Context {
  fromYear: string;
  toYear: string | null;
  opDate: string | null;
  clDate: string | null;
  message: string | null;
}
interface RunResult {
  dataset: string;
  toYear: string;
  rows: number;
  message: string;
  /** U494 (decided by the Mac, 1 Jan 2027; not on the desktop): parties whose balance stays in the closing year. */
  leftBehind?: string[];
}

/**
 * The Lite buttons in the desktop tab order; `confirm` where the desktop asks its YesNo question first; `step` is the
 * caption lblBook takes while the dataset runs (BtmSchm.cs:2714, :2858, :2254, :2948, :3974, :4609, :4820, :5248).
 */
const DATASETS: ReadonlyArray<{ key: string; label: string; confirm: boolean; step: string }> = [
  // BtnAcBalence.Text = "Ac Balence" (NextDm BtmSchm.cs:1334), the desktop's spelling.
  { key: 'ac-balance', label: 'Ac Balence', confirm: true, step: 'Party Opning' },
  { key: 'item-stock', label: 'Item Stock', confirm: true, step: 'Item Opning' },
  { key: 'tag-stock', label: 'Tag Stock', confirm: true, step: 'Tag Transfer' },
  { key: 'sales-order', label: 'Sales Order', confirm: true, step: 'Sales Order' },
  { key: 'approval', label: 'Approval', confirm: true, step: 'Approvel Isu' },
  // btnBillOs_Click (BtmSchm.cs:4651-4671) runs at once; the web counts the bills still owed and writes nothing (G207).
  { key: 'bill-os', label: 'Bill Os Trfr', confirm: false, step: 'Bill Wise Os' },
  // BtnBillOrnaIsu_Click (:4987-5012): shown for every company (the designer never hides it, :1664-1672; Load only shows it
  // for OS_BILL_ORNA_ISU 'N', :2081-2084), no question, no message box; it counts the bills whose ornament is not yet
  // issued and writes nothing (G208).
  { key: 'bill-orna-isu', label: 'Bill Orna Isu', confirm: false, step: 'Orna Isu Panding' },
  // btnLotTrfr_Click (:5415-5419) runs at once; the web counts the lots with pieces left and writes nothing (G209).
  { key: 'item-lot', label: 'Item Lot Trfr', confirm: false, step: 'Lot Transfer' },
];

const errText = (e: unknown): string =>
  e instanceof ApiError
    ? e.body?.message || e.body?.error || e.message
    : e instanceof Error
      ? e.message
      : 'The transfer failed.';

export default function BalanceTransferPage() {
  const router = useRouter();
  const { coYear } = useBusinessScope();
  const [ctx, setCtx] = useState<Context | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [left, setLeft] = useState<string[]>([]);
  const firstButton = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(async () => {
    try {
      const c = await get<Context>('/balance-transfer');
      setCtx(c);
      if (c.message) setMsg({ kind: 'err', text: c.message });
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    }
  }, []);

  useEffect(() => {
    setCtx(null);
    setMsg(null);
    void load();
  }, [coYear, load]);

  useEffect(() => {
    if (ctx) firstButton.current?.focus();
  }, [ctx]);

  async function runDataset(key: string, confirm: boolean) {
    if (!ctx || busy) return;
    if (confirm && !window.confirm(CONFIRM)) return;
    if (!ctx.toYear) {
      // No year to transfer into: nothing is written; the form says again what it said on open.
      setMsg({ kind: 'err', text: ctx.message ?? NO_YEAR });
      return;
    }
    setBusy(key);
    setMsg(null);
    setLeft([]);
    try {
      const result = await post<RunResult>(`/balance-transfer/${key}`, { toYear: ctx.toYear });
      setMsg({ kind: 'ok', text: result.message });
      setLeft(result.leftBehind ?? []);
    } catch (e) {
      setMsg({ kind: 'err', text: errText(e) });
    } finally {
      setBusy(null);
    }
  }

  const onScreenKeyDown = (event: ScreenKeyEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    // A run in progress is not aborted by Esc (cases.md keyboard.esc-closes); the page leaves after it ends.
    if (!busy) router.back();
  };
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);

  const disabled = !ctx || busy !== null;
  const running = DATASETS.find((d) => d.key === busy);
  return (
    <div ref={screenRef} onKeyDown={onScreenKeyDown} data-testid="balance-transfer-screen">
      <h1>Balance TrFr</h1>
      {msg && (
        <div className={`msg ${msg.kind}`} role={msg.kind === 'err' ? 'alert' : 'status'}>
          {msg.text}
        </div>
      )}
      {left.length > 0 && (
        <p data-testid="balance-transfer-left-behind">
          Not carried, because the group is not a party group: {left.join(', ')}
        </p>
      )}
      {running && (
        <div className="panel" role="status">
          {running.step} <progress aria-label={`${running.step} progress`} />
        </div>
      )}
      <div className="panel">
        <div className="field" style={{ maxWidth: 220 }}>
          <label htmlFor="balance-transfer-year">Transfer Year</label>
          <input
            id="balance-transfer-year"
            value={ctx?.toYear ?? ''}
            readOnly
            tabIndex={-1}
            style={{ textAlign: 'center' }}
          />
        </div>
        <div className="toolbar" data-testid="balance-transfer-buttons">
          {DATASETS.map((d, i) => (
            <button
              key={d.key}
              type="button"
              className="primary"
              ref={i === 0 ? firstButton : undefined}
              disabled={disabled}
              onClick={() => void runDataset(d.key, d.confirm)}
            >
              {busy === d.key ? `${d.label}…` : d.label}
            </button>
          ))}
        </div>
      </div>
      <div className="toolbar">
        <button
          type="button"
          className="ghost"
          onClick={() => router.back()}
          disabled={busy !== null}
        >
          Exit
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            // CLEAR_DATA empties the Transfer Year (BtmSchm.cs:2564-2583; BTR-010); opening the screen reads it again.
            setCtx((c) => c && { ...c, toYear: '' });
            setMsg(null);
            setLeft([]);
          }}
          disabled={busy !== null}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
