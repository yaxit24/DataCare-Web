'use client';
import { BrandMark } from './BrandMark';
import Link from 'next/link';
import { DataTypesFeature, DataTypeBadge } from './DataTypeControls';
import type { TenantFeatureFlags } from './BusinessScope';
import type { OpenYear } from '../lib/localDate';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { NAV } from '../lib/nav';
import { activeNavHrefs } from '../lib/navActive';
import { arrangeLiteMenu } from '../lib/menuArrangement';
import { MenuGroup } from './MenuGroup';
import { editionNav, navItemForm } from '../lib/editionNav';
import { get, post } from '../lib/api';
import type { BrowserSessionContext } from '../lib/pageContext';
import {
  APP_NAME,
  isBackupOnly,
  routeAvailability,
  type EditionCode,
  type LimitedShopState,
  type RoundingFlagValues,
} from '@datacare/core';
import { abandonEntries, mayClosePage, waitingMenus, waitingWords } from '../lib/keptScreens';
import { MenuRights } from './MenuRights';
import { KeptScreens, useKeptState } from './KeptScreens';
import { backupTaken, setBackupTaken, TAKE_BACKUP_QUESTION } from '../lib/takeBackup';
import { CarriedYearNotice } from './CarriedYearNotice';
import { BACKUP_PAGE, onlyBackup, ShopStateLine } from './ShopStateLine';
import { useOperationLease } from './useOperationLease';
import {
  createPendingContextSelection,
  savePendingContextSelection,
  readPendingContextSelection,
  submitPendingContextSelection,
  type PendingContextSelection,
} from '../lib/contextSelection';

export interface Session {
  dataType?: string;
  allowedDataTypes?: string[];
  features?: TenantFeatureFlags & { dataTypes: boolean };
  user: string;
  context: BrowserSessionContext;
  coCode: string;
  lcCode: string;
  coYear: string | null;
  /** The open year's first and last day; a new voucher's date stays inside them (U492). */
  year?: OpenYear | null;
  passwordResetRequired?: boolean;
  /** Company money-rounding flags for previewing document totals (G102/G84). */
  roundingFlags?: RoundingFlagValues | null;
  rights: Record<string, boolean>;
  /** Per-form RBAC: null means explicit admin bypass; [] means no forms. */
  allowedForms: string[] | null;
  /** The running desktop edition (N171); null when the deployment has no edition gate. */
  edition?: { code: EditionCode; name: string; beta: boolean } | null;
  /** Only where less than everything is open in this shop of the service (S6). */
  shopState?: LimitedShopState;
}

/**
 * U26: the sidebar entries active for the address, its query included (lib/navActive.ts). Cash Received and Bank
 * Received share `/txn/receipt`; matching the path alone lit both. A render prop, so the search-params hook sits under
 * the sidebar's own Suspense boundary and never holds back the page.
 */
function ActiveHrefs({
  pathname,
  hrefs,
  children,
}: {
  pathname: string;
  hrefs: string[];
  children: (active: Set<string>) => React.ReactNode;
}) {
  const search = useSearchParams()?.toString() ?? '';
  return <>{children(new Set(activeNavHrefs(pathname, search, hrefs)))}</>;
}

export default function Shell({
  session,
  children,
  contextStale = false,
}: {
  session: Session;
  contextStale?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // N171: only the running edition's menus, as MDI_FORM loads MENU_DATA by SM_TYPE; Beta collects the rest.
  const edition = session.edition
    ? { code: session.edition.code, beta: session.edition.beta }
    : null;
  const editionMenus = editionNav(NAV, edition);
  const allGroups =
    edition?.code === 'L' ? arrangeLiteMenu(editionMenus.groups) : editionMenus.groups;
  const backupOnly = isBackupOnly(session.shopState);
  const menuGroups = backupOnly ? onlyBackup(allGroups) : allGroups;
  const openMenus = menuGroups.flatMap((g) =>
    g.items.map((it) => ({ href: it.href, form: navItemForm(g.label, it) })),
  );
  /** O3: the menus where a half-made entry waits carry a mark. */
  const waiting = new Set(waitingMenus(useKeptState()).map((menu) => menu.href));
  const pageAvailability = edition ? routeAvailability(pathname, edition) : 'available';

  // --- Phase 13: Company / Year switcher ---------------------------------
  // Current coCode/coYear come from the `session` prop (the /me payload the
  // app layout already fetched). On mount we load the available companies and
  // years; on change we re-scope the session and reload so all data refreshes.
  // If either list fails to load we leave `ready` false and fall back to the
  // original read-only chips (graceful degradation).
  const [companies, setCompanies] = useState<{ CO_CODE: string; CO_NAME: string }[]>([]);
  const [locations, setLocations] = useState<{ LC_CODE: string; LC_NAME: string }[]>([]);
  const [years, setYears] = useState<string[]>([]);
  const [coCode] = useState(session.coCode);
  const [lcCode] = useState(session.lcCode);
  const [coYear] = useState(session.coYear ?? '');
  const [ready, setReady] = useState(false);
  const [switching, setSwitching] = useState(false);
  const operationBusy = useRef(false);
  const { beginOperation } = useOperationLease(pathname);
  const [pending, setPending] = useState<PendingContextSelection | null>(null);
  // U276: Ctrl+O lists the Data Import menu (NextDm MDI_FORM.cs:12432-12436) until the operator leaves for another
  // screen, the web's counterpart of the desktop rebuilding the Other tab (:11707-11710). A screen that owns Ctrl+O
  // (Company's Co Type unlock) handles the key first and keeps it.
  const [ctrlORevealed, setCtrlORevealed] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.metaKey
      )
        return;
      if (event.key.toLowerCase() !== 'o') return;
      event.preventDefault();
      setCtrlORevealed(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  useEffect(() => {
    if (!pathname?.startsWith('/utilities/data-import')) setCtrlORevealed(false);
  }, [pathname]);
  const [selectionError, setSelectionError] = useState('');
  useEffect(() => {
    // Shell survives client navigation. Release the departed route's local UI lock;
    // its durable pending operation and the document context guard remain intact.
    operationBusy.current = false;
    setSwitching(false);
  }, [pathname]);
  useEffect(() => {
    const blockCommands = (event: KeyboardEvent) => {
      if (
        operationBusy.current &&
        (event.key === 'Enter' ||
          /^F[0-9]+$/.test(event.key) ||
          ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's'))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    document.addEventListener('keydown', blockCommands, true);
    return () => document.removeEventListener('keydown', blockCommands, true);
  }, []);
  useEffect(() => {
    try {
      setPending(readPendingContextSelection(session.context));
    } catch {
      setSelectionError('Browser recovery storage is unavailable. Company changes are paused.');
    }
  }, [session.context]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [c, l, y] = await Promise.all([
          get<{ CO_CODE: string; CO_NAME: string }[]>('/context/companies'),
          get<{ LC_CODE: string; LC_NAME: string }[]>('/context/locations'),
          get<{ year: string }[]>('/context/years'),
        ]);
        if (cancelled) return;
        const yy = y.map((r) => r.year).filter(Boolean);
        if (c.length && l.length && yy.length) {
          setCompanies(c);
          setLocations(l);
          setYears(yy);
          setReady(true);
        }
      } catch {
        /* degrade gracefully: keep the static chips, hide the selector */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session.coCode, session.lcCode, session.coYear]);

  async function switchContext(
    nextCo: string,
    nextLc: string,
    nextYear: string,
    deriveCompanyDefaults = false,
  ) {
    if (!nextCo || operationBusy.current || pending || contextStale) return;
    if (!deriveCompanyDefaults && (!nextLc || !nextYear)) return;
    if (
      !window.confirm(
        `Changing company, branch or year closes this page. ${waitingWords()}Save or copy any unsaved work first. Continue?`,
      )
    )
      return;
    const isCurrent = beginOperation();
    if (!isCurrent()) return;
    operationBusy.current = true;
    setSwitching(true);
    setSelectionError('');
    try {
      const saved = createPendingContextSelection(
        session.context,
        deriveCompanyDefaults
          ? { coCode: nextCo }
          : { coCode: nextCo, lcCode: nextLc, coYear: nextYear },
      );
      savePendingContextSelection(saved);
      setPending(saved);
      await submitPendingContextSelection(saved, { isCurrent });
      if (!isCurrent()) return;
      abandonEntries();
      window.location.reload();
    } catch (error) {
      if (!isCurrent()) return;
      setSelectionError(
        error instanceof Error ? error.message : 'The company change could not be confirmed.',
      );
      operationBusy.current = false;
      setSwitching(false);
    }
  }

  /** BtnExit_Click (MDI_FORM.cs:10861-10885): one question before the program ends; Yes opens Data Backup instead. */
  async function logout() {
    if (operationBusy.current) return;
    if (!backupTaken() && window.confirm(TAKE_BACKUP_QUESTION)) {
      setBackupTaken(true);
      router.push('/backup');
      return;
    }
    if (!mayClosePage('Logout')) return;
    const isCurrent = beginOperation();
    if (!isCurrent()) return;
    operationBusy.current = true;
    setSwitching(true);
    await post('/auth/logout').catch(() => {});
    if (isCurrent()) {
      setBackupTaken(false);
      abandonEntries();
      window.location.assign('/login');
    }
  }

  return (
    <DataTypesFeature.Provider value={session.features?.dataTypes !== false}>
      <div className="app">
        <header className="topbar">
          <span className="brand">
            <BrandMark size={30} />
            {APP_NAME}
          </span>
          <DataTypeBadge type={session.dataType} allowed={session.allowedDataTypes} />
          {session.edition && (
            <span className="chip" data-testid="edition">
              {session.edition.name}
              {session.edition.beta ? ' + Beta' : ''}
            </span>
          )}
          {ready ? (
            <>
              <select
                aria-label="Company"
                title="Switch company"
                value={coCode}
                disabled={switching || !!pending || contextStale || !!selectionError}
                onChange={(e) => switchContext(e.target.value, lcCode, coYear, true)}
                style={{ color: 'var(--ink)', padding: '3px 6px', fontSize: 12, maxWidth: 220 }}
              >
                {companies.map((c) => (
                  <option key={c.CO_CODE} value={c.CO_CODE}>
                    {c.CO_CODE} — {c.CO_NAME}
                  </option>
                ))}
              </select>
              <select
                aria-label="Location"
                title="Switch location"
                value={lcCode}
                disabled={switching || !!pending || contextStale || !!selectionError}
                onChange={(e) => switchContext(coCode, e.target.value, coYear)}
                style={{ color: 'var(--ink)', padding: '3px 6px', fontSize: 12, maxWidth: 180 }}
              >
                {locations.map((location) => (
                  <option key={location.LC_CODE} value={location.LC_CODE}>
                    {location.LC_CODE} — {location.LC_NAME}
                  </option>
                ))}
              </select>
              <select
                aria-label="Financial year"
                title="Switch financial year"
                value={coYear}
                disabled={switching || !!pending || contextStale || !!selectionError}
                onChange={(e) => switchContext(coCode, lcCode, e.target.value)}
                style={{ color: 'var(--ink)', padding: '3px 6px', fontSize: 12 }}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <span className="chip">Co {session.coCode}</span>
              <span className="chip">Loc {session.lcCode}</span>
              {session.coYear && <span className="chip">FY {session.coYear}</span>}
            </>
          )}
          <span className="spacer" />
          <span className="chip">👤 {session.user}</span>
          <button disabled={switching} onClick={logout}>
            Logout
          </button>
        </header>
        <nav
          className="sidebar"
          onClickCapture={(event) => {
            if (switching) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          <Suspense fallback={null}>
            <ActiveHrefs
              pathname={pathname}
              hrefs={[
                ...editionMenus.groups.flatMap((g) => g.items.map((it) => it.href)),
                ...editionMenus.beta.map((it) => it.href),
              ]}
            >
              {(activeHrefs) => (
                <>
                  {menuGroups.map((g) => {
                    // Only explicit null (server-verified admin) means show all; [] hides every form.
                    const allowed = session.allowedForms;
                    const listed = g.items.filter((it) => !it.hiddenUntilCtrlO || ctrlORevealed);
                    const items =
                      allowed === null
                        ? listed
                        : listed.filter((it) =>
                            allowed.includes(it.form ?? `${g.label}/${it.label}`),
                          );
                    if (!items.length) return null;
                    return (
                      <MenuGroup key={g.label} label={g.label}>
                        {items.map((it) => {
                          const active = activeHrefs.has(it.href);
                          // G182: no prefetch. Each page drew about 240 route prefetches, one per navigation link.
                          return (
                            <Link
                              key={it.label + it.href}
                              href={it.href}
                              prefetch={false}
                              className={active ? 'active' : ''}
                            >
                              {it.label}
                              {waiting.has(it.href) && (
                                <span
                                  className="waiting"
                                  data-testid="waiting-entry"
                                  title="An entry waits here, not saved"
                                  aria-hidden="true"
                                />
                              )}
                              {!it.ready && <span className="soon">soon</span>}
                            </Link>
                          );
                        })}
                      </MenuGroup>
                    );
                  })}
                  {(() => {
                    const allowed = session.allowedForms;
                    const betaItems = editionMenus.beta.filter(
                      (it) => allowed === null || allowed.includes(navItemForm(it.group, it)),
                    );
                    if (!betaItems.length) return null;
                    return (
                      <div key="beta" data-testid="beta-menus">
                        <div className="group">Beta</div>
                        {betaItems.map((it) => (
                          <Link
                            key={`beta-${it.label}-${it.href}`}
                            href={it.href}
                            prefetch={false}
                            className={activeHrefs.has(it.href) ? 'active' : ''}
                          >
                            {it.label} <span className="soon">beta</span>
                          </Link>
                        ))}
                      </div>
                    );
                  })()}
                </>
              )}
            </ActiveHrefs>
          </Suspense>
        </nav>
        <main className="content">
          {(pending || selectionError) && (
            <div className="msg err" role="alert" data-testid="pending-context-recovery">
              {pending && (
                <p>A company change to {pending.request.coCode} is awaiting confirmation.</p>
              )}
              {selectionError && <p>{selectionError}</p>}
              {pending && (
                <button
                  disabled={switching}
                  onClick={() => {
                    if (
                      !window.confirm(
                        `Company selection will close this page. ${waitingWords()}Copy any unsaved work first. Continue?`,
                      )
                    )
                      return;
                    abandonEntries();
                    window.location.assign('/select');
                  }}
                >
                  Check company change
                </button>
              )}
            </div>
          )}
          <ShopStateLine state={session.shopState} />
          <CarriedYearNotice coYear={session.coYear} />
          <fieldset
            disabled={switching}
            style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
            aria-busy={switching}
          >
            {backupOnly && pathname !== BACKUP_PAGE ? null : pageAvailability === 'unavailable' ? (
              <div className="msg err" role="alert" data-testid="edition-unavailable">
                <p>This screen is not part of the {session.edition?.name} edition.</p>
              </div>
            ) : (
              <>
                {pageAvailability === 'beta' && (
                  <div className="msg" role="status" data-testid="edition-beta">
                    <p>
                      Beta: this screen belongs to a higher edition than {session.edition?.name} and
                      is not part of its release.
                    </p>
                  </div>
                )}
                <Suspense fallback={null}>
                  <MenuRights allowed={session.allowedForms} menus={openMenus}>
                    {children}
                  </MenuRights>
                </Suspense>
              </>
            )}
            <KeptScreens />
          </fieldset>
        </main>
      </div>
    </DataTypesFeature.Provider>
  );
}
