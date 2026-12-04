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
    const start = html.indexOf('<div class="page">');
    const end = html.lastIndexOf('</body>');
    return start >= 0 && end > start ? html.slice(start, end) : '';
  };
  const extra = rest
    .map((html) => `<div style="break-before:page;page-break-before:always"></div>${pageOf(html)}`)
    .join('');
  const end = first.lastIndexOf('</body>');
  return end >= 0 ? first.slice(0, end) + extra + first.slice(end) : first + extra;
}
