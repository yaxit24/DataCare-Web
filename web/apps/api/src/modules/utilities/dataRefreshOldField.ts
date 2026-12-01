/**
 * Old Field (`btnFildUpdate2_Click`, `MS_UPDATE.cs:9412-32332`) classified statement by statement (D-REF-3, G48).
 *
 * The desktop handler is its upgrade script for old databases: 1,768 statements, run without a preview, a transaction
 * or a row count, that end the program (`MS_UPDATE.cs:16362`). `orchestration/work/WP-D3/old-field-statements.jsonl`
 * lists every statement with its line and class, `classify-old-field.py` regenerates it, and
 * `docs/handbook/web/data-refresh.md` explains the classes. The totals below are pinned to that file by
 * `dataRefreshOldField.test.ts`, so they cannot drift from it.
 *
 * Result: no statement is a repair the web needs and lacks. Three are repairs the web already has (Field Update and
 * Account). The 224 back-fills and corrections of older rows (`b-null`, `b-fix`) are not built as scans: whether a
 * web row may carry an empty value where the desktop wrote a default is an owner question, recorded in the handbook.
 */
export const OLD_FIELD_CLASSIFICATION = {
  statements: 1768,
  schema: 866,
  catalogue: 480,
  bookMetadata: 186,
  emptyValueBackfills: 180,
  otherCorrections: 44,
  repairedElsewhere: 3,
  reads: 9,
  needed: 0,
} as const;

/** The operator's summary of the classification, in plain words. */
export function oldFieldSummary(): string[] {
  const c = OLD_FIELD_CLASSIFICATION;
  return [
    `The desktop's Old Field button upgrades an old database with ${c.statements.toLocaleString('en-US')} statements. None of them needs a repair on data entered on the web.`,
    `${c.schema} change table structure and ${c.catalogue} add menu, rights, print and setting rows. The web handles both itself.`,
    `${c.bookMetadata} correct book settings of older versions, ${c.emptyValueBackfills} fill empty values with a default and ${c.otherCorrections} correct rows an older version wrote.`,
    `${c.repairedElsewhere} are already repaired on this screen (Field Update and Account); ${c.reads} only read.`,
  ];
}
