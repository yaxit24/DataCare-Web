'use client';
import { get } from '../lib/api';
import { LOOKUP_HELP_QUERY, lookupHelp, type LookupHelp } from '../lib/lookupHelp';
import { HelpDialog } from './HelpDialog';

export interface CodeHelpRow {
  code: string;
  name: string;
  [k: string]: unknown;
}

/**
 * Reads the MS_HELP of a report's code box: every row of the desktop query, no page of it (`help=Y`), with the columns of
 * lib/lookupHelp.ts. `spec` names other columns than the entity's own; `order` is the box's ORDER BY when it differs.
 */
export const codeHelp =
  (entity: string, { spec = entity, order = [] }: { spec?: string; order?: string[] } = {}) =>
  async (): Promise<LookupHelp<CodeHelpRow>> => {
    const rows = (await get<CodeHelpRow[]>(`/lookup/${entity}?${LOOKUP_HELP_QUERY}`)) ?? [];
    const text = (row: CodeHelpRow, key: string) => String(row[key] ?? '');
    const sorted = order.length
      ? [...rows].sort((a, b) =>
          order.reduce((by, key) => by || text(a, key).localeCompare(text(b, key)), 0),
        )
      : rows;
    return lookupHelp(spec, undefined, sorted);
  };

/** The open help of a report's code box: the shared MS_HELP dialog, with its search box, over all the rows. */
export function CodeHelp({
  label,
  help,
  onPick,
  onClose,
  testId,
}: {
  label: string;
  help: LookupHelp<CodeHelpRow>;
  onPick: (row: CodeHelpRow) => void;
  onClose: () => void;
  testId?: string;
}) {
  return (
    <HelpDialog
      label={`${label} help`}
      columns={help.columns}
      rows={help.rows}
      onPick={onPick}
      onClose={onClose}
      rowKey={(row) => String(row.code)}
      testId={testId}
    />
  );
}
