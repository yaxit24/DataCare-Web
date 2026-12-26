import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import {
  databaseFaultText,
  isDatabaseFault,
  sendDatabaseFault,
  sendRequestShapeFault,
} from '../src/modules/shared/databaseFault.js';
import { registerDataImportRoutes } from '../src/routes/dataImport.js';

/** What the driver throws: the SQLSTATE, and PostgreSQL's text with the names of tables, columns and constraints. */
const fault = (code: string, message: string) =>
  Object.assign(
    new Error(
      `Invalid \`prisma.$executeRawUnsafe()\` invocation:\nRaw query failed. Code: \`${code}\`. Message: \`${message}\``,
    ),
    { code: 'P2010', meta: { code, message } },
  );
const cases: Array<[string, string, RegExp]> = [
  ['22001', 'value too long for type character varying(5)', /too long.*at most 5 characters/],
  ['22003', 'numeric field overflow', /too large/],
  ['22P02', 'invalid input syntax for type numeric: "x"', /not written correctly/],
  ['22007', 'invalid input syntax for type date: "x"', /date or time is not valid/],
  ['22008', 'date/time field value out of range: "2026-13-01"', /date or time is not valid/],
  ['23502', 'null value in column "AC_CODE" of relation "AC_MAST"', /must be filled in/],
  ['23503', 'insert on table "SL_DATA" violates foreign key constraint "sl_ac"', /does not exist/],
  ['23505', 'duplicate key value violates unique constraint "SL_DATA_pkey"', /already used/],
  ['23514', 'new row violates check constraint "ck_type"', /not allowed/],
  ['42703', 'column "SECRET" does not exist', /^The database refused this entry\. Nothing/],
];

describe('the text of a refused write', () => {
  it.each(cases)('%s says what to correct, without a table or column', (code, message, told) => {
    const error = fault(code, message);
    expect(isDatabaseFault(error)).toBe(true);
    const text = databaseFaultText(error);
    expect(text).toMatch(told);
    expect(text).toMatch(/Nothing was saved\.$/);
    expect(text).not.toMatch(/_|"|constraint|relation|column|Raw query|ERROR/);
    expect(databaseFaultText(new Error(message))).not.toMatch(/_|"|constraint|relation|column/);
  });

  it('keeps the words of our own triggers', () => {
    expect(databaseFaultText(fault('P0001', 'ERROR: This year is closed'))).toBe(
      'This year is closed',
    );
  });

  it('is not used for a fault of the program', () => {
    expect(isDatabaseFault(new Error('socket hang up'))).toBe(false);
  });

  it('answers both fields the screens read and logs the original under the request id', async () => {
    const app = Fastify({ genReqId: () => 'request-7' });
    const warn = vi.fn();
    const error = fault(...(cases[7]!.slice(0, 2) as [string, string]));
    app.get('/write', (req, reply) => {
      req.log = { warn } as never;
      return sendDatabaseFault(reply, error);
    });
    const response = await app.inject('/write');
    const text = 'A number or code in this entry is already used. Nothing was saved.';
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid-data', message: text, detail: text });
    expect(warn).toHaveBeenCalledWith(
      { err: error, correlationId: 'request-7' },
      expect.any(String),
    );
    await app.close();
  });

  it.each([
    [new TypeError("Cannot read properties of undefined (reading 'map')"), /could not be read/],
    [new RangeError('Invalid array length'), /could not be read/],
    [new RangeError('not a date: 31/31/2026'), /^not a date: 31\/31\/2026$/],
    [new RangeError('date is required'), /^date is required$/],
  ])('a wrong request shape: %s', async (error, told) => {
    const app = Fastify();
    app.get('/write', (_req, reply) => sendRequestShapeFault(reply, error));
    const response = await app.inject('/write');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: 'invalid-request',
      message: expect.stringMatching(told),
    });
    await app.close();
  });

  it('Data Import tells it in the same words', async () => {
    const app = Fastify();
    const refuse = () => {
      throw fault(...(cases[7]!.slice(0, 2) as [string, string]));
    };
    registerDataImportRoutes(app, {
      prisma: {},
      auth: { preHandler: async () => undefined },
      guard: () => true,
      sess: refuse,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/utilities/data-import/lite/preview',
      payload: { fileName: 'lite.mdb', data: Buffer.from('x').toString('base64') },
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json()).toEqual({
      error: 'data-import-failed',
      message:
        'The import failed and nothing was imported: A number or code in this entry is already used.',
    });
    await app.close();
  });
});
