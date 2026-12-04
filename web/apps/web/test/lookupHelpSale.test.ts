import { describe, expect, it } from 'vitest';
import { lookupHelp, SALE_PARTY_PATH } from '../lib/lookupHelp';

/**
 * B142: the Sales screen's party help is TR_SALE's own (TR_SALE.cs:17695-17740): AcName 270, AcCode 80, Group 170,
 * Area 150, Address 220, City 140, Mobile 110, the six hidden columns (width 0), then PanNo 110. The Purchase, Cash/Bank
 * and Sales Order party help keeps Area 180 and City 160 and has no PanNo (TR_PURC.cs:14634-14655).
 */
const cols = (help: { columns: Array<{ key: string; name: string; width?: number }> }) =>
  help.columns.map((c) => [c.key, c.name, c.width]);

describe('lookupHelp: the Sales party help', () => {
  it('asks the accounts lookup for the Sales form', () => {
    expect(SALE_PARTY_PATH).toBe('/lookup/accounts?form=sale');
  });
  it('shows Area 150, City 140 and PanNo 110 after Mobile (:17717-17730)', () => {
    const help = lookupHelp('accounts', SALE_PARTY_PATH, [{ code: '00250', name: 'ALPHA' }]);
    expect(help.title).toBe('Party');
    expect(cols(help)).toEqual([
      ['name', 'AcNameL', 270],
      ['code', 'AcCodeL', 80],
      ['group', 'GroupL', 170],
      ['area', 'AreaL', 150],
      ['address', 'AddressL', 220],
      ['AC_CITY', 'CityL', 140],
      ['AC_MOBILE', 'MobileL', 110],
      ['panNo', 'PanNoL', 110],
    ]);
    expect(help.rows).toEqual([{ code: '00250', name: 'ALPHA' }]);
  });
  it('leaves the other voucher screens on the Purchase party help', () => {
    const widths = (help: ReturnType<typeof lookupHelp>) => help.columns.map((c) => c.width);
    const other = lookupHelp('accounts', undefined, []);
    expect(widths(other)).toEqual([270, 80, 170, 180, 220, 160, 110]);
    expect(other.columns.map((c) => c.key)).not.toContain('panNo');
  });
});
