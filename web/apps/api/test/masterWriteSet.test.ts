import { describe, expect, it } from 'vitest';
import {
  desktopColumns,
  desktopDefaults,
  parseDesktopDefault,
} from './support/desktopSchemaCapture.js';
import {
  auditRow,
  changedColumns,
  desktopRow,
  expectWriteSet,
  rowMismatches,
  type Row,
} from './support/masterWriteSet.js';

/**
 * The master write-set comparator must be able to fail (testing.md section 3, step 6). These cases feed it the write set
 * of a correct group save and then of broken ones, with no database: the helper itself is what is proved here, and the
 * database suites of the group, employee, address and item writers rely on it.
 */
const TENANT = 'write-set-unit';

/** The row MS_GROUP.BtnSave_Click leaves for GLD (MS_GROUP.cs:1862-1885), the rest at the real database's defaults. */
const group = (): Row => ({
  ...desktopRow('GROUP_MAST', {
    CO_CODE: '01',
    GR_CODE: 'GLD',
    GR_NAME: 'GOLD ORNAMENT',
    TRAD_TYPE: 'GO',
    GR_TYPE: 'G',
    GR_TOUCH: 91.6,
    GR_PURC_TOUCH: 92,
    MELTING_PRC: 0,
    WEST_PRC: 0,
    TAX_PRC: 3,
    SALE_AC: '00025',
    PURC_AC: '00030',
    HSN_CODE: '7113',
    RATE_DISPLAY: 'Y',
    MAIN_USER: 'ADMIN',
  }),
  tenant_id: TENANT,
  row_id: '7',
});
const stored = (): Row => ({ ...group() });

describe('the desktop schema capture', () => {
  it('reads a default constraint as a number or a string and refuses anything else', () => {
    expect(parseDesktopDefault(null)).toBeUndefined();
    expect(parseDesktopDefault('((0))')).toBe(0);
    expect(parseDesktopDefault('((31.1035))')).toBe(31.1035);
    expect(parseDesktopDefault("('N')")).toBe('N');
    expect(parseDesktopDefault("('')")).toBe('');
    expect(() => parseDesktopDefault('(getdate())')).toThrow(/not a number or a string/);
  });

  it('knows the master tables and refuses an unknown one', () => {
    expect(desktopColumns('GROUP_MAST').map((c) => c.col)).toContain('GR_RATE');
    expect(desktopDefaults('GROUP_MAST')).toMatchObject({ GR_RATE: 0, DATA_TRFR: 'N' });
    expect(desktopDefaults('ITEM_MAST')).toMatchObject({ MIN_STK: 0, BULK_SALE: 'Y' });
    expect(() => desktopColumns('NO_SUCH_TABLE')).toThrow(/not in the desktop schema capture/);
  });
});

describe('desktopRow: every column of the desktop table is accounted for', () => {
  it('names the form columns and gives every other column its default or NULL', () => {
    const row = group();
    expect(row).toMatchObject({
      GR_CODE: 'GLD',
      GR_RATE: 0,
      AVG_TOUCH: 0,
      DAY_CL_WT: 0,
      DATA_TRFR: 'N',
      OP_FINE: 0,
    });
    const captured = desktopColumns('GROUP_MAST').map((c) => c.col);
    expect(
      Object.keys(row)
        .filter((c) => c !== 'tenant_id' && c !== 'row_id')
        .sort(),
    ).toEqual([...captured].sort());
  });

  it('refuses a form that leaves a NOT NULL column without a default unnamed', () => {
    expect(() => desktopRow('GROUP_MAST', { GR_CODE: 'GLD' })).toThrow(/CO_CODE is NOT NULL/);
  });
});

describe('expectWriteSet fails on a broken writer', () => {
  const correct = () => ({ added: { GROUP_MAST: [stored()] }, removed: {} });
  const wanted = () => ({ added: { GROUP_MAST: [group()] } });

  it('passes the correct write set', () => {
    expect(() => expectWriteSet(correct(), TENANT, wanted())).not.toThrow();
  });

  it('fails when a column the desktop defaults is NULL, wrong or missing', () => {
    const nulled = correct();
    (nulled.added.GROUP_MAST[0] as Row).GR_RATE = null;
    expect(() => expectWriteSet(nulled, TENANT, wanted())).toThrow(/GR_RATE is null, expected 0/);
    const flipped = correct();
    (flipped.added.GROUP_MAST[0] as Row).DATA_TRFR = 'Y';
    expect(() => expectWriteSet(flipped, TENANT, wanted())).toThrow(/DATA_TRFR is "Y"/);
    const dropped = correct();
    delete (dropped.added.GROUP_MAST[0] as Row).AVG_RATE;
    expect(() => expectWriteSet(dropped, TENANT, wanted())).toThrow(/AVG_RATE is undefined/);
  });

  it('fails on a column the desktop table does not have, a missing row, an extra row and an extra table', () => {
    const extra = correct();
    (extra.added.GROUP_MAST[0] as Row).SURPRISE = 'x';
    expect(() => expectWriteSet(extra, TENANT, wanted())).toThrow(/SURPRISE.*no desktop column/);
    expect(() => expectWriteSet({ added: {}, removed: {} }, TENANT, wanted())).toThrow(
      /added 0 row\(s\) in GROUP_MAST, expected 1/,
    );
    expect(() =>
      expectWriteSet(
        { added: { GROUP_MAST: [stored(), stored()] }, removed: {} },
        TENANT,
        wanted(),
      ),
    ).toThrow(/added 2 row\(s\) in GROUP_MAST, expected 1/);
    expect(() =>
      expectWriteSet(
        {
          added: { GROUP_MAST: [stored()], ITEM_MAST: [{ tenant_id: TENANT, row_id: '1' }] },
          removed: {},
        },
        TENANT,
        wanted(),
      ),
    ).toThrow(/added 1 row\(s\) in ITEM_MAST, which the write set does not name/);
  });

  it('fails when the row belongs to another tenant, and on a removed row nobody expected', () => {
    const other = correct();
    (other.added.GROUP_MAST[0] as Row).tenant_id = 'another';
    expect(() => expectWriteSet(other, TENANT, wanted())).toThrow(/tenant_id is another/);
    expect(() =>
      expectWriteSet(
        { added: { GROUP_MAST: [stored()] }, removed: { GROUP_MAST: [stored()] } },
        TENANT,
        wanted(),
      ),
    ).toThrow(/removed 1 row\(s\) in GROUP_MAST, which the write set does not name/);
  });
});

describe('the audit row of a request', () => {
  const audit = {
    tenant_id: TENANT,
    login_name: 'user',
    co_code: '01',
    action: 'POST',
    path: '/masters/group-master',
    status: 201,
    id: 5,
    ts: '2026-12-02T10:00:00.000Z',
  };

  it('is named by login, company, method, route and status, and its generated columns only have to exist', () => {
    const wanted = auditRow('user', 'POST', '/masters/group-master', 201);
    expect(rowMismatches(audit, wanted, TENANT)).toEqual([]);
    expect(rowMismatches({ ...audit, status: 400 }, wanted, TENANT)).toEqual([
      'status is 400, expected 201',
    ]);
    expect(rowMismatches({ ...audit, ts: null }, wanted, TENANT)).toEqual([
      'ts is null, expected a value',
    ]);
  });
});

describe('rowMismatches and changedColumns', () => {
  it('compares numbers by value, so a decimal string equals its number', () => {
    const row = { ...stored(), GR_TOUCH: '91.60', TAX_PRC: '3.00' };
    expect(rowMismatches(row, group(), TENANT)).toEqual([]);
  });

  it('lists the columns of one record that differ between two reads', () => {
    const after = { ...stored(), GR_NAME: 'GOLD', HSN_CODE: '' };
    expect(changedColumns(stored(), after)).toEqual(['GR_NAME', 'HSN_CODE']);
    expect(changedColumns(stored(), stored())).toEqual([]);
  });
});
