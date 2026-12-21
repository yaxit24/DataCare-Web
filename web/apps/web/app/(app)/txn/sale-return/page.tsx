'use client';
import { useRef, useState } from 'react';
import { get, post, put, del, ApiError } from '../../../../lib/api';
import { usePrintGate } from '../../../../lib/formRights';
import {
  billNoForSave,
  derivedCellsToClear,
  editedLinePayload,
  savedLineCells,
} from '../../../../lib/saleReturnEdit';
import { useBusinessScope, useRoundingPolicy } from '../../../../components/BusinessScope';
import { companyFlag, companySetting, useCompanySettings } from '../../../../lib/companySettings';
import { BookSelect } from '../../../../components/BookSelect';
import { LookupPicker, type LookupRow } from '../../../../components/LookupPicker';
import { HelpDialog } from '../../../../components/HelpDialog';
import type { HelpColumn } from '../../../../lib/msHelp';
import { VoucherList } from '../../../../components/VoucherList';
import { TenderPanel, type Tender } from '../../../../components/TenderPanel';
import { useGridKeyboard } from '../../../../components/GridKeyboard';
import { SaleReturnSavedPanel } from '../../../../components/SaleReturnSavedPanel';
import {
  saleReturnAmountType,
  saleReturnLinePreview,
} from '../../../../lib/salesReturnCalculation';
import {
  blankIssuedLine,
  issuedLineCounts,
  issuedLineFromSaved,
  issuedLinePayload,
  issuedLinePreview,
  settlementPreview,
  type IssuedLine,
} from '../../../../lib/saleReturnIssued';
import { SaleReturnIssuedGrid } from '../../../../components/SaleReturnIssuedGrid';
import { SaleReturnSettlementGrid } from '../../../../components/SaleReturnSettlementGrid';
import {
  ExtendedBodyCells,
  ExtendedHeaderCells,
  GridModeToggle,
} from '../../../../components/ExtendedGrid';
import { openDocument } from '../../../../lib/openDocument';
import { useVoucherZoom } from '../../../../lib/voucherZoom';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { SaleReturnPrintMenu } from '../../../../components/SaleReturnPrintMenu';
import { SaleTaxField, useSaleTax } from '../../../../components/SaleTaxField';
import { ActionBar } from '../../../../components/ActionBar';
import { useRouter } from 'next/navigation';

/** TR_SALE_RTN.cs:9969 CLEAR_DATA: `mVchDate.Text = MsSysDate`, the PC's own date (B40). */
const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const NO_PRINT_RIGHTS = 'You Have No Print Rights.....'; // TR_SALE_RTN.cs:15174
/** B03: the return's own document reads SL_DETL_RTN (saleReturnBill.ts); /sales/credit-note reads sale lines. */
const returnPrintUrl = (coBook: string, coYear: string, vchNo: string, copy?: string) =>
  `/api/sales-returns/${encodeURIComponent(vchNo)}/print?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&format=html${copy ? `&copy=${copy}` : ''}`;

interface Line {
  itCode: string;
  tagNo: string;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  rate: string;
  making: string;
  ghtWt: string;
  westPct: string;
  fineWt: string;
  metalAmount: string;
  labourPct: string;
  labourFixed: string;
  otherAmount: string;
  huid: string;
  designNo: string;
  itmSize: string;
  tblCode: string;
  mrp: string;
  ghtPct: string;
  itemLot: string;
  remark: string;
  discountPct: string;
  /** G115: column 26 LDiscAmt; LDisc% recomputes it from the labour (TR_SALE_RTN.cs:5022-5025). */
  discountAmount: string;
  rateWith: string;
  rateType: string;
  tagCost: string;
  tagLabourPct: string;
  tagLabourRate: string;
  tagLabourAmount: string;
  tagOtherAmount: string;
  karigarName: string;
  employeeCode: string;
  prCode: string;
  designImageId: string;
  hallmarkId2: string;
  hallmarkId3: string;
  hallmarkId4: string;
  hallmarkIdWt: string;
  hallmarkId2Wt: string;
  hallmarkId3Wt: string;
  hallmarkId4Wt: string;
  /** B222: the LType of an imported or reopened line (G/N/K/P); blank = Making/g on net weight ('per_gram'). */
  labourCode: string;
  /** WP-27: the stored input of a reopened line; the grid's cells overlay it on save. */
  saved?: Record<string, unknown>;
}
const extendedLineFields: Array<[keyof Line, string]> = [
  ['ghtWt', 'GhtWt'],
  ['westPct', 'West%'],
  ['fineWt', 'Fine'],
  ['metalAmount', 'ItAmt'],
  ['labourPct', 'Lbr%'],
  ['labourFixed', 'LbrFix'],
  ['otherAmount', 'OthAmt'],
  ['huid', 'HmId'],
  ['designNo', 'Design'],
  ['itmSize', 'Size'],
  ['tblCode', 'Counter'],
  ['mrp', 'RtnMrp'],
  ['ghtPct', 'Ght%'],
  ['itemLot', 'ItmLot'],
  ['remark', 'Remark'],
  ['discountPct', 'LDisc%'],
  ['discountAmount', 'LDiscAmt'],
  ['rateWith', 'RtWith'],
  ['rateType', 'RateType'],
  ['tagCost', 'TagCost'],
  // Desktop TR_SALE_RTN MSG_PR tag-labour columns (c29-c32); the writer stores TAG_LBR_*/TAG_OTH_AMT.
  ['tagLabourPct', 'Tag%'],
  ['tagLabourRate', 'TagLRate'],
  ['tagLabourAmount', 'TagLAmt'],
  ['tagOtherAmount', 'TagOtAmt'],
  ['karigarName', 'KrCode'],
  ['employeeCode', 'EmpCod'],
  ['prCode', 'PrCost'],
  ['designImageId', 'Image'],
  ['hallmarkId2', 'HmId2'],
  ['hallmarkId3', 'HmId3'],
  ['hallmarkId4', 'HmId4'],
  ['hallmarkIdWt', 'HmIdWt'],
  ['hallmarkId2Wt', 'HmId2Wt'],
  ['hallmarkId3Wt', 'HmId3Wt'],
  ['hallmarkId4Wt', 'HmId4Wt'],
];

const NUMERIC_EXTENDED = new Set<string>([
  'ghtWt',
  'westPct',
  'fineWt',
  'metalAmount',
  'labourPct',
  'labourFixed',
  'otherAmount',
  'mrp',
  'ghtPct',
  'discountPct',
  'discountAmount',
  'tagCost',
  'tagLabourPct',
  'tagLabourRate',
  'tagLabourAmount',
  'tagOtherAmount',
  'hallmarkIdWt',
  'hallmarkId2Wt',
  'hallmarkId3Wt',
  'hallmarkId4Wt',
]);

const blank = (): Line => ({
  itCode: '', // desktop grids start empty; a demo default posts to the wrong item
  tagNo: '',
  pcs: '1',
  grossWt: '',
  netWt: '',
  touch: '',
  rate: '',
  making: '',
  ghtWt: '',
  westPct: '',
  fineWt: '',
  metalAmount: '',
  labourPct: '',
  labourFixed: '',
  otherAmount: '',
  huid: '',
  designNo: '',
  itmSize: '',
  tblCode: '',
  mrp: '',
  ghtPct: '',
  itemLot: '',
  remark: '',
  discountPct: '',
  discountAmount: '',
  rateWith: '',
  rateType: '',
  tagCost: '',
  tagLabourPct: '',
  tagLabourRate: '',
  tagLabourAmount: '',
  tagOtherAmount: '',
  karigarName: '',
  employeeCode: '',
  prCode: '',
  designImageId: '',
  hallmarkId2: '',
  hallmarkId3: '',
  hallmarkId4: '',
  hallmarkIdWt: '',
  hallmarkId2Wt: '',
  hallmarkId3Wt: '',
  hallmarkId4Wt: '',
  labourCode: '',
});
/** The keys the grid owns (WP-27 edit: everything else of a reopened line is carried from `saved`). */
const GRID_KEYS = [
  'itCode',
  'tagNo',
  'pcs',
  'grossWt',
  'netWt',
  'touch',
  'rate',
  ...extendedLineFields.map(([key]) => key as string),
];
const n = (v: string) => Number(v || 0);
const LABOUR_CODES = ['G', 'N', 'K', 'P'];

/**
 * B222: a sold line as tIsuNo_KeyDown copies it into the Receive grid (TR_SALE_RTN.cs:16562-16641): the item name as the
 * line's remark (column 3, saved as ITM_REMARK), counter, design, size, hallmark id, weights, the karigar touch, wastage
 * and fine (:16584-16594), the sold amounts, the labour type and rate (also the tag labour columns 31-33), MRP, tag cost,
 * rate type, product and karigar. Its item type is also its tag type (column 54, :16626). The grid re-prices the line
 * when a weight, touch or rate is edited, as the desktop does (derivedCellsToClear).
 */
function importedLine(l: any): Line {
  const cell = (value: unknown) =>
    value == null || value === '' || Number(value) === 0 ? '' : String(value);
  const text = (value: unknown) => String(value ?? '').trim();
  const code = text(l.labourCode).toUpperCase();
  const itType = text(l.itType);
  return {
    ...blank(),
    itCode: text(l.IT_CODE),
    // An imported line keeps the sold line's tag, 'N' for loose stock (TR_SALE_RTN.cs:3917, :10436): a blank cell
    // would make it a new tag (B214).
    tagNo: text(l.TAG_NO) || 'N',
    pcs: String(l.pcs || 1),
    grossWt: cell(l.grossWt),
    netWt: cell(l.netWt),
    touch: cell(l.karigarTouch),
    westPct: cell(l.karigarWestPct),
    fineWt: cell(l.karigarFine),
    ghtWt: cell(l.ghtWt),
    ghtPct: cell(l.ghtPct),
    rate: cell(l.rate),
    metalAmount: cell(l.metalAmount),
    making: cell(l.labourRate),
    labourCode: LABOUR_CODES.includes(code) ? code : '',
    labourPct: cell(l.labourPct),
    otherAmount: cell(l.otherAmount),
    tagLabourRate: cell(l.labourRate),
    tagLabourAmount: cell(l.labourAmount),
    tagOtherAmount: cell(l.otherAmount),
    remark: text(l.itemName),
    tblCode: text(l.tblCode),
    designNo: text(l.designNo),
    itmSize: text(l.itmSize),
    huid: text(l.huid),
    mrp: cell(l.mrp),
    // G115: the sold line's LDisc% / LDiscAmt (TR_SALE_RTN.cs:16603-16604).
    discountPct: cell(l.discountPct),
    discountAmount: cell(l.discountAmount),
    tagCost: cell(l.tagCost),
    rateType: text(l.rateType),
    prCode: text(l.prCode),
    karigarName: text(l.karigarName),
    designImageId: text(l.designImageId),
    // Columns the grid has no cell for ride with the line, as a reopened line's stored input does.
    saved: {
      otherWt: Number(l.otherWt || 0),
      oldSrNo: Number(l.OLD_SRNO || l.SR_NO || 0) || undefined,
      itType: itType || undefined,
      tagType: itType || undefined,
      style: text(l.style) || undefined,
    },
  };
}

/**
 * B261: the Receive grid's F1 pick of one line of the original bill (NextDm TR_SALE_RTN.cs:3872-3960). It copies the sold
 * SL_DETL line as the Import does (importedLine), except that the touch, wastage and fine are the sale's own ITM_TOUCH /
 * ITM_WEST_PRC / ITM_FINE (columns 16-18, :3920-3926), not the karigar columns the whole-bill Import takes.
 */
function pickedBillLine(l: any): Line {
  const cell = (value: unknown) =>
    value == null || value === '' || Number(value) === 0 ? '' : String(value);
  return {
    ...importedLine(l),
    touch: cell(l.touch),
    westPct: cell(l.westPct),
    fineWt: cell(l.fine),
  };
}

/** One row of the bill-line help: SL_DETL lines of the bill whose tag is on no return of it (TR_SALE_RTN.cs:3876). */
interface BillLineHelpRow extends Record<string, unknown> {
  tagNo: string;
  itName: string;
  grossWt: string;
  netWt: string;
  rate: string;
  labourRate: string;
  itCode: string;
  vchSrno: string;
  line: any;
}
/** The help's columns: TagNoL 100, ItNameL 170, ItmGwtW 100, ItmNwtW 100, RateR 110, LbrRateR 100, ItCodeL / VchSrnoM hidden (:3878-3886). */
const BILL_LINE_HELP_COLUMNS: HelpColumn[] = [
  { key: 'tagNo', name: 'TagNoL', width: 100 },
  { key: 'itName', name: 'ItNameL', width: 170 },
  { key: 'grossWt', name: 'ItmGwtW', width: 100 },
  { key: 'netWt', name: 'ItmNwtW', width: 100 },
  { key: 'rate', name: 'RateR', width: 110 },
  { key: 'labourRate', name: 'LbrRateR', width: 100 },
  { key: 'itCode', name: 'ItCodeL', width: 0 },
  { key: 'vchSrno', name: 'VchSrnoM', width: 0 },
];
const billLineHelpRow = (l: any): BillLineHelpRow => ({
  tagNo: String(l.TAG_NO ?? '').trim(),
  itName: String(l.itemName ?? '').trim(),
  grossWt: Number(l.grossWt || 0).toFixed(3),
  netWt: Number(l.netWt || 0).toFixed(3),
  rate: Number(l.rate || 0).toFixed(2),
  labourRate: Number(l.labourRate || 0).toFixed(2),
  itCode: String(l.IT_CODE ?? '').trim(),
  vchSrno: String(l.VCH_SRNO ?? '').trim(),
  line: l,
});

export default function SaleReturnPage() {
  const [mode, setMode] = useState<'new' | 'saved'>('new');
  const [metadataDirty, setMetadataDirty] = useState(false);
  return (
    <div style={{ minWidth: 0 }} className="desk-form">
      <div className="desk-titlebar">
        <h1>Sales Return</h1>
        <div className="toolbar" aria-label="Sales Return workspace">
          <button
            type="button"
            className="ghost"
            aria-pressed={mode === 'new'}
            disabled={mode === 'saved' && metadataDirty}
            onClick={() => setMode('new')}
          >
            New return
          </button>
          <button
            type="button"
            className="ghost"
            aria-pressed={mode === 'saved'}
            onClick={() => setMode('saved')}
          >
            Saved returns
          </button>
        </div>
      </div>
      {mode === 'saved' && <SaleReturnSavedPanel onDirtyChange={setMetadataDirty} />}
      <div hidden={mode !== 'new'}>
        <LegacySaleReturnForm />
      </div>
    </div>
  );
}

function LegacySaleReturnForm() {
  const router = useRouter();
  const { coYear, lcCode } = useBusinessScope();
  const roundingPolicy = useRoundingPolicy();
  // G11: per-gram labour is on (net + ghat) unless the company sets LBR_WITH_GHT='N' (blank default Y).
  const companySettings = useCompanySettings();
  const labourWithGhat = companyFlag(companySettings, 'LBR_WITH_GHT', 'Y');
  const amountType = saleReturnAmountType(companySetting(companySettings, 'SL_AMT_TYPE'));
  // CO_SET.LBR_TYPE: the LType a new row of the items-given grid starts with (G202).
  const companyLabourCode = ((code) => (['G', 'N', 'K', 'P'].includes(code) ? code : ''))(
    String(companySetting(companySettings, 'LBR_TYPE') ?? '')
      .trim()
      .toUpperCase(),
  );
  const [coBook, setCoBook] = useState('');
  const [acCode, setAcCode] = useState('');
  const [acName, setAcName] = useState('');
  const [billNo, setBillNo] = useState('');
  const [interState, setInterState] = useState(false);
  // The original sale's book, chosen from the configured SALES books (G05). It used to be a free-text box
  // defaulting to the literal 'SAL', which a desktop-shaped company does not have.
  const [origBook, setOrigBook] = useState('');
  const [tender, setTender] = useState<Tender>({});
  const [lines, setLines] = useState<Line[]>([blank()]);
  // G202: the items handed out on the same voucher (the desktop's top grid), netted against the returned lines.
  const [issued, setIssued] = useState<IssuedLine[]>(() => [blankIssuedLine()]);
  const [fullGrid, setFullGrid] = useState(false);
  // Desktop grids are keyboard-driven: arrows move between cells, Enter advances and
  // appends a row at the end, Ctrl/Cmd+D removes one (TR_SALE.cs:12250-12320).
  const handleGridKey = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: () => setLines((rows) => [...rows, blank()]),
    onRemoveRow: (row) => {
      setLines((rows) =>
        rows.length === 1 ? [blank()] : rows.filter((_, index) => index !== row),
      );
      return true;
    },
    onEscape: () => {},
  });
  const [result, setResult] = useState<any>(null);
  // TR_SALE_RTN.cs:2647 "Employee" (tEmpCode), stored as EMP_CODE (:12877).
  const [empCode, setEmpCode] = useState('');
  // WP-27: a saved return opened into this form is saved back as an edit (PUT with its version).
  const [openVch, setOpenVch] = useState('');
  const [savedVch, setSavedVch] = useState<number | undefined>();
  const [editing, setEditing] = useState<{
    vchNo: string;
    version: string;
    billNo?: string;
  } | null>(null);
  // TR_SALE_RTN.cs:2345 "Vch Date"; CLEAR_DATA sets it to today (:9969, B40) and a reopened return keeps its stored
  // date (:10104, :12607).
  const [vchDate, setVchDate] = useState(today);
  const [err, setErr] = useState('');
  const printGate = usePrintGate('Sales/Sales Return', setErr); // TR_SALE_RTN.cs:15045-15052
  const [busy, setBusy] = useState(false);
  // U20: the Print Menu shown after a save, for the voucher just saved.
  const [printMenu, setPrintMenu] = useState<string | null>(null);
  const partyField = useRef<HTMLDivElement>(null);
  // B211: a new return opens with GST code 10 only on a tax-invoice book, else with no tax (TR_SALE_RTN.cs:10017-10031);
  // the operator picks a tax by name from the list (:16195-16256). The code travels with the rate (B113).
  const tax = useSaleTax({ coBook, coYear, lcCode }, !editing, setErr, '/sales-returns/taxes');

  // B38: Vch No holds the book's next number as its value, on open and after every save (CLEAR_DATA, TR_SALE_RTN.cs:9955-9990).
  const next = useSaleNextNumber(coBook, editing?.vchNo ?? '', savedVch, setOpenVch, 'SL_DATA');

  /** TR_SALE_RTN CLEAR_DATA (:9955-9990): a blank new voucher dated today; the selected books stay. */
  function resetForm() {
    setAcCode('');
    setAcName('');
    setBillNo('');
    tax.reset();
    setInterState(false);
    setTender({});
    setLines([blank()]);
    setIssued([blankIssuedLine()]);
    setEmpCode('');
    next.reset('');
    setEditing(null);
    setVchDate(today());
  }

  // A changed weight or rate drops a reopened line's stored amount/fine so the server re-prices it (WP-27).
  const setLine = (i: number, k: keyof Line, v: string) =>
    setLines((ls) =>
      ls.map((l, j) =>
        j === i
          ? {
              ...l,
              ...Object.fromEntries(derivedCellsToClear(k).map((key) => [key, ''])),
              [k]: v,
            }
          : l,
      ),
    );

  // B261: the F1 help over the bill's unreturned lines, for one row of the Receive grid.
  const [billHelp, setBillHelp] = useState<{ row: number; rows: BillLineHelpRow[] } | null>(null);
  /** The lines of the original bill not yet on a return of it (`remaining`, TR_SALE_RTN.cs:3876). */
  async function unreturnedBillLines(): Promise<any[]> {
    const d: any = await get(
      `/sales-returns/import?vchNo=${encodeURIComponent(billNo.trim())}&coBook=${encodeURIComponent(origBook)}&remaining=1`,
    );
    return d.lines || [];
  }
  const fillRowFromBill = (row: number, sold: any) =>
    setLines((ls) => ls.map((x, j) => (j === row ? pickedBillLine(sold) : x)));
  /**
   * B261, TR_SALE_RTN.cs:3872-3874: F1 in the item column (column 1) of the Receive grid, with the bill chosen and the cell
   * blank, lists the bill's unreturned lines; a pick fills the row from its sale line (:3901-3966). Elsewhere F1 is the
   * item help.
   */
  async function openBillLineHelp(row: number) {
    setErr('');
    try {
      setBillHelp({ row, rows: (await unreturnedBillLines()).map(billLineHelpRow) });
    } catch (e) {
      setErr(
        e instanceof ApiError
          ? e.body?.message || e.body?.error || 'bill lines could not be read'
          : 'bill lines could not be read',
      );
    }
  }
  /**
   * B261: a tag typed in the Receive grid that is an unreturned line of the chosen bill fills the row from its sale line
   * (rate, labour and amounts, as the F1 pick does); any other tag fills from the tag master as before.
   */
  async function tagPicked(row: number, r: LookupRow) {
    const tag = String(r.code ?? '').trim();
    if (origBook && billNo.trim() && tag && tag !== 'N') {
      try {
        const sold = (await unreturnedBillLines()).find(
          (l) =>
            String(l.TAG_NO ?? '')
              .trim()
              .toUpperCase() === tag.toUpperCase(),
        );
        if (sold) {
          fillRowFromBill(row, sold);
          return;
        }
      } catch {
        // The bill could not be read: the tag fills from the tag master, as before.
      }
    }
    setLines((ls) =>
      ls.map((x, j) =>
        j === row
          ? {
              ...x,
              tagNo: String(r.code),
              itCode: String(r.name || x.itCode),
              netWt: String(r.ITM_NWT ?? x.netWt),
              grossWt: String(r.ITM_GWT ?? x.grossWt),
              touch: String(r.ITM_TOUCH ?? x.touch),
              rate: String(r.ITM_RATE ?? x.rate),
            }
          : x,
      ),
    );
  }

  // Import-from-bill: pull the original sale's customer + items so the return is a click away.
  // `remaining` is the desktop's single-item picker (TR_SALE_RTN.cs:3882): the lines not yet returned. The whole-bill
  // Import is refused once the bill has a return (:16540), and its message points the operator here.
  async function importBill(remaining = false) {
    if (!origBook || !billNo.trim()) {
      setErr('select the original sale book and enter its bill no first');
      return;
    }
    setErr('');
    try {
      const d: any = await get(
        `/sales-returns/import?vchNo=${encodeURIComponent(billNo.trim())}&coBook=${encodeURIComponent(origBook)}${remaining ? '&remaining=1' : ''}`,
      );
      setAcCode(d.acCode || '');
      setAcName(d.acName || '');
      // B211: the import keeps the voucher's tax (tIsuNo_KeyDown, TR_SALE_RTN.cs:16521-16709).
      setInterState(!!d.interState);
      const ls: Line[] = (d.lines || []).map((l: any) => importedLine(l));
      setLines(ls.length ? ls : [blank()]);
    } catch (e) {
      setErr(
        e instanceof ApiError
          ? e.body?.message || e.body?.error || 'import failed'
          : 'import failed',
      );
    }
  }

  useVoucherZoom({
    ready: !!coBook,
    book: coBook,
    setBook: setCoBook,
    load: (vchNo) => {
      setOpenVch(vchNo);
      return openSaved(vchNo);
    },
  });

  async function openSaved(requested?: string): Promise<boolean> {
    const vch = (requested ?? openVch).trim();
    if (!coBook || !vch) return false;
    if (next.isNext(vch)) return true; // Enter or Open on the book's next number is the new entry (B38)
    setErr('');
    setResult(null);
    setPrintMenu(null);
    try {
      const d: any = await get(
        `/sales-returns/${encodeURIComponent(vch)}?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}`,
      );
      setAcCode(d.acCode || '');
      setAcName(d.acName || '');
      setEmpCode(d.empCode || '');
      setVchDate(d.vchDate || '');
      setBillNo(d.origVchNo || '');
      // A free-standing return has no original book; keep the selector's own choice.
      if (d.origBook) setOrigBook(d.origBook);
      tax.load({ taxCode: d.taxCode, taxRatePct: d.taxRatePct });
      setInterState(!!d.interState);
      setTender({
        cashAmt: d.cashAmt || '',
        chequeAmt: d.chequeAmt || '',
        cardAmt: d.cardAmt || '',
        upiAmt: d.upiAmt || '',
        kasar: d.kasar || '',
        bankAc: d.bankAc || '',
      });
      const ls: Line[] = (d.lines || []).map((saved: Record<string, unknown>) => {
        // B222: a G or K line comes back with its LType and rate (saleReturnReopen.ts), shown in Making/g.
        const code = String(saved.labourType ?? '');
        return {
          ...blank(),
          ...savedLineCells(saved, GRID_KEYS),
          ...(LABOUR_CODES.includes(code)
            ? { making: String(saved.labourRate ?? ''), labourCode: code }
            : {}),
          saved,
        };
      });
      setLines(ls.length ? ls : [blank()]);
      // G202: the items given, reloaded into the top grid with their stored amounts (DISPLAY_DATA).
      const given: IssuedLine[] = (d.issuedLines || []).map(issuedLineFromSaved);
      setIssued(given.length ? given : [blankIssuedLine()]);
      setEditing({
        vchNo: String(d.voucherNo),
        version: String(d.version),
        billNo: d.billNo,
      });
      setOpenVch(String(d.voucherNo));
      return true;
    } catch (e) {
      setEditing(null);
      setErr(
        e instanceof ApiError ? e.body?.message || e.body?.error || 'open failed' : 'open failed',
      );
      return false;
    }
  }

  // U14: the voucher number box's F1 (list), Up (next), Down (previous) and Enter (open), as tVchNo_KeyDown
  // (TR_SALE_RTN.cs:15485-15510, BtnF1_Click :15297, BtnLast_Click :15575, BtnFirst_Click :15546).
  const numberKeys = useVoucherNumberKeys({
    table: 'SL_DATA',
    book: coBook,
    value: openVch,
    open: (vchNo) => openSaved(vchNo),
    fresh: resetForm,
  });

  const calc = (line: Line) =>
    saleReturnLinePreview(line, roundingPolicy, amountType, labourWithGhat);
  const lineNet = lines.reduce((sum, line) => sum + calc(line).net, 0);
  // G202: a new row of the items-given grid starts with the company's LType (CO_SET.LBR_TYPE).
  const issuedLines = issued.map((line) =>
    line.labourCode ? line : { ...line, labourCode: companyLabourCode },
  );
  const issuedPreviews = issuedLines.map((line) =>
    issuedLinePreview(line, roundingPolicy, amountType, labourWithGhat),
  );
  // BILL_TOTAL (TR_SALE_RTN.cs:16381-16429): the two grids netted into Payment or Received, the writer's function.
  const settlement = settlementPreview(
    {
      issuedNet: issuedLines.reduce(
        (sum, line, index) => sum + (issuedLineCounts(line) ? issuedPreviews[index]!.net : 0),
        0,
      ),
      returnedNet: lineNet,
      taxRatePct: n(tax.pct),
      interState,
    },
    roundingPolicy,
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setResult(null);
    setPrintMenu(null);
    // B40: the desktop date box always holds a date (CLEAR_DATA :9969); a cleared or half-typed box is refused with
    // SetDate's own text (DC_Main.cs:1561-1683) instead of saving under another day.
    if (!vchDate) {
      setErr('Date Not Valid...');
      numberKeys.dateRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const body = {
        coBook,
        coYear,
        acCode,
        empCode: empCode.trim() || undefined,
        acName: acName || undefined,
        billNo: billNoForSave(editing?.billNo, billNo),
        vchDate,
        origVchNo: billNo || undefined,
        origBook: billNo ? origBook || undefined : undefined,
        taxRatePct: Number(tax.pct || 0),
        taxCode: tax.code || undefined,
        interState,
        cashAmt: Number(tender.cashAmt || 0),
        chequeAmt: Number(tender.chequeAmt || 0),
        cardAmt: Number(tender.cardAmt || 0),
        upiAmt: Number(tender.upiAmt || 0),
        kasar: Number(tender.kasar || 0),
        cashAc: tender.cashAc || undefined,
        bankAc: tender.bankAc || undefined,
        kasarAc: tender.kasarAc || undefined,
        lines: lines
          .filter((l) => l.itCode && (l.netWt || l.rate))
          .map((l) =>
            editedLinePayload(
              l.saved,
              {
                itCode: l.itCode,
                tagNo: l.tagNo || undefined,
                pcs: n(l.pcs),
                grossWt: n(l.grossWt),
                netWt: n(l.netWt),
                touch: n(l.touch),
                rate: n(l.rate),
                // B222: an imported or reopened line keeps its LType; a typed one is Making/g on net weight.
                ...(l.making
                  ? { labourType: l.labourCode || 'per_gram', labourRate: n(l.making) }
                  : {}),
                // P7: writer-verified extended columns; a blank cell is OMITTED, never sent as 0.
                ...Object.fromEntries(
                  extendedLineFields
                    .map(([key]) => [
                      key,
                      String((l as unknown as Record<string, unknown>)[key] ?? '').trim(),
                    ])
                    .filter(([, v]) => v !== '')
                    .map(([key, v]) => [key, NUMERIC_EXTENDED.has(key as string) ? Number(v) : v]),
                ),
              },
              GRID_KEYS,
            ),
          ),
        // G202: the items handed out on the same voucher (SL_DETL, ENTRY_TYPE 'C').
        issuedLines: issuedLines.flatMap((line, index) =>
          issuedLineCounts(line) ? [issuedLinePayload(line, issuedPreviews[index]!)] : [],
        ),
      };
      const saved: any = editing
        ? await put(`/sales-returns/${encodeURIComponent(editing.vchNo)}`, {
            ...body,
            expectedVersion: editing.version,
          })
        : await post('/sales-returns', body);
      // TR_SALE_RTN.cs:13612-13616: after a save the form is cleared and BtnPrint_Click runs: the print right first
      // (:15172-15176), then the Print Menu (U20).
      resetForm();
      next.clear(Number(saved.vchNo));
      setSavedVch(Number(saved.vchNo));
      setResult(saved);
      if (printGate.canPrint) setPrintMenu(String(saved.vchNo));
      else setErr(NO_PRINT_RIGHTS);
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  /** U254, TR_SALE_RTN.cs:15059-15112: the Yes/No, the delete (SRNO_MAST per issued row, :14959 area), "Delete Success.", CLEAR_DATA. */
  async function removeLoadedReturn() {
    if (!editing || !window.confirm('Are You Sure To Delete This Voucher now?')) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/sales-returns/${encodeURIComponent(editing.vchNo)}?coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&expectedVersion=${encodeURIComponent(editing.version)}`,
      );
      resetForm();
      setResult(null);
      window.alert('Delete Success.');
      document.getElementById('sale-return-vch-no')?.focus();
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {err && <div className="msg err">{err}</div>}
      {result && (
        <div className="panel">
          <div className="msg ok">
            {/* U256: the desktop shows no amount banner after a save (Print Menu only). */}
            Return saved — Voucher #{result.vchNo}
          </div>
          <div className="toolbar" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="ghost"
              onClick={() => printGate.open(returnPrintUrl(coBook, coYear, String(result.vchNo)))}
            >
              View Credit Note
            </button>
          </div>
        </div>
      )}
      {printMenu && (
        <SaleReturnPrintMenu
          duplicate={companyFlag(companySettings, 'DUP_PRINT', 'N')}
          onPrint={(copy) => printGate.open(returnPrintUrl(coBook, coYear, printMenu, copy))}
          onExit={() => {
            setPrintMenu(null);
            document.getElementById('sale-return-vch-no')?.focus();
          }}
        />
      )}
      <form onSubmit={submit}>
        {editing && <div className="msg">Editing return #{Number(editing.vchNo)}</div>}
        <div className="panel">
          <div className="row">
            <div className="field">
              <label>Book</label>
              {/* CurBookHelp("SALES RETURNE") (MDI_FORM.cs:7969); the writer accepts only that MAIN_BOOK. */}
              <BookSelect
                value={coBook}
                onChange={setCoBook}
                preferred="SRT"
                mainBooks={['SALES RETURNE']}
              />
            </div>
            <div className="field">
              <label>Year</label>
              <input value={coYear} readOnly />
            </div>
            <div className="field">
              {/* TR_SALE_RTN.cs:2354 "Vch No"; the cursor starts here (CurActCtrl = tVchNo, :9946; U104). */}
              <label htmlFor="sale-return-vch-no">Vch No</label>
              <div style={{ display: 'flex', gap: 4, minWidth: 0 }}>
                <input
                  id="sale-return-vch-no"
                  aria-label="Vch No"
                  value={openVch}
                  onChange={(e) => next.type(e.target.value)}
                  onKeyDown={numberKeys.onKeyDown}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void openSaved()}
                  style={{ flex: 'none' }}
                >
                  Open
                </button>
              </div>
              <VoucherNumberNote note={numberKeys.note} />
            </div>
            <div className="field">
              <DesktopDateInput
                id="sale-return-vch-date"
                label="Vch Date"
                value={vchDate}
                coYear={coYear}
                inputRef={numberKeys.dateRef}
                onChange={setVchDate}
                // mVchDate_KeyDown: Enter runs SetDate and moves to the party code (TR_SALE_RTN.cs:15530-15541).
                onAdvance={() => partyField.current?.querySelector('input')?.focus()}
              />
            </div>
            <div className="field">
              <label>Employee</label>
              {/* tEmpCode_KeyDown (TR_SALE_RTN.cs:15750): the employee help opens on a blank or unknown code (B141). */}
              <LookupPicker
                entity="employees"
                ariaLabel="Employee"
                value={empCode}
                onChange={setEmpCode}
                required
              />
            </div>
            <div className="field" ref={partyField}>
              <label>Party (AC_CODE)</label>
              {/* tAcCode_KeyDown (TR_SALE_RTN.cs:15651-15748): a code AC_MAST does not have, blank included, opens the party help (B141). */}
              <LookupPicker
                entity="accounts"
                value={acCode}
                onChange={setAcCode}
                resolveTypedCode
                required
                onPick={(r) => {
                  setAcName(String(r.name || ''));
                  if (r.AC_GST_TYPE) setInterState(String(r.AC_GST_TYPE) !== 'L');
                }}
              />
            </div>
            <div className="field">
              <label>Customer Name</label>
              <input value={acName} onChange={(e) => setAcName(e.target.value)} />
            </div>
            <div className="field">
              <label>Orig Book</label>
              {/* Not a required control: the desktop has no such check, an empty Save is refused with its own text first
                  (TR_SALE_RTN.cs:12398-12405, U100), never with the browser's bubble. */}
              <BookSelect
                value={origBook}
                onChange={setOrigBook}
                mainBooks={['SALES']}
                required={false}
              />
            </div>
            {/* Two buttons (Import, Import remaining) need room beside the bill number. */}
            <div className="field" style={{ minWidth: 280 }}>
              <label>Orig Bill No</label>
              {/* The input shrinks so Import stays inside this field; at its default width it spilled
                  under the next field (Tax %), which then took the click (G192). */}
              <div style={{ display: 'flex', gap: 4, minWidth: 0 }}>
                <input
                  value={billNo}
                  onChange={(e) => setBillNo(e.target.value)}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  type="button"
                  className="ghost"
                  onClick={() => importBill()}
                  style={{ flex: 'none' }}
                >
                  Import
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => importBill(true)}
                  title="Lines already returned are not offered. As on the desktop picker, once one loose line of this bill is returned its other loose lines are not offered either."

                  style={{ flex: 'none' }}
                >
                  Import remaining
                </button>
              </div>
            </div>
            {/* The desktop return has no bill discount: its totals grid has none and the save writes DISC_AMT 0
                (TR_SALE_RTN.cs:12627-12631). */}
            <SaleTaxField tax={tax} />
            <div className="field">
              <label>Inter-state</label>
              <select
                value={interState ? 'y' : 'n'}
                onChange={(e) => setInterState(e.target.value === 'y')}
              >
                <option value="n">No (CGST+SGST)</option>
                <option value="y">Yes (IGST)</option>
              </select>
            </div>
          </div>
        </div>

        {/* G202: the top grid of TR_SALE_RTN, the items handed out (saved to SL_DETL), above the "Receive Item" grid. */}
        <SaleReturnIssuedGrid
          lines={issuedLines}
          previews={issuedPreviews}
          onChange={setIssued}
          companyLabourCode={companyLabourCode}
        />

        <div className="panel">
          <h2>Returned Items</h2>
          <GridModeToggle
            full={fullGrid}
            setFull={setFullGrid}
            extendedCount={extendedLineFields.length}
            testId="sale-return-grid-mode"
          />
          {/* U02: MSG_PR (TR_SALE_RTN.cs:2676, 1159x86), the Receive Item grid, scrolls in its own box. */}
          <div className="desk-items short">
            <table className="grid" onKeyDown={handleGridKey}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Tag</th>
                  <th className="num">Pcs</th>
                  <th className="num">Gross</th>
                  <th className="num">Net Wt</th>
                  <th className="num">Touch%</th>
                  <th className="num">Rate</th>
                  <th className="num">Making/g</th>
                  <th className="num">Fine</th>
                  <th className="num">Amount</th>
                  <ExtendedHeaderCells full={fullGrid} fields={extendedLineFields} />
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const c = calc(l);
                  return (
                    <tr key={i}>
                      <td
                        onKeyDown={(e) => {
                          // B261 (TR_SALE_RTN.cs:3872-3874): F1 on a blank item cell with the bill chosen lists its lines.
                          if (e.key !== 'F1' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)
                            return;
                          if (!origBook || !billNo.trim() || l.itCode.trim()) return;
                          e.preventDefault();
                          e.stopPropagation();
                          void openBillLineHelp(i);
                        }}
                      >
                        <LookupPicker
                          entity="items"
                          ariaLabel={`Item row ${i + 1}`}
                          value={l.itCode}
                          onChange={(v) => setLine(i, 'itCode', v)}
                          style={{ width: 80 }}
                        />
                      </td>
                      <td>
                        {/* B214: a blank Tag makes a new tag at save (NewTagNo, TR_SALE_RTN.cs:4596-4722); N keeps it loose. */}
                        <LookupPicker
                          entity="tags"
                          value={l.tagNo}
                          onChange={(v) => setLine(i, 'tagNo', v)}
                          placeholder="new tag"
                          ariaLabel={`Tag row ${i + 1}`}
                          style={{ width: 110 }}
                          onPick={(r) => void tagPicked(i, r)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 44, textAlign: 'right' }}
                          value={l.pcs}
                          onChange={(e) => setLine(i, 'pcs', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 64, textAlign: 'right' }}
                          value={l.grossWt}
                          onChange={(e) => setLine(i, 'grossWt', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 64, textAlign: 'right' }}
                          value={l.netWt}
                          onChange={(e) => setLine(i, 'netWt', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 56, textAlign: 'right' }}
                          value={l.touch}
                          onChange={(e) => setLine(i, 'touch', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 72, textAlign: 'right' }}
                          value={l.rate}
                          onChange={(e) => setLine(i, 'rate', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          style={{ width: 64, textAlign: 'right' }}
                          value={l.making}
                          onChange={(e) => setLine(i, 'making', e.target.value)}
                        />
                      </td>
                      <td className="num">{c.fine.toLocaleString('en-IN')}</td>
                      <td className="num">{c.net.toLocaleString('en-IN')}</td>
                      <ExtendedBodyCells
                        full={fullGrid}
                        fields={extendedLineFields}
                        // G115: LDiscAmt shows the amount CommPassTotal_Pr derives from LDisc% (TR_SALE_RTN.cs:5022-5025).
                        line={c.discount ? { ...l, discountAmount: String(c.discount) } : l}
                        row={i}
                        baseColumns={10}
                        setValue={(row, key, value) => setLine(row, key, value)}
                      />
                      <td>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ActionBar
            lead={
              <>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => setLines((ls) => [...ls, blank()])}
                >
                  + Add line
                </button>
                <span className="muted" style={{ marginRight: 16 }}>
                  {settlement.side === 'payment' ? 'Payment' : 'Received'} ₹
                  {settlement.net.toLocaleString('en-IN')} · Tax ₹
                  {settlement.tax.toLocaleString('en-IN')} ·{' '}
                  <b>Total ₹{settlement.total.toLocaleString('en-IN')}</b>
                </span>
              </>
            }
            busy={busy}
            saving={busy}
            onPrint={() => {
              if (!editing) return;
              if (printGate.canPrint) setPrintMenu(editing.vchNo);
              else setErr(NO_PRINT_RIGHTS);
            }}
            onCancel={resetForm}
            onDelete={() => void removeLoadedReturn()}
            onExit={() => router.back()}
          />
        </div>
      </form>

      {/* U02: the desktop footer, the tenders left of the Payment / Received grid (MSG2_TOTAL 541x185, :2671). */}
      <div className="desk-split wide-right">
        <SaleReturnSettlementGrid settlement={settlement} tender={tender} />
        {/* The tenders go to the active column of the totals grid (BILL_TOTAL clears the other, :16408-16429). */}
        <TenderPanel
          total={settlement.total}
          value={tender}
          onChange={setTender}
          title={
            settlement.side === 'payment'
              ? 'Payment: refund to the customer now (blank = full credit note)'
              : 'Received: paid by the customer now (blank = outstanding)'
          }
        />
      </div>

      {billHelp && (
        <HelpDialog
          label="Sale bill line help"
          testId="sale-return-bill-line-help"
          columns={BILL_LINE_HELP_COLUMNS}
          rows={billHelp.rows}
          rowKey={(row) => `${row.tagNo}/${row.vchSrno}`}
          onPick={(row) => {
            const at = billHelp.row;
            setBillHelp(null);
            fillRowFromBill(at, row.line);
            document.querySelector<HTMLInputElement>(`[aria-label="Item row ${at + 1}"]`)?.focus();
          }}
          onClose={() => {
            const at = billHelp.row;
            setBillHelp(null);
            document.querySelector<HTMLInputElement>(`[aria-label="Item row ${at + 1}"]`)?.focus();
          }}
        />
      )}

      <VoucherList
        table="SL_DATA"
        book={coBook}
        deleteBase="/sales-returns"
        printHref={(v) => returnPrintUrl(coBook, coYear, v)}
        onLoad={(v) => {
          setOpenVch(v);
          void openSaved(v).then((ok) => ok && numberKeys.dateRef.current?.focus());
        }}
        openKey={numberKeys.listKey}
        reloadKey={result?.vchNo}
        canPrint={printGate.canPrint}
      />
    </div>
  );
}
