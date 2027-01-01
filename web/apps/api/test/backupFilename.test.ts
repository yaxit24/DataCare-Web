import { describe, expect, it } from 'vitest';
import { buildBackupFilename } from '../src/modules/ops/backupFilename.js';
import { shopMoment } from '../src/modules/ops/backupSchemaStamp.js';

describe('Data Backup source-backed filename', () => {
  // 17:42 in the shop (Asia/Kolkata), whatever zone the process runs in.
  const hour = new Date('2026-11-02T12:12:59.999Z');

  it('uses the authenticated fiscal-year prefix, persisted type, and local hour', () => {
    expect(buildBackupFilename({ fiscalYear: '2024-2025', companyType: 'R', now: hour })).toBe(
      'HemaCloud24_R_021126_17.json.gz',
    );
  });

  it('omits a blank type and gives every call in one hour the same suggestion', () => {
    const first = buildBackupFilename({
      fiscalYear: '2025-2026',
      companyType: '   ',
      now: new Date('2026-11-02T11:30:00.000Z'),
    });
    const second = buildBackupFilename({
      fiscalYear: '2025-2026',
      companyType: '',
      now: new Date('2026-11-02T12:29:59.999Z'),
    });
    expect(first).toBe('HemaCloud25_021126_17.json.gz');
    expect(second).toBe(first);
  });

  it("takes the shop's day and hour, not the server's (B454)", () => {
    // 01:00 on 1 Jan 2027 in the shop is still 31 Dec 2026 in UTC.
    expect(
      buildBackupFilename({ fiscalYear: '2026-2027', now: new Date('2026-12-31T19:30:00Z') }),
    ).toBe('HemaCloud26_010127_01.json.gz');
    expect(shopMoment('2026-12-31T19:30:00.000Z')).toBe('01/01/2027 01:00');
  });

  it('sanitizes persisted type text and rejects an unusable fiscal year', () => {
    expect(
      buildBackupFilename({ fiscalYear: '2027', companyType: ' retail / gold ', now: hour }),
    ).toBe('HemaCloud27_RETAIL-GOLD_021126_17.json.gz');
    expect(() => buildBackupFilename({ fiscalYear: 'year', companyType: 'R', now: hour })).toThrow(
      /fiscal year/i,
    );
  });
});
