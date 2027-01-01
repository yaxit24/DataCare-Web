'use client';
import { Fragment, useEffect, useState, type KeyboardEvent, type Ref } from 'react';
import {
  choiceOfRights,
  EVERYTHING,
  NO_RIGHT,
  OWN_SELECTION,
  RIGHTS_CHOICE_NAMES,
  rightsOfChoice,
  tickRight,
  type MenuRightCell,
  type MenuRightCells,
} from '@datacare/core';
import { get, post, ApiError } from '../lib/api';
import { LITE_NAV, LITE_RIGHT_FORMS } from '../lib/liteMenus';
import { USER_TEXT } from '../lib/userCreate';

type Right = MenuRightCell & { form: string };
export type Answer = { kind: 'ok' | 'err'; text: string };
const COLUMNS: ReadonlyArray<readonly [field: keyof MenuRightCell, title: string]> = [
  ['view', 'View'],
  ['edit', 'Edit'],
  ['del', 'Delete'],
  ['print', 'Print'],
];

/**
 * The grid's own scrolling box (Mac on #480, 31 Dec): the desktop DGV scrolls inside the form under a fixed header, so
 * the 49 Lite rows must not push the answer of Update and the Save … Exit row below a 1366x768 screen. The header
 * cells stay in view through `table.grid th { position: sticky }` (globals.css). This is the box of UserRightsGrid, under
 * the entry boxes; the Lite table stands beside them (U469) and takes the height of the window, `boxHeight`.
 */
export const RIGHTS_SCROLL_BOX: React.CSSProperties = {
  overflow: 'auto',
  maxHeight: 'max(160px, calc(100vh - 540px))',
  marginTop: 8,
};
/** The window without what stands over and under the table: title, words, Save … Exit and the answer of Save. */
const boxHeight = (around: number) => ({
  ...RIGHTS_SCROLL_BOX,
  maxHeight: `max(160px, calc(100vh - ${around}px))`,
});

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
  const [cells, setCells] = useState<MenuRightCells>({});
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
        const next: Record<string, MenuRightCell> = {};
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
      const rights = LITE_RIGHT_FORMS.filter((form) => known.has(form)).map((form) => ({
        form,
        ...(cells[form] ?? NO_RIGHT),
      }));
      await post(`/admin/users/${encodeURIComponent(user)}/menu-rights`, { rights });
      tell('ok', 'Data Are Update.');
    } catch (error) {
      tell(
        'err',
        error instanceof ApiError && error.status === 403
          ? USER_TEXT.NO_RIGHTS
          : // A lost answer says so: the rights may be saved already (Z4).
            String((error instanceof ApiError && error.body?.message) || 'Failed to update rights'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel" data-testid="user-rights-grid">
      <div className="row" style={{ alignItems: 'center', gap: 8 }}>
        {user && loaded && (
          <PermissionsChoice
            id="picked-permissions"
            label={`Permissions of ${user}`}
            cells={cells}
            forms={LITE_RIGHT_FORMS.filter((form) => known.has(form))}
            onChange={setCells}
          />
        )}
        <UpdateRow answer={answer} disabled={busy || !loaded} onClick={update} />
      </div>
      {user && loaded && (
        <RightsTable cells={cells} known={known} onChange={setCells} around={360} />
      )}
    </div>
  );
}

/**
 * Permissions of a new user (owner decision, 1 Jan 2027, O12): the choice under User Type, which fills the same table before
 * the user is saved, so that the first Save already writes the rights. The choice is named after the boxes: changing one
 * makes it "Own selection". An Admin has every right (rbac/authorization.ts), so there is nothing to choose.
 */
export function NewUserPermissions({
  cells,
  onChange,
  selectRef,
  onKeyDown,
}: {
  cells: MenuRightCells;
  onChange: (cells: MenuRightCells) => void;
  selectRef: Ref<HTMLSelectElement>;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  return (
    <PermissionsChoice
      id="user-permissions"
      cells={cells}
      forms={LITE_RIGHT_FORMS}
      onChange={onChange}
      selectRef={selectRef}
      onKeyDown={onKeyDown}
    />
  );
}

/** The choices by name, for a new user and for one who is there already; the table under it shows what each ticks. */
function PermissionsChoice({
  id,
  label,
  cells,
  forms,
  onChange,
  selectRef,
  onKeyDown,
}: {
  id: string;
  /** For a box without a caption of its own. */
  label?: string;
  cells: MenuRightCells;
  forms: readonly string[];
  onChange: (cells: MenuRightCells) => void;
  selectRef?: Ref<HTMLSelectElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const choice = choiceOfRights(cells, forms);
  return (
    <select
      id={id}
      aria-label={label}
      ref={selectRef}
      value={choice}
      style={{ width: 200 }}
      onChange={(event) => onChange(rightsOfChoice(event.target.value, forms))}
      onKeyDown={onKeyDown}
    >
      {RIGHTS_CHOICE_NAMES.map((name) => (
        <option key={name}>{name}</option>
      ))}
      {choice === OWN_SELECTION && <option>{OWN_SELECTION}</option>}
    </select>
  );
}

export const everyRight = (): MenuRightCells => rightsOfChoice(EVERYTHING, LITE_RIGHT_FORMS);
/** The `rights` of POST /admin/users; none for "Everything", which the server writes as the desktop does. */
export const rightsToSend = (cells: MenuRightCells): Right[] | undefined =>
  choiceOfRights(cells, LITE_RIGHT_FORMS) === EVERYTHING
    ? undefined
    : LITE_RIGHT_FORMS.map((form) => ({ form, ...(cells[form] ?? NO_RIGHT) }));

const KNOWN = new Set(LITE_RIGHT_FORMS);
export function NewUserRights({
  cells,
  onChange,
}: {
  cells: MenuRightCells;
  onChange: (cells: MenuRightCells) => void;
}) {
  return (
    <div className="panel" data-testid="new-user-rights">
      <RightsTable cells={cells} known={KNOWN} onChange={onChange} around={320} />
    </div>
  );
}

/** One row per Lite menu under its main menu, whose own boxes tick or clear the column for all its menus. */
function RightsTable({
  cells,
  known,
  onChange,
  around,
}: {
  cells: MenuRightCells;
  known: ReadonlySet<string>;
  around: number;
  onChange: (cells: MenuRightCells) => void;
}) {
  const box = (forms: readonly string[], field: keyof MenuRightCell, label: string) => {
    const ticked = forms.filter((form) => cells[form]?.[field]).length;
    const all = ticked === forms.length;
    return (
      <input
        type="checkbox"
        aria-label={label}
        checked={all}
        ref={(el) => {
          if (el) el.indeterminate = ticked > 0 && !all;
        }}
        onChange={() =>
          onChange({
            ...cells,
            ...Object.fromEntries(forms.map((form) => [form, tickRight(cells[form], field, !all)])),
          })
        }
      />
    );
  };
  const groups = LITE_NAV.map((group) => ({
    label: group.label,
    items: group.items.filter((item) => known.has(item.form ?? '')),
  })).filter((group) => group.items.length > 0);

  let srNo = 0;
  return (
    <>
      <p className="muted" style={{ margin: '4px 0' }}>
        View: open the menu and make new entries. Edit: change a saved entry. Delete and Print: as
        named.
      </p>
      <div style={boxHeight(around)} data-testid="user-rights-scroll">
        <table className="grid">
          <thead>
            <tr>
              <th>SrNo</th>
              <th>Main Menu</th>
              <th>Sub Menu</th>
              {COLUMNS.map(([field, title]) => (
                <th key={field}>{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <Fragment key={group.label}>
                <tr style={{ fontWeight: 600 }}>
                  <td colSpan={3}>{group.label}</td>
                  {COLUMNS.map(([field, title]) => (
                    <td key={field}>
                      {box(
                        group.items.map((item) => item.form ?? ''),
                        field,
                        `${title} all ${group.label} menus`,
                      )}
                    </td>
                  ))}
                </tr>
                {group.items.map((item) => (
                  <tr key={item.label}>
                    <td>{(srNo += 1)}</td>
                    <td>{group.label}</td>
                    <td>{item.label}</td>
                    {COLUMNS.map(([field, title]) => (
                      <td key={field}>{box([item.form ?? ''], field, `${title} ${item.label}`)}</td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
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
