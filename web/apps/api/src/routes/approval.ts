import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { approvalBillHtml, ApprovalBillNotFoundError } from '../modules/tour/approvalBill.js';
import {
  ApprovalNotFoundError,
  approvalPrintBook,
  deleteTour,
  deleteTourReturn,
  editTour,
  editTourReturn,
  getApproval,
  tourIssue,
  tourLines,
  tourReturn,
} from '../modules/tour/tour.js';
import {
  approvalExportSheet,
  approvalPendingTags,
  approvalReturnSource,
  approvalTagImage,
  approvalVoucherList,
  pendingApprovalIssues,
} from '../modules/tour/approvalHelp.js';
import { parsePartReturnAck } from '../modules/tour/approvalPartReturn.js';
import { approvalDesignHelp, approvalEntryHelps } from '../modules/tour/approvalEntry.js';
import { readApprovalTagRate } from '../modules/tour/approvalTagRate.js';
import { renderXlsx } from '../modules/reports/xlsx.js';
import { formatVoucherNo, type VoucherScope } from '../modules/vouchers/numbering.js';
import { OWN_VALUES_SCHEMA } from '../modules/shopConfig/ownValues.js';
import { resolvePrintScope, sendVoucherDocument } from '../modules/documents/voucherPrint.js';

/** Approval Isu/Approval Rtn (TR_APR_ISU) routes, kept out of the size-capped txn.ts. */
export interface ApprovalRouteHelpers {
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

const SERIAL = { type: 'number', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } as const;
const STABLE_SERIAL = {
  type: 'integer',
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
} as const;
const PCS = { type: 'number', minimum: 0, maximum: 999_999_999.999 } as const;
const WEIGHT = { type: 'number', minimum: 0, maximum: 99_999_999_999.999 } as const;
const PERCENT = { type: 'number', minimum: 0, maximum: 99_999.9999 } as const;
const MONEY = { type: 'number', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } as const;
const text = (maxLength: number) => ({ type: 'string', maxLength }) as const;
const STONE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['itCode'],
  properties: {
    isrNo: STABLE_SERIAL,
    // An empty item is refused by the save, which names its line (approvalTypes.ts).
    itCode: text(5),
    dmCode: text(8),
    dmName: text(50),
    dmSize: text(20),
    dmSfNo: text(20),
    dmLeb: text(15),
    dmColor: text(15),
    dmOrigin: text(20),
    dmRemark: text(20),
    pcs: PCS,
    grossWt: WEIGHT,
    pcsWt: WEIGHT,
    karigarWt: WEIGHT,
    conPct: PERCENT,
    karigarLessPct: PERCENT,
    karigarConPct: PERCENT,
    karigarConWt: WEIGHT,
    rateType: text(1),
    rate: MONEY,
    amount: MONEY,
    lbrRate: MONEY,
    lbrAmount: MONEY,
    netAmount: MONEY,
    conWt: WEIGHT,
    karigarRate: MONEY,
    karigarAmount: MONEY,
    karigarLabourRate: MONEY,
    karigarLabourAmount: MONEY,
    karigarNetAmount: MONEY,
    itType: text(1),
  },
} as const;

const LINE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['itCode'],
  properties: {
    oldSrNo: STABLE_SERIAL,
    origSrNo: STABLE_SERIAL,
    vchSrno: SERIAL,
    // An empty item is refused by the save, which names its line (approvalTypes.ts).
    itCode: text(5),
    // The saved voucher's row carries its item's name; a request may echo it, the save ignores it.
    itName: text(150),
    tagNo: text(15),
    pcs: PCS,
    grossWt: WEIGHT,
    netWt: WEIGHT,
    touch: PERCENT,
    fineWt: WEIGHT,
    lotNo: text(15),
    itmColor: text(15),
    tagCost: MONEY,
    hallmarkId2: text(10),
    hallmarkId3: text(10),
    hallmarkId4: text(10),
    hallmarkIdWt: WEIGHT,
    hallmarkId2Wt: WEIGHT,
    hallmarkId3Wt: WEIGHT,
    hallmarkId4Wt: WEIGHT,
    adjustGrossWt: WEIGHT,
    adjustNetWt: WEIGHT,
    lessTouch: PERCENT,
    lossWt: WEIGHT,
    remark: text(255),
    isuAcName: text(50),
    metalColor: text(15),
    isuAcCode: text(8),
    tblCode: text(3),
    designNo: text(20),
    itmSize: text(20),
    huid: text(10),
    bagWt: WEIGHT,
    lessWt: WEIGHT,
    ghtWt: WEIGHT,
    westPct: PERCENT,
    labourPct: PERCENT,
    labourType: text(1),
    labourRate: MONEY,
    labourAmount: MONEY,
    otherAmount: MONEY,
    rate: MONEY,
    amount: MONEY,
    mrp: MONEY,
    discountPct: PERCENT,
    discountAmount: MONEY,
    // ART-010: the Net cell of an imported row still as the import set it (TR_APR_ISU.cs:7750-7753).
    netAsImported: { type: 'boolean' },
    // A discount above the row's amounts gives a net below 0, which the desktop saves (TR_APR_ISU.cs:3942, B353).
    netAmount: { ...MONEY, minimum: -Number.MAX_SAFE_INTEGER },
    itType: text(1),
    karigarNetWt: WEIGHT,
    karigarTouch: PERCENT,
    karigarWestPct: PERCENT,
    karigarFine: WEIGHT,
    karigarName: text(5),
    rateType: text(1),
    prCode: text(2),
    isuNo: { type: 'string', pattern: '^[0-9]{0,8}$' },
    isuYrcd: text(10),
    isuDbcd: text(3),
    isuLcCode: text(2),
    isuSrNo: SERIAL,
    designImageId: text(50),
    stones: { type: 'array', maxItems: 200, items: STONE_SCHEMA },
    own: OWN_VALUES_SCHEMA,
  },
} as const;

const COMMON_PROPERTIES = {
  coBook: { type: 'string', minLength: 1, maxLength: 3 },
  lcCode: { type: 'string', minLength: 1, maxLength: 2 },
  coYear: { type: 'string', pattern: '^[0-9]{4}-[0-9]{4}$' },
  vchDate: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
  partyAc: { type: 'string', maxLength: 8 },
  empCode: { type: 'string', maxLength: 3 },
  vchDesc: { type: 'string', maxLength: 255 },
  expectedVersion: { type: 'string', pattern: '^[0-9a-f]{64}$' },
  own: OWN_VALUES_SCHEMA,
  // No lines: an opened voucher saved with every row taken off (TR_APR_ISU.cs:6101-6142); a new voucher refuses them.
  lines: { type: 'array', minItems: 0, maxItems: 200, items: LINE_SCHEMA },
} as const;
const ISSUE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook', 'lines'],
  properties: COMMON_PROPERTIES,
} as const;
/** The operator's Yes to a row that brings back less than went out (approvalPartReturn.ts). */
const PART_RETURN_ACK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['issueKey', 'restPcs', 'restGross', 'restNet'],
  properties: {
    issueKey: { type: 'string', maxLength: 40 },
    restPcs: PCS,
    restGross: WEIGHT,
    restNet: WEIGHT,
  },
} as const;
const RETURN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  // The voucher's Isu No is optional: a return scanned across the party's issues carries each line's source
  // (TR_APR_ISU.cs:4749, :6133, :6174-6237).
  required: ['coBook', 'lines'],
  properties: {
    ...COMMON_PROPERTIES,
    origBook: { type: 'string', minLength: 1, maxLength: 3 },
    origYear: { type: 'string', pattern: '^[0-9]{4}-[0-9]{4}$' },
    origVchNo: {
      anyOf: [
        // A return scanned across the party's issues has no Isu No (TR_APR_ISU.cs:4749, :6133).
        { type: 'string', pattern: '^[0-9]{0,8}$' },
        { type: 'number', minimum: 1, maximum: 99_999_999 },
      ],
    },
    partReturnAck: { type: 'array', maxItems: 200, items: PART_RETURN_ACK_SCHEMA },
  },
} as const;
const PARAMS = {
  type: 'object',
  additionalProperties: false,
  required: ['vchNo'],
  properties: { vchNo: { type: 'string', pattern: '^[0-9]{1,8}$' } },
} as const;
const BOOK_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook'],
  properties: { coBook: { type: 'string', minLength: 1, maxLength: 3 } },
} as const;
const VCH = { type: 'string', pattern: '^[0-9]{1,8}$' } as const;
const SOURCE_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook', 'isuBook', 'isuNo'],
  properties: {
    ...BOOK_QUERY.properties,
    isuBook: { type: 'string', minLength: 1, maxLength: 3 },
    isuYear: { type: 'string', pattern: '^[0-9]{4}-[0-9]{4}$' },
    isuNo: VCH,
  },
} as const;
const PENDING_TAGS_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook', 'partyAc'],
  properties: {
    ...BOOK_QUERY.properties,
    partyAc: { type: 'string', maxLength: 8 },
    tagNo: { type: 'string', maxLength: 15 },
    isuBook: { type: 'string', maxLength: 3 },
    isuYear: { type: 'string', pattern: '^([0-9]{4}-[0-9]{4})?$' },
    isuNo: { type: 'string', pattern: '^[0-9]{0,8}$' },
  },
} as const;
const TAG_RATE_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook', 'tagNo', 'vchDate'],
  properties: {
    ...BOOK_QUERY.properties,
    tagNo: { type: 'string', minLength: 1, maxLength: 15 },
    vchSrno: { type: 'string', pattern: '^[0-9]{0,20}$' },
    vchDate: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
    rateType: { type: 'string', maxLength: 1 },
    rowMrp: { type: 'string', pattern: '^-?[0-9]{0,12}(\\.[0-9]{0,4})?$' },
    partyAc: { type: 'string', maxLength: 8 },
  },
} as const;
const IMAGE_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook'],
  properties: {
    ...BOOK_QUERY.properties,
    tagNo: { type: 'string', maxLength: 15 },
    vchSrno: { type: 'string', pattern: '^[0-9]{1,15}$' },
    designNo: { type: 'string', maxLength: 20 },
    designImageId: { type: 'string', maxLength: 50 },
  },
} as const;
/** btnExel exports the grid on the screen, saved or not (TR_APR_ISU.cs:8194-8245). */
const EXPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook', 'lines'],
  properties: {
    coBook: { type: 'string', minLength: 1, maxLength: 3 },
    lines: { type: 'array', minItems: 0, maxItems: 200, items: LINE_SCHEMA },
  },
} as const;
const DESIGN_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook', 'itCode'],
  properties: { ...BOOK_QUERY.properties, itCode: { type: 'string', maxLength: 5 } },
} as const;
const DELETE_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook', 'expectedVersion'],
  properties: {
    ...BOOK_QUERY.properties,
    expectedVersion: { type: 'string', pattern: '^[0-9a-f]{64}$' },
  },
} as const;
const PRINT_QUERY = {
  type: 'object',
  additionalProperties: false,
  required: ['coBook'],
  properties: {
    ...BOOK_QUERY.properties,
    format: { type: 'string', enum: ['html', 'pdf'] },
    copy: { type: 'string', enum: ['O', 'D', 'T'] },
  },
} as const;

type BodySchema = typeof ISSUE_SCHEMA | typeof RETURN_SCHEMA | typeof EXPORT_SCHEMA;
const bodyKeys = (schema: BodySchema) => new Set(Object.keys(schema.properties));
const lineKeys = new Set(Object.keys(LINE_SCHEMA.properties));
const stoneKeys = new Set(Object.keys(STONE_SCHEMA.properties));

function unknownFields(raw: unknown, schema: BodySchema): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const body = raw as Record<string, unknown>;
  const unknown = Object.keys(body).filter((key) => !bodyKeys(schema).has(key));
  if (!Array.isArray(body.lines)) return unknown;
  body.lines.forEach((line, lineIndex) => {
    if (!line || typeof line !== 'object' || Array.isArray(line)) return;
    const record = line as Record<string, unknown>;
    for (const key of Object.keys(record))
      if (!lineKeys.has(key)) unknown.push(`lines[${lineIndex}].${key}`);
    if (Array.isArray(record.stones))
      record.stones.forEach((stone, stoneIndex) => {
        if (!stone || typeof stone !== 'object' || Array.isArray(stone)) return;
        for (const key of Object.keys(stone))
          if (!stoneKeys.has(key)) unknown.push(`lines[${lineIndex}].stones[${stoneIndex}].${key}`);
      });
  });
  return unknown;
}

function trimStoneItemCodes(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.lines)) return [];
  const missing: string[] = [];
  body.lines.forEach((line, lineIndex) => {
    if (!line || typeof line !== 'object' || Array.isArray(line)) return;
    const stones = (line as Record<string, unknown>).stones;
    if (!Array.isArray(stones)) return;
    stones.forEach((stone, stoneIndex) => {
      if (!stone || typeof stone !== 'object' || Array.isArray(stone)) return;
      const record = stone as Record<string, unknown>;
      if (typeof record.itCode !== 'string') return;
      record.itCode = record.itCode.trim();
      if (!record.itCode) missing.push(`row ${lineIndex + 1}, stone ${stoneIndex + 1}`);
    });
  });
  return missing;
}

const bodyRoute = (auth: unknown, schema: BodySchema) => ({
  ...(auth as object),
  schema: { body: schema },
  preValidation: async (req: FastifyRequest, reply: FastifyReply) => {
    const missingStoneCodes = trimStoneItemCodes(req.body);
    if (missingStoneCodes.length)
      return reply.code(400).send({
        error: 'invalid-input',
        message: `Please Insert ItCode of the stone item and try (${missingStoneCodes.join('; ')})`,
      });
    const unknown = unknownFields(req.body, schema);
    if (unknown.length)
      return reply.code(400).send({
        error: 'invalid-input',
        message: `Approval request contains unsupported field(s): ${unknown.join(', ')}`,
      });
  },
});
const paramRoute = (auth: unknown, query: object) => ({
  ...(auth as object),
  schema: { params: PARAMS, querystring: query },
});

export function registerApprovalRoutes(app: FastifyInstance, h: ApprovalRouteHelpers): void {
  const { prisma, auth, guard, scopeOf, readScope, run, body, mainUserOf, standardDocumentCopy } =
    h;
  const issueInput = (req: FastifyRequest) => {
    const b = body(req);
    return {
      scope: scopeOf(req),
      vchDate: b.vchDate,
      partyAc: b.partyAc,
      empCode: b.empCode,
      vchDesc: b.vchDesc,
      expectedVersion: b.expectedVersion,
      own: b.own,
      lines: b.lines,
    };
  };
  const returnInput = (req: FastifyRequest) => {
    const b = body(req);
    return {
      ...issueInput(req),
      origBook: b.origBook,
      origYear: b.origYear,
      origVchNo: b.origVchNo,
      partReturnAck: parsePartReturnAck(b.partReturnAck),
    };
  };
  const no = (req: FastifyRequest) => (req.params as { vchNo: string }).vchNo;

  app.post('/tour/issue', bodyRoute(auth, ISSUE_SCHEMA), async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    return run(reply, 201, () =>
      tourIssue(prisma, { ...issueInput(req), mainUser: mainUserOf(req) }),
    );
  });
  app.get('/tour/:vchNo', paramRoute(auth, BOOK_QUERY), async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => getApproval(prisma, scopeOf(req), 'issue', no(req)));
  });
  app.put('/tour/:vchNo', bodyRoute(auth, ISSUE_SCHEMA), async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      editTour(prisma, { ...issueInput(req), mainUser: mainUserOf(req) }, no(req)),
    );
  });
  app.delete('/tour/:vchNo', paramRoute(auth, DELETE_QUERY), async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    return run(reply, 200, () =>
      deleteTour(prisma, {
        scope: scopeOf(req),
        vchNo: no(req),
        expectedVersion: (req.query as any).expectedVersion,
        deleteUser: mainUserOf(req),
      }),
    );
  });
  app.get('/tour/:vchNo/lines', paramRoute(auth, BOOK_QUERY), async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => tourLines(prisma, scopeOf(req), no(req)));
  });

  app.post('/tour/return', bodyRoute(auth, RETURN_SCHEMA), async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    return run(reply, 201, () =>
      tourReturn(prisma, { ...returnInput(req), mainUser: mainUserOf(req) }),
    );
  });
  app.get('/tour/return/:vchNo', paramRoute(auth, BOOK_QUERY), async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => getApproval(prisma, scopeOf(req), 'return', no(req)));
  });
  app.put('/tour/return/:vchNo', bodyRoute(auth, RETURN_SCHEMA), async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      editTourReturn(prisma, { ...returnInput(req), mainUser: mainUserOf(req) }, no(req)),
    );
  });
  app.delete('/tour/return/:vchNo', paramRoute(auth, DELETE_QUERY), async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    return run(reply, 200, () =>
      deleteTourReturn(prisma, {
        scope: scopeOf(req),
        vchNo: no(req),
        expectedVersion: (req.query as any).expectedVersion,
        deleteUser: mainUserOf(req),
      }),
    );
  });

  const print = (kind: 'issue' | 'return') => async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'print')) return;
    const query = req.query as any;
    const copy = standardDocumentCopy(query.copy, reply);
    if (copy === null) return reply;
    let voucherNo: string;
    try {
      voucherNo = formatVoucherNo(no(req));
    } catch (error) {
      return reply
        .code(400)
        .send({ error: 'invalid-voucher-number', message: (error as Error).message });
    }
    const scope = resolvePrintScope(reply, readScope(req), voucherNo);
    if (!scope) return reply;
    try {
      await approvalPrintBook(prisma, scope, kind);
      const html = await approvalBillHtml(prisma, scope, voucherNo, copy ?? undefined);
      return sendVoucherDocument(reply, html, {
        format: query.format,
        filename: `approval-${kind}-${voucherNo}`,
      });
    } catch (error) {
      if (error instanceof ApprovalNotFoundError || error instanceof ApprovalBillNotFoundError)
        return reply.code(404).send({ error: 'approval-not-found', message: error.message });
      if (error instanceof Error && /ValidationError$/.test(error.name))
        return reply.code(400).send({ error: error.name, message: error.message });
      throw error;
    }
  };
  app.get('/tour/:vchNo/print', paramRoute(auth, PRINT_QUERY), print('issue'));
  app.get('/tour/return/:vchNo/print', paramRoute(auth, PRINT_QUERY), print('return'));

  // The grids' column setup and the user's employee (TR_APR_ISU.cs:2505-2523, :3287-3311, :5754-5758), and F1 in the
  // Design cell (:4403-4473), for each menu under its own right.
  const entryHelps = (kind: 'issue' | 'return') => (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => approvalEntryHelps(prisma, scopeOf(req), kind, mainUserOf(req)));
  };
  const designHelp = (kind: 'issue' | 'return') => (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () =>
      approvalDesignHelp(prisma, scopeOf(req), kind, String((req.query as any).itCode ?? '')),
    );
  };
  const bookQuery = { ...auth, schema: { querystring: BOOK_QUERY } };
  const designQuery = { ...auth, schema: { querystring: DESIGN_QUERY } };
  app.get('/tour/entry-helps', bookQuery, entryHelps('issue'));
  app.get('/tour/return/entry-helps', bookQuery, entryHelps('return'));
  app.get('/tour/design-help', designQuery, designHelp('issue'));
  app.get('/tour/return/design-help', designQuery, designHelp('return'));

  // B249: the ItRate a tag pick takes from the rate master (TR_APR_ISU.cs:5073-5111, approvalTagRate.ts).
  app.get(
    '/tour/tag-rate',
    { ...auth, schema: { querystring: TAG_RATE_QUERY } },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      const q = req.query as Record<string, string | undefined>;
      return run(reply, 200, () =>
        readApprovalTagRate(prisma, scopeOf(req), {
          tagNo: q.tagNo ?? '',
          vchSrno: q.vchSrno,
          vchDate: q.vchDate ?? '',
          rateType: q.rateType,
          rowMrp: q.rowMrp,
          partyAc: q.partyAc,
        }),
      );
    },
  );
  // F1 on Vch No (BtnF1_Click, TR_APR_ISU.cs:6906-6933).
  app.get('/tour/list', { ...auth, schema: { querystring: BOOK_QUERY } }, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    return run(reply, 200, () => approvalVoucherList(prisma, scopeOf(req), 'issue'));
  });
  app.get(
    '/tour/return/list',
    { ...auth, schema: { querystring: BOOK_QUERY } },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      return run(reply, 200, () => approvalVoucherList(prisma, scopeOf(req), 'return'));
    },
  );
  // F1 on Isu No (btnIsuNo_Click, TR_APR_ISU.cs:7572-7589).
  app.get(
    '/tour/return/pending-issues',
    { ...auth, schema: { querystring: BOOK_QUERY } },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      return run(reply, 200, () => pendingApprovalIssues(prisma, scopeOf(req)));
    },
  );
  // Enter on Isu No (tIsuNo_KeyDown, TR_APR_ISU.cs:7599-7774).
  app.get(
    '/tour/return/source',
    { ...auth, schema: { querystring: SOURCE_QUERY } },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      const q = req.query as Record<string, string>;
      return run(reply, 200, () =>
        approvalReturnSource(prisma, scopeOf(req), {
          book: q.isuBook!,
          year: q.isuYear ?? '',
          vchNo: q.isuNo!,
        }),
      );
    },
  );
  // The return grid's Tag No cell (TR_APR_ISU.cs:4741-4876).
  app.get(
    '/tour/return/pending-tags',
    { ...auth, schema: { querystring: PENDING_TAGS_QUERY } },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return;
      const q = req.query as Record<string, string | undefined>;
      return run(reply, 200, () =>
        approvalPendingTags(prisma, scopeOf(req), {
          partyAc: q.partyAc ?? '',
          tagNo: q.tagNo,
          issue:
            q.isuBook && q.isuNo
              ? { book: q.isuBook, year: q.isuYear ?? '', vchNo: q.isuNo }
              : undefined,
        }),
      );
    },
  );

  // btnExel_Click (TR_APR_ISU.cs:8194-8290): the grid on the screen, saved or not, behind the print right. The sheet
  // comes back as base64 in JSON so the screen downloads it through the shared API client.
  const exportXlsx =
    (kind: 'issue' | 'return') => async (req: FastifyRequest, reply: FastifyReply) => {
      if (!guard(req, reply, 'print')) return;
      return run(reply, 200, async () => {
        await approvalPrintBook(prisma, scopeOf(req), kind);
        const title = kind === 'issue' ? 'Approval Issu' : 'Approval Rtn';
        const lines = (body(req).lines ?? []) as Parameters<typeof approvalExportSheet>[1];
        const out = await renderXlsx(
          [approvalExportSheet(title, lines)],
          `approval-${kind}-${String(body(req).coBook)}`,
        );
        return {
          fileName: out.fileName,
          contentType: out.contentType,
          data: out.buffer.toString('base64'),
        };
      });
    };
  app.post('/tour/excel', bodyRoute(auth, EXPORT_SCHEMA), exportXlsx('issue'));
  app.post('/tour/return/excel', bodyRoute(auth, EXPORT_SCHEMA), exportXlsx('return'));

  // PicImage (MSG_RowColChange, TR_APR_ISU.cs:7033-7177): the selected line's design or tag picture.
  const image = (kind: 'issue' | 'return') => async (req: FastifyRequest, reply: FastifyReply) => {
    if (!guard(req, reply, 'view')) return;
    const q = req.query as Record<string, string | undefined>;
    try {
      const rec = await approvalTagImage(prisma, scopeOf(req), kind, {
        tagNo: q.tagNo ?? '',
        vchSrno: Number(q.vchSrno ?? 0),
        designNo: q.designNo,
        designImageId: q.designImageId,
      });
      if (!rec) return reply.code(404).send({ error: 'tag-image-not-found' });
      return reply
        .header('content-type', rec.mimeType)
        .header('cache-control', 'no-store')
        .send(rec.bytes);
    } catch (error) {
      if (error instanceof Error && /ValidationError$/.test(error.name))
        return reply.code(400).send({ error: error.name, message: error.message });
      throw error;
    }
  };
  app.get('/tour/image', { ...auth, schema: { querystring: IMAGE_QUERY } }, image('issue'));
  app.get('/tour/return/image', { ...auth, schema: { querystring: IMAGE_QUERY } }, image('return'));
}
