'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { round, vbVal } from '@datacare/core';
import { del, get, post, put, ApiError } from '../../../../lib/api';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { LookupPicker } from '../../../../components/LookupPicker';
import { desktopGlobalFormKeyActions, FormKeyHints } from '../../../../components/FormKeys';
import { MasterActionBar } from '../MasterActionBar';
import { dismissRefusalOnKey } from '../refusal';

/**
 * Item master (desktop MS_ITEM, Master → Item), laid out as its form spec
 * (`web/apps/api/form-specs/DataCareNext.MS_ITEM.layout.json`): the SEARCH RECORD box and the Code / Name / Safe list on
 * the left; Pr Code, Gr Code with the trade type, Item Code with the item and tag types, Item Name, Safe Name with Stk
 * Display, Hsn Code, Unit Name, Rate Per, Labour Rate, Labour % with Ght %, Conversion %, Discount %, Item Rate, Oth itm
 * Rate with its type and Bag Weight on the right; Print, Save, Cancel, Delete and Exit along the bottom.
 *
 * - A new entry has blank boxes, the first unit of the company's items, Safe MAIN, Gram Wise, Yes, Weight and the cursor in
 *   the product (CLEAR_DATA, MS_ITEM.cs:2845-2877; AddCboItem :3647). A double click on the list opens an item with the
 *   cursor in the name (DGV_DoubleClick :3390-3395). Enter on a row does not open it: it puts the row's code in Product
 *   Code, runs DISPLAY_DATA for the item named in Item Code (CLEAR_DATA blanks the boxes first) and puts the cursor in
 *   Group (DGV_KeyDown :3378-3383).
 * - Keys: typed letters are upper-cased and the apostrophe refused (:3066-3079). The product and group boxes take a code
 *   from their helps (:3081-3116, :3397-3450); a chosen group fills the types and, on a new entry, the item code (product
 *   + group) and name (product name + " " + group code), and asks "This Item already Exist in ..." when that code exists
 *   (:3452-3495). Enter moves box to box in the desktop order; Enter on the number boxes shows Val as 0.00 (bag weight
 *   0.0000) and on Bag Weight goes to Save (:3559-3754). Esc leaves (:3141-3155). In the list F1 goes to the search box.
 * - Leaving the item code refuses a code another item has under another name, and leaving the name says "Please Insert
 *   Item Name" when it is blank (and the cursor stays) or refuses a name another code has (:3497-3629); a refusal also stops
 *   Save and Delete, as the desktop's cancelled Validating suppresses the click. A refusal banner goes with the next key,
 *   as the desktop's modal MsgBox goes with the operator's OK (U132).
 * - Save, Delete and Print answer with the desktop texts and rights (:3165-3355, :3697-3705). A double click on the
 *   button bar opens the Item Wise Tag Value Update panel (PnlBotam_DoubleClick :3922-3934, :3936-4015).
 * - DISPLAY_DATA marks only Product Code read-only (:3043), so the Item Code stays editable on an opened item, and a Save
 *   with another code writes a copy under it and leaves the old item (:3226-3265).
 *
 * Deliberate differences: a pick from a help moves on at once; a new entry unlocks the product box again (the desktop keeps
 * it read-only after the first opened item); an opened item carries the version read with it; the buttons are the shell's
 * action bar, fixed to the bottom of the work area; Item Type, Trade Type and Stk Display are drawn on the rows of Item Code,
 * Group and Safe Name, at the right edge of the form, and come late in the Tab order as the desktop's tab index puts them; a
 * copy under a new code takes the signed-in user and the hidden Lite boxes' defaults, where the desktop copies the opened
 * item's.
 */
const NO_RIGHTS = 'You Have No Rights.....';
const NO_PRINT_RIGHTS = 'You Have No Print Rights.....';
const SAVED = 'Data Are Saved.';
const DELETED = 'Delete Success.';
const DELETE_CONFIRM = 'Are You Sure To Delete This Record now?';
const SELECT_FOR_DELETE = 'Please Select Item For Delete.';
const IN_TRANSACTION = "You Can't Delete Record This Item Use in Transaction....";
const DEFAULT_CODE = 'You Cant Delete Record This Item Code Is Default Code....';
const PRODUCT_REQUIRED = 'Product Code Is Null Please Create Item Again..';
const GROUP_REQUIRED = 'Group Code Is Null Please Create Item Again..';
const CODE_REQUIRED = 'Item Code Is Null Please Create Item Again..';
const NAME_REQUIRED = 'Please Insert Item Name';
const TAG_CONFIRM = 'Are You Sure To Update This Item Tag With New Value... ?';
const TAG_DONE = 'Item Tag Value Is Update.....';
const SEARCH_TEXT = 'SEARCH RECORD';
const codeTaken = (name: string) =>
  `This Item Code already Exist in  '${name}'  Item Name...Please Change It Code...`;
const nameTaken = (code: string) =>
  `This Item Code already Exist in  '${code}'  Item Name...Please Change It Name...`;
const existsQuestion = (name: string) =>
  `This Item already Exist in  '${name}' Item Name...You Want to Creat New Item...`;
const DEFAULT_ITEMS = new Set([
  'SN',
  'RD',
  'OS',
  'OG',
  'OE',
  'HM',
  'FSL',
  'DM',
  '24CT',
  '999',
  'ORG',
  'ORS',
  'ORD',
  'OO',
]);

const RATE_TYPES = [
  ['G', 'Gram Wise'],
  ['1', '10Gm Wise'],
  ['K', 'Kg Wise'],
  ['P', 'Pcs Wise'],
] as const;
const OTHER_RATE_TYPES = [
  ['W', 'Weight'],
  ['P', 'Pcs'],
  ['F', 'Fix'],
] as const;
type NumberKey =
  'lbrRate' | 'lbrPrc' | 'ghtPrc' | 'conPrc' | 'discPrc' | 'itemRate' | 'othRate' | 'bagWt';
/** The number boxes with their caption, MaxLength, width and Strings.Format places (:3559-3754). */
const NUMBERS: Record<NumberKey, { label: string; max: number; width: number; places: number }> = {
  lbrRate: { label: 'Labour Rate', max: 6, width: 90, places: 2 },
  lbrPrc: { label: 'Labour %', max: 6, width: 90, places: 2 },
  ghtPrc: { label: 'Ght %', max: 6, width: 75, places: 2 },
  conPrc: { label: 'Conversion %', max: 6, width: 90, places: 2 },
  discPrc: { label: 'Discount %', max: 6, width: 90, places: 2 },
  itemRate: { label: 'Item Rate', max: 10, width: 90, places: 2 },
  othRate: { label: 'Oth itm Rate', max: 10, width: 90, places: 2 },
  bagWt: { label: 'Bag Weight', max: 10, width: 90, places: 4 },
};

interface Rights {
  canUpdate: boolean;
  canDelete: boolean;
  canPrint: boolean;
}
interface ListRow {
  code: string;
  name: string;
  safe: string;
}
interface Fields extends Record<NumberKey, string> {
  productCode: string;
  productName: string;
  groupCode: string;
  groupName: string;
  code: string;
  name: string;
  itType: string;
  tagType: string;
  tradeType: string;
  safe: string;
  hsn: string;
  unit: string;
  rateType: string;
  stockDisplay: string;
  othRateType: string;
  othItmWtRemove: boolean;
  lotStock: boolean;
}
const blankFields = (): Fields => ({
  productCode: '',
  productName: '',
  groupCode: '',
  groupName: '',
  code: '',
  name: '',
  itType: '',
  tagType: '',
  tradeType: '',
  safe: 'MAIN',
  hsn: '',
  unit: '',
  rateType: 'G',
  stockDisplay: 'Y',
  othRateType: 'W',
  othItmWtRemove: false,
  lotStock: false,
  lbrRate: '',
  lbrPrc: '',
  ghtPrc: '',
  conPrc: '',
  discPrc: '',
  itemRate: '',
  othRate: '',
  bagWt: '',
});
/** MS_ITEM_KeyPress: every typed key upper-cased, the apostrophe refused. */
const typed = (value: string) => value.toUpperCase().replace(/'/g, '');
/** The form's rows, top to bottom: a row's id names its line of the grid, which the boxes drawn beside a row sit on. */
const FORM_ROWS = [
  'item-productCode',
  'item-groupCode',
  'item-code',
  'item-name',
  'item-safe',
  'item-hsn',
  'item-unit',
  'item-rateType',
  'item-lbrRate',
  'item-lbrPrc',
  'item-conPrc',
  'item-discPrc',
  'item-itemRate',
  'item-othRate',
  'item-bagWt',
];
const lineOf = (htmlFor: string) => FORM_ROWS.indexOf(htmlFor) + 1;
const fixed = (value: string | number, places: number) =>
  round(vbVal(value), places).toFixed(places);
const messageOf = (error: unknown) =>
  error instanceof ApiError
    ? String(error.body?.message || error.body?.detail || error.body?.error || error.message)
    : String((error as Error)?.message ?? error);

export default function ItemMasterPage() {
  const router = useRouter();
  const formKeys = desktopGlobalFormKeyActions((href) => router.push(href));
  const [list, setList] = useState<ListRow[]>([]);
  const [combos, setCombos] = useState<{ units: string[]; safes: string[] }>({
    units: [],
    safes: [],
  });
  const [settings, setSettings] = useState({ othItmWtRemove: false, lotStock: false });
  const [rights, setRights] = useState<Rights | null>(null);
  const [fields, setFields] = useState<Fields>(blankFields);
  const [entryMode, setEntryMode] = useState<'A' | 'E'>('A');
  /** The code DISPLAY_DATA loaded. The Item Code box stays editable, and a changed code saves a copy (:3226-3265). */
  const [openedCode, setOpenedCode] = useState('');
  const [version, setVersion] = useState('');
  const [inStock, setInStock] = useState(false);
  const [search, setSearch] = useState(SEARCH_TEXT);
  const [current, setCurrent] = useState(0);
  const [tagPanel, setTagPanel] = useState(false);
  const [tagBoxes, setTagBoxes] = useState({ lbrPrc: '', krTouch: '', krWestPrc: '' });
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<Partial<Record<string, HTMLElement | null>>>({});
  const saveRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLTableSectionElement>(null);
  const focusAfterLoad = useRef<'product' | 'group' | 'name' | null>(null);

  /**
   * The Enter that moves on is the desktop's SendKeys {tab}, and a box entered that way has its text selected, so what is
   * typed replaces it (the first unit of the company in Unit Name, B201, is a box the operator types over).
   */
  const focus = (key: string, selectText = false) => {
    const el = box.current[key];
    const input = el instanceof HTMLDivElement ? el.querySelector('input') : el;
    (input as HTMLElement | null)?.focus();
    if (selectText && input instanceof HTMLInputElement) input.select();
  };
  useEffect(() => {
    if (busy || !focusAfterLoad.current) return;
    const which = focusAfterLoad.current;
    focusAfterLoad.current = null;
    focus(which === 'name' ? 'name' : which === 'group' ? 'groupCode' : 'productCode');
  }, [busy, entryMode, fields.code]);

  /**
   * CLEAR_DATA: blank boxes, the combos and the list read again, Unit Name on the first unit of the company's items
   * (`cboUnit.SelectedIndex = 0`, :2861, and AddCboItem :3647), the cursor in the product. DISPLAY_DATA runs it too, and
   * the keyboard row handler then puts the cursor in Group (`focusOn`, :3378-3383).
   */
  const clear = useCallback(async (focusOn: 'product' | 'group' = 'product') => {
    setBusy(true);
    let unit = '';
    try {
      const view = await get<{
        rows: ListRow[];
        combos: { units: string[]; safes: string[] };
        settings: { othItmWtRemove: boolean; lotStock: boolean };
        rights: Rights;
      }>('/masters/item-master');
      setList(view.rows);
      setCombos(view.combos);
      setSettings(view.settings);
      setRights(view.rights);
      // A company that has no unit yet (or only blank ones) starts blank.
      unit = view.combos.units.find((v) => v.trim() !== '') ?? '';
    } catch (error) {
      setMsg({
        kind: 'err',
        text: error instanceof ApiError && error.status === 403 ? NO_RIGHTS : messageOf(error),
      });
    } finally {
      setFields({ ...blankFields(), unit });
      setEntryMode('A');
      setOpenedCode('');
      setVersion('');
      setInStock(false);
      setSearch(SEARCH_TEXT);
      setCurrent(0);
      focusAfterLoad.current = focusOn;
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void clear();
  }, [clear]);

  /** Text1_TextChanged: IT_NAME or IT_CODE LIKE 'text%' (:3118-3139). */
  const shown = useMemo(() => {
    const wanted = search === SEARCH_TEXT ? '' : search.toUpperCase();
    return wanted
      ? list.filter(
          (row) =>
            row.name.toUpperCase().startsWith(wanted) || row.code.toUpperCase().startsWith(wanted),
        )
      : list;
  }, [list, search]);

  /** DISPLAY_DATA. A double click on the list puts the cursor in the name (:3390-3395), Enter in Group (:3378-3383). */
  async function open(code: string, focusOn: 'name' | 'group' = 'name') {
    if (!code) return;
    setBusy(true);
    setMsg(null);
    try {
      const found = await get<
        Fields & { code: string; version: string; inStock: boolean } & Record<NumberKey, number>
      >(`/masters/item-master/${encodeURIComponent(code)}`);
      const next = blankFields();
      for (const key of Object.keys(next) as Array<keyof Fields>) {
        const value = (found as any)[key];
        if (key in NUMBERS)
          (next as any)[key] = fixed(value ?? 0, NUMBERS[key as NumberKey].places);
        else if (typeof next[key] === 'boolean') (next as any)[key] = Boolean(value);
        else (next as any)[key] = String(value ?? '');
      }
      setFields(next);
      setEntryMode('E');
      setOpenedCode(found.code);
      setVersion(found.version);
      setInStock(found.inStock);
      focusAfterLoad.current = focusOn;
    } catch (error) {
      setMsg({ kind: 'err', text: messageOf(error) });
    } finally {
      setBusy(false);
    }
  }

  const set = <K extends keyof Fields>(key: K, value: Fields[K]) =>
    setFields((f) => ({ ...f, [key]: value }));

  /** An opened item whose Item Code is still the one that was loaded: the box is editable, but nothing was copied yet. */
  const reopened = entryMode === 'E' && fields.code.trim() === openedCode;
  /**
   * tItCode_Validating: a code another item has under another name is refused (:3497-3517). The desktop checks every
   * code, an opened item's too; the code a DISPLAY_DATA loaded is the item's own, so only a changed one can clash.
   */
  function codeFree() {
    if (reopened) return true;
    const other = list.find((row) => row.code === fields.code.trim());
    if (other && other.name.toUpperCase() !== fields.name.trim()) {
      setMsg({ kind: 'err', text: codeTaken(other.name) });
      setTimeout(() => focus('code'), 0);
      return false;
    }
    return true;
  }
  /** tItName_Validating: the name may not be another code's. */
  function nameFree() {
    const wanted = fields.name.trim();
    const other =
      wanted &&
      list.find((row) => row.name.toUpperCase() === wanted && row.code !== fields.code.trim());
    if (other) {
      setMsg({ kind: 'err', text: nameTaken(other.code) });
      setTimeout(() => focus('name'), 0);
      return false;
    }
    return true;
  }

  /**
   * tItName_Validating (:3603-3611): leaving a blank Item Name says "Please Insert Item Name" and puts the cursor back in the
   * name; it is Tab that runs this, where Enter on a blank name does nothing (tItName_KeyDown :3539-3547). A name another
   * code has is refused after it (:3613-3628).
   */
  function nameLeft() {
    if (!fields.name.trim()) {
      setMsg({ kind: 'err', text: NAME_REQUIRED });
      setTimeout(() => focus('name'), 0);
      return false;
    }
    return nameFree();
  }

  /** tGrCode_KeyDown and tGrCode_Validating after a group is chosen on a new entry. */
  function groupChosen(group: { code: string; name: string; type?: unknown; trade?: unknown }) {
    const type = String(group.type ?? '');
    const next = {
      ...fields,
      groupCode: group.code,
      groupName: group.name,
      itType: type,
      tagType: type,
      tradeType: String(group.trade ?? ''),
    };
    if (entryMode !== 'A') return setFields(next);
    const code = `${fields.productCode}${group.code}`;
    const existing = list.find((r) => r.code === code);
    if (!existing) return setFields({ ...next, code, name: `${fields.productName} ${group.code}` });
    // MsgBoxStyle 260: Yes / No with No as the default; Yes clears the code and name for a new code.
    if (window.confirm(existsQuestion(existing.name))) {
      setFields({ ...next, code: '', name: '' });
      setTimeout(() => focus('code'), 0);
    } else {
      setFields({ ...next, groupCode: '', groupName: '', code: '', name: '' });
      setTimeout(() => focus('groupCode'), 0);
    }
  }

  const refusal = (error: unknown, forbidden: string) =>
    error instanceof ApiError && error.status === 403 ? forbidden : messageOf(error);

  async function save() {
    setMsg(null);
    if (entryMode === 'E' && rights && !rights.canUpdate)
      return setMsg({ kind: 'err', text: NO_RIGHTS });
    if (!codeFree() || !nameFree()) return;
    if (!fields.productCode.trim()) {
      setMsg({ kind: 'err', text: PRODUCT_REQUIRED });
      return focus('productCode');
    }
    if (!fields.groupCode.trim()) {
      setMsg({ kind: 'err', text: GROUP_REQUIRED });
      return focus('groupCode');
    }
    if (!fields.code.trim()) {
      // BtnSave_Click puts the cursor in the group here (:3223).
      setMsg({ kind: 'err', text: CODE_REQUIRED });
      return focus('groupCode');
    }
    if (!fields.name.trim()) {
      setMsg({ kind: 'err', text: NAME_REQUIRED });
      return focus('name');
    }
    setBusy(true);
    try {
      const { productName, groupName, ...payload } = fields;
      void productName;
      void groupName;
      // A changed Item Code of an opened item saves a copy under the new code and leaves the old item (:3226-3265).
      if (reopened)
        await put(`/masters/item-master/${encodeURIComponent(fields.code.trim())}`, {
          ...payload,
          expectedVersion: version,
        });
      else await post('/masters/item-master', payload);
      setMsg({ kind: 'ok', text: SAVED });
      await clear();
    } catch (error) {
      setMsg({ kind: 'err', text: refusal(error, NO_RIGHTS) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setMsg(null);
    if (!codeFree() || !nameFree()) return;
    if (rights && !rights.canDelete) return setMsg({ kind: 'err', text: NO_RIGHTS });
    const code = fields.code.trim();
    // BtnDelete_Click reads the stock rows and the default codes before the blank code and the question (:3311-3346).
    let used = reopened ? inStock : false;
    if (!reopened && code) {
      try {
        used = (await get<{ inStock: boolean }>(`/masters/item-master/${encodeURIComponent(code)}`))
          .inStock;
      } catch {
        used = false;
      }
    }
    if (used) return setMsg({ kind: 'err', text: IN_TRANSACTION });
    if (DEFAULT_ITEMS.has(code)) return setMsg({ kind: 'err', text: DEFAULT_CODE });
    if (!code) return setMsg({ kind: 'err', text: SELECT_FOR_DELETE });
    if (!window.confirm(DELETE_CONFIRM)) return;
    setBusy(true);
    try {
      const opened = reopened && version ? `?expectedVersion=${encodeURIComponent(version)}` : '';
      await del(`/masters/item-master/${encodeURIComponent(code)}${opened}`);
      setMsg({ kind: 'ok', text: DELETED });
      await clear();
    } catch (error) {
      setMsg({ kind: 'err', text: refusal(error, NO_RIGHTS) });
    } finally {
      setBusy(false);
    }
  }

  /** BtnPrint_Click_1 (:3697-3705): the print right is checked and nothing else happens. */
  function print() {
    setMsg(null);
    if (rights && !rights.canPrint) setMsg({ kind: 'err', text: NO_PRINT_RIGHTS });
  }

  /** btnTagValUpdate_Click (:3969-4015). */
  async function updateTags() {
    setMsg(null);
    if (!window.confirm(TAG_CONFIRM)) return;
    const code = fields.code.trim();
    if (!code) return setMsg({ kind: 'ok', text: TAG_DONE });
    if (rights && !rights.canUpdate) return setMsg({ kind: 'err', text: NO_RIGHTS });
    try {
      await post(`/masters/item-master/${encodeURIComponent(code)}/tag-values`, tagBoxes);
      setMsg({ kind: 'ok', text: TAG_DONE });
    } catch (error) {
      setMsg({ kind: 'err', text: refusal(error, NO_RIGHTS) });
    }
  }

  const listRows = () =>
    Array.from(listRef.current?.querySelectorAll<HTMLTableRowElement>('tr') ?? []);
  const toSearch = () => {
    setSearch((s) => (s === SEARCH_TEXT ? '' : s));
    searchRef.current?.focus();
  };

  function onScreenKeyDown(event: ScreenKeyEvent) {
    if (event.defaultPrevented || event.key !== 'Escape') return;
    if ((event.target as HTMLElement).closest?.('[data-lookup-open="true"]')) return;
    event.preventDefault();
    router.back();
  }
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);

  /**
   * DGV_KeyDown, Enter (:3378-3383): the row's item code goes into the Product Code box, DISPLAY_DATA reads the item named in
   * the Item Code box and the cursor goes to Group. DISPLAY_DATA's CLEAR_DATA blanks the boxes first (:2883), so the row's code
   * does not survive in Product Code: with no Item Code in the box the entry is cleared, and with one the item in the box is
   * read again. A row opens only by a double click, which puts its code into Item Code (DGV_DoubleClick :3390-3395).
   */
  function onRowEnter() {
    const wanted = fields.code.trim();
    if (wanted && list.some((row) => row.code === wanted)) void open(wanted, 'group');
    else void clear('group');
  }

  function onListKeyDown(event: KeyboardEvent<HTMLTableSectionElement>) {
    if (event.key === 'F1') {
      event.preventDefault();
      toSearch();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onRowEnter();
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      setSearch((s) => (s === SEARCH_TEXT ? s : s.slice(0, -1)));
      setCurrent(0);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const n = Math.max(
        0,
        Math.min(shown.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)),
      );
      setCurrent(n);
      listRows()[n]?.focus();
    }
  }

  /** Enter moves on (SendKeys {tab}); the product-dependent boxes need a product first (:3519-3727). */
  const onEnter =
    (next: string, guard: () => boolean = () => true) =>
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (guard()) focus(next, true);
    };
  const hasProduct = () => fields.productCode.trim() !== '';
  const ref = (key: string) => (el: HTMLElement | null) => {
    box.current[key] = el;
  };
  const NUMBER_NEXT: Record<NumberKey, string> = {
    lbrRate: 'lbrPrc',
    lbrPrc: 'ghtPrc',
    ghtPrc: 'conPrc',
    conPrc: 'discPrc',
    discPrc: 'itemRate',
    itemRate: 'othRate',
    othRate: 'othRateType',
    bagWt: 'save',
  };
  const numberBox = (key: NumberKey) => (
    <input
      id={`item-${key}`}
      ref={ref(key)}
      aria-label={NUMBERS[key].label}
      value={fields[key]}
      maxLength={NUMBERS[key].max}
      inputMode="decimal"
      style={{ width: NUMBERS[key].width, textAlign: 'right' }}
      onChange={(e) => set(key, e.target.value)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        set(key, fixed(fields[key], NUMBERS[key].places));
        if (NUMBER_NEXT[key] === 'save') saveRef.current?.focus();
        else focus(NUMBER_NEXT[key], true);
      }}
    />
  );
  const row = (label: string, htmlFor: string, ...children: React.ReactNode[]) => (
    <div
      className="row"
      style={{
        alignItems: 'center',
        gap: 6,
        marginBottom: 5,
        gridColumn: 1,
        gridRow: lineOf(htmlFor),
      }}
    >
      <label htmlFor={htmlFor} style={{ width: 106 }}>
        {label}
      </label>
      {children}
    </div>
  );
  const inline = (label: string, htmlFor: string, width = 90) => (
    <label htmlFor={htmlFor} style={{ width, marginLeft: 18 }}>
      {label}
    </label>
  );
  /**
   * A box the desktop draws beside another one but reaches late in its tab order (tab index 106-143, after Bag Weight). It
   * comes late in the markup, so Tab, Shift+Tab and the Enter that moves on from a lookup follow the desktop's order, and
   * the form's grid draws it on the row of the box it sits beside, at the right edge (U205).
   */
  const beside = (
    onRowOf: string,
    label: string,
    htmlFor: string,
    labelWidth: number,
    control: React.ReactNode,
  ) => (
    <div
      className="row"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        gridColumn: 1,
        gridRow: lineOf(onRowOf),
        alignItems: 'center',
        gap: 6,
      }}
    >
      <label htmlFor={htmlFor} style={{ width: labelWidth }}>
        {label}
      </label>
      {control}
    </div>
  );
  const readOnlyName = (label: string, value: string, width: number) => (
    <input aria-label={label} value={value} readOnly tabIndex={-1} style={{ width }} />
  );

  return (
    <div
      ref={screenRef}
      onKeyDown={onScreenKeyDown}
      onKeyDownCapture={dismissRefusalOnKey(msg, () => setMsg(null))}
    >
      <h1>Item Master</h1>
      {msg && (
        <div className={`msg ${msg.kind}`} role={msg.kind === 'err' ? 'alert' : 'status'}>
          {msg.text}
        </div>
      )}
      <datalist id="item-units">
        {combos.units.filter(Boolean).map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="item-safes">
        {combos.safes.filter(Boolean).map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '450px minmax(600px, 1fr)',
          gridTemplateAreas: '"list fields" "list buttons"',
          gap: '10px 24px',
          alignItems: 'start',
        }}
      >
        <div
          className="panel"
          style={{
            gridArea: 'fields',
            minWidth: 600,
            position: 'relative',
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr)',
            alignContent: 'start',
          }}
        >
          {row(
            'Pr Code',
            'item-productCode',
            entryMode === 'A' ? (
              <div key="p" ref={ref('productCode')}>
                <LookupPicker
                  entity="products"
                  searchPath="/masters/item-master/products"
                  ariaLabel="Pr Code"
                  value={fields.productCode}
                  placeholder=""
                  resolveTypedCode
                  required
                  onChange={(code) =>
                    setFields((f) => ({
                      ...f,
                      productCode: typed(code),
                      productName: typed(code) === f.productCode ? f.productName : '',
                    }))
                  }
                  onPick={(picked) =>
                    setFields((f) => ({
                      ...f,
                      productCode: String(picked.code),
                      productName: String(picked.name ?? ''),
                    }))
                  }
                  style={{ width: 66 }}
                />
              </div>
            ) : (
              <input
                key="p"
                id="item-productCode"
                ref={ref('productCode')}
                aria-label="Pr Code"
                value={fields.productCode}
                readOnly
                style={{ width: 66 }}
                onKeyDown={onEnter('groupCode')}
              />
            ),
            <span key="n">{readOnlyName('Product Name', fields.productName, 274)}</span>,
          )}
          {row(
            'Gr Code',
            'item-groupCode',
            entryMode === 'A' ? (
              <div key="g" ref={ref('groupCode')}>
                <LookupPicker
                  entity="groups"
                  searchPath="/masters/item-master/groups"
                  ariaLabel="Gr Code"
                  value={fields.groupCode}
                  placeholder=""
                  resolveTypedCode
                  required
                  onChange={(code) =>
                    setFields((f) => ({
                      ...f,
                      groupCode: typed(code),
                      groupName: typed(code) === f.groupCode ? f.groupName : '',
                    }))
                  }
                  onPick={(picked) =>
                    groupChosen({
                      code: String(picked.code),
                      name: String(picked.name ?? ''),
                      type: picked.type,
                      trade: picked.trade,
                    })
                  }
                  style={{ width: 66 }}
                />
              </div>
            ) : (
              <input
                key="g"
                id="item-groupCode"
                ref={ref('groupCode')}
                aria-label="Gr Code"
                value={fields.groupCode}
                readOnly
                style={{ width: 66 }}
                onKeyDown={onEnter('code')}
              />
            ),
            <span key="n">{readOnlyName('Group Name', fields.groupName, 240)}</span>,
          )}
          {row(
            'Item Code',
            'item-code',
            <input
              key="c"
              id="item-code"
              ref={ref('code')}
              value={fields.code}
              maxLength={5}
              style={{ width: 90 }}
              onChange={(e) => set('code', typed(e.target.value))}
              onBlur={codeFree}
              onKeyDown={onEnter('tagType', hasProduct)}
            />,
            <input
              key="t"
              id="item-tagType"
              ref={ref('tagType')}
              aria-label="Tag Type"
              value={fields.tagType}
              maxLength={1}
              style={{ width: 26 }}
              onChange={(e) => set('tagType', typed(e.target.value))}
              onKeyDown={onEnter('name', hasProduct)}
            />,
          )}
          {row(
            'Item Name',
            'item-name',
            <input
              key="n"
              id="item-name"
              ref={ref('name')}
              value={fields.name}
              maxLength={50}
              style={{ width: 344 }}
              onChange={(e) => set('name', typed(e.target.value))}
              onBlur={nameLeft}
              onKeyDown={onEnter('safe', () => fields.name.trim() !== '')}
            />,
          )}
          {row(
            'Safe Name',
            'item-safe',
            <input
              key="s"
              id="item-safe"
              ref={ref('safe')}
              value={fields.safe}
              maxLength={30}
              list="item-safes"
              style={{ width: 172 }}
              onChange={(e) => set('safe', typed(e.target.value))}
              onKeyDown={onEnter('hsn')}
            />,
          )}
          {row(
            'Hsn Code',
            'item-hsn',
            <input
              key="h"
              id="item-hsn"
              ref={ref('hsn')}
              value={fields.hsn}
              maxLength={10}
              style={{ width: 124 }}
              onChange={(e) => set('hsn', typed(e.target.value))}
              onKeyDown={onEnter('unit', hasProduct)}
            />,
          )}
          {row(
            'Unit Name',
            'item-unit',
            <input
              key="u"
              id="item-unit"
              ref={ref('unit')}
              value={fields.unit}
              maxLength={5}
              list="item-units"
              style={{ width: 124 }}
              onChange={(e) => set('unit', typed(e.target.value))}
              onKeyDown={onEnter('rateType', hasProduct)}
            />,
          )}
          {row(
            'Rate Per',
            'item-rateType',
            <select
              key="r"
              id="item-rateType"
              ref={ref('rateType')}
              value={fields.rateType}
              style={{ width: 124 }}
              onChange={(e) => set('rateType', e.target.value)}
              onKeyDown={onEnter('lbrRate')}
            >
              {RATE_TYPES.map(([letter, caption]) => (
                <option key={letter} value={letter}>
                  {caption}
                </option>
              ))}
            </select>,
          )}
          {row('Labour Rate', 'item-lbrRate', <span key="a">{numberBox('lbrRate')}</span>)}
          {row(
            'Labour %',
            'item-lbrPrc',
            <span key="a">{numberBox('lbrPrc')}</span>,
            <span key="b">{inline('Ght %', 'item-ghtPrc', 63)}</span>,
            <span key="c">{numberBox('ghtPrc')}</span>,
          )}
          {row('Conversion %', 'item-conPrc', <span key="a">{numberBox('conPrc')}</span>)}
          {row('Discount %', 'item-discPrc', <span key="a">{numberBox('discPrc')}</span>)}
          {row('Item Rate', 'item-itemRate', <span key="a">{numberBox('itemRate')}</span>)}
          {row(
            'Oth itm Rate',
            'item-othRate',
            <span key="a">{numberBox('othRate')}</span>,
            <span key="b">{inline('Oth Dtl Rate Type', 'item-othRateType', 120)}</span>,
            <select
              key="c"
              id="item-othRateType"
              ref={ref('othRateType')}
              value={fields.othRateType}
              style={{ width: 75 }}
              onChange={(e) => set('othRateType', e.target.value)}
              onKeyDown={onEnter('bagWt')}
            >
              {OTHER_RATE_TYPES.map(([letter, caption]) => (
                <option key={letter} value={letter}>
                  {caption}
                </option>
              ))}
            </select>,
          )}
          {row('Bag Weight', 'item-bagWt', <span key="a">{numberBox('bagWt')}</span>)}
          {/* Late in the tab order, as the desktop reaches them (tab index 106-143), drawn beside Item Code, Group and Safe Name. */}
          {beside(
            'item-code',
            'Item Type',
            'item-itType',
            62,
            <input
              id="item-itType"
              value={fields.itType}
              maxLength={1}
              style={{ width: 28 }}
              onChange={(e) => set('itType', typed(e.target.value))}
            />,
          )}
          {beside(
            'item-groupCode',
            'Trade Type',
            'item-tradeType',
            72,
            <input
              id="item-tradeType"
              value={fields.tradeType}
              maxLength={2}
              style={{ width: 44 }}
              onChange={(e) => set('tradeType', typed(e.target.value))}
            />,
          )}
          {beside(
            'item-safe',
            'Stk Display',
            'item-stockDisplay',
            76,
            <select
              id="item-stockDisplay"
              value={fields.stockDisplay}
              style={{ width: 70 }}
              onChange={(e) => set('stockDisplay', e.target.value)}
            >
              <option value="Y">Yes</option>
              <option value="N">No</option>
            </select>,
          )}
          {/* The check boxes a company setting shows, as the desktop reaches them late in its tab order (tab index 142-143). */}
          {(settings.lotStock || settings.othItmWtRemove) && (
            <div
              className="row"
              style={{ alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}
            >
              {settings.lotStock && (
                <label className="row" style={{ gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={fields.lotStock}
                    onChange={(e) => set('lotStock', e.target.checked)}
                  />
                  Lot Wise Stock
                </label>
              )}
              {settings.othItmWtRemove && (
                <label className="row" style={{ gap: 4, marginLeft: 12 }}>
                  <input
                    type="checkbox"
                    checked={fields.othItmWtRemove}
                    onChange={(e) => set('othItmWtRemove', e.target.checked)}
                  />
                  Oth Item Wt Less In Wh Sal
                </label>
              )}
            </div>
          )}
          {tagPanel && (
            <section
              className="panel"
              aria-label="Item Wise Tag Value Update"
              style={{ marginTop: 10 }}
            >
              <h2 style={{ marginTop: 0 }}>Item Wise Tag Value Update</h2>
              {(
                [
                  ['lbrPrc', 'Lbr %', 'krTouch'],
                  ['krTouch', 'Kr Touch %', 'krWestPrc'],
                  ['krWestPrc', 'Kr West  %', 'tagButton'],
                ] as const
              ).map(([key, caption, next]) => (
                <div
                  key={key}
                  className="row"
                  style={{ alignItems: 'center', gap: 6, marginBottom: 5 }}
                >
                  <label htmlFor={`item-tag-${key}`} style={{ width: 90 }}>
                    {caption}
                  </label>
                  <input
                    id={`item-tag-${key}`}
                    ref={ref(`tag-${key}`)}
                    value={tagBoxes[key]}
                    maxLength={6}
                    inputMode="decimal"
                    style={{ width: 90, textAlign: 'right' }}
                    onChange={(e) => setTagBoxes((t) => ({ ...t, [key]: e.target.value }))}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return;
                      event.preventDefault();
                      setTagBoxes((t) => ({ ...t, [key]: fixed(t[key], 2) }));
                      focus(next === 'tagButton' ? 'tagButton' : `tag-${next}`);
                    }}
                  />
                </div>
              ))}
              <button
                type="button"
                ref={ref('tagButton')}
                className="ghost"
                onClick={() => void updateTags()}
              >
                Tag Value Update
              </button>
            </section>
          )}
        </div>
        <MasterActionBar
          label="Item master actions"
          testId="item-button-bar"
          busy={busy}
          saveRef={saveRef}
          // PnlBotam_DoubleClick: the panel itself, not a button on it, shows or hides the Item Wise Tag Value Update panel.
          onPanelDoubleClick={() => {
            setTagPanel(!tagPanel);
            setTimeout(() => focus(tagPanel ? 'name' : 'tag-lbrPrc'), 0);
          }}
          run={{
            print,
            save: () => void save(),
            cancel: () => {
              setMsg(null);
              void clear();
            },
            delete: () => void remove(),
            exit: () => router.back(),
          }}
        />
        <div className="panel" style={{ gridArea: 'list', width: 450 }}>
          <input
            ref={searchRef}
            aria-label="Search record"
            value={search}
            onFocus={() => setSearch((s) => (s === SEARCH_TEXT ? '' : s))}
            onChange={(e) => {
              setSearch(typed(e.target.value));
              setCurrent(0);
            }}
            style={{ width: '100%' }}
          />
          <table className="grid" style={{ marginTop: 6 }}>
            <thead>
              <tr>
                <th style={{ width: 75 }}>Code</th>
                <th>Name</th>
                <th style={{ width: 110 }}>Safe</th>
              </tr>
            </thead>
            <tbody ref={listRef} data-testid="item-list" onKeyDown={onListKeyDown}>
              {shown.map((r, i) => (
                <tr
                  key={r.code}
                  tabIndex={0}
                  aria-selected={i === current}
                  data-code={r.code}
                  className={i === current ? 'selected' : undefined}
                  onFocus={() => setCurrent(i)}
                  onDoubleClick={() => void open(r.code, 'name')}
                >
                  <td>{r.code}</td>
                  <td>{r.name}</td>
                  <td>{r.safe}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <FormKeyHints actions={formKeys} />
    </div>
  );
}
