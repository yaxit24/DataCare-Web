'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, get, post } from '../../../../lib/api';
import { forgetCompanySettings } from '../../../../lib/companySettings';
import { settingsEnterWalks } from '../../../../lib/settingsEnter';
import { focusNext } from '../../../../components/focus';

/**
 * Company → Settings (O1, owner decision, 31 Dec): the columns of each voucher grid (COL_MAST YES_NO) and the few company
 * settings a Lite shop needs. The desktop's Lite has no such menu (docs/handbook/web/desktop-adaptations.md).
 */
interface Setting {
  id: string;
  group: string;
  label: string;
  type: string;
  options?: Array<{ label: string; value: string }>;
  value: unknown;
}
interface Grid {
  book: string;
  title: string;
  columns: Array<{ name: string; caption: string; shown: boolean }>;
}
interface ShopSettings {
  settings: Setting[];
  grids: Grid[];
}
type Message = { kind: 'ok' | 'err'; text: string } | null;

const text = (value: unknown) => (value == null ? '' : String(value));
const failure = (error: unknown): string => {
  const body = error instanceof ApiError ? error.body : null;
  const reasons = Object.values((body?.details ?? {}) as Record<string, string>);
  return [body?.message || body?.error || 'The settings could not be saved', ...reasons].join(': ');
};

/** The page's data with what was just saved. */
const withSaved = (
  { settings, grids }: ShopSettings,
  values: Record<string, string>,
  ticks: Record<string, Record<string, boolean>>,
): ShopSettings => ({
  settings: settings.map((s) => ({ ...s, value: values[s.id] ?? s.value })),
  grids: grids.map((g) => ({
    ...g,
    columns: g.columns.map((c) => ({ ...c, shown: ticks[g.book]?.[c.name] ?? c.shown })),
  })),
});

export default function ShopSettingsPage() {
  const [data, setData] = useState<ShopSettings | null>(null);
  /** What was changed and not saved: a setting by its id, a column by its grid and name. */
  const [values, setValues] = useState<Record<string, string>>({});
  const [ticks, setTicks] = useState<Record<string, Record<string, boolean>>>({});
  const [book, setBook] = useState('');
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    get<ShopSettings>('/shop-settings').then((answer) => {
      setData(answer);
      setBook((current) => current || answer.grids[0]!.book);
    });
  useEffect(() => {
    load().catch((error) =>
      setMessage({
        kind: 'err',
        text:
          error instanceof ApiError && error.status === 403
            ? 'Only an administrator can open Settings.'
            : 'The settings could not be read.',
      }),
    );
  }, []);

  const columns = Object.entries(ticks).flatMap(([of, names]) =>
    Object.entries(names).map(([name, shown]) => ({ book: of, name, shown })),
  );
  const changes = Object.keys(values).length + columns.length;

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (Object.keys(values).length) {
        await post('/shop-settings', values);
        // The columns go in a request of their own. What is saved stays on the screen when that one fails (Z4).
        setData((all) => all && withSaved(all, values, {}));
        setValues({});
        forgetCompanySettings();
      }
      if (columns.length) {
        await post('/shop-settings/columns', { columns });
        setData((all) => all && withSaved(all, {}, ticks));
        setTicks({});
      }
      // Everything is saved and shown by now: a list that cannot be read again is no failed save.
      await load().catch(() => undefined);
      setMessage({ kind: 'ok', text: 'Settings saved' });
    } catch (error) {
      setMessage({ kind: 'err', text: failure(error) });
    } finally {
      setBusy(false);
    }
  }

  const grid = data?.grids.find((candidate) => candidate.book === book);
  const groups = [...new Set(data?.settings.map((setting) => setting.group))];
  return (
    <form
      onSubmit={save}
      // G349: Enter goes to the next box; only Save (or Alt+S) saves (lib/settingsEnter.ts).
      onKeyDown={(event) => {
        if (!settingsEnterWalks(event)) return;
        event.preventDefault();
        focusNext(event.target as HTMLElement, event.currentTarget);
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1>Settings</h1>
        {/* Beside the title: in sight at 1366x768 while the columns are ticked. */}
        <button className="primary" data-mnemonic="save" disabled={busy || !changes}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      {message && (
        <div className={`msg ${message.kind}`} role="status">
          {message.text}
        </div>
      )}
      {data && grid && (
        <>
          <div className="panel">
            <h2 style={{ marginTop: 0 }}>Columns of the voucher screens</h2>
            <div>
              <label htmlFor="setting-screen">Screen</label>{' '}
              <select
                id="setting-screen"
                data-initial-focus // the cursor starts here, not on the menu line (lib/initialFocus, B442)
                value={book}
                onChange={(e) => setBook(e.target.value)}
              >
                {data.grids.map((option) => (
                  <option key={option.book} value={option.book}>
                    {option.title}
                  </option>
                ))}
              </select>
            </div>
            <div
              data-testid="setting-columns"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                gap: '6px 12px',
                margin: '12px 0',
              }}
            >
              {grid.columns.map(({ name, caption, shown }) => (
                <label key={name}>
                  <input
                    type="checkbox"
                    checked={ticks[book]?.[name] ?? shown}
                    onChange={(e) =>
                      setTicks((all) => {
                        const { [name]: _old, ...rest } = all[book] ?? {};
                        const next = e.target.checked;
                        return {
                          ...all,
                          [book]: next === shown ? rest : { ...rest, [name]: next },
                        };
                      })
                    }
                  />{' '}
                  {caption}
                </label>
              ))}
            </div>
            <small className="muted">
              A hidden column keeps its figures on the saved vouchers. The item, weights, rate and
              amounts always show.
            </small>
          </div>
          <div className="panel">
            {groups.map((group) => (
              <fieldset key={group} style={{ border: 0, padding: 0, margin: '0 0 10px' }}>
                <legend>
                  <b>{group}</b>
                </legend>
                <div className="row">
                  {data.settings
                    .filter((setting) => setting.group === group)
                    .map((setting) => (
                      <SettingField
                        key={setting.id}
                        setting={setting}
                        value={values[setting.id] ?? text(setting.value)}
                        onChange={(value) =>
                          setValues((all) => {
                            const { [setting.id]: _old, ...rest } = all;
                            return value === text(setting.value)
                              ? rest
                              : { ...rest, [setting.id]: value };
                          })
                        }
                      />
                    ))}
                </div>
              </fieldset>
            ))}
          </div>
        </>
      )}
    </form>
  );
}

function SettingField({
  setting,
  value,
  onChange,
}: {
  setting: Setting;
  value: string;
  onChange: (value: string) => void;
}) {
  const choices = setting.type === 'boolean' || setting.type === 'enum' ? setting.options : null;
  return (
    <div className="field" style={{ minWidth: 220 }}>
      <label htmlFor={setting.id}>{setting.label}</label>
      {choices ? (
        <select id={setting.id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">(not set)</option>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
          {value && !choices.some((choice) => choice.value === value) && (
            <option value={value}>{value}</option>
          )}
        </select>
      ) : (
        <input
          id={setting.id}
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}
