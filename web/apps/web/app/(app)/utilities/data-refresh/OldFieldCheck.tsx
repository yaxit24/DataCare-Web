'use client';

/**
 * Data Refresh > Old Field: the statements of the desktop's Old Field upgrade that change business records, checked
 * against the company's data (docs/handbook/web/data-refresh.md). It only reports: how many statements were checked,
 * what each outcome means, and the records that would change, largest first.
 */
export interface OldFieldDetail {
  statements: number;
  counts: Record<string, number>;
  /** By table and kind of statement, most rows first. */
  findings: Array<{ title: string; rows: number; cls: string; statements: number }>;
}

/** What each outcome of a statement means, in the operator's words. */
const OUTCOMES: Array<[status: string, words: string]> = [
  ['changes', 'would change records of your data'],
  ['clean', 'change nothing in your data'],
  ['absent', 'name a table or column the web does not have'],
  ['invalid', 'cannot be run by the desktop either'],
  ['other-company', 'add a starting record to another company only'],
  ['unread', 'could not be checked'],
];

export function OldFieldCheck({ detail }: { detail: OldFieldDetail }) {
  return (
    <section className="panel" aria-labelledby="old-field-check-heading">
      <h3 id="old-field-check-heading">Old Field checked against your data</h3>
      <p className="muted">
        {detail.statements} statements of the desktop&apos;s upgrade change or add business records.
        Each was checked against this company&apos;s data. Nothing was changed.
      </p>
      <table className="grid" aria-label="Old Field statements by outcome">
        <thead>
          <tr>
            <th>Outcome</th>
            <th className="num">Statements</th>
          </tr>
        </thead>
        <tbody>
          {OUTCOMES.filter(
            ([status]) => (detail.counts[status] ?? 0) > 0 || status === 'changes',
          ).map(([status, words]) => (
            <tr key={status} data-outcome={status}>
              <td>{words}</td>
              <td className="num">{detail.counts[status] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {detail.findings.length > 0 && (
        <>
          <h3 id="old-field-findings">Records that would change</h3>
          <ul aria-labelledby="old-field-findings" data-testid="old-field-findings">
            {detail.findings.slice(0, 100).map((finding, index) => (
              <li key={`${index}-${finding.title}`}>{finding.title}</li>
            ))}
          </ul>
          {detail.findings.length > 100 && (
            <p className="muted">and {detail.findings.length - 100} more.</p>
          )}
        </>
      )}
    </section>
  );
}
