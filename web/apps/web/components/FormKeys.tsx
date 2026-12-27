'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { isEditionCode, routeTier, tierIncluded } from '@datacare/core';
import { useEditionCode } from './BusinessScope';
import { fittingShortcuts } from '../lib/formKeyStrip';

/**
 * Plain F-keys the desktop MDI shell binds, by virtual-key code (`MDI_FORM.cs:12462-12525`):
 * VK 113-120 = F2..F9 and VK 122-123 = F11..F12.
 *
 * F6 (VK 117) is included because the desktop DOES bind it, to `ShoF6WhSales_Click` ->
 * `TR_WH_SALE` (`MDI_FORM.cs:12486-12489`). It was missing here.
 *
 * F10 stays out on purpose. The menu carries an "F10 Reminder" caption
 * (`MDI_FORM.cs:5571-5601`) but VK 121 has no branch in the handler, so the desktop key is inert.
 * Binding it would add behaviour the desktop lacks.
 */
export const FORM_KEYS = ['F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F11', 'F12'] as const;
export type PlainFormKey = (typeof FORM_KEYS)[number];

/**
 * Ctrl-modified accelerators. The desktop MDI shell implements these alongside the plain F-keys
 * (`MDI_FORM.cs:12458-12530`), using the decompiled idiom `keyCode == (0x71 & (0 - (e.Control ? 1 : 0)))`
 * — the mask is all-ones only while Control is held, so the comparison matches Ctrl+F2 and nothing else.
 *
 * These were entirely unreachable in the web app: `resolveFormKey` returned `none` for ANY ctrlKey press,
 * so all eight desktop chords silently did nothing. For a counter operator these are the fastest paths in
 * the product.
 */
export const CTRL_FORM_KEYS = [
  'Ctrl+F1',
  'Ctrl+F2',
  'Ctrl+F5',
  'Ctrl+F6',
  'Ctrl+F8',
  'Ctrl+F9',
  'Ctrl+F11',
  'Ctrl+F12',
] as const;
export type CtrlFormKey = (typeof CTRL_FORM_KEYS)[number];
export type FormKey = PlainFormKey | CtrlFormKey;
export const ALL_FORM_KEYS: readonly FormKey[] = [...FORM_KEYS, ...CTRL_FORM_KEYS];
export type FormKeyActionId =
  | 'daily-rate'
  | 'bill-wise-receipt'
  | 'rate-cut'
  | 'bank-receipt'
  | 'bank-payment'
  | 'cash-bank-report'
  | 'ledger-report'
  | 'stock-report'
  | 'sales-order'
  | 'sales-bill'
  | 'purchase-bill'
  | 'wholesale-sales'
  | 'cash-received'
  | 'cash-payment'
  | 'rojmel'
  | 'tag-stock'
  | 'order-zoom'
  | 'tag-estimate';

export interface FormKeyAction {
  id: FormKeyActionId;
  label: string;
  /** The screen it opens; a shortcut without one belongs to every edition. */
  href?: string;
  run: () => void;
}

export type FormKeyActions = Partial<Record<FormKey, FormKeyAction>>;

export interface FormKeyContext {
  key: string;
  registeredKeys: readonly FormKey[];
  defaultPrevented?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  overlayOpen?: boolean;
}

export type FormKeyDecision = { type: 'invoke'; key: FormKey } | { type: 'none' };

/**
 * Pure decision table. An exact registered desktop accelerator may be consumed; anything else falls through
 * to the browser.
 *
 * Ctrl is now a MEANINGFUL modifier because the desktop uses it, but Alt, Shift and Meta still disqualify a
 * press: the desktop binds none of those, and swallowing them would break browser and OS shortcuts.
 * Ctrl+Shift+F2 must therefore NOT trigger Ctrl+F2.
 */
export function resolveFormKey(context: FormKeyContext): FormKeyDecision {
  if (
    context.defaultPrevented ||
    context.metaKey ||
    context.altKey ||
    context.shiftKey ||
    context.repeat ||
    context.overlayOpen
  ) {
    return { type: 'none' };
  }
  const base = context.key.toUpperCase();
  if (!/^F([1-9]|1[0-2])$/.test(base)) return { type: 'none' };
  const key = (context.ctrlKey ? `Ctrl+${base}` : base) as FormKey;
  if (!ALL_FORM_KEYS.includes(key)) return { type: 'none' };
  if (!context.registeredKeys.includes(key)) return { type: 'none' };
  return { type: 'invoke', key };
}

function overlayOpen(): boolean {
  return Boolean(
    document.querySelector(
      'dialog[open], [role="dialog"][aria-modal="true"], [data-modal-open="true"], [data-lookup-open="true"]',
    ),
  );
}

/**
 * U424: a shortcut to a screen of a higher edition is neither shown nor bound. In Lite the desktop hides F11 Rojmel
 * (MDI_FORM.cs:11169) and Ctrl+F2 Order Zoom (:5559), and those keys and Ctrl+F12 Tag Estmate do nothing
 * (`MsSoftType <> "L"`, :14053, :14653, :14157). Bill Wise Rec and Rate Cut are not Lite menus either
 * (desktop-adaptations.md "MDI shortcuts"). Without an edition gate every shortcut is offered.
 */
export function inEdition(action: FormKeyAction, edition: string | null): boolean {
  if (!action.href || !isEditionCode(edition)) return true;
  const tier = routeTier(action.href);
  return tier !== undefined && tierIncluded(tier, edition);
}

/** Installs page-scoped accelerators. Inert keys retain their native browser behavior. */
export function useFormKeys(actions: FormKeyActions): void {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const edition = useEditionCode();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const current = actionsRef.current;
      const registeredKeys = ALL_FORM_KEYS.filter(
        (key) => current[key] && inEdition(current[key], edition),
      );
      const decision = resolveFormKey({
        key: event.key,
        registeredKeys,
        defaultPrevented: event.defaultPrevented,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        repeat: event.repeat,
        overlayOpen: overlayOpen(),
      });
      if (decision.type === 'none') return;
      const action = current[decision.key];
      if (!action) return;
      event.preventDefault();
      action.run();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [edition]);
}

/**
 * Desktop MDI global map. Numeric VK bindings are in MDI_FORM.cs:12462-12525 and the
 * corresponding visible labels are in MDI_FORM.cs:5571-5601. Destination handlers are
 * MDI_FORM.cs:13918-14238.
 */
export function desktopGlobalFormKeyActions(navigate: (href: string) => void): FormKeyActions {
  const open = (href: string) => ({ href, run: () => navigate(href) });
  return {
    F2: {
      id: 'ledger-report',
      label: 'Ledger report',
      ...open('/reports/account-ledger'),
    },
    F3: {
      id: 'stock-report',
      label: 'Stock report',
      ...open('/reports/stock-report'),
    },
    F4: { id: 'sales-order', label: 'Sales order', ...open('/txn/sales-order') },
    F5: { id: 'sales-bill', label: 'Sales bill', ...open('/txn/sales') },
    /**
     * P1-4. The desktop binds VK 117 at MDI_FORM.cs:12486-12489 to `ShoF6WhSales_Click`, which
     * opens `TR_WH_SALE` after checking the "Wh Sales" user right, scoped to WH SALES books. Ctrl+F6
     * below opens the same form scoped to RATE CUT books; the web serves the two scopes from one
     * shared form on two pages (/txn/wholesale-sale and /txn/rate-cut).
     *
     * DELIBERATELY NOT ADDED: F10. The menu caption "F10 Reminder" exists
     * (MDI_FORM.cs:5571-5601), but the key handler binds only VK 113-120 and 122-123 — VK 121 is
     * absent, so pressing F10 on the desktop does nothing. Adding it here would invent behaviour
     * the desktop does not have, which is a parity claim in the wrong direction. The Reminder
     * screen stays reachable from navigation.
     */
    F6: {
      id: 'wholesale-sales',
      label: 'Wholesale sales',
      ...open('/txn/wholesale-sale'),
    },
    F7: { id: 'purchase-bill', label: 'Purchase bill', ...open('/txn/purchase') },
    F8: { id: 'cash-received', label: 'Cash received', ...open('/txn/receipt') },
    F9: { id: 'cash-payment', label: 'Cash payment', ...open('/txn/payment') },
    // Points at the real Rojmel now. It used to open /reports/day-book, which reads AC_DATA and shows
    // money only - not the same report: the desktop's Rojmel carries metal weights beside the money.
    F11: { id: 'rojmel', label: 'Rojmel', ...open('/reports/rojmel') },
    F12: { id: 'tag-stock', label: 'Tag stock', ...open('/reports/tag-stock') },

    // ---- Ctrl-modified accelerators (MDI_FORM.cs:12458-12530) ----
    // Each destination was read from the handler body rather than inferred from the caption:
    //   F1CtrlDailyRateToolStripMenuItem -> new MS_RATE(...)
    //   ShoCtrlF5BillRec                 -> new TR_BILL_TO(...)
    //   ShoCtrlF6RateCut                 -> new TR_WH_SALE(...)
    //   ShoCtrlF8BankRec / ShoCtrlF9BankPay -> new TR_CASH(...)
    //   F11CtrlCashBankToolStripMenuItem -> new RP_CASH_BANK(...)
    'Ctrl+F1': {
      id: 'daily-rate',
      label: 'Daily rate',
      ...open('/txn/daily-rate'),
    },
    'Ctrl+F5': {
      id: 'bill-wise-receipt',
      label: 'Bill-wise receipt',
      ...open('/txn/bill-to-bill'),
    },
    // ShoCtrlF6RateCut checks the "Rate Cut" right and opens TR_WH_SALE on a RATE CUT book
    // (`CurBookHelp("RATE CUT")`, MDI_FORM.cs:16107-16121). The web keeps that book scope on its own page:
    // /txn/wholesale-sale lists only WH SALES books and would not offer book 064 at all.
    'Ctrl+F6': {
      id: 'rate-cut',
      label: 'Rate cut',
      ...open('/txn/rate-cut'),
    },
    // TR_CASH serves both; the desktop opens it in bank mode, which the web models as a mode on the
    // receipt/payment forms.
    'Ctrl+F8': {
      id: 'bank-receipt',
      label: 'Bank receipt',
      ...open('/txn/receipt?mode=BANK'),
    },
    'Ctrl+F9': {
      id: 'bank-payment',
      label: 'Bank payment',
      ...open('/txn/payment?mode=BANK'),
    },
    'Ctrl+F11': {
      id: 'cash-bank-report',
      label: 'Cash / bank book',
      ...open('/reports/cash-book'),
    },
    // Previously unmapped because their destinations did not exist. Both report families are now built,
    // so the chords point at the real screens rather than a near-miss page.
    // MDI_FORM.cs:7147 'Order Zoom' -> RP_ORDER; MDI_FORM.cs:8994 'Tag Estmate' -> RP_TAG_ESTMATE.
    'Ctrl+F2': {
      id: 'order-zoom',
      label: 'Order zoom',
      ...open('/reports/order-lot-zoom'),
    },
    'Ctrl+F12': {
      id: 'tag-estimate',
      label: 'Tag estimate',
      ...open('/reports/tag-estimate'),
    },
  };
}

/**
 * Visible buttons make every accelerator keyboard- and screen-reader-accessible without F-keys.
 *
 * U101: one row that clips nothing. The desktop lists every shortcut in the MenuShort drop-down of its main tool strip
 * (MDI_FORM.cs:5542-5627); the strip shows as many as fit the width, in the desktop's key order, and lists the rest
 * under More. The keys themselves work whether a shortcut is in the row or under More.
 */
export function FormKeyHints({ actions }: { actions: FormKeyActions }) {
  useFormKeys(actions);
  const edition = useEditionCode();
  const keys = ALL_FORM_KEYS.filter((key) => actions[key] && inEdition(actions[key], edition));
  const strip = useRef<HTMLElement>(null);
  const widths = useRef<number[]>([]);
  const moreWidth = useRef(0);
  // null until the row is measured: the first pass draws every shortcut and More, so their widths can be read.
  const [shown, setShown] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  // A strip at the foot of a screen (Books) opens its More list upwards when there is no room below.
  const [up, setUp] = useState(false);
  const listId = useId();

  useLayoutEffect(() => {
    const nav = strip.current;
    if (!nav) return;
    const fit = () => {
      if (widths.current.length !== keys.length) {
        widths.current = Array.from(nav.querySelectorAll<HTMLElement>('[data-form-key]')).map(
          (button) => button.getBoundingClientRect().width,
        );
        moreWidth.current =
          nav.querySelector<HTMLElement>('[data-form-key-more]')?.getBoundingClientRect().width ??
          0;
      }
      const gap = parseFloat(getComputedStyle(nav).columnGap) || 0;
      // One pixel spare: the measured widths are fractional.
      setShown(fittingShortcuts(widths.current, nav.clientWidth - 1, gap, moreWidth.current));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [keys.length]);

  useLayoutEffect(() => {
    const nav = strip.current;
    const list = nav?.querySelector<HTMLElement>('[data-form-key-list]');
    if (!open || !nav || !list) return setUp(false);
    const box = nav.getBoundingClientRect();
    const below = window.innerHeight - box.bottom;
    setUp(list.offsetHeight + 4 > below && box.top > below);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') setOpen(false);
        return;
      }
      const more = strip.current?.querySelector('.form-key-more');
      if (!more?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', close, true);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', close, true);
    };
  }, [open]);

  const count = shown ?? keys.length;
  const rest = keys.slice(count);
  const hint = (key: FormKey, action: FormKeyAction) => (
    <>
      <kbd>{key}</kbd> {action.label}
    </>
  );
  return (
    <nav
      ref={strip}
      className="toolbar form-key-hints"
      aria-label="Desktop keyboard shortcuts"
      data-fitted={shown === null ? undefined : ''}
    >
      {keys.map((key, index) => {
        const action = actions[key] as FormKeyAction;
        return (
          <button
            key={key}
            type="button"
            className="ghost"
            data-form-key={key}
            hidden={index >= count}
            aria-label={`${key}: ${action.label}`}
            onClick={action.run}
          >
            {hint(key, action)}
          </button>
        );
      })}
      <span className="form-key-more" hidden={shown !== null && rest.length === 0}>
        <button
          type="button"
          className="ghost"
          data-form-key-more
          aria-label="More shortcuts"
          aria-expanded={open && rest.length > 0}
          aria-controls={open && rest.length > 0 ? listId : undefined}
          onClick={() => setOpen((value) => !value)}
        >
          More ▾
        </button>
        {open && rest.length > 0 && (
          <span
            id={listId}
            className="form-key-list"
            data-form-key-list
            data-up={up ? '' : undefined}
          >
            {rest.map((key) => {
              const action = actions[key] as FormKeyAction;
              return (
                <button
                  key={key}
                  type="button"
                  className="ghost"
                  aria-label={`${key}: ${action.label}`}
                  onClick={() => {
                    setOpen(false);
                    action.run();
                  }}
                >
                  {hint(key, action)}
                </button>
              );
            })}
          </span>
        )}
      </span>
    </nav>
  );
}
