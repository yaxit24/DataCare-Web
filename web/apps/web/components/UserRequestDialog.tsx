'use client';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';

/**
 * UT_USER_REQUEST opened from a voucher form (U14): F1 on the date of a saved voucher asks the administrator for an
 * edit or delete permission (TR_SALE_ORD.cs:10326-10332 sets MsReqBook / MsReqVch / MsReqUser / MsReqAc and shows the
 * dialog). The dialog has an "Edit Remark" box, Edit Request / Delete Request, Save and Exit (UT_USER_REQUEST.cs:290-340);
 * Save refuses a blank remark with the desktop text and says "Request Sent Successfully..." (:386-416). The request is
 * written by POST /utilities/user-requests (modules/utilities/userRequest.ts).
 */
export function UserRequestDialog({
  open,
  coBook,
  vchNo,
  acCode,
  onClose,
}: {
  open: boolean;
  coBook: string;
  vchNo: string;
  acCode: string;
  onClose: () => void;
}) {
  const { post } = useScreenApi();
  const [remark, setRemark] = useState('');
  const [type, setType] = useState<'E' | 'D'>('E');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const remarkRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!open) return;
    setRemark('');
    setType('E');
    setNote('');
    remarkRef.current?.focus();
  }, [open]);
  if (!open) return null;
  async function save() {
    if (!remark.trim()) {
      setNote('Please Insert Reseon For Edit Or Delete in Remarks...');
      remarkRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await post('/utilities/user-requests', { coBook, vchNo, acCode, remark, requestType: type });
      window.alert('Request Sent Successfully...');
      onClose();
    } catch (error) {
      setNote(
        error instanceof ApiError
          ? error.body?.message || error.body?.error || error.message
          : 'failed',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="User Request"
      className="modal-backdrop"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="panel modal">
        <h2>User Request</h2>
        <p className="muted">
          Book {coBook} · Voucher {vchNo}
        </p>
        <label htmlFor="user-request-remark">Edit Remark</label>
        <textarea
          id="user-request-remark"
          ref={remarkRef}
          value={remark}
          onChange={(event) => setRemark(event.target.value)}
          rows={3}
        />
        <div className="row">
          <label>
            <input type="radio" checked={type === 'E'} onChange={() => setType('E')} /> Edit Request
          </label>
          <label>
            <input type="radio" checked={type === 'D'} onChange={() => setType('D')} /> Delete
            Request
          </label>
        </div>
        {note && (
          <p className="msg err" role="alert">
            {note}
          </p>
        )}
        <div className="toolbar">
          <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
            Save
          </button>
          <button type="button" onClick={onClose}>
            Exit
          </button>
        </div>
      </div>
    </div>
  );
}
