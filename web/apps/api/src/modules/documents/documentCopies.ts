/**
 * MS_PRINT prints one copy per ticked box (Original, Duplicate, Triplicate; MS_PRINT.cs:414-546), each with its own
 * `InVoiceType` caption. A browser window can be opened only once per click, so the web prints the ticked copies as
 * one document: the pages of each copy's `docShell` document one after another, each copy on a new sheet.
 */
export function joinDocumentCopies(documents: string[]): string {
  const [first, ...rest] = documents;
  if (!first) return '';
  if (!rest.length) return first;
  const pageOf = (html: string) => {
    const page = html.indexOf('<div class="page">');
    // A Crystal order layout is a run of <article class="order-page"> sheets (orderReportLayout.ts).
    const start = page >= 0 ? page : html.indexOf('<article class="order-page"');
    const end = html.lastIndexOf('</body>');
    return start >= 0 && end > start ? html.slice(start, end) : '';
  };
  const extra = rest
    .map((html) => `<div style="break-before:page;page-break-before:always"></div>${pageOf(html)}`)
    .join('');
  const end = first.lastIndexOf('</body>');
  return end >= 0 ? first.slice(0, end) + extra + first.slice(end) : first + extra;
}

/**
 * The `InVoiceType` captions a print request asks for: `copies` ("OD") is one letter per ticked MS_PRINT box, `copy` a
 * single one, and neither is the report's own caption (`undefined`). `label` answers a letter it does not know with a
 * 400 and `null`; the whole request is then answered and this is `null` too.
 */
export function requestedCopies(
  query: unknown,
  label: (raw: unknown) => string | null | undefined,
): Array<string | undefined> | null {
  const q = (query ?? {}) as Record<string, unknown>;
  const letters = String(q.copies ?? '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .split('')
    .filter((letter, at, all) => all.indexOf(letter) === at);
  const labels: Array<string | undefined> = [];
  for (const letter of letters.length ? letters : [q.copy]) {
    const text = label(letter);
    if (text === null) return null;
    labels.push(text);
  }
  return labels;
}
