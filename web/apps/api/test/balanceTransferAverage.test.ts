import { describe, expect, it } from 'vitest';
import {
  averageTouchMode,
  netWiseTouch,
  purchaseTouch,
  groupTouch,
} from '../src/modules/ops/balanceTransferAverage.js';

/**
 * G42: Item Stock carries each item's touch as DC_Main.AvgTouch leaves it in ITEM_MAST.AVG_TOUCH, because BtmSchm.cs:2931 runs
 * AvgTouch first and BtmSchm.cs:2950-2961 reads that column. The expected values below are worked by hand from the desktop
 * statements and from `Strings.Format(x, "0.00")`, which rounds half away from zero.
 *
 * AvgTouch (DC_Main.cs:1694-2010) starts by zeroing the average columns (:1698-1700). Then:
 * - MsBalanceSheetType 'A' (CO_SET_NEW.PROFIT_RPT_TYPE 'Amount Wise') averages the rate and returns at :1839, so no touch is set;
 * - MsFineStkType 'G' is GroupStockTouch (:2011-2045): the item's group MELTING_PRC;
 * - 'N' (:1849-1869): closing fine x 100 / closing net weight, 100 when either is zero;
 * - any other value ('F', blank, 'A') (:1871-1904): the weighted touch of the purchases, fine x 100 / net weight, 100 when either is zero.
 * A blank PROFIT_RPT_TYPE and a blank FINE_STK_TYPE are both 'F' (MS_OPNCOMP.cs:1048-1050, :765-767).
 */
describe('averageTouchMode: the branch of DC_Main.AvgTouch a company runs', () => {
  it('Amount Wise sets no touch, whatever the fine stock type', () => {
    for (const stock of ['F', 'A', 'G', 'N', '', undefined])
      expect(averageTouchMode('A', stock)).toBe('none');
  });
  it('Fine Wise (or blank) follows FINE_STK_TYPE: G group, N net weight, anything else the purchases', () => {
    expect(averageTouchMode('F', 'G')).toBe('group');
    expect(averageTouchMode('F', 'N')).toBe('net');
    for (const stock of ['F', 'A', '', undefined, null, 'x'])
      expect(averageTouchMode('F', stock)).toBe('purchase');
    expect(averageTouchMode('', undefined)).toBe('purchase');
    expect(averageTouchMode(null, 'G')).toBe('group');
  });
  it('reads the codes case-insensitively and trimmed', () => {
    expect(averageTouchMode(' a ', 'g')).toBe('none');
    expect(averageTouchMode('f', ' n ')).toBe('net');
  });
});

describe('purchaseTouch and netWiseTouch: fine x 100 / net weight to two places, 100 when either is zero', () => {
  it('two purchases of one item: 12.000 g at 91.6 and 8.000 g at 75 fine 10.992 + 6.000 over 20.000 g is 84.96', () => {
    // TotNetWt 12 + 8 = 20.000; TotFine 10.992 + 6.000 = 16.992; 16.992 x 100 / 20 = 84.96.
    expect(purchaseTouch('20.000', '16.992')).toBe(84.96);
  });
  it('rounds half away from zero at the second place (Strings.Format "0.00")', () => {
    // 0.2 x 100 / 8 = 2.5 exactly.
    expect(purchaseTouch('8', '0.2')).toBe(2.5);
    // 9.1667 x 100 / 10 = 91.667: the third place is 7, so 91.67.
    expect(purchaseTouch('10', '9.1667')).toBe(91.67);
    // 1.000005 x 100 / 1 = 100.0005: below the half of the second place, so 100.00.
    expect(purchaseTouch('1', '1.000005')).toBe(100);
    // 0.50255 x 100 / 1 = 50.255 is a tie at the second place, and a tie goes away from zero: 50.26.
    expect(purchaseTouch('1', '0.50255')).toBe(50.26);
  });
  it('is 100 when the net weight or the fine is zero (:1890-1900, :1862-1868)', () => {
    expect(purchaseTouch('0', '5')).toBe(100);
    expect(purchaseTouch('5', '0')).toBe(100);
    expect(purchaseTouch(null, null)).toBe(100);
    expect(netWiseTouch('0', '0')).toBe(100);
  });
  it('net weight wise reads the closing fine and net weight and may be negative stock', () => {
    // ClFine 54.9 over ClNwt 60.000 = 91.5.
    expect(netWiseTouch('60.000', '54.9')).toBe(91.5);
    // A stock that went below zero keeps its sign: -5 net, -4.58 fine -> 91.60.
    expect(netWiseTouch('-5', '-4.58')).toBe(91.6);
  });
});

describe('groupTouch: the item group MELTING_PRC when there is stock and a melting percentage', () => {
  it('is MELTING_PRC to two places for a non-zero net weight, else no touch (GroupStockTouch :2023-2035)', () => {
    expect(groupTouch('58.950', '91.6')).toBe(91.6);
    expect(groupTouch('58.950', '75.005')).toBe(75.01);
    expect(groupTouch('0', '91.6')).toBe(0);
    expect(groupTouch('58.950', '0')).toBe(0);
    expect(groupTouch('58.950', null)).toBe(0);
  });
});
