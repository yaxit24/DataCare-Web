import type { FastifyReply, FastifyRequest } from 'fastify';
import { postgresErrorCodes } from './prismaError.js';

/**
 * What an operator is told when the database refuses an entry. The database's own text names tables, columns and
 * constraints, so it belongs in the server log (with the request id); the screen says what to correct instead.
 */
const REFUSED = 'The database refused this entry. Nothing was saved.';
const BY_CODE: Record<string, string> = {
  '22001': 'A value is too long for its field. Make it shorter and save again. Nothing was saved.',
  '22003': 'A number is too large for its field. Correct it and save again. Nothing was saved.',
  '22007': 'A date or time is not valid. Correct it and save again. Nothing was saved.',
  '22008': 'A date or time is not valid. Correct it and save again. Nothing was saved.',
  '22P02':
    'A number or date is not written correctly. Correct it and save again. Nothing was saved.',
  '23502':
    'A value that must be filled in is missing. Fill it in and save again. Nothing was saved.',
  '23503':
    'This entry names a record that does not exist, or a record that other entries still use. Nothing was saved.',
  '23505': 'A number or code in this entry is already used. Nothing was saved.',
  '23514': 'A value is not allowed in its field. Correct it and save again. Nothing was saved.',
};

/** For an error that carries no SQLSTATE: the same kinds, read from the text PostgreSQL gives them. */
const BY_TEXT: ReadonlyArray<[RegExp, string]> = [
  [/value too long/i, '22001'],
  [/duplicate key|unique constraint/i, '23505'],
  [/not-null/i, '23502'],
  [/foreign key/i, '23503'],
  [/check constraint/i, '23514'],
  [/out of range|field overflow/i, '22003'],
  [/invalid input syntax/i, '22P02'],
];

const textOf = (error: unknown): string =>
  String((error as { message?: unknown } | null)?.message ?? '');

/** True for a failure reported by the database, as opposed to a refusal or a fault of the program. */
export const isDatabaseFault = (error: unknown): boolean =>
  ['P2010', 'P2002'].includes(String((error as { code?: unknown } | null)?.code ?? '')) ||
  /Raw query failed|value too long|violates|not-null|duplicate key/i.test(textOf(error));

export function databaseFaultText(error: unknown): string {
  const text = textOf(error);
  const codes = postgresErrorCodes(error);
  const quoted = /Code: `([0-9A-Z]{5})`/.exec(text)?.[1];
  if (quoted) codes.add(quoted);
  // RAISE EXCEPTION in one of our own triggers or functions: the program's words, not the database's.
  if (codes.has('P0001')) {
    const raised = /Message: `([^`]+)`/.exec(text)?.[1] ?? '';
    return raised.replace(/^ERROR:\s*/, '').slice(0, 200) || REFUSED;
  }
  if (codes.has('P2002')) codes.add('23505');
  const code =
    Object.keys(BY_CODE).find((known) => codes.has(known)) ??
    BY_TEXT.find(([pattern]) => pattern.test(text))?.[1];
  if (!code) return REFUSED;
  // PostgreSQL does not name the field, but it does say how much fits.
  const fits = code === '22001' ? /character(?: varying)?\((\d+)\)/.exec(text)?.[1] : undefined;
  return fits
    ? `A value is too long for its field, which takes at most ${fits} characters. Make it shorter and save again. Nothing was saved.`
    : BY_CODE[code]!;
}

/** The original error, kept on the server under the id the answer carries in X-Request-Id. */
export function logRefusal(request: FastifyRequest, error: unknown, event: string): void {
  request.log.warn({ err: error, correlationId: request.id }, event);
}

/** 400 `invalid-data`: the plain text in both fields the screens read (`message` and `detail`), the original in the log. */
export function sendDatabaseFault(reply: FastifyReply, error: unknown) {
  logRefusal(reply.request, error, 'the database refused an entry');
  const text = databaseFaultText(error);
  return reply.code(400).send({ error: 'invalid-data', message: text, detail: text });
}

/** Range errors our own date and number readers word for the operator (packages/core/src/dates.ts, gstReportSections.ts). */
const OWN_RANGE_TEXT = /^(not a (calendar )?date: |date is required$|invalid (date$|decimal: ))/;

/** 400 `invalid-request`: a body of the wrong shape. The JavaScript engine's text is for the log only. */
export function sendRequestShapeFault(reply: FastifyReply, error: TypeError | RangeError) {
  if (error instanceof RangeError && OWN_RANGE_TEXT.test(error.message))
    return reply.code(400).send({ error: 'invalid-request', message: error.message });
  logRefusal(reply.request, error, 'a request had the wrong shape');
  return reply.code(400).send({
    error: 'invalid-request',
    message: 'The entry could not be read, so nothing was saved. Check the values and try again.',
  });
}
