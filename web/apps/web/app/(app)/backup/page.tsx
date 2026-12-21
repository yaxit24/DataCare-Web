'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ApiError, get, getDownload } from '../../../lib/api';
import { BackupRestorePanel } from '../../../components/BackupRestorePanel';

const DESTINATION = 'Browser Save dialog';
const NO_PRINT_RIGHTS = 'You Have No Print Rights.....';
/** The web form of the Data Backup caption (formCatalog 'Utilities/Backup'). */
const BACKUP_FORM = 'Utilities/Backup';

export default function BackupPage() {
  const pathname = usePathname();
  const router = useRouter();
  const [destinationSelected, setDestinationSelected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const busyRef = useRef(false);
  const selectButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setDestinationSelected(false);
    setMessage(null);
  }, [pathname]);

  async function printRight(): Promise<boolean> {
    try {
      const me = await get<{
        isAdmin: boolean;
        formActions: Record<string, { canPrint: boolean }> | null;
      }>('/me');
      return me.isAdmin || me.formActions?.[BACKUP_FORM]?.canPrint === true;
    } catch {
      return false;
    }
  }

  function selectDestination() {
    if (busyRef.current) return;
    setDestinationSelected(true);
    setMessage(null);
  }

  function cancel() {
    if (busyRef.current) return;
    setDestinationSelected(false);
    setMessage(null);
    selectButton.current?.focus();
  }

  async function backup() {
    if (busyRef.current) return;
    busyRef.current = true;
    setMessage(null);
    // BtnBkp_Click refuses without the Print right before it looks at the path (UT_BKP.cs:1203-1212, U162). The right
    // is the session's USER_SET row of Data Backup (the route checks it again).
    if (!(await printRight())) {
      busyRef.current = false;
      setMessage({ kind: 'err', text: NO_PRINT_RIGHTS });
      return;
    }
    if (!destinationSelected) {
      busyRef.current = false;
      setMessage({ kind: 'err', text: 'Please Select Path and Try' });
      selectButton.current?.focus();
      return;
    }

    setBusy(true);
    try {
      const { blob, filename } = await getDownload('/backup');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      try {
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
      } finally {
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setMessage({ kind: 'ok', text: 'Backup Process Complete.' });
    } catch (error) {
      setMessage({
        kind: 'err',
        // A refusal carries the desktop's text (UT_BKP.cs:1203-1207 "You Have No Print Rights.....").
        text:
          error instanceof ApiError && error.body?.message
            ? String(error.body.message)
            : error instanceof Error
              ? error.message
              : 'Could not download the company backup.',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    // UT_BKP_KeyDown: Esc closes the form (UT_BKP.cs:1162-1168); the bar's E&xit does the same (BtnExit_Click
    // :1126-1135; its Application.Exit branch runs only after the MDI "take backup now" prompt, which the web has not).
    <div
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || busyRef.current) return;
        if (document.querySelector('[role="dialog"]')) return;
        event.preventDefault();
        router.back();
      }}
    >
      <h1>Backup Data</h1>
      <aside className="msg err" aria-label="Backup recovery limitation">
        <strong>Please note:</strong> This file is a copy of your company&apos;s data for
        safe-keeping. It does not replace the regular backup of the whole system, and it holds no
        passwords. An administrator can restore it with Restore Data below.
      </aside>
      <div className="panel" aria-busy={busy}>
        <p>The browser Save dialog chooses the download location. No path is sent or stored.</p>
        <div className="field">
          <label htmlFor="backup-destination">Backup Path</label>
          <input
            id="backup-destination"
            value={destinationSelected ? DESTINATION : ''}
            placeholder="Select a download destination"
            readOnly
            tabIndex={-1}
          />
        </div>
        <button
          ref={selectButton}
          type="button"
          className="ghost"
          onClick={selectDestination}
          disabled={busy}
          autoFocus
        >
          Select
        </button>
        {busy && (
          <progress
            role="progressbar"
            aria-label="Backup progress"
            aria-valuetext="Preparing backup"
          />
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="primary" onClick={backup} disabled={busy}>
            Backup
          </button>
          <button type="button" className="ghost" onClick={cancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="ghost"
            data-mnemonic="exit"
            onClick={() => router.back()}
            disabled={busy}
          >
            E<u>x</u>it
          </button>
        </div>
        {message && (
          <p className={`msg ${message.kind}`} role={message.kind === 'err' ? 'alert' : 'status'}>
            {message.text}
          </p>
        )}
      </div>
      <BackupRestorePanel />
    </div>
  );
}
