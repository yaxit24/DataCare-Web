import { createHash } from 'node:crypto';
import { registerRepair, RepairError, type RepairTableDiff } from './dataRepair.js';
import { OLD_FIELD_CLASSIFICATION } from './dataRefreshOldField.js';
import {
  OLD_FIELD_DATA,
  scanOldFieldTx,
  type OldFieldClass,
  type OldFieldResult,
  type OldFieldStatus,
} from './oldFieldScan.js';

/**
 * The Old Field action of Data Refresh (`btnFildUpdate2_Click`, `MS_UPDATE.cs:9412-32332`), a check that never writes
 * (WP-D3 sorted the statements, WP-D3F checks the data against them, G48 and G109).
 *
 * The desktop's button is its upgrade script for an old database. The web keeps its own structure and seeds, so the
 * statements that only change tables, menus or rights are not repairs of the data (`dataRefreshOldField.ts`). The 427
 * that change or add business rows are read against the session company's data (`oldFieldScan.ts`), and the preview
 * says, in the operator's words, which would change rows and how many. It changes nothing and records nothing.
 */

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

const BLOCKED =
  'Old Field only reports. It does not change any record: the web keeps its own tables, and the rows listed are for you to review.';

/** What the operator calls the records of each table the statements change. */
const TABLE_WORDS: Readonly<Record<string, string>> = {
  AC_GROUP: 'Account groups',
  AC_MAST: 'Accounts',
  AD_MAST: 'Schemes',
  APR_DETL: 'Approval lines',
  BAL_GR: 'Balance groups',
  BAR_CAN_DETL: 'Tag cancel lines',
  BAR_DATA: 'Tag vouchers',
  BAR_DETL: 'Tags',
  BAR_IDTL: 'Tag stones',
  BILL_OS_DATA: 'Bill outstanding',
  BOOK_DATA: 'Books',
  BOOK_DETL: 'Book accounts',
  BOOK_IDTL: 'Book items',
  BUL_DATA: 'Bullion bookings',
  CASH_DATA: 'Cash and bank vouchers',
  CONTRA_DATA: 'Contra and fine vouchers',
  CO_MAST: 'Company',
  CO_SET_NEW: 'Company settings',
  DESIGN_DETL: 'Designs',
  DHRN_DATA: 'Dhiran vouchers',
  DESIGN_MAST: 'Designs',
  DHRN_ISU_DATA: 'Dhiran issues',
  DHRN_ISU_DETL: 'Dhiran issue lines',
  DHRN_REC_DATA: 'Dhiran receipts',
  DHRN_REC_DETL: 'Dhiran receipt lines',
  DM_MAST: 'Stones',
  EMP_MAST: 'Employees',
  GROUP_MAST: 'Item groups',
  ITEM_MAST: 'Items',
  ITM_LOT_DETL: 'Item lots',
  ITM_OPBL: 'Item openings',
  KR_DATA: 'Karigar vouchers',
  KR_DETL: 'Karigar lines',
  KR_IDTL: 'Karigar stones',
  LBR_DATA: 'Labour vouchers',
  LBR_ISU_DETL: 'Labour issue lines',
  LBR_REC_DETL: 'Labour receipt lines',
  MAIN_STOCK: 'Stock rows',
  MFG_MAST: 'Manufacturing settings',
  OP_DATA: 'Party openings',
  PAY_DATA: 'Payments',
  PAY_DETL: 'Payment lines',
  PRODUCT_MAST: 'Products',
  PR_DATA: 'Purchases',
  PR_DETL: 'Purchase lines',
  RATE_CUT_DATA: 'Wholesale vouchers',
  RATE_CUT_ISU: 'Wholesale lines',
  RATE_CUT_ISU_REC: 'Wholesale issue and receipt lines',
  RATE_CUT_REC: 'Wholesale receipt lines',
  SL_DATA: 'Sales',
  SL_DETL: 'Sale lines',
  SL_DETL_RTN: 'Sales return lines',
  SL_ORD: 'Sales orders',
  SL_ORD_ADJ: 'Order adjustments',
  SL_ORD_DATA: 'Sales orders',
  SL_ORD_DETL: 'Sales order lines',
  SL_PR_DETL: 'Old metal lines',
  SRNO_MAST: 'Tag serials',
  TAX_MAST: 'Taxes',
  print_layout: "The shop's own print designs",
  shop_config: "The shop's own settings",
};
export const tableWords = (table: string): string => TABLE_WORDS[table] ?? 'Other records';

/** What each class of statement does to the rows it changes, in the operator's words. */
const CLASS_WORDS: Readonly<Record<OldFieldClass, string>> = {
  'b-book': 'book settings of older versions',
  'b-null': 'empty values the desktop fills in',
  'b-fix': 'corrections of rows older versions wrote',
  'seed-master': 'a starting record the desktop adds',
  'a-done': 'Field Update on this screen repairs them',
  'a-admin': 'empty clearing dates',
};

export interface OldFieldCheck {
  statements: number;
  counts: Record<OldFieldStatus, number>;
  /** The records that would change, by table and kind of statement, most rows first. */
  findings: Array<{
    table: string;
    cls: OldFieldClass;
    statements: number;
    rows: number;
    title: string;
  }>;
  results: OldFieldResult[];
}

export function oldFieldCheckOf(results: OldFieldResult[]): OldFieldCheck {
  const counts = Object.fromEntries(
    (['changes', 'clean', 'absent', 'invalid', 'other-company', 'unread'] as const).map((s) => [
      s,
      results.filter((r) => r.status === s).length,
    ]),
  ) as Record<OldFieldStatus, number>;
  const groups = new Map<
    string,
    { table: string; cls: OldFieldClass; statements: number; rows: number }
  >();
  for (const r of results.filter((x) => x.status === 'changes')) {
    const key = `${r.table}|${r.cls}`;
    const group = groups.get(key) ?? { table: r.table, cls: r.cls, statements: 0, rows: 0 };
    group.statements += 1;
    group.rows += r.rows;
    groups.set(key, group);
  }
  const findings = [...groups.values()]
    .map((g) => ({
      ...g,
      title: `${tableWords(g.table)}: ${g.rows} row(s), ${CLASS_WORDS[g.cls]}`,
    }))
    .sort((a, b) => b.rows - a.rows || a.title.localeCompare(b.title));
  return { statements: results.length, counts, findings, results };
}

const number = (n: number): string => n.toLocaleString('en-US');

/** The operator's summary of the check, in plain words. */
export function oldFieldSummaryOf(check: OldFieldCheck): string[] {
  const c = check.counts;
  const rows = check.findings.reduce((n, f) => n + f.rows, 0);
  // A record two statements would change is counted by each: these are changes, not distinct records.
  const cash = check.results.find((r) => r.cls === 'a-admin');
  const fieldUpdate = check.results.filter((r) => r.cls === 'a-done' && r.status === 'changes');
  return [
    `The desktop's Old Field button upgrades an old database with ${number(OLD_FIELD_CLASSIFICATION.statements)} statements. ${check.statements} of them change or add business records, and each was checked against your data. Nothing was changed.`,
    c.changes
      ? `${c.changes} of them would make ${number(rows)} change(s) to records of your data. They are listed below for you to review.`
      : 'None of them would change a record of your data.',
    `${c.clean} change nothing in your data.`,
    ...(c.absent
      ? [
          `${c.absent} name a table or column the web does not have, so there is nothing for them to change.`,
        ]
      : []),
    ...(c.invalid
      ? [
          `${c.invalid} cannot be run by the desktop either (they are not valid), so they change nothing.`,
        ]
      : []),
    ...(c['other-company']
      ? [`${c['other-company']} add a starting record to another company only.`]
      : []),
    ...(c.unread ? [`${c.unread} could not be checked against your data.`] : []),
    cash && cash.status === 'changes'
      ? `${cash.rows} cash and bank voucher line(s) have no clearing date. Cash Received fills it when saved, but Bill Wise Rec and an empty Multi-Party Receipt cell leave it empty. Fill them from "Clearing dates" on this screen; it can be undone.`
      : 'Every cash and bank voucher line has a clearing date.',
    ...(fieldUpdate.length
      ? ['Field Update on this screen repairs the account main groups and defaulter flags listed.']
      : []),
    ...check.findings.slice(0, 12).map((f) => f.title),
  ];
}

registerRepair({
  id: 'data-refresh-old-field',
  title: 'Old Field',
  description:
    "Checks the statements of the desktop's Old Field upgrade that change business records against your data, and lists the ones that would change something. It changes nothing.",
  desktopSource: 'MS_UPDATE.cs:9412-32332',
  risk: 'danger',
  applyAvailable: false,
  recordPreview: false,
  blockedReason: BLOCKED,
  completionText: 'Old Field Is Update ok....Please Re open Software',
  tables: [
    ...new Set(
      OLD_FIELD_DATA.map((s) => s.sql.match(/^(?:UPDATE|INSERT INTO)\s+(\w+)/i)?.[1] ?? ''),
    ),
  ]
    .filter((t) => t.length > 1)
    .sort(),
  async preview(tx, scope) {
    const check = oldFieldCheckOf(
      await scanOldFieldTx(tx, {
        tenantId: scope.tenantId,
        coCode: scope.coCode,
        lcCode: scope.lcCode ?? null,
        coYear: scope.coYear ?? null,
      }),
    );
    const samples = oldFieldSummaryOf(check);
    return {
      diffs: [],
      samples,
      candidateFingerprint: fingerprint(check.results),
      detail: {
        oldField: {
          statements: check.statements,
          counts: check.counts,
          findings: check.findings.map(({ title, rows, cls, statements }) => ({
            title,
            rows,
            cls,
            statements,
          })),
        },
      },
    };
  },
  async apply(): Promise<RepairTableDiff[]> {
    throw new RepairError('preview-only', BLOCKED);
  },
});
