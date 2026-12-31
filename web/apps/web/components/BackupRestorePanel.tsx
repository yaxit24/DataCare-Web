'use client';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { get, post, ApiError } from '../lib/api';
import * as uploads from '../lib/backupUpload';
import { abandonEntries, mayClosePage } from '../lib/keptScreens';

/**
 * Company → Data Backup, Restore (B12, WP-C3; docs/handbook/web/desktop-adaptations.md "Data Backup restore").
 *
 * The desktop keeps a Restore button on UT_BKP that is never shown (UT_BKP.cs:859). Its handler refuses without the
 * Print right (:1258-1261) and without a chosen file, "Please Select Path and Try" (:1264-1267), then restores the
 * company database from the chosen file (:1271). The web restores the file Backup Data downloads, for
 * administrators: the file is sent to the server once, in parts (lib/backupUpload.ts), and checked first, then the company code, the operator's own password and a reason are
 * asked for, as the company reset does. The server enforces every check; this panel only collects and explains them.
 */
interface Preview {
  archive: {
    company: string;
    companyName: string;
    generatedAt: string;
    checksum: string;
    tables: number;
    rows: number;
  };
  current: { rows: number };
  changes: { table: string; now: number; backup: number }[];
  logins: { removed: number };
  tenantConfig: { tables: number; rows: number };
  reasonMinLength: number;
}
interface Result {
  runId: string;
  company: string;
  restored: number;
  cleared: number;
  archived: number;
  keptSecrets: number;
  tenantConfig: { loaded: Record<string, number>; kept: string[] };
}

const NO_FILE = 'Please Select Path and Try'; // UT_BKP.cs:1265
const COMPLETE = 'Restore Process Complete.'; // the Backup button's "Backup Process Complete." (UT_BKP.cs:1250)
const MAX_CHANGES = 6;
const count = (n: number) => n.toLocaleString('en-IN');
const percent = (share: number) => `${Math.floor(share * 100)}%`;
const when = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;
const errorText = (e: unknown): string =>
  e instanceof ApiError
    ? String(e.body?.message || e.body?.error || e.message)
    : String((e as Error).message);

function ConfirmDialog(props: {
  preview: Preview;
  onCancel: () => void;
  onRestore: (input: { coCode: string; password: string; reason: string }) => Promise<void>;
}) {
  const { preview } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal(); // the rest of the page is inert while it is open
    return () => dialog.close();
  }, []);
  const ready =
    code === preview.archive.company &&
    password.length > 0 &&
    reason.trim().length >= preview.reasonMinLength &&
    !busy;
  const trap = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape') event.stopPropagation(); // the page's Esc belongs to the Backup panel
    if (event.key !== 'Tab') return;
    const controls = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled])',
      ),
    );
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await props.onRestore({ coCode: code, password, reason });
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <dialog
      ref={ref}
      aria-labelledby="backup-restore-confirm-title"
      onKeyDown={trap}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) props.onCancel();
      }}
      style={{ width: 'min(520px, 92vw)', padding: 20, borderRadius: 8 }}
    >
      <h2 id="backup-restore-confirm-title">Confirm restore</h2>
      <p>
        This replaces all {count(preview.current.rows)} rows now in company{' '}
        {preview.archive.company} — {preview.archive.companyName} (every year and location) with the{' '}
        {count(preview.archive.rows)} rows of the backup taken {when(preview.archive.generatedAt)}.
        Type the company code to confirm.
      </p>
      <div className="field">
        <label htmlFor="backup-restore-code">Company code ({preview.archive.company})</label>
        <input
          id="backup-restore-code"
          autoFocus
          autoComplete="off"
          maxLength={2}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="backup-restore-password">Your password</label>
        <input
          id="backup-restore-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="backup-restore-reason">
          Reason (at least {preview.reasonMinLength} characters)
        </label>
        <textarea
          id="backup-restore-reason"
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="msg err">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" className="ghost" disabled={busy} onClick={props.onCancel}>
          Cancel
        </button>
        <button type="button" className="danger" disabled={!ready} onClick={submit}>
          {busy ? 'Restoring…' : `Restore company ${preview.archive.company}`}
        </button>
      </div>
    </dialog>
  );
}

export function BackupRestorePanel() {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState<string>('');
  const [sent, setSent] = useState<number | null>(null);
  /** The file on the server, for as long as it is there, and the file it was sent from. */
  const upload = useRef<{ id: string; file: File } | null>(null);
  const sending = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const restoreButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let active = true;
    void get<{ isAdmin: boolean }>('/me')
      .then((me) => active && setAdmin(Boolean(me.isAdmin)))
      .catch(() => active && setAdmin(false));
    return () => {
      active = false;
    };
  }, []);
  /** Forgets the file that was sent; the server deletes it. */
  const discard = () => {
    sending.current?.abort();
    if (upload.current) uploads.cancelUpload(upload.current.id);
    upload.current = null;
  };
  useEffect(() => discard, []);
  useEffect(() => uploads.deleteOnLeave(), []);
  useEffect(() => {
    if (preview) restoreButton.current?.focus();
  }, [preview]);
  if (!admin) return null; // the desktop hides Restore (UT_BKP.cs:859); the server refuses anyone but an administrator

  async function check() {
    if (busy) return;
    setMessage('');
    setPreview(null);
    setResult(null);
    if (!file) {
      setMessage(NO_FILE);
      fileInput.current?.focus();
      return;
    }
    setBusy(true);
    sending.current = null;
    try {
      if (!(await uploads.looksLikeBackup(file)))
        throw new Error(
          'This file is not a DataCare company backup: it could not be read. Nothing was changed.',
        );
      if (upload.current?.file !== file) {
        discard();
        sending.current = new AbortController();
        setSent(0);
        const id = await uploads.uploadBackupFile(file, setSent, sending.current.signal);
        upload.current = { id, file };
        setSent(null);
      }
      setPreview(await onUpload<Preview>('preview', '/backup/restore/preview'));
    } catch (e) {
      if (!sending.current?.signal.aborted) setMessage(errorText(e));
    } finally {
      setSent(null);
      setBusy(false);
    }
  }

  /** Runs a step on the sent file. When the server no longer has it, the next Check File sends it again. */
  const onUpload = <T extends object>(step: 'preview' | 'restore', path: string, answers = {}) =>
    uploads
      .runOnUpload<T>(
        step,
        (uploadId) => post<T>(path, { uploadId, ...answers }),
        upload.current?.id ?? '',
      )
      .catch((e) => {
        if (uploads.uploadIsGone(e)) upload.current = null;
        throw e;
      });

  async function restore(input: { coCode: string; password: string; reason: string }) {
    const done = await onUpload<Result>('restore', '/backup/restore', input);
    upload.current = null; // the server deleted the file with the restore
    setConfirming(false);
    setResult(done);
    setPreview(null);
  }

  return (
    <section className="panel" aria-labelledby="backup-restore-title" aria-busy={busy}>
      <h2 id="backup-restore-title">Restore Data</h2>
      <p>
        Brings this company back to a backup made with Backup Data. The file is checked first;
        nothing changes until you confirm.
      </p>
      <div className="field">
        <label htmlFor="backup-restore-file">Backup File</label>
        <input
          id="backup-restore-file"
          ref={fileInput}
          type="file"
          accept=".gz,.json,application/gzip,application/json"
          disabled={busy}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setPreview(null);
            setResult(null);
            setMessage('');
            discard();
          }}
        />
      </div>
      {busy && (
        <progress
          role="progressbar"
          aria-label="Restore progress"
          {...(sent === null
            ? { 'aria-valuetext': 'Checking the file' }
            : { value: sent, max: 1, 'aria-valuetext': `Sending the file: ${percent(sent)}` })}
        />
      )}
      {busy && <p>{sent === null ? 'Checking the file…' : `Sending the file… ${percent(sent)}`}</p>}
      <div className="row">
        <button type="button" className="ghost" disabled={busy} onClick={check}>
          Check File
        </button>
        {sent !== null && (
          <button type="button" className="ghost" onClick={discard}>
            Stop Sending
          </button>
        )}
      </div>
      {message && (
        <p className="msg err" role="alert">
          {message}
        </p>
      )}
      {preview && (
        <div data-testid="backup-restore-preview">
          <p>
            Backup of company <strong>{preview.archive.company}</strong> —{' '}
            <strong>{preview.archive.companyName}</strong>, taken{' '}
            {when(preview.archive.generatedAt)}: {count(preview.archive.rows)} rows. Now:{' '}
            {count(preview.current.rows)} rows.
          </p>
          {preview.changes.length > 0 ? (
            <table className="grid dense" aria-label="Tables that differ from the backup">
              <thead>
                <tr>
                  <th>Table</th>
                  <th className="num">Now</th>
                  <th className="num">Backup</th>
                </tr>
              </thead>
              <tbody>
                {preview.changes.slice(0, MAX_CHANGES).map((entry) => (
                  <tr key={entry.table}>
                    <td>{entry.table}</td>
                    <td className="num">{count(entry.now)}</td>
                    <td className="num">{count(entry.backup)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>
              The row counts already match this backup; a restore puts the rows back as they were.
            </p>
          )}
          {preview.changes.length > MAX_CHANGES && (
            <p>and {preview.changes.length - MAX_CHANGES} more tables.</p>
          )}
          <ul>
            {preview.logins.removed > 0 && (
              <li>
                {preview.logins.removed} login(s) that exist now are not in this backup and will be
                removed.
              </li>
            )}
            <li>
              Passwords and integration keys are not kept in a backup: the ones in use now stay.
            </li>
            <li>
              Menus, states and other settings shared by every company are loaded only into tables
              that are empty.
            </li>
            <li>The rows it replaces are kept in a protected archive; support can recover them.</li>
          </ul>
          <button
            ref={restoreButton}
            type="button"
            className="danger"
            onClick={() => {
              if (mayClosePage('The restore')) setConfirming(true);
            }}
          >
            Restore…
          </button>
        </div>
      )}
      {result && (
        <div data-testid="backup-restore-result">
          <p className="msg ok" role="status">
            {COMPLETE}
          </p>
          <p>
            Company {result.company}: {count(result.restored)} rows restored in place of{' '}
            {count(result.cleared)}. The replaced rows are in the protected archive (restore run{' '}
            {result.runId}); {result.keptSecrets} password(s) and key(s) were kept. Reload the page
            before you continue.
          </p>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              abandonEntries();
              window.location.reload();
            }}
          >
            Reload
          </button>
        </div>
      )}
      {confirming && preview && (
        <ConfirmDialog
          preview={preview}
          onCancel={() => setConfirming(false)}
          onRestore={restore}
        />
      )}
    </section>
  );
}
