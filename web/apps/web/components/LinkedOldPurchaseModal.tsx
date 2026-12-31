'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useWindowHome } from './KeptScreens';
import {
  isCashSaleParty,
  linkedPurchaseParty,
  roundHalfEven,
  walkInCashFigures,
  vbVal,
} from '@datacare/core';
import { get } from '../lib/api';
import { companyFlag } from '../lib/companySettings';
import { carryPurchaseHeader } from '../lib/purchaseCarry';
import { useGridKeyboard } from './GridKeyboard';
import { useOldPurchasePrint, type OldPurchaseRef } from './OldPurchasePrintQuestion';
import { TaxCodeField, useTaxCodes } from './PurchaseVoucherHelps';
import { stoneRowFromApi, subDetailInputs } from './SubDetailGrid';
import {
  blankTagRow,
  PurchaseTagGrid,
  regroupTagRows,
  tagRowsAfterLineRemoved,
  tagRowsFromView,
  tagsBodyFor,
  withOpenTagRow,
  type PurchaseTagRow,
} from './PurchaseTagGrid';
import {
  blankPurchaseLine,
  PurchaseLineGrid,
  REMOVE_ROW_QUESTION,
  purchaseDayRates,
  purchaseLineCounts as filled,
  purchaseLineFromView,
  purchaseLinesBody,
  usePurchasePricing,
  type PurchaseColumnSetup,
  type PurchaseLine,
} from './PurchaseEntryForm';

/**
 * Owner decision 2B: on a tax-invoice (BOOK_TYPE 'T') sale book the Sales screen's Old Gold / Old Silver totals rows
 * open the purchase entry on the URD book (TR_SALE.cs:18756-18842 opens TR_PURC on 043/044 with the sale's party,
 * 00045 becoming 00050, and the sale number in tSlBill read-only, TR_PURC.cs:13724-13740). "Done" brings back the
 * purchase's amount (BILL_OS; TOT_AMT for 00050) and net weight (TR_PURC.cs:13283-13312, TR_SALE.cs:16482-16497).
 * With PURC_WITH_HMTAX Y the desktop opens TR_PURC_HM instead, from a sale and from an order (TR_SALE.cs:18779, :18816;
 * TR_SALE_ORD.cs:11145-11150, :11181): the same purchase with a hallmark charge and its tax.
 *
 * The web saves nothing then: the purchase travels with the sale as `linkedOldPurchase: { gold?, silver? }` and the
 * server writes both in one transaction, reading the amounts back from the stored purchase. The figures here are the
 * purchase screen's own preview arithmetic (PurchaseEntryForm), so they equal what the server stores.
 */
type Metal = 'G' | 'S';
const KEY: Record<Metal, 'gold' | 'silver'> = { G: 'gold', S: 'silver' };
const WORD: Record<Metal, string> = { G: 'Gold', S: 'Silver' };

/** TR_PURC_HM's Hm Amt and Hm Tax rows; `code` is HM_TAX_CODE. */
interface Hallmark {
  amount: string;
  taxCode: string;
  taxPct: string;
}
interface Draft {
  lines: PurchaseLine[];
  /** The window's tag grid once it was changed (PUR-293); null: the stored tags go back with their lines. */
  tags: PurchaseTagRow[] | null;
  /** B113: the tax row by its TAX_MAST code (TR_PURC.cs:15211), which fills the rate; '' = no tax row. */
  taxCode: string;
  taxRatePct: string;
  discountAmount: string;
  roundOff: string;
  /** The hallmark charge and its tax, on a company that buys with them (SOR-152); null = TR_PURC, which has none. */
  hallmark: Hallmark | null;
  /** The stored purchase as reopened (GET /sales/:vchNo `linkedOldPurchases[].purchase`); unshown values go back. */
  view: Record<string, unknown> | null;
  amount: number;
  netWt: number;
  stored?: string; // "043/00001"
  /** The stored purchase's VCH_NO: a sale with several linked purchases sends each with it. */
  vchNo?: string;
  /** Entered or changed since it was loaded or saved: only then does the sale save send it (absent = keep). */
  dirty: boolean;
}
/**
 * A linked purchase the operator may not view (no Purchase view right): amounts only, kept unchanged on save. B394: the
 * window then opens a NEW purchase (TR_SALE.cs:18762 opens one for a changed amount), sent with `action: 'add'`.
 */
interface Summary {
  metal: Metal;
  coBook: string;
  vchNo: string;
  amount: number;
  netWt: number;
}

const n = (v: string) => vbVal(v); // Val(cell.Text), B338
const str = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const money = (v: number) => v.toLocaleString('en-IN', { minimumFractionDigits: 2 });
const stonesOf = (line: PurchaseLine | undefined) => {
  const s = line?.source?.stones;
  const rows = Array.isArray(s) ? subDetailInputs(s.map((x) => stoneRowFromApi(x))) : [];
  return rows.length ? rows : undefined;
};

const linesOf = (d: Pick<Draft, 'lines' | 'tags'>) => {
  const { tags } = d;
  const kept = d.lines.flatMap((line, i) => (filled(line) ? [i] : []));
  return purchaseLinesBody(
    d.lines,
    (i) => stonesOf(d.lines[i]),
    tags ? (i) => tagsBodyFor(regroupTagRows(tags, kept), i) : undefined,
  );
};

/** The tag grid of the window as it opens on a draft. */
const tagsOf = (d: Draft | undefined): PurchaseTagRow[] =>
  d?.tags ??
  (d?.view
    ? tagRowsFromView((d.view.lines as unknown[] | undefined) ?? [], '')
    : [blankTagRow(0, '')]);
const tagSignature = (rows: PurchaseTagRow[]) =>
  JSON.stringify(rows.map((row) => [row.line, tagsBodyFor([row], row.line)]).filter(([, t]) => t));

/**
 * The linked purchase as the request sends it: the modal's own fields, over the stored header it does not show. Tender,
 * kasar, TCS and TDS are the modal's keys too and left empty (hallmark as well with PURC_WITH_HMTAX N), so the bill the modal previews is what the
 * server stores (BILL_OS = TOT_AMT; a 00050 purchase is paid in cash by the server itself, TR_PURC.cs:15087-15090).
 */
function purchaseBody(d: Draft, interState: boolean, withNumber = false) {
  const rof = n(d.roundOff);
  const hm = d.hallmark && hallmarkFigures(d.lines, d.hallmark);
  return carryPurchaseHeader(d.view, {
    ...(withNumber && d.vchNo ? { vchNo: d.vchNo } : {}),
    taxRatePct: n(d.taxRatePct),
    // B113: the code, so two tax masters at one rate are told apart (taxPolicy.ts resolves a blank code by rate).
    taxCode: d.taxCode || undefined,
    interState,
    discountAmount: d.discountAmount ? n(d.discountAmount) : undefined,
    discountPct: undefined,
    roundOffAmount: rof !== 0 ? rof : undefined,
    ...{ cashAmt: undefined, chequeAmt: undefined, cardAmt: undefined, upiAmt: undefined },
    ...{ kasar: undefined, bankAc: undefined, cashAc: undefined, kasarAc: undefined },
    ...{ tcsCode: undefined, tcsPct: undefined, tcsAmount: undefined },
    ...{ tdsCode: undefined, tdsPct: undefined, tdsAmount: undefined },
    hmAmount: hm?.amount,
    hmTaxPct: hm?.taxPct,
    hmTaxCode: hm?.taxCode || undefined,
    lines: linesOf(d),
  });
}
/** The charge and tax rate as TR_PURC_HM has them: lines that carry an HmAmt give the charge (TR_PURC_HM.cs:9985). */
function hallmarkFigures(lines: PurchaseLine[], hm: Hallmark) {
  const own = lines.reduce((sum, line) => sum + Number(line.source?.hmIdAmount ?? 0), 0);
  const amount = own ? roundHalfEven(own, 0) : r2(n(hm.amount));
  return { fromLines: own !== 0, amount, taxCode: hm.taxCode, taxPct: n(hm.taxPct) };
}
/** What Done compares to decide whether the operator changed the purchase. */
const signature = (
  d: Pick<
    Draft,
    'lines' | 'tags' | 'taxCode' | 'taxRatePct' | 'discountAmount' | 'roundOff' | 'hallmark'
  >,
) =>
  JSON.stringify([
    linesOf(d),
    d.taxCode,
    n(d.taxRatePct),
    n(d.discountAmount),
    n(d.roundOff),
    d.hallmark && hallmarkFigures(d.lines, d.hallmark),
  ]);

function draftFromView(p: Record<string, any>, amount: number, netWt: number): Draft {
  const lines = (p.lines ?? []).map(purchaseLineFromView) as PurchaseLine[];
  return {
    lines: lines.length ? lines : [blankPurchaseLine()],
    tags: null,
    taxCode: String(p.taxCode ?? '').trim(),
    taxRatePct: str(p.taxRatePct) || '0',
    discountAmount: str(p.discountAmount),
    roundOff: str(p.roundOffAmount),
    hallmark:
      n(str(p.hmAmount)) || String(p.hmTaxCode ?? '').trim()
        ? {
            amount: str(p.hmAmount),
            taxCode: String(p.hmTaxCode ?? '').trim(),
            taxPct: str(p.hmTaxPct),
          }
        : null,
    view: p,
    amount,
    netWt,
    dirty: false,
  };
}

export interface SaleContext {
  enabled: boolean;
  acCode: string;
  acName: string;
  vchDate: string;
  coBook: string;
  vchNo: string;
  /** The sale's inter-state flag: the purchase is on the same party, so its GST type is the same. */
  interState: boolean;
}

/** The purchase party (TR_PURC.cs:13724-13740: the cash sale party, 00045 or WALKIN, buys as 00050) and its GST split. */
const purchaseParty = (sale: SaleContext) =>
  isCashSaleParty(sale.acCode)
    ? { acCode: linkedPurchaseParty(sale.acCode), interState: false }
    : { acCode: sale.acCode, interState: sale.interState };

/** One linked purchase as the sale read or save returns it. */
type LinkedSummary = {
  metal?: unknown;
  coBook?: unknown;
  vchNo?: unknown;
  amount?: unknown;
  netWt?: unknown;
};
const metalOf = (x: LinkedSummary): Metal => (x.metal === 'S' ? 'S' : 'G');

/**
 * B394: the bill's Old Gold / Old Silver cell from one metal's purchases in the order taken: the last one's figure, as
 * the server's `billOldMetalCell` (linkedOldPurchaseSale.ts, TR_SALE.cs:16491-16496). The amount rule after an add on a
 * reopened bill is still checked on the lab desktop; both sides change together.
 */
export function billOldMetalCell<T>(mine: readonly T[], pick: (p: T) => number): number {
  const last = mine[mine.length - 1];
  return last ? pick(last) : 0;
}

/** State, request body and screen node of the sale's linked old-gold / old-silver purchases. */
export function useLinkedOldPurchase(
  sale: SaleContext,
  afterDone: RefObject<HTMLInputElement | null>,
) {
  // Several purchases per metal: the desktop opens a new TR_PURC on 043 / 044 each time the Old Gold / Silver amount
  // changes (TR_SALE.cs:18995-19032), in the order taken; the row's amount is the last one's (TR_PURC.cs:13283-13312).
  const [drafts, setDrafts] = useState<Partial<Record<Metal, Draft[]>>>({});
  const [locked, setLocked] = useState<Summary[] | null>(null);
  // B394: the stored purchases the operator removed (×): the save names each in `remove`; one left out is kept.
  const [removed, setRemoved] = useState<Array<{ coBook: string; vchNo: string }>>([]);
  // The stored state the request is compared with: which metals are linked, on which party and date.
  const [base, setBase] = useState<{ metals: Metal[]; party: string; date: string } | null>(null);
  const [open, setOpen] = useState<{ metal: Metal; index: number } | null>(null);
  /**
   * B366: the metals whose amount was typed as 0. The desktop then opens nothing and saves OLD_GL_AMT 0, while the URD
   * purchase stays posted and linked (TR_SALE.cs:18756-18842 only for an amount, :15064); its reopen shows the 0.
   */
  const [off, setOff] = useState<Metal[]>([]);
  const rowsRef = useRef<HTMLDivElement>(null);
  const silverRef = useRef<HTMLButtonElement>(null);
  const goldRef = useRef<HTMLButtonElement>(null);

  const rows: Array<{ metal: Metal; amount: number; netWt: number; label: string }> = (
    ['G', 'S'] as const
  ).map((metal) => {
    const lockedRows = (locked ?? []).filter((s) => s.metal === metal);
    const list = drafts[metal] ?? [];
    // B394: without Purchase View the drafts are the new purchases, taken after the stored ones.
    const taken = !off.includes(metal);
    const amount = taken ? billOldMetalCell([...lockedRows, ...list], (p) => p.amount) : 0;
    const netWt = taken ? billOldMetalCell([...lockedRows, ...list], (p) => p.netWt) : 0;
    const label = [
      ...lockedRows.map((x) => `${x.coBook}/${x.vchNo}`),
      ...list.map((d) => d.stored ?? 'not saved yet'),
    ].join(', ');
    return { metal, amount: r2(amount), netWt: r3(netWt), label };
  });
  const amount = sale.enabled ? r2(rows.reduce((s, r) => s + r.amount, 0)) : 0;

  const reset = () => {
    setDrafts({});
    setLocked(null);
    setRemoved([]);
    setBase(null);
    setOpen(null);
    setOff([]);
  };

  /** GET /sales/:vchNo `linkedOldPurchases[]`: the full purchase with the Purchase view right, else amounts only. */
  const load = (view: {
    linkedOldPurchases?: any[];
    acCode?: unknown;
    vchDate?: unknown;
    oldGoldAmount?: unknown;
    oldSilverAmount?: unknown;
  }) => {
    reset();
    const found = Array.isArray(view.linkedOldPurchases) ? view.linkedOldPurchases : [];
    if (!found.length) return;
    const saved = { G: view.oldGoldAmount, S: view.oldSilverAmount };
    setOff(
      (['G', 'S'] as const).filter(
        (m) => saved[m] != null && Number(saved[m]) === 0 && found.some((x) => metalOf(x) === m),
      ),
    );
    setBase({
      metals: found.map(metalOf),
      party: String(view.acCode ?? ''),
      date: String(view.vchDate ?? ''),
    });
    if (found.some((x) => !x.purchase)) {
      setLocked(
        found.map((x) => ({
          metal: x.metal === 'S' ? 'S' : 'G',
          coBook: String(x.coBook ?? ''),
          vchNo: String(x.vchNo ?? ''),
          amount: Number(x.amount ?? 0),
          netWt: Number(x.netWt ?? 0),
        })),
      );
      return;
    }
    const next: Partial<Record<Metal, Draft[]>> = {};
    for (const x of found) {
      const metal: Metal = x.metal === 'S' ? 'S' : 'G';
      next[metal] = [
        ...(next[metal] ?? []),
        {
          ...draftFromView(x.purchase, Number(x.amount ?? 0), Number(x.netWt ?? 0)),
          stored: `${x.coBook}/${x.vchNo}`,
          vchNo: String(x.vchNo ?? ''),
          // C13: a WALKIN sale's purchase saved before it was booked on 00050 goes there with the next save.
          dirty: String(x.purchase.acCode ?? '').trim() !== linkedPurchaseParty(view.acCode),
        },
      ];
    }
    setDrafts(next);
  };

  /**
   * The request's `linkedOldPurchase`. Omitted on a non-T book and when nothing changed: the server then keeps the
   * stored purchases (checking they still match the sale's party and date), so an edit of the sale alone needs no
   * Purchase right. A stored purchase the request leaves out is kept too (B394): only `remove` deletes one. Without
   * Purchase View it carries only the new purchases, with `action: 'add'`.
   */
  const body = () => {
    if (!sale.enabled) return undefined;
    if (locked) {
      const added = (m: Metal) =>
        (drafts[m] ?? []).map((d) => purchaseBody(d, purchaseParty(sale).interState));
      const gold = added('G');
      const silver = added('S');
      if (!gold.length && !silver.length) return undefined;
      return {
        action: 'add' as const,
        ...(gold.length ? { gold } : {}),
        ...(silver.length ? { silver } : {}),
      };
    }
    const stored = base?.metals ?? [];
    const storedCount = (m: Metal) => stored.filter((x) => x === m).length;
    const has = (m: Metal) => (drafts[m]?.length ?? 0) > 0;
    const changed =
      (['G', 'S'] as const).some(
        (m) =>
          storedCount(m) !== (drafts[m] ?? []).filter((d) => d.vchNo).length ||
          (drafts[m] ?? []).some((d) => d.dirty),
      ) ||
      (!!base &&
        (has('G') || has('S')) &&
        (base.party !== sale.acCode || base.date !== sale.vchDate));
    if (!changed) return undefined;
    const { interState } = purchaseParty(sale);
    // One purchase goes as one object (it edits the book's single stored purchase); several as a list, each stored one
    // with its number (linkedOldPurchaseSale.ts). A new one beside a removed stored one goes as a list, so it is new.
    const of = (m: Metal) => {
      const list = drafts[m] ?? [];
      return list.length === 1 && storedCount(m) <= 1 && (storedCount(m) === 0 || !!list[0]!.vchNo)
        ? purchaseBody(list[0]!, interState)
        : list.map((d) => purchaseBody(d, interState, true));
    };
    return {
      ...(has('G') ? { gold: of('G') } : {}),
      ...(has('S') ? { silver: of('S') } : {}),
      ...(removed.length ? { remove: removed } : {}),
    };
  };

  /**
   * After a save: the stored amounts (POST/PUT `linkedOldPurchases`) become the rows and the new baseline, and each
   * purchase entered or changed asks for its print (TR_PURC.cs:13283-13318).
   */
  const print = useOldPurchasePrint();
  const saved = async (response: { linkedOldPurchases?: LinkedSummary[] }, sent: boolean) => {
    if (!sent || !sale.enabled) return;
    const found = Array.isArray(response.linkedOldPurchases) ? response.linkedOldPurchases : [];
    setRemoved([]);
    if (locked) {
      // B394: the new purchases join the stored ones, shown as amounts only; each new one asks for its print.
      const summaries: Summary[] = found.map((x) => ({
        metal: metalOf(x),
        coBook: String(x.coBook ?? ''),
        vchNo: String(x.vchNo ?? ''),
        amount: Number(x.amount ?? 0),
        netWt: Number(x.netWt ?? 0),
      }));
      const fresh = summaries.filter(
        (x) => !locked.some((l) => l.coBook === x.coBook && l.vchNo === x.vchNo),
      );
      setLocked(summaries);
      setDrafts({});
      setBase({ metals: found.map(metalOf), party: sale.acCode, date: sale.vchDate });
      await print.ask(fresh.map(({ metal, coBook, vchNo }) => ({ metal, coBook, vchNo })));
      return;
    }
    setBase({ metals: found.map(metalOf), party: sale.acCode, date: sale.vchDate });
    setDrafts((all) => {
      const next: Partial<Record<Metal, Draft[]>> = {};
      for (const x of found) {
        const metal = metalOf(x);
        const list = next[metal] ?? [];
        const d = all[metal]?.[list.length];
        if (!d) continue;
        next[metal] = [
          ...list,
          {
            ...d,
            amount: Number(x.amount ?? 0),
            netWt: Number(x.netWt ?? 0),
            stored: `${String(x.coBook ?? '')}/${String(x.vchNo ?? '')}`,
            vchNo: String(x.vchNo ?? ''),
            dirty: false,
          },
        ];
      }
      return next;
    });
    const written: OldPurchaseRef[] = [];
    for (const metal of ['G', 'S'] as const)
      found
        .filter((x) => metalOf(x) === metal)
        .forEach((x, i) => {
          if (drafts[metal]?.[i]?.dirty)
            written.push({ metal, coBook: String(x.coBook ?? ''), vchNo: String(x.vchNo ?? '') });
        });
    await print.ask(written);
  };

  // While the purchase is open the sale form is inert (as OrderAdvanceConfirm): no book switch or save behind it.
  // Closing returns focus in the same commit that removes the dialog: the previous run's cleanup has already lifted
  // `inert`, so the row (or the next field) takes focus before anything else can observe the closed dialog. A deferred
  // focus (setTimeout) left a window in which focus sat on <body>.
  const focusAfter = useRef<() => HTMLElement | null>(null);
  useLayoutEffect(() => {
    const form = rowsRef.current?.closest('form');
    if (!open) {
      const target = focusAfter.current?.();
      focusAfter.current = null;
      target?.focus();
      return;
    }
    if (!form) return;
    form.setAttribute('inert', '');
    return () => form.removeAttribute('inert');
  }, [open]);

  /**
   * TR_SALE.cs:19125-19150: a T-book sale on the cash party 00045 with linked old metal takes the desktop's own cash
   * figure (the server refuses any other, linkedOldMetal.ts). Old above the bill: no cash, the excess paid back.
   */
  const walkInCash = (p: {
    total: number;
    advance: number;
    kasar: number;
    upi: number;
    otherTenders: number;
    digits: 0 | 2;
  }): { cash: number; paid: number } | null => {
    if (!sale.enabled || !isCashSaleParty(sale.acCode) || amount === 0) return null;
    return walkInCashFigures({ ...p, oldAmount: amount });
  };

  const close = (metal: Metal) => {
    focusAfter.current = () => (metal === 'G' ? goldRef : silverRef).current;
    setOpen(null);
  };
  /** Asks first (B366): a purchase that was saved is deleted with the bill's save, its gold taken out of stock again. */
  const removeAt = (metal: Metal, index: number): boolean => {
    const draft = drafts[metal]?.[index];
    const stored = draft?.stored;
    const what = stored ? `Purchase ${stored} is deleted when you save` : 'What you typed is lost';
    if (!window.confirm(`Remove this Old ${WORD[metal]} purchase? ${what}.`)) return false;
    // B394: the save names it in `remove` (Purchase Delete right); leaving it out alone would keep it.
    if (stored && draft?.vchNo) {
      const coBook = stored.split('/')[0] ?? '';
      setRemoved((all) => [...all, { coBook, vchNo: draft.vchNo! }]);
    }
    setOff((all) => all.filter((m) => m !== metal));
    setDrafts((all) => {
      const list = (all[metal] ?? []).filter((_, i) => i !== index);
      const { [metal]: _gone, ...rest } = all;
      return list.length ? { ...rest, [metal]: list } : rest;
    });
    return true;
  };
  // B394: without Purchase View the stored purchase is not shown: the window opens a new one.
  const openLatest = (metal: Metal) =>
    setOpen({
      metal,
      index: locked ? (drafts[metal]?.length ?? 0) : Math.max(0, (drafts[metal]?.length ?? 0) - 1),
    });

  const node = sale.enabled ? (
    <div className="row" style={{ marginTop: 10 }} data-testid="sales-linked-old" ref={rowsRef}>
      {print.node}
      {rows.map((row) => (
        <div className="field" key={row.metal}>
          <label>Old {WORD[row.metal]}</label>
          <div className="toolbar">
            <button
              type="button"
              className="ghost"
              ref={row.metal === 'G' ? goldRef : silverRef}
              title={
                locked
                  ? 'You may not view Purchase: the stored purchase stays as it is; this opens a new one'
                  : undefined
              }
              onClick={() => openLatest(row.metal)}
            >
              Old {WORD[row.metal]} purchase…
            </button>
            <span data-testid={`sales-old-${KEY[row.metal]}-amount`}>{money(row.amount)}</span>
            <span className="muted" data-testid={`sales-old-${KEY[row.metal]}-wt`}>
              {row.netWt.toFixed(3)} g{row.label ? ` · ${row.label}` : ''}
            </span>
            {(drafts[row.metal] ?? []).map((d, index, list) => (
              <span key={index} className="toolbar">
                {list.length > 1 && (
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => setOpen({ metal: row.metal, index })}
                  >
                    {d.stored ?? 'new'} {money(d.amount)}
                  </button>
                )}
                <button
                  type="button"
                  className="danger"
                  aria-label={`Remove Old ${WORD[row.metal]} purchase${list.length > 1 ? ` ${index + 1}` : ''}`}
                  onClick={() => removeAt(row.metal, index)}
                >
                  ×
                </button>
              </span>
            ))}
            {/* TR_SALE.cs:18995-19032: a changed Old Gold amount opens a NEW purchase on 043 beside the stored one. */}
            {!locked && (drafts[row.metal]?.length ?? 0) > 0 && (
              <button
                type="button"
                className="ghost"
                onClick={() => setOpen({ metal: row.metal, index: drafts[row.metal]?.length ?? 0 })}
              >
                + Another Old {WORD[row.metal]} purchase
              </button>
            )}
          </div>
        </div>
      ))}
      {open && (
        <LinkedOldPurchaseModal
          key={`${open.metal}-${open.index}`}
          metal={open.metal}
          draft={drafts[open.metal]?.[open.index]}
          sale={sale}
          onCancel={() => close(open.metal)}
          onRemove={() => {
            if (removeAt(open.metal, open.index)) close(open.metal);
          }}
          onDone={(d) => {
            const before = drafts[open.metal]?.[open.index];
            const dirty = !before || before.dirty || signature(before) !== signature(d);
            setOff((all) => all.filter((m) => m !== open.metal));
            setDrafts((all) => {
              const list = [...(all[open.metal] ?? [])];
              list[open.index] = { ...d, vchNo: before?.vchNo, dirty };
              return { ...all, [open.metal]: list };
            });
            focusAfter.current = () => (open.metal === 'G' ? silverRef.current : afterDone.current);
            setOpen(null);
          }}
        />
      )}
    </div>
  ) : null;

  /**
   * An amount typed in the totals' Old Gold / Old Silver row (TR_SALE.cs:18756-18834): another figure than the row's own
   * opens a purchase; false when nothing opens. A 0 takes the amount off the bill and leaves the purchase as it is; the
   * purchase's own amount typed again brings it back (OldGoldPurcAmt, :18762).
   */
  const openTyped = (metal: Metal, typed: number): boolean => {
    const now = rows.find((row) => row.metal === metal)?.amount ?? 0;
    if (!sale.enabled || typed === now) return false;
    const list = [...(locked ?? []).filter((s) => s.metal === metal), ...(drafts[metal] ?? [])];
    if (typed === 0 || (now === 0 && typed === list[list.length - 1]?.amount)) {
      setOff((all) => [...all.filter((m) => m !== metal), ...(typed === 0 ? [metal] : [])]);
      return false;
    }
    // B394: without Purchase View too, a new purchase beside the stored one.
    setOpen({ metal, index: drafts[metal]?.length ?? 0 });
    return true;
  };
  const amounts = {
    G: sale.enabled ? (rows[0]?.amount ?? 0) : 0,
    S: sale.enabled ? (rows[1]?.amount ?? 0) : 0,
  };
  /** The request's `oldMetalOff`: the metals taken off the bill whose purchase stays (absent without one). */
  const taken = off.map((m) => KEY[m]);
  const offBody = sale.enabled && taken.length ? taken : undefined;
  return { amount, amounts, offBody, openTyped, load, reset, body, saved, walkInCash, node };
}

type UrdResolved = { coBook: string; bookName: string } | { error: string };

function LinkedOldPurchaseModal({
  metal,
  draft,
  sale,
  onCancel,
  onRemove,
  onDone,
}: {
  metal: Metal;
  draft: Draft | undefined;
  sale: SaleContext;
  onCancel: () => void;
  onRemove: () => void;
  onDone: (draft: Omit<Draft, 'dirty'>) => void;
}) {
  const [book, setBook] = useState<UrdResolved | null>(null);
  const bookCode = book && !('error' in book) ? book.coBook : '';
  const [dayRates, setDayRates] = useState({ goldRate: 0, silverRate: 0 });
  const pricing = usePurchasePricing({ book: bookCode, ...dayRates });
  // URD books skip the default tax code 10 (TR_PURC.cs:11657): a new linked purchase starts at 0% tax.
  const [lines, setLines] = useState<PurchaseLine[]>(
    () => draft?.lines ?? [blankPurchaseLine(metal)],
  );
  // PUR-293: the desktop opens the whole TR_PURC here, so an old gold line can be given a tag (TR_PURC.cs:8890-8899).
  const [tagRows, setTagRows] = useState<PurchaseTagRow[]>(() => tagsOf(draft));
  const [tagLine, setTagLine] = useState(0);
  const [tagAt, setTagAt] = useState(0);
  const [setup, setSetup] = useState<{
    columns?: PurchaseColumnSetup;
    tagColumns?: PurchaseColumnSetup;
    tagStoneColumns?: PurchaseColumnSetup;
  }>({});
  useEffect(() => {
    let live = true;
    // B389: read with the Purchase right or the sale's / sales order's (oldGoldWindowReads.ts); on a failed read the
    // grids keep the installer's columns.
    get<typeof setup>('/purchases/entry-helps')
      .then((helps) => live && setSetup(helps))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const [taxRatePct, setTaxRatePct] = useState(draft?.taxRatePct ?? '0');
  // B113: the tax row is picked by code as on the Purchase screen; the URD book proposes none (TR_PURC.cs:12043).
  const [taxCode, setTaxCode] = useState(draft?.taxCode ?? '');
  const taxCodes = useTaxCodes('/purchases');
  const { acCode: party, interState } = purchaseParty(sale);
  const [discountAmount, setDiscountAmount] = useState(draft?.discountAmount ?? '');
  const [roundOff, setRoundOff] = useState(draft?.roundOff ?? '');
  const [typedHallmark, setHallmark] = useState(
    draft?.hallmark ?? { amount: '', taxCode: '', taxPct: '' },
  );
  // PURC_WITH_HMTAX Y opens TR_PURC_HM, N opens TR_PURC, whose save has no charge (B243).
  const hallmark = companyFlag(pricing.companySettings, 'PURC_WITH_HMTAX', 'N')
    ? typedHallmark
    : null;
  const hm = hallmark && hallmarkFigures(lines, hallmark);
  const [msg, setMsg] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const home = useWindowHome();
  const setLine = pricing.lineSetter(setLines);
  const { taxable, taxPrev, hmTax, totalPrev } = pricing.bill({
    lines,
    discountAmount,
    taxRatePct,
    interState,
    roundOff,
    hallmark: hm ?? undefined,
  });
  const netWt = r3(lines.filter(filled).reduce((s, l) => s + l.grid.netWt, 0));
  /** Ctrl+D: the window is TR_PURC, which asks first (TR_PURC.cs:6398-6408). */
  const removeLine = (row: number): boolean => {
    if (!window.confirm(REMOVE_ROW_QUESTION)) return false;
    setLines((rows) =>
      rows.length === 1 ? [blankPurchaseLine(metal)] : rows.filter((_, i) => i !== row),
    );
    setTagRows((rows) => tagRowsAfterLineRemoved(rows, row));
    return true;
  };
  /** Done, or Cancel while Done is disabled; Escape on it closes the window. */
  const toDone = () =>
    (
      box.current?.querySelector<HTMLButtonElement>('button.primary:not([disabled])') ??
      box.current?.querySelector<HTMLButtonElement>('[data-cancel]')
    )?.focus();
  const onGridKey = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: () => setLines((rows) => [...rows, blankPurchaseLine(metal)]),
    onRemoveRow: removeLine,
    // Escape goes on to the tag grid, and from there to Done (TR_PURC.cs:13498-13530).
    onEscape: () => {
      if (hallmark) return toDone();
      setTagRows((rows) => withOpenTagRow(rows, tagLine, pricing.defaultLType));
      setTimeout(() =>
        box.current
          ?.querySelector<HTMLInputElement>(
            '[data-testid="purchase-tag-grid"] tbody tr:last-child input[aria-label^="Tag ItCode"]',
          )
          ?.focus(),
      );
    },
  });

  // RTyp N works touch and fine back from the day's fine rate (TR_PURC.cs:7372-7390).
  useEffect(() => {
    let live = true;
    purchaseDayRates(sale.vchDate)
      .then((r) => live && setDayRates({ goldRate: r.goldRate, silverRate: r.silverRate }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [sale.vchDate]);
  // The URD book the server will use (urdBook.ts), or its message telling the operator how to create one.
  useEffect(() => {
    let live = true;
    get<{ resolved: Record<'gold' | 'silver', UrdResolved> }>('/sales/urd-books')
      .then((v) => live && setBook(v.resolved[KEY[metal]]))
      .catch(() => live && setBook({ error: 'The old gold purchase book could not be read' }));
    return () => {
      live = false;
    };
  }, [metal]);
  // Before the grid is shown: a key typed as soon as it appears must not land in another cell than the one clicked.
  useLayoutEffect(() => {
    if (book && !('error' in book))
      box.current?.querySelector<HTMLInputElement>('table.grid tbody input')?.focus();
    else if (book) box.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
  }, [book]);

  // Escape closes the dialog wherever focus is (the sale form behind it is inert).
  useEffect(() => {
    const onDoc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || box.current?.contains(e.target as Node))
        return;
      if (!box.current?.isConnected) return; // its screen waits (lib/keptScreens.ts)
      e.preventDefault();
      onCancel();
    };
    document.addEventListener('keydown', onDoc);
    return () => document.removeEventListener('keydown', onDoc);
  }, [onCancel]);

  // Desktop-like Enter: a header field moves to the next one; the grid has its own walk (GridKeyboard).
  // Tab is trapped in the dialog.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return;
    if (e.key === 'Tab') {
      const focusable = Array.from(
        box.current?.querySelectorAll<HTMLElement>('input,select,button,textarea,[tabindex]') ?? [],
      ).filter((el) => !(el as HTMLInputElement).disabled && el.tabIndex >= 0);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    const target = e.target as HTMLElement;
    if (e.key !== 'Enter' || target.closest('table') || target.tagName === 'BUTTON') return;
    e.preventDefault();
    const all = Array.from(
      box.current?.querySelectorAll<HTMLElement>('input:not([readonly]),select,button') ?? [],
    ).filter((el) => !(el as HTMLInputElement).disabled);
    all[all.indexOf(target) + 1]?.focus();
  };

  const done = () => {
    if (!lines.some(filled)) {
      setMsg(`Enter at least one Old ${WORD[metal]} line (item and net weight or rate)`);
      return;
    }
    const tagsKept =
      lines.length === (draft?.lines.length ?? 1) &&
      tagSignature(tagRows) === tagSignature(tagsOf(draft));
    onDone({
      lines,
      tags: hallmark ? null : tagsKept ? (draft?.tags ?? null) : tagRows,
      taxCode,
      taxRatePct,
      discountAmount,
      roundOff,
      hallmark: hm?.amount || hm?.taxCode ? hallmark : null,
      view: draft?.view ?? null,
      amount: r2(totalPrev),
      netWt,
      stored: draft?.stored,
    });
  };

  const ro = (label: string, value: string) => (
    <div className="field">
      <label>{label}</label>
      <input aria-label={`Old ${WORD[metal]} ${label}`} value={value} readOnly />
    </div>
  );

  return createPortal(
    <div
      ref={box}
      className="panel"
      role="dialog"
      aria-modal="true"
      aria-label={`Old ${WORD[metal]} purchase`}
      onKeyDown={onKeyDown}
      style={{
        position: 'fixed',
        top: '5vh',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(1100px, 96vw)',
        maxHeight: '90vh',
        overflow: 'auto',
        zIndex: 1000,
        boxShadow: '0 4px 24px rgba(0,0,0,.35)',
      }}
    >
      <h2 style={{ marginTop: 0 }}>Old {WORD[metal]} purchase</h2>
      {!book ? (
        <p className="muted">Loading the URD purchase book…</p>
      ) : 'error' in book ? (
        <div className="msg err" role="alert" data-testid="linked-old-no-book">
          {book.error}
        </div>
      ) : (
        <>
          <div className="row">
            {ro('Book', `${book.coBook} — ${book.bookName}`)}
            {ro(
              'Party',
              party === sale.acCode ? `${party} ${sale.acName}`.trim() : `${party} (cash purchase)`,
            )}
            {ro('Date', sale.vchDate)}
            {ro('Sale Bill', `${sale.coBook}/${sale.vchNo || 'new'}`)}
            <TaxCodeField
              rows={taxCodes}
              code={taxCode}
              onChange={(code, pct) => {
                setTaxCode(code);
                if (pct != null) setTaxRatePct(pct);
              }}
            />
            {ro('Tax %', taxRatePct)}
            <div className="field">
              <label>Discount ₹</label>
              <input value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} />
            </div>
            {ro('Inter-state', interState ? 'Yes (IGST)' : 'No (CGST+SGST)')}
            {!pricing.tdsOn && (
              <div className="field">
                <label>Round Off</label>
                <input value={roundOff} onChange={(e) => setRoundOff(e.target.value)} />
              </div>
            )}
          </div>
          {hallmark && hm && (
            <div className="row" data-testid="linked-old-hallmark">
              <div className="field">
                <label htmlFor="linked-old-hm-amount">Hm Amt</label>
                <input
                  id="linked-old-hm-amount"
                  inputMode="decimal"
                  value={hm.fromLines ? hm.amount.toFixed(2) : hallmark.amount}
                  readOnly={hm.fromLines}
                  onChange={(e) => setHallmark({ ...hallmark, amount: e.target.value })}
                />
              </div>
              <TaxCodeField
                rows={taxCodes}
                label="Hm Tax"
                code={hallmark.taxCode}
                onChange={(taxCode, pct) =>
                  setHallmark({ ...hallmark, taxCode, taxPct: pct ?? hallmark.taxPct })
                }
              />
              {ro('Hm Tax %', hallmark.taxPct || '0')}
              {ro('Hm Tax Amt', money(hmTax))}
            </div>
          )}
          <div
            onFocus={(e) => {
              // The item line the cursor is on owns the tag rows typed next.
              const tr = (e.target as HTMLElement).closest('tbody tr');
              if (tr?.parentElement) setTagLine(Array.from(tr.parentElement.children).indexOf(tr));
            }}
          >
            <PurchaseLineGrid
              lines={lines}
              setLines={setLines}
              setLine={setLine}
              pricing={pricing}
              onGridKey={onGridKey}
              vchDate={sale.vchDate}
              itmType={metal}
              acCode={purchaseParty(sale).acCode}
              book={bookCode}
              columns={setup.columns}
              lotLocked={!!draft?.stored}
            />
          </div>
          {!hallmark && (
            <PurchaseTagGrid
              rows={tagRows}
              setRows={setTagRows}
              currentLine={tagLine}
              current={tagAt}
              setCurrent={setTagAt}
              lineItem={(line) => lines[line]?.itCode ?? ''}
              defaultLType={pricing.defaultLType}
              onImage={() =>
                setMsg('Save the bill, then open its purchase to photograph this tag.')
              }
              vchDate={sale.vchDate}
              columns={setup.tagColumns}
              stoneColumns={setup.tagStoneColumns}
              onEscape={toDone}
            />
          )}
          <p className="muted" data-testid="linked-old-totals">
            Taxable ₹{taxable.toLocaleString('en-IN')} · Tax ₹{taxPrev.toLocaleString('en-IN')} ·{' '}
            <b>Amount ₹{money(r2(totalPrev))}</b> · Net Wt {netWt.toFixed(3)} g
          </p>
        </>
      )}
      {pricing.settingsState.status === 'error' && (
        <p className="msg err" data-testid="linked-old-settings-error">
          Company settings could not be read, so the purchase amount cannot be computed as the
          server stores it: Done is disabled. Reload the page, or ask for the Settings view right.
        </p>
      )}
      {msg && <div className="msg err">{msg}</div>}
      <div className="toolbar">
        <span className="spacer" />
        {draft && (
          <button type="button" className="danger" onClick={onRemove}>
            Remove
          </button>
        )}
        <button type="button" className="ghost" data-cancel onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          onClick={done}
          disabled={!book || 'error' in book || !pricing.settingsReady}
        >
          Done
        </button>
      </div>
    </div>,
    home,
  );
}
