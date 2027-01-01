import { describe, it, expect, vi } from 'vitest';
import { CO_MAST_CONFIG } from '../src/modules/masters/configs.js';
import {
  findMissingRequired,
  buildInsert,
  buildDuplicateCheck,
  buildDeleteGuards,
  bindMasterScope,
  normalizeBlankMasterValues,
  createMaster,
  updateMaster,
  deleteMaster,
  importMaster,
  AC_MAST_CONFIG,
  ITEM_MAST_CONFIG,
  masterListOrder,
} from '../src/modules/masters/master.service.js';

describe('master builders', () => {
  it('findMissingRequired flags empty/missing fields', () => {
    expect(
      findMissingRequired(AC_MAST_CONFIG, { CO_CODE: '01', AC_CODE: 'A1', AC_NAME: 'Cash' }),
    ).toEqual([]);
    expect(
      findMissingRequired(AC_MAST_CONFIG, { CO_CODE: '01', AC_CODE: '', AC_NAME: 'Cash' }),
    ).toEqual(['AC_CODE']);
    expect(findMissingRequired(AC_MAST_CONFIG, { CO_CODE: '01' })).toEqual(['AC_CODE', 'AC_NAME']);
  });

  it('buildInsert emits tenant_id + quoted columns + ordered params', () => {
    const { sql, params } = buildInsert(AC_MAST_CONFIG, 't1', {
      CO_CODE: '01',
      AC_CODE: 'A1',
      AC_NAME: 'Cash',
    });
    expect(sql).toBe(
      'INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","AC_CODE","AC_NAME") VALUES ($1,$2,$3,$4)',
    );
    expect(params).toEqual(['t1', '01', 'A1', 'Cash']);
  });

  it('binds blank form values the desktop way: numeric -> 0, date -> NULL, text kept', () => {
    // MS_GROUP.cs:1873-1883 (Conversion.Val) and MS_ACCT.cs:7810-7820 (IIf(!IsDate, DBNull)).
    const types = new Map([
      ['GR_TOUCH', 'double precision'],
      ['AC_CR_DAYS', 'integer'],
      ['DPC_PRC', 'numeric'],
      ['BR_DATE', 'timestamp without time zone'],
      ['AN_DATE', 'date'],
      ['GR_NAME', 'character varying'],
    ]);
    expect(
      normalizeBlankMasterValues(
        {
          GR_TOUCH: '',
          AC_CR_DAYS: '  ',
          DPC_PRC: '12.5',
          BR_DATE: '',
          AN_DATE: '2026-05-01',
          GR_NAME: '',
          UNKNOWN_COL: '',
          GR_PURC_TOUCH: null,
        },
        types,
      ),
    ).toEqual({
      GR_TOUCH: 0,
      AC_CR_DAYS: 0,
      DPC_PRC: '12.5',
      BR_DATE: null,
      AN_DATE: '2026-05-01',
      GR_NAME: '',
      UNKNOWN_COL: '',
      GR_PURC_TOUCH: null,
    });
  });

  it('leaves a malformed non-blank number for the database to reject', () => {
    const types = new Map([['GR_TOUCH', 'double precision']]);
    expect(normalizeBlankMasterValues({ GR_TOUCH: 'abc' }, types)).toEqual({ GR_TOUCH: 'abc' });
  });

  it('buildDuplicateCheck matches the business key', () => {
    const { sql, params } = buildDuplicateCheck(AC_MAST_CONFIG, { CO_CODE: '01', AC_CODE: 'A1' });
    expect(sql).toBe(
      'SELECT 1 FROM "AC_MAST" WHERE "CO_CODE"::text=$1::text AND "AC_CODE"::text=$2::text LIMIT 1',
    );
    expect(params).toEqual(['01', 'A1']);
  });

  it('buildDeleteGuards builds a referential check per reference table', () => {
    const guards = buildDeleteGuards(AC_MAST_CONFIG, { CO_CODE: '01', AC_CODE: 'A1' });
    expect(guards).toHaveLength(1);
    expect(guards[0]!.ref).toBe('AC_DATA');
    expect(guards[0]!.sql).toBe(
      'SELECT 1 FROM "AC_DATA" WHERE "CO_CODE"::text=$1::text AND "AC_CODE"::text=$2::text LIMIT 1',
    );
    expect(guards[0]!.params).toEqual(['01', 'A1']);
  });

  it('binds denormalized company/location keys to server scope', () => {
    const config = {
      table: 'BOOK_DATA',
      keyColumns: ['CO_CODE', 'LC_CODE', 'CO_BOOK'],
      requiredColumns: ['CO_CODE', 'LC_CODE', 'CO_BOOK'],
    };
    expect(
      bindMasterScope(
        config,
        { tenantId: 'tenant-a', coCode: '01', lcCode: '02' },
        { tenant_id: 'tenant-b', CO_CODE: '99', LC_CODE: '88', CO_BOOK: 'SAL' },
      ),
    ).toEqual({ CO_CODE: '01', LC_CODE: '02', CO_BOOK: 'SAL' });
  });

  it('the list is ordered by the key columns the table has, then row_id (B396)', () => {
    expect(
      masterListOrder(AC_MAST_CONFIG, new Set(['CO_CODE', 'AC_CODE', 'AC_NAME', 'row_id'])),
    ).toBe(' ORDER BY "CO_CODE","AC_CODE","row_id"');
    expect(masterListOrder(AC_MAST_CONFIG, new Set(['AC_CODE', 'AC_NAME']))).toBe(
      ' ORDER BY "AC_CODE"',
    );
    expect(masterListOrder(AC_MAST_CONFIG, new Set(['AC_NAME']))).toBe('');
  });

  it('configs expose expected keys', () => {
    expect(ITEM_MAST_CONFIG.keyColumns).toEqual(['CO_CODE', 'IT_CODE']);
    expect(AC_MAST_CONFIG.references).toEqual(['AC_DATA']);
  });

  it('blocks every generic Company mutation before opening a transaction', async () => {
    const transaction = vi.fn();
    const prisma = { $transaction: transaction };
    const scope = { tenantId: 'tenant-a', coCode: '01', lcCode: '01' };
    const message =
      'Company uses a dedicated workflow for identity and provisioning; generic create, update, delete, and CSV import are unavailable.';

    for (const call of [
      () => createMaster(prisma, scope, CO_MAST_CONFIG, { CO_CODE: '02', CO_NAME: 'UNSAFE' }),
      () => updateMaster(prisma, scope, CO_MAST_CONFIG, { CO_CODE: '01', CO_NAME: 'UNSAFE' }),
      () => deleteMaster(prisma, scope, CO_MAST_CONFIG, { CO_CODE: '01' }),
    ])
      await expect(call()).rejects.toMatchObject({ code: 'dedicated-writer', message });

    expect(await importMaster(prisma, scope, CO_MAST_CONFIG, [{ CO_CODE: '02' }])).toEqual({
      created: 0,
      failed: 1,
      errors: [{ row: 1, error: 'error' }],
    });
    expect(transaction).not.toHaveBeenCalled();
  });
});
