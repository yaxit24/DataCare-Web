import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  dailyRateDates,
  dailyRateExists,
  dailyRateLabels,
  dailyRateReportHtml,
  DailyRateNotFoundError,
  deleteDailyRate,
  getDailyRate,
  saveDailyRate,
} from '../modules/masters/dailyRate.js';
import { fetchRate, fineRatesOn, itemDayRate } from '../modules/masters/rate.js';
import { itemDayRates } from '../modules/sales/saleDayRates.js';
import {
  sentVersion,
  VoucherVersionConflictError,
  VoucherVersionValidationError,
} from '../modules/vouchers/version.js';
import { sendVoucherDocument } from '../modules/documents/voucherPrint.js';

/** Daily Rate (desktop MS_RATE) routes, extracted from `txn.ts` so its size ceiling keeps falling. */
export interface DailyRateRouteHelpers {
  prisma: any;
  auth: any;
  guard: (
    req: FastifyRequest,
    reply: FastifyReply,
    action: 'view' | 'create' | 'update' | 'delete' | 'print',
  ) => boolean;
  readScope: (req: FastifyRequest) => {
    tenantId: string;
    coCode: string;
    lcCode: string;
    coYear?: string;
  };
  run: (reply: FastifyReply, okCode: number, fn: () => Promise<unknown>) => Promise<unknown>;
  body: (req: FastifyRequest) => Record<string, any>;
  mainUserOf: (req: FastifyRequest) => string;
  formMutationCapabilities: (
    req: FastifyRequest,
    form: string,
  ) => Promise<{ canUpdate: boolean; canDelete: boolean }>;
}

const FORM = 'Cash / Bank/Daily Rate';
const AMOUNT = { type: 'number', minimum: 0 } as const;
/** A rate may be negative: the desktop saves every rate that is not 0 (MS_RATE.cs:1903-1923; DRT-028). */
const RATE = { type: 'number' } as const;
const ROW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['grCode', 'rate'],
  properties: {
    grCode: { type: 'string', minLength: 1, maxLength: 3 },
    touch: AMOUNT,
    taxPct: AMOUNT,
    rate: RATE,
    taxRate: RATE,
    prRate: RATE,
  },
} as const;
const BODY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['date', 'rows'],
  properties: {
    date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
    goldRate: RATE,
    silverRate: RATE,
    prGoldRate: RATE,
    prSilverRate: RATE,
    goldOzRate: RATE,
    silverOzRate: RATE,
    empCode: { type: 'string', maxLength: 3 },
    rows: { type: 'array', maxItems: 500, items: ROW_SCHEMA },
    expectedVersion: { type: 'string', maxLength: 64 },
  },
} as const;
const BODY_KEYS = new Set(Object.keys(BODY_SCHEMA.properties));
const ROW_KEYS = new Set(Object.keys(ROW_SCHEMA.properties));

/** Fastify strips unknown keys by default; a Daily Rate request names every field it sends or is refused. */
async function rejectUnknownFields(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const raw = req.body as Record<string, unknown> | undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const unknown = Object.keys(raw).filter((key) => !BODY_KEYS.has(key));
  if (Array.isArray(raw.rows))
    raw.rows.forEach((row, index) => {
      if (row && typeof row === 'object' && !Array.isArray(row))
        for (const key of Object.keys(row))
          if (!ROW_KEYS.has(key)) unknown.push(`rows[${index}].${key}`);
    });
  if (unknown.length)
    await reply.code(400).send({
      error: 'invalid-input',
      message: `Daily Rate request contains unsupported field(s): ${unknown.join(', ')}`,
    });
}

export function registerDailyRateRoutes(app: FastifyInstance, h: DailyRateRouteHelpers): void {
  const { prisma, auth, guard, readScope, run, body, mainUserOf, formMutationCapabilities } = h;
  const dateOf = (req: FastifyRequest) => String((req.query as any)?.date ?? '');
  const notFound = (reply: FastifyReply, error: unknown) => {
    if (error instanceof DailyRateNotFoundError)
      return reply.code(404).send({ error: error.code, message: error.message });
    throw error;
  };

  // The rate lookup behind the ticker and the sale forms: the session's own location (TR_SALE.cs:12547).
  app.get('/rate', auth, async (req) => {
    const scope = readScope(req);
    const query = (req.query as Record<string, unknown>) || {};
    // G505: the items of a bill with their metal, group and the group's rate of the day (the Sales save question).
    if (query.items) {
      const items = String(query.items).split(',');
      return itemDayRates(prisma, scope, items, String(query.date ?? ''));
    }
    // F1 on an order's rate cell: that day's rate of the item's group for a gram, no other day's (rate.ts).
    if (query.itCode) {
      const date = String(query.date ?? '');
      return /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? itemDayRate(prisma, scope, String(query.itCode), date)
        : { rate: 0 };
    }
    // The fine gold and silver rates an order's old-metal rows use (rate.ts).
    if (query.fine === 'Y') {
      const date = String(query.date ?? '');
      return /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? fineRatesOn(prisma, scope, date)
        : { gold: 0, silver: 0 };
    }
    return fetchRate(
      prisma,
      scope.tenantId,
      scope.coCode,
      String(query.group ?? ''),
      query.date ? String(query.date) : undefined,
      scope.lcCode,
    );
  });
  app.get('/daily-rate', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => getDailyRate(prisma, readScope(req), dateOf(req)));
  });
  // MDI_FORM.cs:11421: today's labels for the session's own company and location. Not behind a form right.
  app.get('/daily-rate/labels', auth, async (req, reply) =>
    run(reply, 200, () => dailyRateLabels(prisma, readScope(req), dateOf(req))),
  );
  app.get('/daily-rate/dates', auth, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => dailyRateDates(prisma, readScope(req)));
  });
  app.post(
    '/daily-rate',
    { ...(auth as object), schema: { body: BODY_SCHEMA }, preValidation: rejectUnknownFields },
    async (req, reply) => {
      if (!guard(req, reply, 'create')) return;
      const b = body(req);
      const scope = readScope(req);
      return run(reply, 201, async () => {
        // MS_RATE.cs:1882-1886: changing a saved day needs edit rights; a new day does not.
        if (
          (await dailyRateExists(prisma, scope, b.date)) &&
          !(await formMutationCapabilities(req, FORM)).canUpdate
        ) {
          await reply
            .code(403)
            .send({ error: 'forbidden', action: 'update', message: 'You Have No Rights.....' });
          return reply;
        }
        return saveDailyRate(prisma, {
          scope,
          date: b.date,
          goldRate: b.goldRate,
          silverRate: b.silverRate,
          prGoldRate: b.prGoldRate,
          prSilverRate: b.prSilverRate,
          goldOzRate: b.goldOzRate,
          silverOzRate: b.silverOzRate,
          empCode: b.empCode,
          mainUser: mainUserOf(req),
          rows: b.rows,
          expectedVersion: sentVersion(b, undefined),
        });
      });
    },
  );
  app.delete('/daily-rate', auth, async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    try {
      return reply
        .code(200)
        .send(
          await deleteDailyRate(
            prisma,
            readScope(req),
            dateOf(req),
            sentVersion(undefined, req.query),
          ),
        );
    } catch (error) {
      if (error instanceof VoucherVersionConflictError)
        return reply.code(409).send({ error: error.code, message: error.message });
      if (error instanceof VoucherVersionValidationError)
        return reply.code(400).send({ error: error.name, message: error.message });
      if (error instanceof Error && error.name === 'DailyRateValidationError')
        return reply.code(400).send({ error: error.name, message: error.message });
      return notFound(reply, error);
    }
  });
  // RateRpt (MS_RATE.cs:1834-1866): print rights are required.
  app.get('/daily-rate/print', auth, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    try {
      const html = await dailyRateReportHtml(prisma, readScope(req), dateOf(req));
      return sendVoucherDocument(reply, html, {
        format: (req.query as any)?.format,
        filename: `daily-rate-${dateOf(req)}`,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'DailyRateValidationError')
        return reply.code(400).send({ error: error.name, message: error.message });
      return notFound(reply, error);
    }
  });
}
