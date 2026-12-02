import { describe, expect, it } from 'vitest';
import { fiscalYearDates, isIsoDay, yearCreateDefaults } from '../src/fiscalYear.js';

// MS_YEAR.cs:1035-1043: a yyyy-yyyy code with start month 04 opens 01/04 and closes 31/03 of the next year.
describe('fiscalYearDates (desktop MS_YEAR date fill)', () => {
  it('derives the Indian April–March year from the code', () => {
    expect(fiscalYearDates({ coYear: '2026-2027' })).toEqual({
      opDate: '2026-04-01',
      clDate: '2027-03-31',
      yearMonth: '04',
    });
    expect(fiscalYearDates({ coYear: ' 2027-2028 ', yearMonth: '4' })).toEqual({
      opDate: '2027-04-01',
      clDate: '2028-03-31',
      yearMonth: '04',
    });
  });

  it('closes the day before the start month a year later, including leap Februaries', () => {
    expect(fiscalYearDates({ coYear: '2026-2027', yearMonth: '1' })).toEqual({
      opDate: '2026-01-01',
      clDate: '2026-12-31',
      yearMonth: '01',
    });
    expect(fiscalYearDates({ coYear: '2027-2028', yearMonth: '03' })).toEqual({
      opDate: '2027-03-01',
      clDate: '2028-02-29',
      yearMonth: '03',
    });
  });

  it('keeps explicit dates and only derives what is missing', () => {
    expect(fiscalYearDates({ coYear: '2026-2027', opDate: '2026-04-15' })).toEqual({
      opDate: '2026-04-15',
      clDate: '2027-04-14',
      yearMonth: '04',
    });
    expect(fiscalYearDates({ coYear: 'FY26', opDate: '2026-04-01', clDate: '2027-03-31' })).toEqual(
      { opDate: '2026-04-01', clDate: '2027-03-31', yearMonth: '04' },
    );
  });

  it('refuses codes and dates the desktop could not store or post against', () => {
    expect(fiscalYearDates({ coYear: '' }).error).toBe('year code is required');
    expect(fiscalYearDates({ coYear: '2026-2028' }).error).toMatch(/consecutive years/);
    expect(fiscalYearDates({ coYear: '2026' }).error).toMatch(/not yyyy-yyyy/);
    expect(fiscalYearDates({ coYear: '2026-2027', yearMonth: '13' }).error).toMatch(/1 to 12/);
    expect(fiscalYearDates({ coYear: '2026-2027', yearMonth: 'x' }).error).toMatch(/1 to 12/);
    expect(fiscalYearDates({ coYear: '2026-2027', opDate: '2026-02-30' }).error).toMatch(
      /opening date 2026-02-30 is not a valid date/,
    );
    expect(
      fiscalYearDates({ coYear: '2026-2027', opDate: '2026-04-01', clDate: '2026-04-01' }).error,
    ).toMatch(/must be after opening date/);
  });

  it('recognises only real calendar days', () => {
    expect(isIsoDay('2028-02-29')).toBe(true);
    expect(isIsoDay('2027-02-29')).toBe(false);
    expect(isIsoDay('2026-4-01')).toBe(false);
    expect(isIsoDay('')).toBe(false);
  });
});

// MS_YEAR_Load → CLEAR_DATA → BtnCancel_Click (MS_YEAR.cs:883, :917-919, :993-1055): the form opens with the financial
// year that contains today. The vectors are worked from the source's branches, never from the function.
describe('yearCreateDefaults (what Year Create opens with)', () => {
  const standard = (year: number, month: number) => yearCreateDefaults({ year, month });

  it('opens a standard company on the April–March year that contains today (MS_YEAR.cs:1035-1048)', () => {
    // Month > 3 and <= 12: `Today.Year-(Today.Year+1)`, opening 01/04/<first>, closing 31/03/<second>, month "04".
    expect(standard(2026, 12)).toEqual({
      coYear: '2026-2027',
      opDate: '2026-04-01',
      clDate: '2027-03-31',
      yearMonth: '04',
    });
    expect(standard(2026, 4)).toEqual({
      coYear: '2026-2027',
      opDate: '2026-04-01',
      clDate: '2027-03-31',
      yearMonth: '04',
    });
    // Month 1 to 3: `(Today.Year-1)-Today.Year`, the same 01/04 and 31/03.
    expect(standard(2027, 3)).toEqual({
      coYear: '2026-2027',
      opDate: '2026-04-01',
      clDate: '2027-03-31',
      yearMonth: '04',
    });
    expect(standard(2027, 1).coYear).toBe('2026-2027');
    expect(standard(2028, 2)).toEqual({
      coYear: '2027-2028',
      opDate: '2027-04-01',
      clDate: '2028-03-31',
      yearMonth: '04',
    });
  });

  it('starts an alternate-year company on the 1st of the current month (MS_YEAR.cs:1010-1025)', () => {
    // MsAlterYear = Y: the start month is today's month; closing is the 1st of that month a year on, as the source
    // writes it ("01/" + month + "/" + second year).
    expect(yearCreateDefaults({ year: 2026, month: 12 }, true)).toEqual({
      coYear: '2026-2027',
      opDate: '2026-12-01',
      clDate: '2027-12-01',
      yearMonth: '12',
    });
    // Month 1 to 3: the code is (year-1)-year, but both dates use the second year (:1021-1023).
    expect(yearCreateDefaults({ year: 2027, month: 2 }, true)).toEqual({
      coYear: '2026-2027',
      opDate: '2027-02-01',
      clDate: '2028-02-01',
      yearMonth: '02',
    });
  });

  it('gives dates the server accepts (the same rule as the preview)', () => {
    for (const [year, month] of [
      [2026, 12],
      [2027, 3],
      [2028, 2],
    ] as const) {
      const d = yearCreateDefaults({ year, month });
      expect(fiscalYearDates(d).error).toBeUndefined();
    }
  });
});
