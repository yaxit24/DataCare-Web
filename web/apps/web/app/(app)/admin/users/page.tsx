'use client';
import { UserDataTypeControls } from '../../../../components/DataTypeControls';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { del, get, post, ApiError } from '../../../../lib/api';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import {
  passwordReasonText,
  rightsGridKind,
  typedUserName,
  USER_TEXT,
  USER_TYPES,
  userTypeOf,
  type UserType,
} from '../../../../lib/userCreate';
import { useMenuRights } from '../../../../components/MenuRights';
import { UsersTable } from '../../../../components/UsersTable';
import { UserRightsPanel } from '../../../../components/UserRightsPanel';
import {
  everyRight,
  NewUserPermissions,
  rightsToSend,
} from '../../../../components/MenuRightsGrid';
import { useEditionCode } from '../../../../components/BusinessScope';

interface UserRow {
  allowedDataTypes?: string;
  defaultDataType?: string;
  loginName: string;
  role: string;
  coCode: string;
  /** Another shop of the service had the user name first, so this user signs in with another one. */
  signInName?: string;
  paused?: boolean;
  /** The administrator at this screen. */
  self?: boolean;
}
/**
 * A password typed here is another user's. In a password box the browser offers the administrator's own saved one, and a
 * click puts that into the new user; a text box that shows dots (globals.css) is left alone.
 */
const SOMEONE_ELSES_PASSWORD = {
  type: 'text',
  className: 'dots-only',
  autoComplete: 'off',
  autoCapitalize: 'none',
  spellCheck: false,
} as const;

type Box = 'name' | 'oldPassword' | 'newPassword' | 'confirmPassword' | 'userType';
/** The tab order of the form (MS_USER designer TabIndex 0-4, :1067-1098); Enter walks it and then Save (TabIndex 5). */
const ORDER: Box[] = ['name', 'oldPassword', 'newPassword', 'confirmPassword', 'userType'];
/** The captions, in tab order (a list, so the password boxes' captions are not mistaken for password values). */
const CAPTIONS: readonly string[] = [
  'Create New User',
  'Old Password',
  'New Password',
  'Confirm Password',
  'User Type',
];
const LABEL = Object.fromEntries(ORDER.map((box, i) => [box, CAPTIONS[i]])) as Record<Box, string>;
const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();

/**
 * User Create (desktop MS_USER, Company → User Create), laid out as the desktop form: Create New User, Old Password, New
 * Password, Confirm Password and User Type down the form, the User Name box of existing users beside them, and Save,
 * Print, Cancel, Delete and Exit along the bottom.
 *
 * - Typed letters are upper-cased and the apostrophe refused (MS_USER_KeyPress, :1786-1799); Enter moves on, but not from
 *   a blank name (:2153-2203, :2256-2263); Esc and Exit leave the screen (:1772-1810); Alt+S/P/C/D/X are the buttons.
 * - Leaving Create New User refuses an existing name unless a user was picked in User Name ("This User Name already
 *   Exist.Please Change User Name...", :2131-2150); a name that exists then selects its User Type (:2478-2498).
 *   Leaving Old Password blank for an existing user says "Please Insert Old Password" (:2222-2236); leaving Confirm
 *   Password different from New Password says "Password Not Match" and clears it (:2205-2220).
 * - Save, Delete and Print answer with the desktop's texts (:1820-2093); Print has no report on the desktop either.
 * - D36: the desktop's rights grid and Update User Right are hidden in the Lite edition (:1489-1495); U278: so are the
 *   data types. Owner addition of 31 Dec 2026: in Lite an administrator sees the picked user's rights per Lite menu
 *   (MenuRightsGrid), and chooses those of a new user before its first Save (O12); a non-administrator sees no grid and is offered Change Password for his own password.
 *
 * Deliberate differences: a wrong old password is reported at Save (no endpoint answers "is this the password?");
 * a blank New Password in edit mode keeps the current one (the desktop would store a blank password); F1 in Old
 * Password does not show the stored password; Delete deactivates (D35); passwords follow D34.
 */
export default function UserCreatePage() {
  const router = useRouter();
  const [users, setUsers] = useState<UserRow[]>([]);
  const edition = useEditionCode();
  // U278 (coordinator decision 21 Dec 2026): MS_USER has no data-type controls (InitializeComponent :780-1298, NextDm the
  // same), so the Lite edition shows none; the other editions keep the per-user data types of the owner decision of
  // 25 Nov 2026. A Lite user is saved with the defaults (all types, default All).
  const showDataTypes = String(edition ?? '').toUpperCase() !== 'L';
  const [values, setValues] = useState({
    name: '',
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [access, setAccess] = useState({ allowed: 'ABC', defaultType: 'C' });
  const [userType, setUserType] = useState<UserType>('User');
  const [entryMode, setEntryMode] = useState<'A' | 'E'>('A');
  /** O12: the rights the first Save of a new user writes; "Everything", as on the desktop, until another is chosen. */
  const [rights, setRights] = useState(everyRight);
  const { isAdmin } = useMenuRights();
  const permissionsRef = useRef<HTMLSelectElement>(null);
  /** The choice and its table are for an administrator who types a new user in Lite (rightsGridKind). */
  const choosing = entryMode === 'A' && rightsGridKind({ code: edition }, isAdmin) === 'menus';
  const [picked, setPicked] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetUser, setResetUser] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  /** Z11 (B392): the Reset password button that opened the temporary password box, which takes the cursor back. */
  const resetOpener = useRef<HTMLButtonElement | null>(null);
  const resetBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (resetUser) resetBox.current?.focus();
  }, [resetUser]);
  const closeReset = () => {
    setResetUser('');
    setResetPassword('');
    const back = resetOpener.current;
    window.requestAnimationFrame(() => {
      if (back?.isConnected) back.focus();
    });
  };
  const boxes = useRef<Partial<Record<Box, HTMLInputElement | HTMLSelectElement | null>>>({});
  const saveRef = useRef<HTMLButtonElement>(null);
  /** The name box's Validating refused: like the desktop, the refusal also stops Save and Delete. */
  const nameRefused = useRef(false);

  const focusBox = (box: Box, select = false) =>
    setTimeout(() => {
      const el = boxes.current[box];
      el?.focus();
      if (select && el instanceof HTMLInputElement) el.select();
    }, 0);
  const say = useCallback((kind: 'ok' | 'err', text: string) => setMsg({ kind, text }), []);

  const pickRef = useRef<HTMLSelectElement>(null);
  /** Counts the saved changes of rights: the list of users shows them. */
  const [rightsSaved, setRightsSaved] = useState(0);
  const rightsAnswer = useCallback(
    (kind: 'ok' | 'err', text: string) => {
      say(kind, text);
      if (kind === 'ok') setRightsSaved((n) => n + 1);
    },
    [say],
  );

  /** CLEAR_DATA / BtnCancel_Click (:2095-2117): blank boxes, the list read again, type User, add mode, cursor in name. */
  const clear = useCallback(async () => {
    setValues({ name: '', oldPassword: '', newPassword: '', confirmPassword: '' });
    setUserType('User');
    setAccess({ allowed: 'ABC', defaultType: 'C' });
    setEntryMode('A');
    setRights(everyRight());
    setPicked('');
    nameRefused.current = false;
    try {
      setUsers(await get<UserRow[]>('/admin/users'));
    } catch (error) {
      say(
        'err',
        error instanceof ApiError && error.status === 403
          ? USER_TEXT.NO_RIGHTS
          : 'Failed to load users',
      );
    }
    focusBox('name');
  }, [say]);

  useEffect(() => {
    void clear();
  }, [clear]);

  const set = (key: keyof typeof values, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));
  const existing = (name: string) => users.find((u) => same(u.loginName, name.trim()));

  /** tUserName_Validating then tUserName_LostFocus. */
  function leaveName() {
    const name = values.name.trim();
    const found = name ? existing(name) : undefined;
    nameRefused.current = false;
    if (found && entryMode !== 'E') {
      nameRefused.current = true;
      say('err', USER_TEXT.NAME_EXISTS);
      focusBox('name', true);
      return;
    }
    if (found) {
      setUserType(userTypeOf(found.role));
      setAccess({
        allowed: found.allowedDataTypes ?? 'ABC',
        defaultType: found.defaultDataType ?? 'C',
      });
    } else if (name || !picked) {
      // A picked user stays picked while the name box is only passed through: his rights are on the screen (O12).
      setEntryMode('A');
      setPicked('');
    }
  }

  /** tOldPasword_Validating: an existing user's old password may not be left blank. */
  function leaveOldPassword() {
    if (entryMode === 'E' && existing(values.name) && !values.oldPassword) {
      say('err', USER_TEXT.OLD_PASSWORD_REQUIRED);
      focusBox('oldPassword');
    }
  }

  /** tConPasword_Validating: Confirm Password must equal New Password, else it is cleared. */
  function leaveConfirm() {
    if (values.newPassword !== values.confirmPassword) {
      say('err', USER_TEXT.PASSWORD_MISMATCH);
      set('confirmPassword', '');
      focusBox('confirmPassword');
    }
  }

  const failure = (error: unknown) => {
    const body = error instanceof ApiError ? (error.body as any) : null;
    if (error instanceof ApiError && error.status === 403) return say('err', USER_TEXT.NO_RIGHTS);
    if (body?.error === 'weak-password') {
      say('err', passwordReasonText(body.reasons));
      return focusBox('newPassword');
    }
    say('err', String(body?.message ?? body?.error ?? (error as Error)?.message ?? error));
    const field = body?.field as string | undefined;
    if (field === 'loginName') focusBox('name', true);
    else if (field && field in LABEL) focusBox(field as Box, true);
  };

  async function save() {
    setMsg(null);
    if (nameRefused.current) return say('err', USER_TEXT.NAME_EXISTS);
    const name = values.name.trim();
    if (!name) {
      say('err', USER_TEXT.NAME_REQUIRED);
      return focusBox('name');
    }
    if (values.newPassword !== values.confirmPassword) {
      say('err', USER_TEXT.PASSWORD_MISMATCH);
      return focusBox('confirmPassword');
    }
    const found = existing(name);
    setBusy(true);
    try {
      if (entryMode === 'E' && found)
        await post(`/admin/users/${encodeURIComponent(found.loginName)}/update`, {
          oldPassword: values.oldPassword,
          newPassword: values.newPassword,
          confirmPassword: values.confirmPassword,
          userType,
          allowedDataTypes: access.allowed,
          defaultDataType: access.defaultType,
        });
      else
        await post('/admin/users', {
          loginName: name,
          password: values.newPassword,
          confirmPassword: values.confirmPassword,
          userType,
          allowedDataTypes: access.allowed,
          defaultDataType: access.defaultType,
          ...(choosing && userType === 'User' ? { rights: rightsToSend(rights) } : {}),
        });
      await clear();
      say('ok', USER_TEXT.CREATED);
    } catch (error) {
      failure(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setMsg(null);
    if (nameRefused.current) return say('err', USER_TEXT.NAME_EXISTS);
    const name = values.name.trim();
    if (!name) return say('err', USER_TEXT.SELECT_FOR_DELETE);
    if (!window.confirm(USER_TEXT.DELETE_CONFIRM)) return;
    setBusy(true);
    try {
      await del(`/admin/users/${encodeURIComponent(existing(name)?.loginName ?? name)}`);
      await clear();
      say('ok', USER_TEXT.DELETED);
    } catch (error) {
      failure(error);
    } finally {
      setBusy(false);
    }
  }

  /** cboUser: edit mode, boxes cleared, the user's rights beside them. */
  function pick(loginName: string) {
    setPicked(loginName);
    setValues({ name: '', oldPassword: '', newPassword: '', confirmPassword: '' });
    nameRefused.current = false;
    setEntryMode('E');
  }

  /** Owner addition, 1 Jan 2027: a paused user keeps name, password and rights, and cannot sign in. */
  async function pause(loginName: string, paused: boolean) {
    if (
      paused &&
      !window.confirm(`Pause ${loginName}? They are signed out now and cannot sign in.`)
    )
      return;
    setMsg(null);
    setBusy(true);
    try {
      const path = `/admin/users/${encodeURIComponent(loginName)}/pause`;
      const answer = await post<{ message: string }>(path, { paused });
      setUsers(await get<UserRow[]>('/admin/users'));
      say('ok', answer.message);
    } catch (error) {
      failure(error);
    } finally {
      setBusy(false);
    }
  }

  /** BtnPrint_Click (:1811-1818) checks the print right and prints nothing: MS_USER has no report. */
  function print() {
    setMsg(null);
  }

  async function resetPasswordForUser() {
    if (!resetUser || !resetPassword) return;
    setBusy(true);
    try {
      await post(`/admin/users/${encodeURIComponent(resetUser)}/password-reset`, {
        newPassword: resetPassword,
      });
      say(
        'ok',
        `Password reset for "${resetUser}"; active sessions were revoked and a change is required at login.`,
      );
      closeReset();
    } catch (error) {
      failure(error);
    } finally {
      setBusy(false);
    }
  }

  function onBoxKeyDown(event: KeyboardEvent<HTMLElement>, box: Box) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (box === 'name' && !values.name.trim()) return;
    const next = ORDER[ORDER.indexOf(box) + 1];
    if (next) boxes.current[next]?.focus();
    else if (permissionsRef.current) permissionsRef.current.focus();
    else saveRef.current?.focus();
  }

  function onScreenKeyDown(event: ScreenKeyEvent & { altKey?: boolean; code?: string }) {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      router.back();
      return;
    }
    if (!event.altKey) return;
    const action = {
      KeyS: save,
      KeyP: print,
      KeyC: clear,
      KeyD: remove,
      KeyX: () => router.back(),
    }[event.code ?? ''];
    if (!action) return;
    event.preventDefault();
    void action();
  }
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);

  const password = (box: 'oldPassword' | 'newPassword' | 'confirmPassword', onBlur: () => void) => (
    <input
      id={`user-${box}`}
      {...SOMEONE_ELSES_PASSWORD}
      ref={(el) => {
        boxes.current[box] = el;
      }}
      value={values[box]}
      style={{ width: 200 }}
      onChange={(e) => set(box, e.target.value)}
      onBlur={onBlur}
      onKeyDown={(e) => onBoxKeyDown(e, box)}
    />
  );
  const row = (box: Box, control: React.ReactNode) => (
    <div className="row" style={{ alignItems: 'center', gap: 8, marginBottom: 6 }}>
      <label htmlFor={`user-${box}`} style={{ width: 140 }}>
        {LABEL[box]}
      </label>
      {control}
    </div>
  );

  // U469: in Lite the rights table stands beside the boxes, not under them, so that it has the height of the window.
  const beside = isAdmin && edition === 'L';
  return (
    <div ref={screenRef} onKeyDown={onScreenKeyDown}>
      <h1>User Create</h1>
      <div
        style={
          beside ? { display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' } : {}
        }
      >
        <div
          className="panel"
          style={{
            display: 'flex',
            gap: beside ? 8 : 32,
            flexWrap: 'wrap',
            ...(beside && { width: 384 }),
          }}
        >
          <div>
            {showDataTypes && (
              <UserDataTypeControls
                allowed={access.allowed}
                defaultType={access.defaultType}
                onChange={(allowed, defaultType) => setAccess({ allowed, defaultType })}
              />
            )}
            {row(
              'name',
              <input
                id="user-name"
                ref={(el) => {
                  boxes.current.name = el;
                }}
                value={values.name}
                autoComplete="off"
                style={{ width: 200 }}
                onChange={(e) => {
                  nameRefused.current = false;
                  // No maxLength attribute: the desktop refuses the apostrophe in KeyPress, before it counts towards
                  // MaxLength 15, so typedUserName drops it first and then keeps 15 characters.
                  set('name', typedUserName(e.target.value));
                }}
                onBlur={leaveName}
                onKeyDown={(e) => onBoxKeyDown(e, 'name')}
              />,
            )}
            {existing(values.name)?.signInName && (
              <p className="muted" style={{ margin: '0 0 6px 148px' }}>
                Signs in as {existing(values.name)?.signInName}
              </p>
            )}
            {row('oldPassword', password('oldPassword', leaveOldPassword))}
            {row(
              'newPassword',
              password('newPassword', () => {}),
            )}
            {row('confirmPassword', password('confirmPassword', leaveConfirm))}
            {row(
              'userType',
              <select
                id="user-userType"
                ref={(el) => {
                  boxes.current.userType = el;
                }}
                value={userType}
                style={{ width: 200 }}
                onChange={(e) => setUserType(e.target.value as UserType)}
                onKeyDown={(e) => onBoxKeyDown(e, 'userType')}
              >
                {USER_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>,
            )}
            {choosing && (
              <div className="row" style={{ alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <label htmlFor="user-permissions" style={{ width: 140 }}>
                  Permissions
                </label>
                {userType === 'User' ? (
                  <NewUserPermissions
                    cells={rights}
                    onChange={setRights}
                    selectRef={permissionsRef}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return;
                      event.preventDefault();
                      saveRef.current?.focus();
                    }}
                  />
                ) : (
                  <span>An Admin has every right.</span>
                )}
              </div>
            )}
          </div>
          <div className="row" style={{ alignItems: 'center', gap: 8, alignSelf: 'flex-start' }}>
            <label htmlFor="user-pick" style={beside ? { width: 140 } : {}}>
              User Name
            </label>
            {/* cboUser (AddCboItem :1507-1532): a blank entry, then the company's users by name. Picking one is the
              desktop's DISPLAY_DATA: edit mode, boxes cleared, and outside Lite the user's rights grid. */}
            <select
              id="user-pick"
              value={picked}
              style={{ width: 200 }}
              ref={pickRef}
              onChange={(e) => pick(e.target.value)}
            >
              <option value="" />
              {users.map((u) => (
                <option key={u.loginName}>{u.loginName}</option>
              ))}
            </select>
          </div>
        </div>
        <div style={beside ? { flex: '1 1 600px', minWidth: 0 } : {}}>
          <UserRightsPanel
            user={picked}
            edition={edition}
            isAdmin={isAdmin}
            onMessage={rightsAnswer}
            fresh={
              choosing
                ? { cells: userType === 'User' ? rights : null, onChange: setRights }
                : undefined
            }
          />
        </div>
      </div>
      <div className="toolbar">
        <button ref={saveRef} className="primary" disabled={busy} onClick={() => void save()}>
          Save
        </button>
        <button className="ghost" disabled={busy} onClick={print}>
          Print
        </button>
        <button className="ghost" disabled={busy} onClick={() => void clear()}>
          Cancel
        </button>
        <button className="ghost" disabled={busy} onClick={() => void remove()}>
          Delete
        </button>
        <button className="ghost" onClick={() => router.back()}>
          Exit
        </button>
      </div>
      {/* The desktop answers in a modal MsgBox. Here the answer appears below the buttons, so a message raised while
          leaving a box (Validating) never moves Save or Delete from under the pointer between press and release. */}
      {msg && (
        <div className={`msg ${msg.kind}`} role={msg.kind === 'err' ? 'alert' : 'status'}>
          {msg.text}
        </div>
      )}

      {/* Web addition: an administrator sets a temporary password, which forces a change at the next sign-in. It
          replaces the desktop's F1 in Old Password, which showed the stored password (not ported). */}
      <div className="panel" style={{ overflow: 'auto' }}>
        <h2>Users</h2>
        <UsersTable
          users={users}
          rightsShown={beside}
          rightsSaved={rightsSaved}
          busy={busy}
          onPermissions={(loginName) => {
            pick(loginName);
            // The rights stand at the top, beside the boxes; the list may be under the window's edge.
            pickRef.current?.scrollIntoView({ block: 'center' });
            pickRef.current?.focus();
          }}
          onPause={(loginName, paused) => void pause(loginName, paused)}
          onReset={(loginName, opener) => {
            resetOpener.current = opener;
            setResetUser(loginName);
            setResetPassword('');
          }}
        />
        {resetUser && (
          <div
            className="row"
            style={{ alignItems: 'flex-end', marginTop: 8 }}
            // Esc closes this box, not User Create (the screen's Esc skips a key already taken).
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              closeReset();
            }}
          >
            <div className="field">
              <label htmlFor="user-reset">Temporary password for {resetUser}</label>
              <input
                id="user-reset"
                ref={resetBox}
                {...SOMEONE_ELSES_PASSWORD}
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value)}
                // Enter presses Reset and revoke sessions.
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  if (!busy && resetPassword) void resetPasswordForUser();
                }}
              />
            </div>
            <button
              className="ghost"
              disabled={busy || !resetPassword}
              onClick={resetPasswordForUser}
            >
              Reset and revoke sessions
            </button>
            <button className="ghost" onClick={closeReset}>
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
