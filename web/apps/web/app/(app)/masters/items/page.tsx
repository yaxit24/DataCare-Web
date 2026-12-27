'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { del, get, post, put, ApiError } from '../../../../lib/api';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { useNoFirstQuestion } from '../../../../components/useNoFirstQuestion';
import { LookupPicker } from '../../../../components/LookupPicker';
import { desktopGlobalFormKeyActions, FormKeyHints } from '../../../../components/FormKeys';
import { ExcelImport } from '../ExcelImport';
import { MasterActionBar } from '../MasterActionBar';
import { MasterBanner } from '../MasterBanner';
import { ItemLateBoxes } from './ItemLateBoxes';
import { ItemListPanel } from './ItemListPanel';
import { ItemTagPanel } from './ItemTagPanel';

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
 *   Save and Delete, as the desktop's cancelled Validating suppresses the click. The first key after a refusal is the
 *   operator's OK of the desktop's modal MsgBox: it clears the banner and does nothing else, so Escape does not leave and
 *   Alt+S does not save, except a character typed into a text box, which goes on into it (U132, `MasterBanner`).
 * - Save, Delete and Print answer with the desktop texts and rights (:3165-3355, :3697-3705). A double click on the
 *   button bar opens the Item Wise Tag Value Update panel (PnlBotam_DoubleClick :3922-3934, :3936-4015).
 * - DISPLAY_DATA marks only Product Code read-only (:3043), so the Item Code stays editable on an opened item, and a Save
 *   with another code writes a copy under it and leaves the old item (:3226-3265).
 *
 * Deliberate differences: a pick from a help moves on at once; a new entry unlocks the product box again (the desktop keeps
 * it read-only after the first opened item); an opened item carries the version read with it; the buttons are the shell's
 * action bar, fixed to the bottom of the work area; Item Type, Trade Type and Stk Display are drawn on the rows of Item Code,
 * Group and Safe Name, at the right edge of the form, and come late in the Tab order as the desktop's tab index puts them.
 * A copy under a new code carries the opened item's hidden values (MAIN_USER, Unicode name, Ac Item, the Y/N boxes, the
 * employee commission), as the desktop's Save writes what DISPLAY_DATA reloaded (:2986-3040, :3252-3263).
 */
import {
  blankFields,
  CODE_REQUIRED,
  codeTaken,
  DEFAULT_CODE,
  DEFAULT_ITEMS,
  DELETE_CONFIRM,
  DELETED,
  existsQuestion,
  Fields,
  fixed,
  FORM_ROWS,
  GROUP_REQUIRED,
  IN_TRANSACTION,
  lineOf,
  ListRow,
  messageOf,
  NAME_REQUIRED,
  nameTaken,
  NO_PRINT_RIGHTS,
  NO_RIGHTS,
  NumberKey,
  NUMBERS,
  OTHER_RATE_TYPES,
  PRODUCT_REQUIRED,
  RATE_TYPES,
  Rights,
  SAVED,
  SEARCH_TEXT,
  SELECT_FOR_DELETE,
  TAG_CONFIRM,
  TAG_DONE,
  typed,
} from './itemModel';

export default function ItemMasterPage() {
  const router = useRouter();
  const noFirst = useNoFirstQuestion();
  const formKeys = desktopGlobalFormKeyActions((href) => router.push(href));
  /** Exel Import is hidden until Ctrl+O (MS_ITEM.cs:3151-3155; MIT-038). */
  const [excelImport, setExcelImport] = useState(false);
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
      // AddCboItem lists every UNIT_NAME in order, a blank one first, and CLEAR_DATA takes index 0 (:3631-3648, :2861); a
      // company with no items starts blank.
      unit = view.combos.units[0] ?? '';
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
    void noFirst.ask(existsQuestion(existing.name)).then((yes) => {
      if (yes) setFields({ ...next, code: '', name: '' });
      else setFields({ ...next, groupCode: '', groupName: '', code: '', name: '' });
      setTimeout(() => focus(yes ? 'code' : 'groupCode'), 0);
    });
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
      // A changed Item Code of an opened item saves a copy under the new code and leaves the old item (:3226-3265); the
      // copy carries the opened item's hidden values, so the screen names the item and the version it opened.
      if (reopened)
        await put(`/masters/item-master/${encodeURIComponent(fields.code.trim())}`, {
          ...payload,
          expectedVersion: version,
        });
      else
        await post(
          '/masters/item-master',
          entryMode === 'E'
            ? { ...payload, copyOf: { code: openedCode, expectedVersion: version } }
            : payload,
        );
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
    if (event.defaultPrevented) return;
    if (event.ctrlKey && (event.key === 'o' || event.key === 'O')) {
      event.preventDefault();
      return setExcelImport(true);
    }
    if (event.key !== 'Escape') return;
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
  const readOnlyName = (label: string, value: string, width: number) => (
    <input aria-label={label} value={value} readOnly tabIndex={-1} style={{ width }} />
  );

  return (
    <div ref={screenRef} onKeyDown={onScreenKeyDown}>
      <h1>Item Master</h1>
      {noFirst.question}
      <MasterBanner msg={msg} dismiss={() => setMsg(null)} />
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
          <ItemLateBoxes fields={fields} set={set} settings={settings} />
          {tagPanel && (
            <ItemTagPanel
              boxes={tagBoxes}
              setBoxes={setTagBoxes}
              boxRef={ref}
              focus={focus}
              onUpdate={() => void updateTags()}
            />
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
        >
          {excelImport && (
            <ExcelImport
              url="/masters/item-master/excel-import"
              question="Are You Sure Import Item Master....?"
              busy={busy}
              setBusy={setBusy}
              onError={(error) => setMsg({ kind: 'err', text: messageOf(error) })}
            />
          )}
        </MasterActionBar>
        <ItemListPanel
          search={search}
          setSearch={setSearch}
          setCurrent={setCurrent}
          searchRef={searchRef}
          listRef={listRef}
          shown={shown}
          current={current}
          onKeyDown={onListKeyDown}
          onOpen={(code) => void open(code, 'name')}
        />
      </div>
      <FormKeyHints actions={formKeys} />
    </div>
  );
}
