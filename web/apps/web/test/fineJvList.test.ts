import { describe, expect, it } from 'vitest';
import { readFineJvList, type FineJvF1Row, type FineJvListPage } from '../lib/fineJvList';

/**
 * The desktop's F1 help lists every voucher of the book (TR_CONTRA.cs:3135-3156). The web API returns a page of
 * vouchers at a time (engineering standards section 3), so the screen reads pages until the server says there are no
 * more and shows them as one list.
 */
const line = (vchNo: string, crFine = '0.000', drFine = '0.000'): FineJvF1Row => ({
  coCode: '01',
  lcCode: '01',
  coYear: '2026-2027',
  coBook: 'FJV',
  vchNo,
  vchDate: '01/12/2026',
  partyName: 'A',
  vchDesc: '',
  user: 'ADMIN',
  crFine,
  drFine,
});

/** A fake API: the pages it returns in order, and the paths it was asked for. */
const api = (pages: FineJvListPage[]) => {
  const asked: string[] = [];
  return {
    asked,
    get: async (path: string) => {
      asked.push(path);
      const page = pages[asked.length - 1];
      if (!page) throw new Error(`no page ${asked.length}`);
      return page;
    },
  };
};

describe('readFineJvList', () => {
  it('reads one page when the server has no more', async () => {
    const fake = api([{ rows: [line('00001', '5.125')], hasMore: false, nextAfter: null }]);
    expect(await readFineJvList(fake.get, 'FJV')).toEqual([line('00001', '5.125')]);
    expect(fake.asked).toEqual(['/fine-jv/list?coBook=FJV']);
  });

  it('follows the cursor and joins the pages in order', async () => {
    const fake = api([
      { rows: [line('00001'), line('00002')], hasMore: true, nextAfter: '00002' },
      { rows: [line('00003')], hasMore: true, nextAfter: '00003' },
      { rows: [line('00004')], hasMore: false, nextAfter: null },
    ]);
    const rows = await readFineJvList(fake.get, 'FJV');
    expect(rows.map((r) => r.vchNo)).toEqual(['00001', '00002', '00003', '00004']);
    expect(fake.asked).toEqual([
      '/fine-jv/list?coBook=FJV',
      '/fine-jv/list?coBook=FJV&after=00002',
      '/fine-jv/list?coBook=FJV&after=00003',
    ]);
  });

  it('encodes the book code', async () => {
    const fake = api([{ rows: [], hasMore: false, nextAfter: null }]);
    await readFineJvList(fake.get, 'A&B');
    expect(fake.asked).toEqual(['/fine-jv/list?coBook=A%26B']);
  });

  it('keeps the fines as the text the server sent, three places and nothing rounded', async () => {
    const fake = api([
      { rows: [line('00001', '99999999999.999', '0.003')], hasMore: false, nextAfter: null },
    ]);
    const [row] = await readFineJvList(fake.get, 'FJV');
    expect([row!.crFine, row!.drFine]).toEqual(['99999999999.999', '0.003']);
  });

  it('stops when the cursor does not move, instead of asking forever', async () => {
    const stuck: FineJvListPage = { rows: [line('00001')], hasMore: true, nextAfter: '00001' };
    const fake = api([stuck, stuck, stuck, stuck]);
    const rows = await readFineJvList(fake.get, 'FJV');
    expect(rows).toHaveLength(2);
    expect(fake.asked).toHaveLength(2);
  });

  it('stops after a bounded number of pages', async () => {
    let n = 0;
    const asked: string[] = [];
    const get = async (path: string) => {
      asked.push(path);
      n += 1;
      return {
        rows: [line(String(n).padStart(5, '0'))],
        hasMore: true,
        nextAfter: String(n).padStart(5, '0'),
      };
    };
    const rows = await readFineJvList(get, 'FJV', { maxPages: 5 });
    expect(asked).toHaveLength(5);
    expect(rows).toHaveLength(5);
  });
});
