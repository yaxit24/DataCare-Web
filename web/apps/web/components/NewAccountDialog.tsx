'use client';
import { useEffect, useRef, useState } from 'react';
import { get, ApiError } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import { voucherMnemonicOf } from '../lib/voucherMnemonics';

/**
 * "Create an account" from an account help (G32, Q13: a modal).
 *
 * Desktop: F1 in the account help (MS_HELP.cs:2240-2253) sets MsCreat; the form then opens the Party master with its
 * account group in `MsGrCode` (Employee and Purchase Rtn 10, MS_EMP.cs:1659-1665, TR_KR_ISU.cs:5832; Purchase 05,
 * TR_PURC.cs:14245-14267; Sales Order, Sales Return and Wh Sales 20, TR_SALE_ORD.cs:10452, TR_SALE_RTN.cs:15566,
 * TR_WH_SALE.cs:14555; the cash, bank and contra grids none), and when the Party master is saved the form's Activated
 * copies the new account's code and name into its boxes (MS_EMP.cs:1178-1190, TR_PURC.cs:13744-13757). The web does the
 * same in a modal, so the voucher being typed stays: the new account is saved through the Party master's own create
 * route (all its rules, rights and messages apply) with the next free code.
 */
type Created = { code: string; name: string };

export function NewAccountDialog({
  group = '',
  onCreated,
  onClose,
}: {
  /** The account group the desktop form hands over; the box can be typed over, as tAcGrCode can. */
  group?: string;
  onCreated: (account: Created) => void;
  onClose: () => void;
}) {
  const { post } = useScreenApi();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [groupCode, setGroupCode] = useState(group);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameBox = useRef<HTMLInputElement>(null);
  useEffect(() => nameBox.current?.focus(), []);
  // A window of its own on the desktop: the voucher behind it must not take Alt+P/S/C/D/X (see HelpDialog).
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      // Left open on a screen that waits (lib/keptScreens.ts), it holds no key.
      if (!voucherMnemonicOf(event) || !nameBox.current?.isConnected) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  async function save() {
    setError('');
    setBusy(true);
    try {
      const listing = await get<{ nextCode: string }>('/masters/party-master');
      const saved = await post<Created>('/masters/party-master', {
        code: listing.nextCode,
        name: name.trim().toUpperCase().replace(/'/g, ''),
        group: groupCode.trim(),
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
        // Modal: no key reaches the box or the grid behind it.
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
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
        <div className="field">
          <label htmlFor="new-account-group">Account Group</label>
          <input
            id="new-account-group"
            value={groupCode}
            maxLength={2}
            onChange={(e) => setGroupCode(e.target.value)}
          />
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
