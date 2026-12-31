'use client';

/**
 * WP-T1 (U14): the date F1 "user request" of the Purchase and Purchase Rtn screens. It posts to the User Request
 * utility, an Enterprise form, so the screens render it only when `userRequestOffered` says the running edition has
 * that form (lib/userRequestGate.ts); in Lite it is never mounted (desktop-adaptations.md).
 */
import { useEffect, useState } from 'react';
import { ApiError } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';

const errorText = (error: unknown): string =>
  error instanceof ApiError
    ? error.body?.message || error.body?.error || error.message
    : 'Request failed';
/**
 * U14: F1 on the voucher date of an OPENED voucher (EntryMode 'E') opens UT_USER_REQUEST with the book, voucher, user
 * and account filled in (TR_PURC.cs:14448-14455, TR_KR_ISU.cs:5750-5757). The request is the User Request utility's
 * (POST /utilities/user-requests); the reason is typed here.
 */
export function UserRequestDialog({
  open,
  onClose,
  coBook,
  vchNo,
  acCode,
}: {
  open: boolean;
  onClose: () => void;
  coBook: string;
  vchNo: string;
  acCode: string;
}) {
  const { post } = useScreenApi();
  const [remark, setRemark] = useState('');
  const [requestType, setRequestType] = useState<'E' | 'D'>('E');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setRemark('');
      setRequestType('E');
      setMessage(null);
    }
  }, [open]);
  if (!open) return null;
  async function send() {
    setBusy(true);
    setMessage(null);
    try {
      const answer = await post<{ message: string }>('/utilities/user-requests', {
        coBook,
        vchNo,
        acCode,
        remark,
        requestType,
      });
      setMessage({ ok: true, text: answer.message });
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div role="dialog" aria-label="User Request" className="panel" style={dialogStyle}>
      <h2 style={{ marginTop: 0 }}>User Request</h2>
      <div className="row">
        <div className="field">
          <label>Book Code</label>
          <input value={coBook} readOnly />
        </div>
        <div className="field">
          <label>Voucher Number</label>
          <input value={vchNo} readOnly />
        </div>
        <div className="field">
          <label>Account Code</label>
          <input value={acCode} readOnly />
        </div>
        <div className="field">
          <label htmlFor="purchase-request-type">Request Type</label>
          <select
            id="purchase-request-type"
            value={requestType}
            onChange={(e) => setRequestType(e.target.value as 'E' | 'D')}
          >
            <option value="E">Edit</option>
            <option value="D">Delete</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="purchase-request-remark">Reason / Remarks</label>
        <input
          id="purchase-request-remark"
          autoFocus
          maxLength={255}
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
        />
      </div>
      {message && (
        <div className={`msg ${message.ok ? 'ok' : 'err'}`} data-testid="purchase-user-request-msg">
          {message.text}
        </div>
      )}
      <div className="row">
        <button type="button" className="primary" disabled={busy || !remark.trim()} onClick={send}>
          Send Request
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

const dialogStyle: React.CSSProperties = {
  position: 'fixed',
  zIndex: 50,
  top: 120,
  left: '50%',
  transform: 'translateX(-50%)',
  width: 640,
  maxWidth: '95vw',
  boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
};
