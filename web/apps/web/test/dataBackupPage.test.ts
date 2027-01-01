import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = () => readFileSync(resolve(process.cwd(), 'app/(app)/backup/page.tsx'), 'utf8');
const panel = () =>
  readFileSync(resolve(process.cwd(), 'components/BackupRestorePanel.tsx'), 'utf8');

describe('Data Backup operator page source contract', () => {
  it('keeps the desktop-visible Backup-only controls and exact messages', () => {
    const text = source();
    expect(text).toContain('<h1>Backup Data</h1>');
    expect(text).toContain('Backup Path');
    expect(text).toContain('Select');
    expect(text).toContain('role="progressbar"');
    expect(text).toContain('Please Select Path and Try');
    expect(text).toContain('Backup Process Complete.');
    expect(text).toContain('aria-label="Backup recovery limitation"');
    // U103: plain wording for the operator, no developer terms. B12: the restore is released, so the notice says
    // who can use it and still claims no cover for the whole system.
    const flat = text.replace(/\s+/g, ' ');
    expect(flat).toContain(
      'This file is a copy of your company&apos;s data for safe-keeping. It does not replace the regular backup of the whole system, and it holds no passwords. An administrator can restore it with Restore Data.',
    );
    expect(text).not.toMatch(/JSON|integrity-checked|disaster-recovery/i);
    expect(text).toContain('<BackupRestorePanel />');
    expect(text).not.toMatch(/Dattach/i);
    expect(text).not.toMatch(/can be restored|restorable|disaster-recovery ready|certified/i);
    expect(text).not.toMatch(/logical-restore|server path|registry/i);
    expect(text.split('\n').length).toBeLessThan(300);
  });

  it('uses the guarded server filename and refuses before issuing a request', () => {
    const text = source();
    expect(text).toContain('await downloadBackup(');
    expect(readFileSync(resolve(process.cwd(), 'lib/backupDownload.ts'), 'utf8')).toContain(
      "getDownload('/backup', ",
    );
    expect(text).toContain('a.download = filename');
    expect(text).toContain('selectButton.current?.focus()');
    expect(text).toContain('if (!destinationSelected)');
    expect(text).toContain('useEffect(() =>');
    expect(text).toContain('}, [pathname]);');
    expect(text.indexOf('if (!destinationSelected)')).toBeLessThan(
      text.indexOf('await downloadBackup('),
    );
    expect(text).toContain('busyRef.current');
  });

  it('restores through a checked file, then the company code, password and reason (UT_BKP.cs:1253-1273, B12)', () => {
    const text = panel();
    // The desktop's refusal for a missing file, verbatim, before any request (UT_BKP.cs:1265).
    expect(text).toContain("const NO_FILE = 'Please Select Path and Try'");
    expect(text.indexOf('setMessage(NO_FILE)')).toBeLessThan(
      text.indexOf("'/backup/restore/preview'"),
    );
    expect(text).toContain('type="file"');
    expect(text).toContain('<BackupRestoreResult result={result} />');
    expect(
      readFileSync(resolve(process.cwd(), 'components/BackupRestoreResult.tsx'), 'utf8'),
    ).toContain('Restore Process Complete.');
    // Check first, then restore; the apply carries the typed code, the password and the reason.
    expect(text.indexOf("'/backup/restore/preview'")).toBeLessThan(
      text.indexOf("'/backup/restore',"),
    );
    expect(text).toContain('Company code (');
    expect(text).toContain('Your password');
    expect(text).toContain('preview.reasonMinLength');
    expect(text).toContain('code === preview.archive.company');
    // Administrators only, as on the server; no path is read, sent or stored; no Dattach.
    expect(text).toContain("get<{ isAdmin: boolean; shopState?: string }>('/me')");
    expect(text).toContain('setAdmin(me.isAdmin && !isBackupOnly(me.shopState))');
    expect(text).toContain('if (!admin) return null');
    expect(text).not.toMatch(/Dattach|logical-restore|localStorage|sessionStorage/i);
    expect(text.split('\n').length).toBeLessThan(400);
  });

  it('words every message the operator can read in plain language and states no size of its own (U103, B12 review)', () => {
    // The server owns the size limit (DATACARE_COMPANY_BACKUP_MAX_BYTES) and may change it, so the panel names no
    // number; and no message talks about the file format.
    const strings = [...panel().matchAll(/(['`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)]
      .map((match) => match[2]!)
      .filter((value) => /\s/.test(value) && /[A-Za-z]{3}/.test(value));
    expect(strings.some((value) => value.includes('could not be read'))).toBe(true);
    for (const value of strings) {
      expect(value, value).not.toMatch(/\bJSON\b|\b\d+\s?(?:MB|MiB|GB)\b|\$\{LIMIT/i);
    }
    expect(panel()).not.toMatch(/\bLIMIT_MB\b/);
  });
});
