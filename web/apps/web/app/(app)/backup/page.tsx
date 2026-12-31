'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ApiError, PageContextError, post } from '../../../lib/api';
import { downloadBackup, dropCopy, lastBackup, removeOldCopies } from '../../../lib/backupDownload';
import { BackupRestorePanel } from '../../../components/BackupRestorePanel';
import { abandonEntries, mayClosePage } from '../../../lib/keptScreens';
import { fetchCanPrint } from '../../../lib/formRights';
import { backupTaken, setBackupTaken } from '../../../lib/takeBackup';

const DESTINATION = 'Browser Save dialog';
const NO_PRINT_RIGHTS = 'You Have No Print Rights.....';
/** The web form of the Data Backup caption (formCatalog 'Utilities/Backup'). */
const BACKUP_FORM = 'Utilities/Backup';
const NOT_COMPLETE =
  'The backup did not finish: the file is not complete and was not saved. Check the connection and press Backup again.';

export default function BackupPage() {
  const pathname = usePathname();
  const router = useRouter();
  const [destinationSelected, setDestinationSelected] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The checksum of the file just made: Data Refresh asks for it before it repairs anything. */
  const [checksum, setChecksum] = useState('');
  /** Whole megabytes that have arrived. */
  const [received, setReceived] = useState(0);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const busyRef = useRef(false);
  const selectButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setChecksum('');
    setDestinationSelected(false);
    setMessage(null);
  }, [pathname]);

  useEffect(() => void removeOldCopies(), []);

  // USER_SET print right for Data Backup, read when the operator acts (UT_BKP: the Print right is checked first).
  function printRight(): Promise<boolean> {
    return fetchCanPrint(BACKUP_FORM);
  }

  /** BtnExit_Click (UT_BKP.cs:1126-1135): DC_Main.TakeBkp ends the program, else the form closes. */
  async function exit() {
    if (busyRef.current) return;
    if (!backupTaken()) return router.back();
    if (!mayClosePage('Exit')) return;
    await post('/auth/logout').catch(() => {});
    setBackupTaken(false);
    abandonEntries();
    window.location.assign('/login');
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
    setChecksum('');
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
    setReceived(0);
    try {
      const before = await lastBackup();
      const { blob, filename } = await downloadBackup((bytes) =>
        setReceived(Math.floor(bytes / 1_000_000)),
      );
      // The server records a file when its last row was taken. When it could not finish, the download ends early without
      // an error, and nothing was recorded: what arrived could never be restored, so it is not saved as a backup.
      const made = await lastBackup().catch(() => null);
      if (!made || made === before) {
        await dropCopy(blob);
        throw new Error(NOT_COMPLETE);
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      try {
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
      } finally {
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      setChecksum(made);
      setMessage({ kind: 'ok', text: 'Backup Process Complete.' });
    } catch (error) {
      setMessage({
        kind: 'err',
        // A refusal carries the desktop's text (UT_BKP.cs:1203-1207 "You Have No Print Rights.....").
        text:
          error instanceof ApiError && error.body?.message
            ? String(error.body.message)
            : error instanceof ApiError || error instanceof PageContextError
              ? error.message
              : NOT_COMPLETE,
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    // UT_BKP_KeyDown: Esc closes the form (UT_BKP.cs:1162-1168); the bar's E&xit does the same, or
    // ends the program when Yes at the "take backup now" question of Logout opened the screen (BtnExit_Click :1126-1135).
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
        passwords. An administrator can restore it with Restore Data.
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
        {busy && received > 0 && <p>Received {received.toLocaleString('en-IN')} MB</p>}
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
            onClick={() => void exit()}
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
        {checksum && (
          <p>
            Backup checksum (Data Refresh asks for it): <code>{checksum}</code>
          </p>
        )}
      </div>
      <BackupRestorePanel />
    </div>
  );
}
