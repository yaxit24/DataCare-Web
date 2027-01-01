import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  WHOLESALE_WORKFLOWS,
  blankLine,
  blankVoucher,
  carryWestPct,
  blankDetail,
  computeDetail,
  detailFromSaved,
  editLine,
  fineRateCaption,
  formatKasar,
  isActiveLine,
  linePayload,
  previewVoucher,
  seededWestPct,
  adjustAllWestage,
  todayLocal,
  voucherFromSaved,
  voucherPayload,
  wholesaleSettings,
  withoutHiddenCells,
  withEditedDetails,
  itemAmountKey,
  type VoucherLine,
  type VoucherState,
} from '../lib/wholesaleVoucher';
import { lineFromTag, lineWithItem, pickedTagLine } from '../lib/wholesalePicks';
import { approvalImportLines, lineFromApproval } from '../lib/wholesaleLinks';

/**
 * The shared TR_WH_SALE form (Wholesale Sale and Rate Cut). Expected figures are the desktop's, evaluated by hand
 * from TR_WH_SALE.cs and matched to the rows the API test replays (apps/api/test/wholesaleRateCutStock.db.test.ts:
 * the MKG00001 tag case, V2 034/5 and V3 034/6) — so the screen preview and the posted voucher are pinned to the
 * same numbers from two sides.
 */
const desktop = wholesaleSettings(null);

/** Rows as `/lookup/available-tags` returns them for the API test's fixtures. */
const tagRow = (overrides: Record<string, unknown>) => ({
  ambiguous: false,
  ITM_PCS: 1,
  ITM_OTH_WT: 0,
  ITM_GHT_PRC: 0,
  TBL_CODE: '001',
  DESIGN_NO: null,
  ITM_SIZE: '',
  LBR_TYPE: '',
  LBR_RATE: 0,
  LBR_AMT: 0,
  OTH_AMT: 0,
  ITM_RATE: 0,
  ITM_MRP: 0,
  KR_COST: 0,
  HM_ID: '',
  HM_ID_WT: 0,
  RATE_TYPE: 'G',
  IT_TYPE: 'G',
  source: 'BAR_DETL',
  ...overrides,
});
const MKG00001 = tagRow({
  code: 'MKG00001',
  name: 'LR916 · L RING 916',
  TAG_NO: 'MKG00001',
  VCH_SRNO: 100312000077,
  IT_CODE: 'LR916',
  IT_NAME: 'L RING 916',
  ITM_GWT: 10,
  ITM_NWT: 10,
  ITM_TOUCH: 92,
  ITM_WEST_PRC: 0,
  ITM_FINE: 9.5,
  KR_NAME: 'KJ',
  PR_CODE: 'LR',
  LBR_TYPE: 'N',
  LBR_RATE: 150,
  OTH_AMT: 300,
  ITM_MRP: 25000,
  KR_COST: 18000,
});
const CHG00002 = tagRow({
  code: 'CHG00002',
  VCH_SRNO: 100312000004,
  IT_CODE: 'CH916',
  IT_NAME: 'CHAIN 916',
  ITM_GWT: 12,
  ITM_NWT: 12,
  ITM_TOUCH: 92,
  ITM_WEST_PRC: 4,
  ITM_FINE: 11.52,
  ITM_SIZE: '3',
  KR_NAME: 'SJ',
  PR_CODE: 'CH',
  HM_ID: 'UY76UY',
  HM_ID_WT: 12,
});
const CHG00003 = tagRow({
  code: 'CHG00003',
  VCH_SRNO: 100312000005,
  IT_CODE: 'CH916',
  IT_NAME: 'CHAIN 916',
  ITM_GWT: 14,
  ITM_NWT: 14,
  ITM_TOUCH: 92,
  ITM_WEST_PRC: 4,
  ITM_FINE: 13.44,
  ITM_SIZE: '3',
  KR_NAME: 'KJ',
  PR_CODE: 'CH',
});

/** Type cells into a line the way the grid does, cascades included. */
const typed = (cells: Partial<Record<keyof VoucherLine, string>>, line = blankLine()) =>
  Object.entries(cells).reduce(
    (current, [field, value]) => editLine(current, field as never, value as string),
    line,
  );
const withLines = (issued: VoucherLine[], received: VoucherLine[] = []): VoucherState => ({
  ...blankVoucher('2023-06-01'),
  issued: [...issued, blankLine()],
  received: [...received, blankLine()],
});

describe('workflows: one TR_WH_SALE form, two book scopes', () => {
  it('posts each page to its own resource and offers only its own MAIN_BOOK', () => {
    expect(WHOLESALE_WORKFLOWS['wholesale-sale']).toMatchObject({
      endpoint: '/wholesale-sales',
      mainBook: 'WH SALES',
    });
    expect(WHOLESALE_WORKFLOWS['rate-cut']).toMatchObject({
      endpoint: '/rate-cut',
      mainBook: 'RATE CUT',
    });
  });

  it('mounts the shared form on both pages', () => {
    const page = (name: string) =>
      readFileSync(join(__dirname, '..', 'app', '(app)', 'txn', name, 'page.tsx'), 'utf8');
    expect(page('wholesale-sale')).toContain('<WholesaleVoucherForm workflow="wholesale-sale" />');
    expect(page('rate-cut')).toContain('<WholesaleVoucherForm workflow="rate-cut" />');
    const form = readFileSync(
      join(__dirname, '..', 'components', 'WholesaleVoucherForm.tsx'),
      'utf8',
    );
    // The book picker is scoped by MAIN_BOOK, with no hard-coded book code.
    expect(form).toContain('mainBooks={[cfg.mainBook]}');
    expect(form).not.toContain('preferred=');
    // Tags come from the availability-filtered picker, not the every-row `tags` master.
    expect(form).toContain('entity="available-tags"');
  });

  it('reads the company settings with the desktop blank defaults', () => {
    expect(desktop).toEqual({
      line: { labourIncludesGhat: true, companyLabourType: 'G' },
      ratePar: 'G',
    });
    const configured = wholesaleSettings({
      'CO_SET.LBR_TYPE': 'n',
      'CO_SET_NEW.LBR_WITH_GHT': 'N',
      'CO_SET.RATE_PAR': 'T',
    });
    expect(configured).toEqual({
      line: { labourIncludesGhat: false, companyLabourType: 'N' },
      ratePar: 'T',
    });
    expect([fineRateCaption('G'), fineRateCaption('T'), fineRateCaption('K')]).toEqual([
      '1gm Rate',
      '10gm Rate',
      'Kg Rate',
    ]);
  });

  it('dates a new voucher by the local calendar day', () => {
    expect(todayLocal(new Date(2026, 8, 29, 0, 30))).toBe('2026-09-29');
  });
});

describe('grid cells follow the desktop cascades', () => {
  it('derives net from gross − other, and ghat % and ghat weight replace each other', () => {
    const line = typed({ grossWt: '10.5', othWt: '0.5' });
    expect(line.netWt).toBe('10');
    expect(typed({ ghtWt: '0.8' }, typed({ ghtPct: '5' }, line))).toMatchObject({
      ghtPct: '',
      ghtWt: '0.8',
    });
    expect(typed({ ghtPct: '5' }, typed({ ghtWt: '0.8' }, line))).toMatchObject({
      ghtPct: '5',
      ghtWt: '',
    });
  });

  it('starts a picked line afresh when its tag number is retyped', () => {
    const picked = lineFromTag(MKG00001);
    const retyped = editLine(picked, 'tagNo', 'MKG0000');
    expect(retyped).toEqual({ ...blankLine(), tagNo: 'MKG0000' });
  });

  it('another item brings its own product to the issue row, or none (TR_WH_SALE.cs:11096; B434)', () => {
    const grid = { side: 'issue' as const, last: false, shown: () => true };
    const saved = { ...blankLine(), itCode: 'GLD22', pickedItCode: 'GLD22', prCode: 'GO' };
    const pick = (PR_CODE: string | null) =>
      lineWithItem(saved, { code: 'SLV80', name: 'SILVER 800', PR_CODE }, grid).prCode;
    expect([pick('SB'), pick(null)]).toEqual(['SB', '']);
  });
  it('an item pick brings its name and rate type', () => {
    const line = lineWithItem(blankLine(), { code: 'LR916', name: 'L RING 916', RATE_TYPE: '1' });
    expect(line).toMatchObject({ itCode: 'LR916', itemName: 'L RING 916', rateType: '1' });
  });
});

describe('WP-T4G: the new-voucher defaults and the header West % (B219, U237)', () => {
  it('opens a new voucher with Conv % 99.50 and no header West % (TR_WH_SALE.cs:12013-12020)', () => {
    const voucher = blankVoucher('2023-06-01');
    expect(voucher.header.convPct).toBe('99.50');
    expect(voucher.header.westPct).toBe('');
    // The Conv % default posts as the desktop's Val("99.50") (TR_WH_SALE.cs:12973).
    expect(voucherPayload(voucher, { coBook: 'WHS' }).convPct).toBe(99.5);
  });

  it('seeds a new issue row with the header West %, formatted 0.00 (TR_WH_SALE.cs:8372-8374)', () => {
    expect(seededWestPct('1.5')).toBe('1.50');
    expect(seededWestPct('0')).toBe('');
    expect(seededWestPct('')).toBe('');
    expect(seededWestPct('abc')).toBe('');
  });

  it("a picked tag's West % is overwritten by the header's and its stored fine drops (TR_WH_SALE.cs:10686-10692)", () => {
    // CHG00002 carries its own West % 4 and a stored fine of 11.52.
    const plain = lineFromTag(CHG00002);
    expect(plain.westPct).toBe('4');
    expect(linePayload(plain, 'issue').fine).toBe(11.52);
    const overridden = lineFromTag(CHG00002, blankLine(), '1.5');
    expect(overridden.westPct).toBe('1.50');
    // Net 12 × (touch 92 + West 1.5) / 100 = 11.22 (:10692), not the stored 11.52.
    expect(linePayload(overridden, 'issue').fine).toBeUndefined();
    expect(previewVoucher(withLines([overridden]), desktop).issued.lines[0]?.fine).toBe(11.22);
    // A blank header West % leaves the tag's own value alone.
    expect(lineFromTag(CHG00002, blankLine(), '').westPct).toBe('4');
  });

  it('F1 on an opened voucher adds the header West % to every row with a touch (TR_WH_SALE.cs:17275-17334)', () => {
    // CHG00002: net 12, touch 92, own West % 4, stored fine 11.52. Box 1.5 -> West % 5.50, fine 12 x 97.5 / 100
    // = 11.70 (:17306-17311); a row with no touch is left alone (:17286).
    const tag = lineFromTag(CHG00002);
    const noTouch = { ...blankLine(), itCode: 'X', netWt: '5', westPct: '2' };
    const up = adjustAllWestage([tag, noTouch], '1.5');
    expect(up.refused).toBe(0);
    expect(up.lines[0]?.westPct).toBe('5.50');
    expect(linePayload(up.lines[0]!, 'issue').fine).toBeUndefined();
    expect(previewVoucher(withLines([up.lines[0]!]), desktop).issued.lines[0]?.fine).toBe(11.7);
    expect(up.lines[1]).toBe(noTouch);
    // A negative box is taken off where the row's West % is larger: 4 - 1.5 = 2.50, fine 12 x 94.5 / 100 = 11.34.
    const down = adjustAllWestage([tag], '-1.5');
    expect([down.refused, down.lines[0]?.westPct]).toEqual([0, '2.50']);
    expect(previewVoucher(withLines([down.lines[0]!]), desktop).issued.lines[0]?.fine).toBe(11.34);
    // ... and refused where it is not (West % 4 is not larger than 4): "You Cant Adjust Negative West %" (:17299).
    const refused = adjustAllWestage([tag], '-4');
    expect(refused.refused).toBe(1);
    expect(refused.lines[0]).toBe(tag);
    // A zero or blank box changes nothing (:17285).
    expect(adjustAllWestage([tag], '').lines[0]).toBe(tag);
    expect(adjustAllWestage([tag], '0').refused).toBe(0);
  });

  it('a row holding only the seeded West % is not a line: it never reaches the payload (isActiveLine)', () => {
    // Enter on the header West % writes "0.00" or "1.50" into the grid's last row (:17341-17349); a
    // settlement-only voucher must not send that row (TR_WH_SALE saves only rows with an item or a weight).
    const seeded = { ...blankLine(), westPct: seededWestPct('1.5') };
    expect(seeded.westPct).toBe('1.50');
    expect(isActiveLine(seeded)).toBe(false);
    const voucher = {
      ...withLines([seeded]),
      header: { ...blankVoucher().header, acCode: 'WHCUST' },
    };
    const payload = voucherPayload(voucher, { coBook: 'WHS' });
    expect(payload.lines).toEqual([]);
    expect(payload.receivedLines).toEqual([]);
  });

  it('WHS-018: the header West % stays on a new or opened voucher and its spare row takes it (TR_WH_SALE.cs:8372-8374, :11964-12155)', () => {
    const saved = voucherFromSaved({
      voucherNo: '00001',
      vchDate: '2023-06-01',
      lines: [{ tagNo: 'MKG00001', grossWt: 10, westPct: 2, explicit: true }],
    });
    const open = carryWestPct(saved, '1.5');
    expect(open.header.westPct).toBe('1.5');
    expect(open.issued.map((line) => line.westPct)).toEqual(['2.00', '1.50']);
    // The spare row alone is not a line of the bill.
    expect(voucherPayload(carryWestPct(blankVoucher(), '1.5'), { coBook: 'WHS' }).lines).toEqual(
      [],
    );
    expect(carryWestPct(saved, '').issued).toEqual(saved.issued);
  });

  it('the saved voucher itself has no header West % (no nWestPrc write in TR_WH_SALE)', () => {
    const reopened = voucherFromSaved({
      voucherNo: '00001',
      vchDate: '2023-06-01',
      itType: 'G',
      convPct: 99.5,
      empCode: '001',
      lines: [{ tagNo: 'MKG00001', grossWt: 10, westPct: 1.5, fine: 9.5, explicit: true }],
    });
    expect(reopened.header.westPct).toBe('');
    expect(reopened.header.convPct).toBe('99.5');
    expect(reopened.header.empCode).toBe('001');
  });
});

describe('payload: what the screen sends is what it shows', () => {
  it('a loose row omits blank cells and leaves the labour basis to the company', () => {
    const line = typed({ itCode: 'LR916', netWt: '10', touch: '91.6', rate: '6000' });
    expect(linePayload(line, 'issue')).toEqual({
      itCode: 'LR916',
      netWt: 10,
      touch: 91.6,
      rate: 6000,
    });
    expect(isActiveLine(blankLine())).toBe(false);
  });

  it('a picked tag sends its instance, its stored fine and every figure, blanks as 0', () => {
    const payload = linePayload(lineFromTag(MKG00001), 'issue');
    expect(payload).toMatchObject({
      tagNo: 'MKG00001',
      vchSrno: 100312000077,
      itCode: 'LR916',
      grossWt: 10,
      netWt: 10,
      touch: 92,
      westPct: 0,
      ghtPct: 0,
      fine: 9.5,
      lbrType: 'N',
      lbrRate: 150,
      lbrAmt: 0,
      othAmt: 300,
      mrp: 25000,
      tagCost: 18000,
      rateType: 'G',
      karigarName: 'KJ',
      prCode: 'LR',
    });
  });

  it('a tag with a blank labour basis keeps it blank (Next23 034/4 saves "")', () => {
    expect(linePayload(lineFromTag(CHG00002), 'issue').lbrType).toBe('');
    expect(lineFromTag(tagRow({ code: 'X1', LBR_TYPE: 'Z' })).lbrTypeFromCompany).toBe(true);
  });

  it('B345: a tag line keeps the weights of its tag when its own are typed over (TR_WH_SALE.cs:10632-10634)', () => {
    const picked = lineFromTag(tagRow({ code: 'X1', ITM_GWT: 8.25, ITM_NWT: 8.1 }));
    const sent = linePayload(editLine(picked, 'grossWt', '9'), 'issue');
    expect([sent.grossWt, sent.tagGrossWt, sent.tagNetWt].map(Number)).toEqual([9, 8.25, 8.1]);
  });

  it('B365: a saved loose line that is weighed again sends no old tag weights or KrFine (034/00010: 4 → 5 saves 5)', () => {
    const saved = {
      itCode: 'LR916',
      grossWt: 4,
      netWt: 4,
      krNetWt: 4,
      krFine: 4,
      tagGrossWt: 4,
      tagNetWt: 4,
    };
    for (const tagNo of ['N', '']) {
      const line = voucherFromSaved({ lines: [{ ...saved, tagNo }] } as never).issued[0]!;
      const sent = linePayload(editLine(line, 'grossWt', '5'), 'issue');
      expect([sent.grossWt, sent.netWt]).toEqual([5, 5]);
      expect([sent.krFine, sent.tagGrossWt, sent.tagNetWt]).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
      const untouched = linePayload(line, 'issue');
      expect([untouched.krFine, untouched.tagGrossWt, untouched.tagNetWt]).toEqual([4, 4, 4]);
    }
    const tagged = voucherFromSaved({ lines: [{ ...saved, tagNo: 'T1' }] } as never).issued[0]!;
    const sent = linePayload(editLine(tagged, 'grossWt', '5'), 'issue');
    expect([sent.krFine, sent.tagGrossWt, sent.tagNetWt]).toEqual([4, 4, 4]);
  });

  it('drops the stored fine once weight or purity is edited, so the formula decides', () => {
    const edited = editLine(lineFromTag(CHG00002), 'grossWt', '12.5');
    const payload = linePayload(edited, 'issue');
    expect(payload.fine).toBeUndefined();
    expect(payload.netWt).toBe(12.5);
    // (12.5 + 0) × (92 + 4) / 100 = 12.000 (TR_WH_SALE.cs:9436-9660).
    expect(previewVoucher(withLines([edited]), desktop).issued.lines[0]?.fine).toBe(12);
  });

  it('labels the band as the desktop does: Received is SL_* (pay), Payment is PR_* (receivedPay)', () => {
    const state: VoucherState = {
      ...withLines([typed({ itCode: 'LR916', netWt: '10', touch: '91.6', rate: '6000' })]),
      receivedTender: { cheque: '1000', card: '', advance: '', cash: '3517', kasar: '0.25' },
      paymentTender: { cheque: '', card: '', advance: '', cash: '100', kasar: '' },
      bankAc: '00012',
      chqNo: '445566',
      cardAc: '',
    };
    const body = voucherPayload(state, { coBook: '034', coYear: '2023-2024', lcCode: '00' });
    expect(body.pay).toEqual({
      cash: 3517,
      chq: 1000,
      card: undefined,
      advance: 0,
      kasar: 0.25,
      bankAc: '00012',
      chqNo: '445566',
      cardAc: undefined,
    });
    expect(body.receivedPay).toEqual({
      cash: 100,
      chq: undefined,
      card: undefined,
      advance: 0,
      kasar: undefined,
    });
    // Only rows that carry something are sent; the grid's spare rows are not.
    expect(body.lines).toHaveLength(1);
    expect(body.receivedLines).toHaveLength(0);
  });

  it('B349: an emptied Bill No, Employee, Cr Days, fine kasar or advance is sent, so the stored one goes', () => {
    const body = voucherPayload(withLines([typed({ itCode: 'LR916', netWt: '10' })]), {
      coBook: '034',
    });
    expect([body.billNo, body.empCode, body.crDays, body.ksrFineDr, body.ksrFineCr]).toEqual([
      ...['', '', 0, 0, 0],
    ]);
  });
});

describe('preview: the API test’s desktop figures, reproduced on screen', () => {
  it('MKG00001 + a priced loose line: 9.500 to the party, Received net 56760', () => {
    const state = withLines([
      lineFromTag(MKG00001),
      typed({ itCode: 'LR916', netWt: '10', touch: '91.6', rate: '6000' }),
    ]);
    const { issued, band } = previewVoucher(state, desktop);
    // Stored fine 9.500 kept; net-wise labour with ghat Math.Round((10 + 0) × 150) = 1500; net 1500 + 300 + 0.
    expect(issued.lines[0]).toMatchObject({ fine: 9.5, labourAmount: 1500, netAmount: 1800 });
    // 10 × 91.6 % = 9.160 at 6000: Math.Round(54960) = 54960, sold for money.
    expect(issued.lines[1]).toMatchObject({ fine: 9.16, itemAmount: 54960, netAmount: 54960 });
    // SL_FINE counts only the unpriced line (:8344-8346); both leave stock.
    expect(issued.totals).toMatchObject({ fine: 9.5, handledFine: 18.66, netAmount: 56760 });
    expect(band).toMatchObject({ receivedNet: 56760, receivedOs: 56760, totFineDr: 9.5 });
  });

  it('V2 034/5: 24.000 received and 0.541 cut at 6500 derive Ac Amt Dr 3517, settled in cash', () => {
    const state: VoucherState = {
      ...withLines([], [typed({ itCode: '999', grossWt: '24', touch: '100' })]),
      receivedTender: { cheque: '', card: '', advance: '', cash: '3517', kasar: '' },
    };
    state.header = { ...state.header, fineRate: '6500', settleCrFine: '0.541' };
    const { settlement, band, received } = previewVoucher(state, desktop);
    // Math.Round(0.541 × (6500 / 1)) = Math.Round(3516.5000000000005) = 3517 (TR_WH_SALE.cs:15420-15440).
    expect(settlement).toMatchObject({ fineRate: 6500, drAmt: 3517, crFine: 0.541 });
    expect(received.totals.fine).toBe(24);
    expect(band).toMatchObject({
      receivedNet: 3517,
      receivedOs: 0,
      totFineDr: 0,
      totFineCr: 24.541,
      osFine: -24.541,
    });
  });

  it('V3 034/6: two tags and 20.000 received, 4.960 cut at 6500: Tot fine Dr = Cr = 24.960', () => {
    const state = withLines(
      [lineFromTag(CHG00002), lineFromTag(CHG00003)],
      [typed({ itCode: '999', grossWt: '20', touch: '100' })],
    );
    state.header = { ...state.header, fineRate: '6500', settleCrFine: '4.96' };
    const { issued, settlement, band } = previewVoucher(state, desktop);
    expect(issued.lines.slice(0, 2).map((line) => line?.fine)).toEqual([11.52, 13.44]);
    expect(settlement.drAmt).toBe(32240);
    expect(band).toMatchObject({
      receivedNet: 32240,
      totFineDr: 24.96,
      totFineCr: 24.96,
      osFine: 0,
      diffAmount: 32240,
      diffSide: 'Rec',
    });
  });

  it('a new row takes the company labour basis, as the server applies it', () => {
    const line = typed({
      itCode: 'LR916',
      grossWt: '10.5',
      othWt: '0.5',
      touch: '91.6',
      lbrRate: '100',
    });
    expect(linePayload(line, 'issue').lbrType).toBeUndefined();
    const net = wholesaleSettings({ 'CO_SET.LBR_TYPE': 'N' });
    // Net-wise Math.Round(10 × 100) = 1000; the default gross-wise basis gives 10.5 × 100 = 1050.
    expect(previewVoucher(withLines([line]), net).issued.lines[0]?.labourAmount).toBe(1000);
    expect(previewVoucher(withLines([line]), desktop).issued.lines[0]?.labourAmount).toBe(1050);
  });
});

describe('reopen: a saved voucher comes back exactly as stored', () => {
  const saved = {
    voucherNo: '00001',
    vchDate: '2023-06-01',
    acCode: '000209',
    acName: 'SS',
    mobile: '9856525',
    itType: 'G',
    fineRate: 6500,
    convRate: 0,
    convPct: 0,
    settleDrAmt: 3517,
    settleCrAmt: 0,
    settleDrFine: 0,
    settleCrFine: 0.541,
    pay: { cash: 3517, chq: 0, card: 0, kasar: 0, billOs: 0, bankAc: '', chqNo: '', cardAc: '' },
    receivedPay: { cash: 0, chq: 0, card: 0, kasar: 0, billOs: 0 },
    lines: [
      {
        srNo: 1,
        vchSrno: 100312000004,
        tagNo: 'CHG00002',
        itCode: 'CH916',
        itemName: 'CHAIN 916',
        grossWt: 12,
        netWt: 12,
        ghtWt: 0,
        touch: 92,
        westPct: 4,
        fine: 11.52,
        lbrType: '',
        rateType: 'G',
        itemSize: '3',
        hallmarkId: 'UY76UY',
        hallmarkIdWt: 12,
        isuRef: { yrcd: '', dbcd: '', no: '', srno: 0 },
      },
    ],
    receivedLines: [
      {
        srNo: 1,
        vchSrno: 0,
        tagNo: 'N',
        itCode: '999',
        itemName: '999 GOLD',
        grossWt: 24,
        netWt: 24,
        ghtWt: 0.8,
        touch: 100,
        fine: 24.8,
        lbrType: 'G',
        rateType: 'G',
      },
    ],
  };

  it('fills header, band and rows, with a spare row under each grid', () => {
    const state = voucherFromSaved(saved);
    expect(state.header).toMatchObject({
      acCode: '000209',
      mobile: '9856525',
      fineRate: '6500',
      settleDrAmt: '3517',
      settleCrFine: '0.541',
    });
    expect(state.receivedTender.cash).toBe('3517');
    expect(state.issued).toHaveLength(2);
    expect(state.received).toHaveLength(2);
    expect(state.received[0]!.tagNo).toBe('');
  });

  it('normalizes saved voucher dates without shifting timestamp calendar days', () => {
    expect(voucherFromSaved({ ...saved, vchDate: '2026-10-01' }).header.vchDate).toBe('2026-10-01');
    expect(
      voucherFromSaved({ ...saved, vchDate: '2026-10-01T23:30:00+05:30' }).header.vchDate,
    ).toBe('2026-10-01');
    expect(() => voucherFromSaved({ ...saved, vchDate: 'not-a-date' })).toThrow(RangeError);
  });

  it('re-sends the stored figures unchanged: fine, typed ghat weight, tag instance and settlement', () => {
    const body = voucherPayload(voucherFromSaved(saved), { coBook: '034' });
    expect(body).toMatchObject({ fineRate: 6500, settleDrAmt: 3517, settleCrFine: 0.541 });
    const [issued] = body.lines as Record<string, unknown>[];
    expect(issued).toMatchObject({
      tagNo: 'CHG00002',
      vchSrno: 100312000004,
      fine: 11.52,
      lbrType: '',
    });
    const [received] = body.receivedLines as Record<string, unknown>[];
    expect(received).toMatchObject({ itCode: '999', ghtWt: 0.8, fine: 24.8, lbrType: 'G' });
    expect(received).not.toHaveProperty('tagNo');
    const { band } = previewVoucher(voucherFromSaved(saved), desktop);
    expect(band).toMatchObject({ receivedNet: 3517, receivedOs: 0, totFineDr: 11.52 });
  });
});

describe('WP-30: fine kasar and the item-detail rows', () => {
  it('formats the kasar boxes "0.000" like Enter does (TR_WH_SALE.cs:16035): -1, 12.3456 and text', () => {
    expect([
      formatKasar('0.5'),
      formatKasar('-1'),
      formatKasar('12.3456'),
      formatKasar('abc'),
      formatKasar(''),
    ]).toEqual(['0.500', '-1.000', '12.346', '0.000', '0.000']);
  });

  it('adds the kasar into Tot Fine Dr and Cr and so Os Fine: 9.160 + 0.500, 9.160 + 0.250, 0.250', () => {
    const state = blankVoucher('2026-07-15');
    state.header.settleCrFine = '9.16';
    state.header.settleDrFine = '9.16';
    state.header.ksrFineDr = '0.500';
    state.header.ksrFineCr = '0.250';
    const { band } = previewVoucher(state, desktop);
    expect([band.totFineDr, band.totFineCr, band.osFine]).toEqual([9.66, 9.41, 0.25]);
    const payload = voucherPayload(state, { coBook: 'WHS' });
    expect([payload.ksrFineDr, payload.ksrFineCr]).toEqual([0.5, 0.25]);
  });

  const typed = {
    ...blankDetail(),
    itCode: 'DST',
    pcs: '2',
    pcsWt: '1.5',
    conPct: '0.1',
    rate: '101',
    discPct: '5',
    lbrRate: '237.5',
  };

  it('a detail row computes as the desktop does and rolls into the loose line in the preview', () => {
    expect(computeDetail(typed)).toMatchObject({
      weight: 3,
      conWt: 0.3,
      itAmt: 303,
      discAmt: 15,
      lbrAmt: 475,
      netAmt: 763,
    });
    const state = blankVoucher('2026-07-15');
    state.issued = [
      { ...blankLine(), itCode: 'PLN', pcs: '2', grossWt: '5', touch: '91.6', details: [typed] },
      blankLine(),
    ];
    const { issued } = previewVoucher(state, desktop);
    // gross 5 - 0.3 = net 4.7; OthAmt 763.
    expect(issued.lines[0]).toMatchObject({ netWt: 4.7, otherAmount: 763 });
  });

  it("posts a loose line's written rows only and a reopened loose line always sends its rows", () => {
    const line = { ...blankLine(), itCode: 'PLN', grossWt: '5', details: [typed, blankDetail()] };
    const out = linePayload(line, 'issue') as any;
    expect(out.details).toHaveLength(1);
    expect(out.details[0]).toMatchObject({
      itCode: 'DST',
      pcs: 2,
      pcsWt: 1.5,
      conPct: 0.1,
      rate: 101,
    });
    expect(
      (linePayload({ ...blankLine(), itCode: 'PLN' }, 'issue') as any).details,
    ).toBeUndefined();
    expect(
      (linePayload({ ...blankLine(), itCode: 'PLN', explicit: true }, 'issue') as any).details,
    ).toEqual([]);
    // A tag's own rows are only shown; typed over, they are the line's (TR_WH_SALE.cs:7744-7959, :11264-11286).
    const tagged = { ...line, tagNo: 'T1' };
    expect((linePayload(tagged, 'issue') as any).details).toBeUndefined();
    expect((linePayload({ ...tagged, detailsTyped: true }, 'issue') as any).details).toHaveLength(
      1,
    );
    expect(
      (linePayload({ ...tagged, details: [], detailsTyped: true }, 'issue') as any).details,
    ).toEqual([]);
  });

  it('reopen puts the stored rows, the kasar and the version back on screen', () => {
    const state = voucherFromSaved({
      voucherNo: '00007',
      ksrFineDr: 0.5,
      ksrFineCr: 0.25,
      version: 'a'.repeat(64),
      lines: [
        {
          itCode: 'PLN',
          tagNo: 'N',
          details: [{ isrNo: 1, itCode: 'DST', pcs: 2, grossWt: 3, netAmt: 763, tagWt: 3 }],
        },
      ],
    });
    expect([state.header.ksrFineDr, state.header.ksrFineCr, state.version]).toEqual([
      '0.500',
      '0.250',
      'a'.repeat(64),
    ]);
    expect(state.issued[0]!.details[0]).toMatchObject({
      itCode: 'DST',
      pcs: '2',
      grossWt: '3',
      netAmt: '763',
    });
    expect(detailFromSaved({}).pcs).toBe('');
  });

  describe('B144: what the approval and quotation imports carry', () => {
    const DIAMOND = {
      isrNo: 1,
      itCode: 'DIA01',
      dmCode: 'RD',
      pcs: 4,
      pcsWt: 0,
      krLessPrc: 0,
      grossWt: 0.2,
      tagWt: 0.21,
      conPct: 0.2,
      conWt: 0.04,
      krConPct: 0.25,
      rateType: '',
      rate: 25000,
      itAmt: 4999,
      netAmt: 4999,
      itType: 'D',
    };
    const approvalLine = {
      TAG_NO: 'APRB0001',
      VCH_SRNO: 4002,
      IT_CODE: 'LR916',
      ITM_PCS: 1,
      ITM_GWT: 10,
      ITM_OTH_WT: 0,
      ITM_NWT: 10,
      ITM_GHT_WT: 0.25,
      ITM_TOUCH: 91.6,
      ITM_WEST_PRC: 0,
      ITM_FINE: 9.389,
      isuNo: '00008',
      isuYear: '2026-2027',
      isuBook: 'TUR',
      isuSrNo: 2,
      oldSrNo: 2,
      details: [DIAMOND],
    };

    it('B146: the import carries BagWt, Lbr%, KrTouch, KrWst% and KrFine; a blank cell is not sent; the reopen sends them back', () => {
      // TR_WH_SALE.cs:16757, :16836, :16868-16876; the save writes them (:13095, :13111, :13129-13131).
      const [shown] = approvalImportLines([
        {
          ...approvalLine,
          BAG_WT: 0.125,
          LBR_PRC: 12.35,
          KR_TOUCH: 92.35,
          KR_WEST_PRC: 1.24,
          KR_FINE: 9.457,
        },
      ]);
      expect(linePayload(shown!, 'issue')).toMatchObject({
        bagWt: 0.125,
        lbrPrc: 12.35,
        krTouch: 92.35,
        krWestPct: 1.24,
        krFine: 9.457,
      });
      // The API answers the five hidden or shown (the import walks no row); a row without a value (null) sends nothing,
      // so the server keeps its default. BagWt and Lbr% are cells of the grid: blank saves Val("") = 0 (:13095, :13111).
      const [hidden] = approvalImportLines([
        {
          ...approvalLine,
          BAG_WT: null,
          LBR_PRC: null,
          KR_TOUCH: 92.35,
          KR_WEST_PRC: 1.24,
          KR_FINE: 9.457,
        },
      ]);
      const sent = linePayload(hidden!, 'issue') as Record<string, unknown>;
      expect([sent.bagWt, sent.lbrPrc, sent.krTouch]).toEqual([0, 0, 92.35]);
      // DISPLAY_DATA (:12467, :12515-12520) puts them back; an unchanged save sends them again.
      const reopened = voucherFromSaved({
        lines: [
          {
            itCode: 'LR916',
            grossWt: 10,
            bagWt: 0,
            lbrPrc: 0,
            krTouch: 92.35,
            krWestPct: 1.24,
            krFine: 9.457,
          },
        ],
      } as any).issued[0]!;
      expect(linePayload(reopened, 'issue')).toMatchObject({
        bagWt: 0,
        lbrPrc: 0,
        krTouch: 92.35,
        krWestPct: 1.24,
        krFine: 9.457,
      });
    });

    it('the "Yes" import keeps the ghat weight, col 62 and the APR_IDTL rows, sent as copied on a tagged line', () => {
      // TR_WH_SALE.cs:16785-16789 (cols 19/73), :16702 (col 62), :16904 + :16943-17055 (DtIdtl from APR_IDTL).
      const [line, spare] = approvalImportLines([approvalLine]);
      expect([line!.ghtPct, line!.ghtWt, line!.oldSrNo, line!.detailsCopied]).toEqual([
        '',
        '0.25',
        '2',
        true,
      ]);
      expect(isActiveLine(spare!)).toBe(false);
      const payload = linePayload(line!, 'issue') as Record<string, any>;
      expect(payload).toMatchObject({
        tagNo: 'APRB0001',
        ghtWt: 0.25,
        fine: 9.389,
        oldSrNo: 2,
        detailsCopied: true,
      });
      expect(payload.ghtPct).toBeUndefined();
      // As stored: the amount is not recomputed from rate x weight (25000 x 0.2 = 5000) and ConWt travels.
      expect(payload.details).toEqual([
        expect.objectContaining({
          itCode: 'DIA01',
          pcs: 4,
          grossWt: 0.2,
          tagWt: 0.21,
          itAmt: 4999,
          conWt: 0.04,
        }),
      ]);
      // Copied rows roll nothing into the line: the preview keeps the approval's net 10 (a roll-up would make it
      // 10 - ConWt 0.04 = 9.96) and its fine (10 + 0.25) x 91.6 % = 9.389.
      const preview = previewVoucher({ ...blankVoucher(), issued: [line!] }, desktop);
      expect([preview.issued.lines[0]!.netWt, preview.issued.lines[0]!.fine]).toEqual([10, 9.389]);
    });

    it("F1 on the tag column (AprTag) takes the tag alone: no ghat, its own stones, the row's own col 62", () => {
      // :10042-10097 copy no col 19; :10113-10148 read the tag's BAR_IDTL.
      const line = lineFromApproval(approvalLine);
      expect([line.ghtWt, line.oldSrNo, line.detailsCopied, line.details]).toEqual([
        '',
        '',
        false,
        [],
      ]);
      expect((linePayload(line, 'issue') as Record<string, any>).details).toBeUndefined();
    });

    it("a reopened or quoted voucher sends every line's stored rows back as they are, with its col 62", () => {
      // DISPLAY_DATA (:12448) and the quotation import (:17709, :17832-17875): SL_IDTL under col 62, tagged too.
      const state = voucherFromSaved({
        voucherNo: '00003',
        lines: [
          {
            tagNo: 'QUOB0001',
            vchSrno: 5001,
            itCode: 'LR916',
            grossWt: 10,
            oldSrNo: 2,
            details: [DIAMOND],
          },
          { tagNo: 'N', itCode: 'LR916', grossWt: 4, oldSrNo: 3, details: [] },
        ],
      });
      const [tagged, loose] = state.issued;
      expect([tagged!.oldSrNo, tagged!.detailsCopied, tagged!.details.length]).toEqual([
        '2',
        true,
        1,
      ]);
      const sent = voucherPayload(state, { coBook: 'WHS' }).lines as Array<Record<string, any>>;
      expect(sent.map((l) => [l.oldSrNo, l.detailsCopied, l.details.length])).toEqual([
        [2, true, 1],
        [3, true, 0],
      ]);
      // Editing a row in the panel makes it a typed row (the form clears the flag), recomputed and rolled up.
      expect(loose!.detailsCopied).toBe(true);
      // Retyping the tag keeps the row's col 62 and drops the old tag's rows.
      const retyped = editLine(tagged!, 'tagNo', 'OTHER01');
      expect([retyped.oldSrNo, retyped.details, retyped.detailsCopied]).toEqual(['2', [], false]);
    });

    it('G357: stones edited on a reopened line are typed rows and tell the server the walk ran from OthWt on', () => {
      // GrWt Enter opens the stone grid (TR_WH_SALE.cs:11259-11285), which closes onto col 16 (:7398-7405).
      const state = voucherFromSaved({
        voucherNo: '00004',
        lines: [
          {
            tagNo: 'N',
            itCode: 'LR916',
            grossWt: 4,
            oldSrNo: 1,
            itemStyle: 'ST1',
            itemColor: 'RED',
            bagWt: 0.25,
            details: [DIAMOND],
          },
        ],
      });
      const edited = withEditedDetails(state.issued[0]!, [blankDetail()]);
      expect([edited.detailsCopied, edited.detailsTyped, edited.stonesEdited]).toEqual([
        false,
        true,
        true,
      ]);
      const sent = linePayload(edited, 'issue') as Record<string, unknown>;
      expect(sent).toMatchObject({
        stonesEdited: true,
        itemStyle: 'ST1',
        itemColor: 'RED',
        bagWt: 0.25,
      });
      expect(sent.detailsCopied).toBeUndefined();
      // Edited again it stays so; a new row's stones are walked from the tag as before.
      expect(withEditedDetails(edited, []).stonesEdited).toBe(true);
      const fresh = withEditedDetails({ ...blankLine(), itCode: 'LR916' }, [blankDetail()]);
      expect(fresh.stonesEdited).toBeUndefined();
      expect((linePayload(fresh, 'issue') as Record<string, unknown>).stonesEdited).toBeUndefined();
    });
  });
});

describe('hidden Lite cells after the Enter walk (B148, TR_WH_SALE.cs:8423-8449 of the NextDm build)', () => {
  const lite = { ...desktop, line: { ...desktop.line, mrpPricing: true } };
  // The template company's hidden WH_ISU cells the line carries (fixtures/desktop-template/COL_MAST.json).
  const hidden = new Set([
    'GHT%',
    'GHTWT',
    'LTOUCH',
    'HMFINE',
    'SLVRFINE',
    'LTYPE',
    'LBRRATE',
    'LBRAMT',
    'ORATE',
    'OFINE',
    'MRP',
  ]);
  const tag = (extra: Record<string, unknown>) =>
    lineFromTag({
      code: 'MRP00001',
      IT_CODE: 'LR916',
      ITM_PCS: 1,
      ITM_GWT: 5.5,
      ITM_NWT: 5.5,
      ITM_TOUCH: 92,
      ITM_FINE: 5.06,
      LBR_TYPE: 'G',
      LBR_RATE: 100,
      LBR_AMT: 550,
      OTH_AMT: 300,
      ITM_RATE: 6000,
      RATE_TYPE: 'G',
      ...extra,
    });
  const net = (line: VoucherLine) =>
    previewVoucher({ ...blankVoucher(), issued: [line] }, lite).issued.lines[0];

  it('an MRP tag is priced at its Mrp while the row is edited, no labour or other amount (:9823-9845)', () => {
    // The Mrp cell is hidden but holds the value until the walk passes col 40 after the last shown cell; the save
    // writes it 0 (server walk, wholesaleHiddenCells.ts).
    const line = withoutHiddenCells(tag({ ITM_MRP: 25000 }), hidden, lite);
    expect(line).toMatchObject({ mrp: '25000', lbrType: '', lbrRate: '', lbrAmt: '', othAmt: '' });
    expect(net(line)).toMatchObject({
      itemAmount: 25000,
      labourAmount: 0,
      otherAmount: 0,
      netAmount: 25000,
    });
    // Touch and ItRate typed on the way still leave it at the Mrp.
    expect(net({ ...line, touch: '91.6', rate: '6100' })).toMatchObject({ itemAmount: 25000 });
    // A reopened row (ITM_MRP 0, ITM_AMT 25000) keeps its amount until the rate changes (col 83, :12506-12508).
    const reopened = {
      ...line,
      mrp: '0',
      othAmt: '0',
      storedItemAmount: '25000',
      storedItemAmountKey: '',
    };
    reopened.storedItemAmountKey = itemAmountKey(reopened);
    expect(linePayload(reopened, 'issue')).toMatchObject({ mrp: 0, itemAmount: 25000 });
    expect(net(reopened)).toMatchObject({ itemAmount: 25000, netAmount: 25000 });
    expect(net({ ...reopened, rate: '6100' })).toMatchObject({ itemAmount: 30866 });
  });

  it('a tag without an Mrp loses its labour and keeps the rest: 5.06 × 6000 = 30360 + other 300', () => {
    const line = withoutHiddenCells(tag({}), hidden, lite);
    expect(line.storedItemAmount).toBe('');
    expect(net(line)).toMatchObject({
      itemAmount: 30360,
      labourAmount: 0,
      otherAmount: 300,
      netAmount: 30660,
    });
  });

  it('a tag ghat the walk blanks: the fine is worked out without it, ItAmt stays (:9336-9369, :9641)', () => {
    // Stored fine 5.161 = (5.5 + 0.11) × 92 / 100 → ItAmt Math.Round(5.161 × 6000) = 30966; without the ghat the fine
    // is 5.5 × 92 / 100 = 5.060 and ItAmt stays 30966.
    const line = withoutHiddenCells(
      tag({ ITM_GHT_PRC: 2, ITM_FINE: 5.161, OTH_AMT: 0 }),
      hidden,
      lite,
    );
    expect(line).toMatchObject({
      ghtPct: '',
      ghtWt: '',
      storedFine: '',
      storedItemAmount: '30966',
    });
    expect(net(line)).toMatchObject({ fine: 5.06, itemAmount: 30966, netAmount: 30966 });
  });

  it('a company that shows the cells keeps the tag as it came', () => {
    const line = tag({ ITM_MRP: 25000 });
    expect(withoutHiddenCells(line, new Set(), desktop)).toBe(line);
    // Shown Mrp: the row is priced at it on every pass and Mrp is saved.
    expect(net(line)).toMatchObject({ itemAmount: 25000, netAmount: 25000 });
    expect(linePayload(line, 'issue')).toMatchObject({ mrp: 25000 });
  });

  it("B265: SL_ROW_CHANGE 'Y' keeps the tag's cells on the last row only (TR_WH_SALE.cs:11004-11021)", () => {
    const pick = (extra: Record<string, unknown>, rowChange: boolean, last: boolean) =>
      pickedTagLine(tag(extra), { hidden, rowChange, last }, lite);
    // N: walked, whichever the row.
    expect(pick({}, false, true)).toEqual(withoutHiddenCells(tag({}), hidden, lite));
    // Y on the last row: LType G, 100/g on 5.5 g = 550; 30360 + 550 + 300.
    const kept = pick({}, true, true);
    expect(kept).toMatchObject({ lbrType: 'G', lbrRate: '100', lbrAmt: '550' });
    expect(net(kept)).toMatchObject({ labourAmount: 550, netAmount: 31210 });
    // Y on the last row with an Mrp: priced at it, and the Mrp is saved.
    const priced = pick({ ITM_MRP: 25000 }, true, true);
    expect(net(priced)).toMatchObject({ itemAmount: 25000, netAmount: 25000 });
    expect(linePayload(priced, 'issue')).toMatchObject({ mrp: 25000 });
    // Y on an earlier row: walked here, the hidden Mrp included, as the server walks no tag line then.
    const earlier = pick({ ITM_MRP: 25000 }, true, false);
    expect(earlier).toMatchObject({ mrp: '', lbrType: '', lbrRate: '', othAmt: '' });
    expect(linePayload(earlier, 'issue')).toMatchObject({ itemAmount: 25000 });
    expect(net(earlier)).toMatchObject({ itemAmount: 25000, labourAmount: 0, netAmount: 25000 });
  });
});

describe('V17-01: a reopened Wh Sales row', () => {
  it('shows the decimals DISPLAY_DATA writes (NextDm TR_WH_SALE.cs:12445-12512, :12624-12661)', () => {
    const row = {
      itCode: 'GR22',
      pcs: 1,
      grossWt: 5.5,
      othWt: 0.5,
      netWt: 5,
      touch: 92,
      rate: 6000,
    };
    const shown = {
      pcs: '1',
      grossWt: '5.500',
      othWt: '0.500',
      netWt: '5.000',
      touch: '92.00',
      westPct: '',
      rate: '6000.00',
    };
    const state = voucherFromSaved({ lines: [row], receivedLines: [row] } as never);
    expect(state.issued[0]).toMatchObject(shown);
    expect(state.received[0]).toMatchObject(shown);
  });

  it('keeps a figure stored with more decimals, so a save without a change writes it back', () => {
    const row = { itCode: 'GR22', pcs: 1, grossWt: 5, netWt: 5, touch: 91.666, silverFine: 1.234 };
    const state = voucherFromSaved({ lines: [row], receivedLines: [row] } as never);
    for (const line of [state.issued[0]!, state.received[0]!]) {
      expect(line).toMatchObject({ grossWt: '5.000', touch: '91.666', silverFine: '1.234' });
      expect([Number(line.touch), Number(line.silverFine)]).toEqual([91.666, 1.234]);
    }
  });
});
