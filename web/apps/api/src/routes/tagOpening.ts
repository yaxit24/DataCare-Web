import type { FastifyInstance } from 'fastify';
import { renderXlsx } from '../modules/reports/xlsx.js';
import type { CrmRouteHelpers } from './crm.js';
import {
  tagOpeningItems,
  tagOpeningStockItem,
  tagRowUse,
} from '../modules/stock/tagOpeningLinks.js';
import { renumberTagOpening } from '../modules/stock/tagOpeningRenumber.js';
import { tagRenumberListHtml } from '../modules/stock/tagRenumberList.js';
import { sendVoucherDocument } from '../modules/documents/voucherPrint.js';
import { requiredVersion } from '../modules/vouchers/version.js';
import {
  TAG_CELL_HELPS,
  tagCellHelp,
  tagLot,
  type TagCellHelp,
} from '../modules/stock/tagOpeningHelps.js';

const SHEET_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headers', 'rows'],
  properties: {
    headers: {
      type: 'array',
      minItems: 1,
      maxItems: 80,
      items: { type: 'string', maxLength: 40 },
    },
    rows: {
      type: 'array',
      maxItems: 1000,
      items: { type: 'array', maxItems: 80, items: { type: ['string', 'number'], maxLength: 200 } },
    },
  },
} as const;

/**
 * Tag Opening / Only Tag Entry screen helps (WP-M2), beside the voucher routes in txn.ts, under the same
 * 'Inventory/Tag Opening' rights.
 */
export function registerTagOpeningRoutes(app: FastifyInstance, h: CrmRouteHelpers): void {
  const { prisma, auth, guard, scopeOf, run } = h;
  // One route for the item box and its help: with `itCode` the item's name, stock balance and master proposals (U17,
  // TR_TAG_OPBL.cs:12384-12432, :8183-8236); without it the help list narrowed by Item Type (U21, :10137-10146, :8102).
  app.get('/stock/tag-opening/items', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'view')) return;
    const q = (req.query as any) ?? {};
    // The helps of the counter, KrCod, Design, OrdNo and Lot No boxes, and the lot itself (TOP-011, 030, 032, 033, 046).
    if (q.lot != null) return run(reply, 200, () => tagLot(prisma, scopeOf(req), String(q.lot)));
    if (TAG_CELL_HELPS.has(String(q.kind)))
      return run(reply, 200, () =>
        tagCellHelp(prisma, scopeOf(req), q.kind as TagCellHelp, {
          itCode: q.itCode == null ? '' : String(q.itCode),
        }),
      );
    return run(reply, 200, () =>
      q.itCode != null
        ? tagOpeningStockItem(prisma, scopeOf(req), {
            itCode: String(q.itCode),
            vchDate: q.vchDate == null ? undefined : String(q.vchDate),
          })
        : tagOpeningItems(prisma, scopeOf(req), {
            q: q.q == null ? '' : String(q.q),
            itType: q.itType == null ? '' : String(q.itType),
            limit: Number(q.limit) || 20,
            // The help dialog asks for every row (LookupPicker, `help=Y`).
            help: q.help === 'Y',
          }),
    );
  });
  // B18: Ctrl+D on a row of an opened voucher needs the delete right and refuses a tag another voucher issued
  // (TR_TAG_OPBL.cs:7671-7682).
  app.get('/stock/tag-opening/:vchNo/tag-use', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'delete')) return;
    const q = (req.query as any) ?? {};
    return run(reply, 200, () =>
      tagRowUse(prisma, scopeOf(req), {
        tagNo: String(q.tagNo ?? ''),
        vchSrno: Number(q.vchSrno) || 0,
      }),
    );
  });
  // TOP-088: BtnTagReNumber_Click (TR_TAG_OPBL.cs:13085-13148).
  app.post('/stock/tag-opening/:vchNo/renumber', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'update')) return;
    return run(reply, 200, () =>
      renumberTagOpening(prisma, {
        scope: scopeOf(req),
        vchNo: (req.params as any).vchNo,
        expectedVersion: requiredVersion((req.body as any)?.expectedVersion),
      }),
    );
  });
  // U358: the list of new and old numbers, TagReNumberVch.rpt (TR_TAG_OPBL.cs:13208-13217).
  app.get('/stock/tag-opening/:vchNo/renumber/print', auth as any, async (req, reply) => {
    if (!guard(req, reply, 'print')) return;
    const vchNo = (req.params as any).vchNo;
    try {
      const html = await tagRenumberListHtml(prisma, { ...scopeOf(req), vchNo });
      if (!html) return reply.code(404).send({ error: 'tag-opening-not-found' });
      return sendVoucherDocument(reply, html, {
        format: (req.query as any)?.format,
        filename: `tag-renumber-${vchNo}`,
      });
    } catch (error) {
      return run(reply, 200, () => Promise.reject(error));
    }
  });
  // BtnExel_Click (TR_TAG_OPBL.cs:12633-12981; TOP-087): the captions and rows of the grid on the screen, saved or not, as
  // TagEntry.xlsx, behind the print right. Base64 in JSON, as the Approval sheet, for the shared API client.
  app.post(
    '/stock/tag-opening/excel',
    { ...(auth as any), schema: { body: SHEET_SCHEMA } },
    async (req, reply) => {
      if (!guard(req, reply, 'view')) return; // and the print right, routePolicy PRINT_ROUTES
      const { headers, rows } = req.body as {
        headers: string[];
        rows: Array<Array<string | number>>;
      };
      return run(reply, 200, async () => {
        const out = await renderXlsx(
          [
            {
              name: 'TagEntry',
              columns: headers.map((header, at) => ({
                header,
                key: `c${at}`,
                type: rows.some((row) => typeof row[at] === 'number') ? 'number' : 'text',
              })),
              rows: rows.map((row) =>
                Object.fromEntries(headers.map((_, at) => [`c${at}`, row[at] ?? ''])),
              ),
            },
          ],
          'TagEntry',
        );
        return {
          fileName: 'TagEntry.xlsx',
          contentType: out.contentType,
          data: out.buffer.toString('base64'),
        };
      });
    },
  );
}
