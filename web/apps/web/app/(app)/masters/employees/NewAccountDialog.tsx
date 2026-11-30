'use client';
import { useEffect, useRef, useState } from 'react';
import { get, post, ApiError } from '../../../../lib/api';

/**
 * "Create an account" from the Employee account help (G32, Q13: a modal).
 *
 * Desktop: F1 in the account help (MS_HELP.cs:2240-2253) sets MsCreat; MS_EMP then opens the Party master with the
 * account group 10 (MS_EMP.cs:1659-1665, `MsGrCode = "10"`), and when the Party master is saved, MS_EMP_Activated copies
 * the new account's code and name into the Employee boxes (:1178-1190). The web does the same in a modal: the new
 * account is saved through the Party master's own create route (all its rules and messages apply), with group 10 and
 * the next free code, and its code and name come back to the Employee screen.
 */
type Created = { code: string; name: string };

export function NewAccountDialog({
  onCreated,
  onClose,
}: {
  onCreated: (account: Created) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameBox = useRef<HTMLInputElement>(null);
  useEffect(() => nameBox.current?.focus(), []);

  async function save() {
    setError('');
    setBusy(true);
    try {
      const listing = await get<{ nextCode: string }>('/masters/party-master');
      const saved = await post<Created>('/masters/party-master', {
        code: listing.nextCode,
        name: name.trim().toUpperCase().replace(/'/g, ''),
        group: '10', // MS_EMP.cs:1659-1665
        mobile: mobile.trim(),
      });
      onCreated({ code: saved.code, name: saved.name });
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.status === 403
            ? 'You Have No Rights.....'
            : e.body?.message || e.body?.detail || e.body?.error || e.message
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
      aria-label="New Account"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        } else if (e.key === 'Enter' && !busy && (e.target as HTMLElement).tagName === 'INPUT') {
          e.preventDefault();
          void save();
        }
      }}
    >
      <div className="panel" style={{ minWidth: 380 }}>
        <h2>New Account</h2>
        {error && (
          <div className="msg err" role="alert">
            {error}
          </div>
        )}
        <div className="field">
          <label htmlFor="new-account-name">Account Name</label>
          <input
            id="new-account-name"
            ref={nameBox}
            value={name}
            maxLength={50}
            onChange={(e) => setName(e.target.value.toUpperCase().replace(/'/g, ''))}
          />
        </div>
        <div className="field">
          <label htmlFor="new-account-mobile">Mobile No</label>
          <input
            id="new-account-mobile"
            value={mobile}
            maxLength={15}
            onChange={(e) => setMobile(e.target.value)}
          />
        </div>
        <div className="muted" style={{ margin: '6px 0' }}>
          Account Group 10, as the desktop opens the Party master from this help.
        </div>
        <div className="toolbar">
          <button type="button" className="primary" onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
