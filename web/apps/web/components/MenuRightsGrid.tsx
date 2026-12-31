'use client';
import { Fragment, useEffect, useState } from 'react';
import { get, post, ApiError } from '../lib/api';
import { LITE_NAV } from '../lib/liteMenus';
import { USER_TEXT } from '../lib/userCreate';

type Cell = { view: boolean; edit: boolean; del: boolean; print: boolean };
type Right = Cell & { form: string };
export type Answer = { kind: 'ok' | 'err'; text: string };
const NONE: Cell = { view: false, edit: false, del: false, print: false };

/**
 * The grid's own scrolling box (Mac on #480, 31 Dec): the desktop DGV scrolls inside the form under a fixed header, so
 * the 49 Lite rows must not push the answer of Update and the Save … Exit row below a 1366x768 screen. The header
 * cells stay in view through `table.grid th { position: sticky }` (globals.css). UserRightsGrid uses the same box.
 */
export const RIGHTS_SCROLL_BOX: React.CSSProperties = {
  overflow: 'auto',
  maxHeight: 'max(160px, calc(100vh - 540px))',
  marginTop: 8,
};

/**
 * Owner addition of 31 Dec 2026: the Lite User Create shows, to an administrator, the rights of the user picked in
 * User Name, one row per Lite menu. The desktop's Lite has no rights screen (MS_USER.cs:1486-1492 hides the grid); the
 * layout is the grid of its other editions: SrNo, Main Menu, Sub Menu, then View, Edit, Delete, Print
 * (:1645-1672), a heading row for each main menu, and the button "Update User Right" (:1193), which answers
 * "Data Are Update." (:2354).
 *
 * Each menu row stands for the rights form its screen is guarded by (lib/liteMenus.ts); two menus served by one
 * screen (Tag Opening and Only Tag Entry) share one form, so their boxes move together. The grid reads and saves
 * /admin/users/:name/menu-rights, which replaces only the forms listed here. Only the menus whose form the GET returns
 * (the rights catalogue) have a row and are sent: a menu kept to administrators, such as Company / Settings, is in no
 * catalogue, no right grants it, and the server refuses it in a save.
 */
export function MenuRightsGrid({
  user,
  onMessage,
}: {
  user: string;
  onMessage: (kind: 'ok' | 'err', text: string) => void;
}) {
  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [known, setKnown] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The answer of Update, shown beside its button; it also goes to the page's message area (onMessage). */
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    let live = true;
    setAnswer(null);
    setCells({});
    setKnown(new Set());
    setLoaded(false);
    if (!user) return;
    (async () => {
      try {
        const rows = await get<Right[]>(`/admin/users/${encodeURIComponent(user)}/menu-rights`);
        if (!live) return;
        const next: Record<string, Cell> = {};
        for (const r of rows)
          next[r.form] = { view: !!r.view, edit: !!r.edit, del: !!r.del, print: !!r.print };
        setCells(next);
        setKnown(new Set(rows.map((r) => r.form)));
        setLoaded(true);
      } catch (error) {
        if (live)
          onMessage(
            'err',
            error instanceof ApiError && error.status === 403
              ? USER_TEXT.NO_RIGHTS
              : 'Failed to load rights',
          );
      }
    })();
    return () => {
      live = false;
    };
  }, [user, onMessage]);

  const tell = (kind: Answer['kind'], text: string) => {
    setAnswer({ kind, text });
    onMessage(kind, text);
  };

  async function update() {
    if (!user) {
      tell('err', 'User Name Is Not Selected,Please Select User Name First And Try Again..');
      return;
    }
    setAnswer(null);
    setBusy(true);
    try {
      const forms = [...new Set(LITE_NAV.flatMap((g) => g.items.map((i) => i.form ?? '')))];
      const rights = forms
        .filter((form) => form && known.has(form))
        .map((form) => ({ form, ...(cells[form] ?? NONE) }));
      await post(`/admin/users/${encodeURIComponent(user)}/menu-rights`, { rights });
      tell('ok', 'Data Are Update.');
    } catch (error) {
      tell(
        'err',
        error instanceof ApiError && error.status === 403
          ? USER_TEXT.NO_RIGHTS
          : 'Failed to update rights',
      );
    } finally {
      setBusy(false);
    }
  }

  const box = (form: string, field: keyof Cell, label: string) => (
    <input
      type="checkbox"
      aria-label={label}
      checked={(cells[form] ?? NONE)[field]}
      onChange={(event) =>
        setCells((m) => ({ ...m, [form]: { ...(m[form] ?? NONE), [field]: event.target.checked } }))
      }
    />
  );

  let srNo = 0;
  return (
    <div className="panel" data-testid="user-rights-grid">
      <UpdateRow answer={answer} disabled={busy || !loaded} onClick={update} />
      {user && loaded && (
        <div style={RIGHTS_SCROLL_BOX} data-testid="user-rights-scroll">
          <table className="grid">
            <thead>
              <tr>
                <th>SrNo</th>
                <th>Main Menu</th>
                <th>Sub Menu</th>
                <th>View</th>
                <th>Edit</th>
                <th>Delete</th>
                <th>Print</th>
              </tr>
            </thead>
            <tbody>
              {LITE_NAV.map((group) => ({
                ...group,
                items: group.items.filter((item) => known.has(item.form ?? '')),
              }))
                .filter((group) => group.items.length > 0)
                .map((group) => (
                  <Fragment key={group.label}>
                    <tr style={{ fontWeight: 600 }}>
                      <td colSpan={7}>{group.label}</td>
                    </tr>
                    {group.items.map((item) => {
                      const form = item.form ?? '';
                      srNo += 1;
                      return (
                        <tr key={`${group.label}/${item.label}`}>
                          <td>{srNo}</td>
                          <td>{group.label}</td>
                          <td>{item.label}</td>
                          <td>{box(form, 'view', `View ${item.label}`)}</td>
                          <td>{box(form, 'edit', `Edit ${item.label}`)}</td>
                          <td>{box(form, 'del', `Delete ${item.label}`)}</td>
                          <td>{box(form, 'print', `Print ${item.label}`)}</td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Update User Right and, beside it, its answer: on screen however long the grid is. */
export function UpdateRow({
  answer,
  disabled,
  onClick,
}: {
  answer: Answer | null;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div className="row" style={{ alignItems: 'center', gap: 8 }}>
      <button type="button" className="ghost" disabled={disabled} onClick={onClick}>
        Update User Right
      </button>
      {answer && (
        <span
          className={`msg ${answer.kind}`}
          role={answer.kind === 'err' ? 'alert' : 'status'}
          data-testid="user-rights-answer"
          style={{ margin: 0 }}
        >
          {answer.text}
        </span>
      )}
    </div>
  );
}
