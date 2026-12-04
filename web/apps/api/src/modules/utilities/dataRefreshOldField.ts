/**
 * Old Field (`btnFildUpdate2_Click`, `MS_UPDATE.cs:9412-32332`) sorted statement by statement (D-REF-3, G48).
 *
 * The desktop handler is its upgrade script for old databases: 1,768 statements, run without a preview, a transaction
 * or a row count, that end the program (`MS_UPDATE.cs:16362`). `orchestration/work/WP-D3/old-field-statements.jsonl`
 * lists every statement with its line and class, `classify-old-field.py` regenerates it, and
 * `docs/handbook/web/data-refresh.md` explains the classes. The totals below are pinned to that file by
 * `dataRefreshOldField.test.ts`, so they cannot drift from it.
 *
 * The sorting is by the statement's own verb and table. It does NOT say the web needs none of the repairs: 424
 * statements correct or fill in business data (or add starting accounts and items), and three are repairs the web has
 * (the test proves each is the very statement it names: two by Field Update on this screen, which can be undone, and one
 * only in the administrator's Data Repair console). Those 427 are checked against the web's data by `oldFieldScan.ts`
 * (WP-D3F, G109), which the Old Field action reports (`oldFieldOperation.ts`).
 */
export const OLD_FIELD_CLASSIFICATION = {
  statements: 1768,
  /** Table and column changes: the web's own migrations own its structure. Not data repairs. */
  structure: 866,
  /** Queries that only read. */
  reads: 9,
  /** Menus, rights, print layouts, columns and books the desktop adds or changes. The web has its own seeds. */
  seeds: 466,
  /** Starting accounts, items, products and taxes the desktop adds. */
  masterSeeds: 14,
  /** Book settings of older versions the desktop corrects. */
  bookMetadata: 186,
  /** Empty values the desktop fills in after it added a column. */
  emptyValueBackfills: 180,
  /** Other corrections of rows an older version wrote. */
  otherCorrections: 44,
  /** The same statement as a Field Update repair, which the web applies and can undo. */
  repairedHere: 2,
  /** A repair the web has only in the administrator's Data Repair console. */
  repairedByAdministrator: 1,
} as const;

/** Statements that touch business data or add starting rows: `oldFieldScan.ts` checks each against the web's data. */
export const OLD_FIELD_DATA_STATEMENTS =
  OLD_FIELD_CLASSIFICATION.masterSeeds +
  OLD_FIELD_CLASSIFICATION.bookMetadata +
  OLD_FIELD_CLASSIFICATION.emptyValueBackfills +
  OLD_FIELD_CLASSIFICATION.otherCorrections +
  OLD_FIELD_CLASSIFICATION.repairedHere +
  OLD_FIELD_CLASSIFICATION.repairedByAdministrator;
