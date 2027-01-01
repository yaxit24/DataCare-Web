'use client';
import { BrandMark } from '../../components/BrandMark';
import { APP_NAME } from '@datacare/core';
import { useRef, useState } from 'react';
import { post, ApiError } from '../../lib/api';
import { PLAIN_TEXT } from '../../lib/plainErrors';
import { setBackupTaken } from '../../lib/takeBackup';
import { markCompanyOpened } from '../../components/DailyRateFirst';
import { useOperationLease } from '../../components/useOperationLease';

/** `byName`: the username alone finds the shop and what was open last (APP_MODE=saas), so there is no company to type. */
export default function LoginForm({ byName }: { byName: boolean }) {
  const [coCode, setCoCode] = useState('01');
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { beginOperation } = useOperationLease();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busyRef.current) return;
    const isCurrent = beginOperation();
    if (!isCurrent()) return;
    busyRef.current = true;
    setErr('');
    setBusy(true);
    try {
      const result = await post<{ forcedReset?: boolean; scope?: { coYear: string | null } }>(
        '/auth/login',
        {
          ...(byName ? {} : { coCode }),
          loginName,
          password,
        },
      );
      if (!isCurrent()) return;
      setBackupTaken(false); // a session that ended by itself leaves its mark in the tab
      const open = byName && result.scope?.coYear;
      if (open && !result.forcedReset) markCompanyOpened();
      window.location.assign(
        result.forcedReset ? '/password-change' : open ? '/dashboard' : '/select',
      );
    } catch (e) {
      if (!isCurrent()) return;
      // The code decides, not the error's text (which may already be a sentence, plainErrors.ts).
      const code = e instanceof ApiError ? e.body?.error : undefined;
      setErr(
        code === 'invalid-credentials'
          ? byName
            ? 'Wrong user name or password.'
            : 'Invalid company / user / password'
          : e instanceof ApiError
            ? (PLAIN_TEXT[code] ?? e.message)
            : 'login failed',
      );
    } finally {
      if (isCurrent()) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <BrandMark size={56} />
        <h1>{APP_NAME}</h1>
        <p className="muted" style={{ textAlign: 'center', marginTop: -8 }}>
          Jewellery ERP — sign in
        </p>
        {err && <div className="msg err">{err}</div>}
        {!byName && (
          <div className="field">
            <label>Company Code</label>
            <input
              aria-label="Company Code"
              value={coCode}
              onChange={(e) => setCoCode(e.target.value)}
              autoFocus
            />
          </div>
        )}
        <div className="field">
          <label>User</label>
          <input
            aria-label="User"
            value={loginName}
            onChange={(e) => setLoginName(e.target.value)}
            autoFocus={byName}
          />
        </div>
        <div className="field">
          <label>Password</label>
          <input
            aria-label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button className="primary" style={{ width: '100%', marginTop: 8 }} disabled={busy}>
          {busy ? 'Signing in…' : 'Sign In'}
        </button>
      </form>
    </div>
  );
}
