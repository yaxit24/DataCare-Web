'use client';
import Link from 'next/link';
import { signUpProblem, type SignUpInput } from '@datacare/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { markCompanyOpened } from '../../../components/DailyRateFirst';
import { ApiError, get, post } from '../../../lib/api';
import site from '../public.module.css';
import styles from './signup.module.css';

interface Options {
  years: string[];
  states: Array<{ code: string; name: string }>;
}
type Problem = { field: keyof SignUpInput | null; message: string };

const EMPTY: SignUpInput = {
  shopName: '',
  stateCode: '',
  gstin: '',
  coYear: '',
  metal: 'G',
  loginName: '',
  password: '',
  mobile: '',
  email: '',
  terms: false,
  inviteCode: '',
};

const FIRST_STEPS: ReadonlyArray<readonly [href: string, title: string, why: string]> = [
  ['/txn/daily-rate', 'Enter today’s rate', 'Bills take the gold and silver rate from it.'],
  ['/masters/companies?open=current', 'Add your address', 'It is printed on every bill.'],
  ['/txn/sales', 'Make your first bill', 'The usual items and taxes are there already.'],
];

/** One page, one button. The same check runs here and on the server, which has the last word. */
export function SignUpForm({ invited, code }: { invited: boolean; code: string }) {
  const [form, setForm] = useState<SignUpInput>({ ...EMPTY, inviteCode: code });
  const [options, setOptions] = useState<Options | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [ready, setReady] = useState<'signed-in' | 'made' | null>(null);
  const box = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    get<Partial<Options>>('/signup')
      .then(({ years, states }) => {
        if (!years?.length || !states?.length) throw new Error('no years or states');
        setOptions({ years, states });
        setForm((f) => ({ ...f, coYear: f.coYear || years[0]! }));
      })
      .catch(() =>
        setProblem({ field: null, message: 'The page could not be loaded. Please open it again.' }),
      );
  }, []);
  useEffect(() => {
    if (ready) done.current?.focus();
  }, [ready]);

  const refuse = (wrong: Problem) => {
    setProblem(wrong);
    const at = wrong.field && box.current?.elements.namedItem(wrong.field);
    if (at instanceof HTMLElement) at.focus();
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (invited && !form.inviteCode.trim())
      return refuse({ field: 'inviteCode', message: 'Enter your invitation code.' });
    const wrong = signUpProblem(form);
    if (wrong) return refuse(wrong);
    setProblem(null);
    setBusy(true);
    try {
      const { loginName } = await post<{ loginName: string }>('/signup', form);
      // The shop is there now, whatever happens to the sign-in.
      const signedIn = await post('/auth/login', { loginName, password: form.password }).then(
        () => true,
        () => false,
      );
      if (signedIn) markCompanyOpened();
      setReady(signedIn ? 'signed-in' : 'made');
    } catch (error) {
      const body = error instanceof ApiError ? error.body : null;
      refuse({
        field: body?.field ?? null,
        message:
          body?.message ??
          (error instanceof ApiError ? error.message : 'The shop could not be created. Try again.'),
      });
    } finally {
      setBusy(false);
    }
  }

  if (ready)
    return (
      <div className={styles.page} role="status">
        <h1 ref={done} tabIndex={-1}>
          {form.shopName.trim()} is ready
        </h1>
        <p>
          Your user name is <b>{form.loginName}</b>.
        </p>
        {ready === 'signed-in' ? (
          <ol className={styles.steps}>
            {FIRST_STEPS.map(([href, title, why]) => (
              <li key={href}>
                {/* A whole page load: the program starts with the new session. */}
                <a href={href}>{title}</a>
                <span>{why}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>
            <Link href="/login" className={site.button}>
              Sign in
            </Link>
          </p>
        )}
      </div>
    );

  const set = (key: keyof SignUpInput, value: string | boolean) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (problem?.field === key) setProblem(null);
  };
  const field = (key: keyof SignUpInput, label: string, control: ReactNode, hint?: string) => (
    <div className={styles.field}>
      <label htmlFor={`signup-${key}`}>{label}</label>
      {control}
      {problem?.field === key ? (
        <span id={`signup-${key}-note`} role="alert" className={styles.wrong}>
          {problem.message}
        </span>
      ) : (
        hint && <span id={`signup-${key}-note`}>{hint}</span>
      )}
    </div>
  );
  const common = (key: keyof SignUpInput) => ({
    id: `signup-${key}`,
    name: key,
    'aria-invalid': problem?.field === key,
    'aria-describedby': `signup-${key}-note`,
  });
  const text = (
    key: Exclude<keyof SignUpInput, 'terms'>,
    label: string,
    more: React.InputHTMLAttributes<HTMLInputElement> = {},
    hint?: string,
  ) =>
    field(
      key,
      label,
      <input
        {...common(key)}
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
        {...more}
      />,
      hint,
    );
  const choice = (
    key: Exclude<keyof SignUpInput, 'terms'>,
    label: string,
    choices: ReadonlyArray<readonly [value: string, label: string]>,
    hint?: string,
  ) =>
    field(
      key,
      label,
      <select {...common(key)} value={form[key]} onChange={(e) => set(key, e.target.value)}>
        {choices.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>,
      hint,
    );

  return (
    <form ref={box} className={styles.page} onSubmit={submit} noValidate>
      <h1>Create your shop</h1>
      <p>You can make your first bill right after this.</p>
      {invited && text('inviteCode', 'Invitation code', { autoComplete: 'off' })}
      <fieldset>
        <legend>Your shop</legend>
        {text('shopName', 'Name of the shop', { maxLength: 50, autoComplete: 'organization' })}
        {choice('stateCode', 'State', [
          ['', 'Choose…'],
          ...(options?.states ?? []).map((s) => [s.code, s.name] as const),
        ])}
        {text(
          'gstin',
          'GSTIN (if you have one)',
          { maxLength: 15, autoComplete: 'off', style: { textTransform: 'uppercase' } },
          'You can add it later.',
        )}
        {choice(
          'coYear',
          'Financial year',
          (options?.years ?? []).map((y) => [y, `April ${y.slice(0, 4)} to March ${y.slice(5)}`]),
        )}
        {choice('metal', 'You mainly sell', [
          ['G', 'Gold'],
          ['S', 'Silver'],
        ])}
      </fieldset>
      <fieldset>
        <legend>Your sign-in</legend>
        {text(
          'loginName',
          'User name',
          { maxLength: 15, autoComplete: 'username', autoCapitalize: 'none', spellCheck: false },
          'You sign in with this name. It can be in capitals or small letters.',
        )}
        {field(
          'password',
          'Password',
          <div className={styles.password}>
            <input
              {...common('password')}
              type={shown ? 'text' : 'password'}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              value={form.password}
              onChange={(e) => set('password', e.target.value)}
            />
            {/* Typed once, and there is no other way in yet: the owner can look at it. */}
            <button
              type="button"
              aria-label="Show password"
              aria-pressed={shown}
              onClick={() => setShown(!shown)}
            >
              Show
            </button>
          </div>,
          'At least 8 characters.',
        )}
        {text(
          'mobile',
          'Mobile number',
          { type: 'tel', autoComplete: 'tel' },
          'Only to help you if you cannot sign in any more.',
        )}
        {text('email', 'E-mail (if you have one)', { type: 'email', autoComplete: 'email' })}
      </fieldset>
      <div className={styles.field}>
        <label className={styles.accept}>
          <input
            type="checkbox"
            {...common('terms')}
            checked={form.terms}
            onChange={(e) => set('terms', e.target.checked)}
          />
          <span>
            I accept the{' '}
            <Link href="/terms" target="_blank">
              terms
            </Link>{' '}
            and have read about{' '}
            <Link href="/privacy" target="_blank">
              privacy
            </Link>
            .
          </span>
        </label>
        {problem?.field === 'terms' && (
          <span id="signup-terms-note" role="alert" className={styles.wrong}>
            {problem.message}
          </span>
        )}
      </div>
      {problem && !problem.field && (
        <p role="alert" className={styles.wrong}>
          {problem.message}
        </p>
      )}
      <button className={styles.send} disabled={busy || !options}>
        {busy ? 'Creating your shop…' : 'Create the shop'}
      </button>
    </form>
  );
}
