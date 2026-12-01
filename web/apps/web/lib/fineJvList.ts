/**
 * The Fine Jv F1 help (TR_CONTRA.BtnF1_Click, TR_CONTRA.cs:3135-3156) lists every voucher of the book. The API returns
 * them a page of vouchers at a time (`GET /fine-jv/list`), so one request stays bounded; this reads the pages until the
 * server says there are no more, so the help shows the whole book as the desktop's window does.
 */

/** One line of the help, as the API sends it: the voucher's identity and the fines as exact decimal text. */
export interface FineJvF1Row {
  coCode: string;
  lcCode: string;
  coYear: string;
  coBook: string;
  vchNo: string;
  vchDate: string;
  partyName: string;
  vchDesc: string;
  user: string;
  crFine: string;
  drFine: string;
}

export interface FineJvListPage {
  rows: FineJvF1Row[];
  hasMore: boolean;
  nextAfter: string | null;
}

/** A page is at most 500 vouchers, so this bounds the help at 50,000: far past any one book of one year. */
const DEFAULT_MAX_PAGES = 100;

export async function readFineJvList(
  get: (path: string) => Promise<FineJvListPage>,
  coBook: string,
  options: { maxPages?: number } = {},
): Promise<FineJvF1Row[]> {
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
  const rows: FineJvF1Row[] = [];
  let after: string | null = null;
  for (let pages = 0; pages < maxPages; pages++) {
    const query: string = `coBook=${encodeURIComponent(coBook)}${after ? `&after=${encodeURIComponent(after)}` : ''}`;
    const page: FineJvListPage = await get(`/fine-jv/list?${query}`);
    rows.push(...page.rows);
    // A cursor that does not move would ask for the same page for ever.
    if (!page.hasMore || !page.nextAfter || page.nextAfter === after) break;
    after = page.nextAfter;
  }
  return rows;
}
