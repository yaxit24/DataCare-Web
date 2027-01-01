import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { formatVoucherNo, type VoucherScope } from '../modules/vouchers/numbering.js';
import {
  deleteFineJv,
  editFineJv,
  fineJvPrintBook,
  getFineJv,
  postFineJv,
} from '../modules/finance/fineJv.js';
import { contraEntryHelps } from '../modules/finance/contra.js';
import { joinDocumentCopies, requestedCopies } from '../modules/documents/documentCopies.js';
import { fineJvF1List } from '../modules/finance/fineJvList.js';
import {
  ENTRY_CLOCK_PATTERN,
  entryClock,
  refuseEntryClockOnEdit,
} from '../modules/finance/contraEntryClock.js';
import { contraVoucherData, fineJvVoucherHtml } from '../modules/finance/contraVoucher.js';
import { OWN_VALUES_SCHEMA } from '../modules/shopConfig/ownValues.js';
import { resolvePrintScope, sendVoucherDocument } from '../modules/documents/voucherPrint.js';

/**
 * Fine JV (TR_CONTRA with `MAIN_BOOK='FINE JV'`) lifecycle and document routes. Extracted from
 * `txn.ts` so the size-budget ceiling continues to tighten instead of being raised for this menu.
 */
export interface FineJvRouteHelpers {
  prisma: any;
  auth: any;
  guard: (
    req: FastifyRequest,
    reply: FastifyReply,
    action: 'view' | 'create' | 'update' | 'delete' | 'print',
  ) => boolean;
  scopeOf: (req: FastifyRequest) => VoucherScope;
  readScope: (req: FastifyRequest) => VoucherScope;
  run: (reply: FastifyReply, okCode: number, fn: () => Promise<unknown>) => Promise<unknown>;
  body: (req: FastifyRequest) => Record<string, any>;
  mainUserOf: (req: FastifyRequest) => string;
  standardDocumentCopy: (raw: unknown, reply: FastifyReply) => string | null | undefined;
}

/** One TR_CONTRA grid row: Cr/Dr (column 1), account (2), its name (3), description (4) and its fine (5 or 6). */
const FINE_JV_LINE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['crdr', 'acCode', 'fine'],
  properties: {
    crdr: { type: 'string', enum: ['DR', 'CR'] },
    // Blank with a fine is the save's own refusal, after the totals (FJV-051).
    acCode: { type: 'string', maxLength: 8 },
    // U264: the Ac Name cell (column 3), saved as CONTRA_DATA.AC_NAME (TR_CONTRA.cs:2783, :2835), as on Contra.
    acName: { type: 'string', maxLength: 50 },
    // CONTRA_DATA.IT_DESC is varchar(150).
    itDesc: { type: 'string', maxLength: 150 },
    // A negative fine is saved with its sign (FJV-052); a blank cell (0) is a row not saved.
    fine: { type: 'number' },
    own: OWN_VALUES_SCHEMA,
  },
} as const;

const FINE_JV_BODY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['lines'],
  properties: {
    coBook: { type: 'string', minLength: 1, maxLength: 3 },
    lcCode: { type: 'string', minLength: 1, maxLength: 2 },
    coYear: { type: 'string', pattern: '^[0-9]{4}-[0-9]{4}$' },
    lines: { type: 'array', minItems: 2, maxItems: 200, items: FINE_JV_LINE_SCHEMA },
    metal: { type: 'string', enum: ['G', 'S'] },
    vchDate: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
    // CONTRA_DATA.EMP_CODE / EMP_MAST.EMP_CODE are varchar(3); '' clears the employee.
    empCode: { type: 'string', maxLength: 3 },
    // mTime, the clock the form opened with (GET /fine-jv/clock): a create only (U216).
    vchTime: { type: 'string', pattern: ENTRY_CLOCK_PATTERN },
    expectedVersion: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    own: OWN_VALUES_SCHEMA,
  },
} as const;

const BODY_KEYS = new Set(Object.keys(FINE_JV_BODY_SCHEMA.properties));
const LINE_KEYS = new Set(Object.keys(FINE_JV_LINE_SCHEMA.properties));

/** Fastify strips unknown keys by default; a Fine JV request names every field it sends or is refused. */
async function rejectUnknownFineJvFields(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const raw = req.body;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const record = raw as Record<string, unknown>;
  const unknown = Object.keys(record).filter((key) => !BODY_KEYS.has(key));
  if (Array.isArray(record.lines))
    record.lines.forEach((line, index) => {
      if (line && typeof line === 'object' && !Array.isArray(line))
        for (const key of Object.keys(line))
          if (!LINE_KEYS.has(key)) unknown.push(`lines[${index}].${key}`);
    });
  if (unknown.length)
    await reply.code(400).send({
      error: 'invalid-input',
      message: `Fine JV request contains unsupported field(s): ${unknown.join(', ')}`,
    });
}

const fineJvBodyRoute = (auth: unknown, edit = false) => ({
  ...(auth as object),
  schema: {
    body: edit
      ? {
          ...FINE_JV_BODY_SCHEMA,
          required: ['lines', 'expectedVersion'],
          // An opened voucher saved with nothing in it is removed (FJV-054); one row alone gets the desktop's text.
          properties: {
            ...FINE_JV_BODY_SCHEMA.properties,
            lines: { ...FINE_JV_BODY_SCHEMA.properties.lines, minItems: 0 },
          },
        }
      : FINE_JV_BODY_SCHEMA,
  },
  preValidation: edit
    ? [rejectUnknownFineJvFields, refuseEntryClockOnEdit('Fine JV')]
    : rejectUnknownFineJvFields,
});

/**
 * GET /fine-jv/list (D16: `additionalProperties: false`, no coercion): the book is required and is the only thing the
 * query may name besides the page. `limit` counts vouchers (at most three digits; the module caps it at 500) and
 * `after` is the cursor of the previous page, a voucher number.
 */
const F1_LIST_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook'],
  properties: {
    coBook: FINE_JV_BODY_SCHEMA.properties.coBook,
    limit: { type: 'string', pattern: '^[1-9][0-9]{0,2}$' },
    after: { type: 'string', pattern: '^[0-9]{1,8}$' },
  },
} as const;
const F1_QUERY_KEYS = new Set(Object.keys(F1_LIST_QUERY.properties));

/** Fastify strips unknown query keys by default; the list names every key it takes or is refused, as the bodies are. */
async function rejectUnknownListFields(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const unknown = Object.keys((req.query ?? {}) as Record<string, unknown>).filter(
    (key) => !F1_QUERY_KEYS.has(key),
  );
  if (unknown.length)
    await reply.code(400).send({
      error: 'invalid-input',
      message: `Fine JV list request contains unsupported field(s): ${unknown.join(', ')}`,
    });
}

export function registerFineJvRoutes(app: FastifyInstance, h: FineJvRouteHelpers): void {
  const { prisma, auth, guard, scopeOf, readScope, run, body, mainUserOf, standardDocumentCopy } =
    h;
  const input = (req: FastifyRequest) => {
    const b = body(req);
    return {
      scope: scopeOf(req),
      lines: b.lines,
      metal: b.metal,
      vchDate: b.vchDate,
      empCode: b.empCode,
      vchTime: b.vchTime,
      expectedVersion: b.expectedVersion,
      own: b.own,
    };
  };

  app.post('/fine-jv', fineJvBodyRoute(auth), async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    return run(reply, 201, () => postFineJv(prisma, { ...input(req), mainUser: mainUserOf(req) }));
  });
  // mTime of a blank form (TR_CONTRA.cs:2367-2368): the shop's clock now, which a create sends back as `vchTime`.
  app.get('/fine-jv/clock', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    // With it the user's own employee when Employee as User is on, the box CLEAR_DATA fills beside the clock
    // (TR_CONTRA.cs:2388-2391; FJV-016).
    return run(reply, 200, async () => ({
      ...entryClock(),
      ...(await contraEntryHelps(prisma, scopeOf(req), mainUserOf(req))),
    }));
  });
  // TR_CONTRA.BtnF1_Click in FINE JV mode (TR_CONTRA.cs:3135-3156): the registered literal path must come before
  // /fine-jv/:vchNo. Company, location and year are the session's; the query names the book and the page.
  app.get(
    '/fine-jv/list',
    { ...auth, schema: { querystring: F1_LIST_QUERY }, preValidation: rejectUnknownListFields },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      const q = req.query as { limit?: string; after?: string };
      return run(reply, 200, () =>
        fineJvF1List(prisma, scopeOf(req), {
          ...(q.limit ? { limit: Number(q.limit) } : {}),
          ...(q.after ? { after: q.after } : {}),
        }),
      );
    },
  );
  app.get('/fine-jv/:vchNo', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => getFineJv(prisma, scopeOf(req), (req.params as any).vchNo));
  });
  // FineJvBill.RPT (TR_CONTRA.cs:3000-3004 print rights; :3021/:3061-3069 report choice). The report
  // prints every CONTRA_DATA row of the voucher, so a voucher that cannot be reopened as a grid still prints.
  app.get('/fine-jv/:vchNo/print', auth, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    const q = req.query as any;
    const copies = requestedCopies(q, (raw) => standardDocumentCopy(raw, reply));
    if (!copies) return reply;
    const rawNo = (req.params as any).vchNo;
    let voucherNo: string;
    try {
      voucherNo = formatVoucherNo(rawNo);
    } catch (error) {
      return reply
        .code(400)
        .send({ error: 'invalid-voucher-number', message: (error as Error).message });
    }
    const scope = resolvePrintScope(reply, readScope(req), voucherNo);
    if (!scope) return reply;
    let bookName: string;
    try {
      bookName = (await fineJvPrintBook(prisma, scope)).name;
    } catch (error) {
      if (error instanceof Error && /ValidationError$/.test(error.name))
        return reply.code(400).send({ error: error.name, message: error.message });
      throw error;
    }
    const data = await contraVoucherData(prisma, scope);
    if (!data)
      return reply
        .code(404)
        .send({ error: 'fine-jv-not-found', message: `fine-jv voucher not found: ${voucherNo}` });
    // TR_CONTRA.cs:3070-3088: one copy per ticked box, each with its InVoiceType.
    const html = joinDocumentCopies(
      copies.map((copy) => fineJvVoucherHtml(data.rows, { company: data.company, copy, bookName })),
    );
    return sendVoucherDocument(reply, html, {
      format: q.format,
      filename: `fine-jv-${scope.vchNo}`,
    });
  });
  app.put('/fine-jv/:vchNo', fineJvBodyRoute(auth, true), async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () => editFineJv(prisma, input(req), (req.params as any).vchNo));
  });
  app.delete(
    '/fine-jv/:vchNo',
    {
      ...auth,
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['expectedVersion'],
          properties: {
            coBook: FINE_JV_BODY_SCHEMA.properties.coBook,
            lcCode: FINE_JV_BODY_SCHEMA.properties.lcCode,
            coYear: FINE_JV_BODY_SCHEMA.properties.coYear,
            expectedVersion: FINE_JV_BODY_SCHEMA.properties.expectedVersion,
          },
        },
      },
    },
    async (req, reply) => {
      if (!guard(req, reply, 'delete')) return;
      return run(reply, 200, () =>
        deleteFineJv(prisma, {
          scope: scopeOf(req),
          vchNo: (req.params as any).vchNo,
          book: body(req).book,
          deleteUser: mainUserOf(req),
          expectedVersion: (req.query as Record<string, string>).expectedVersion,
        }),
      );
    },
  );
}
