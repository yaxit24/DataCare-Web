import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  importAddresses,
  importParties,
  importProductsAndGroups,
} from '../modules/masters/excelImport.js';
import { ExcelReadValidationError, MAX_EXCEL_BYTES } from '../modules/shared/excelSheet.js';
import type { registerPartyMasterRoutes } from './partyMaster.js';

/** The base64 of the largest accepted file, plus room for the JSON around it. */
const BODY_LIMIT = Math.ceil((MAX_EXCEL_BYTES * 4) / 3) + 64 * 1024;

/**
 * Exel Import of the Address, Party and Item masters: the browser sends the chosen file as base64. The desktop's button
 * checks no right beyond the screen's own (MS_ADD_MAST.cs:4628-4660), so it is a create, as a new entry of the screen is.
 */
export function registerMasterExcelImportRoutes(
  app: FastifyInstance,
  h: Parameters<typeof registerPartyMasterRoutes>[1],
): void {
  const { prisma, auth, guard, scopeOf, run, body, mainUserOf } = h;
  const options = { ...(auth as any), bodyLimit: BODY_LIMIT };
  const fileOf = (req: FastifyRequest): Uint8Array => {
    const { data } = body(req) as { data?: unknown };
    if (typeof data !== 'string' || !data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
      throw new ExcelReadValidationError('Choose the Excel file.');
    return Buffer.from(data, 'base64');
  };
  const scope = (req: FastifyRequest) => {
    const s = scopeOf(req) as any;
    return { tenantId: s.tenantId, coCode: s.coCode, lcCode: s.lcCode, coYear: s.coYear };
  };
  app.post('/masters/address-master/excel-import', options, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    return run(reply, 200, async () => importAddresses(prisma, scope(req), fileOf(req)));
  });
  app.post('/masters/party-master/excel-import', options, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    return run(reply, 200, async () =>
      importParties(prisma, scope(req), mainUserOf(req), fileOf(req)),
    );
  });
  app.post('/masters/item-master/excel-import', options, async (req, reply) => {
    if (!guard(req, reply, 'create')) return;
    return run(reply, 200, async () => importProductsAndGroups(prisma, scope(req), fileOf(req)));
  });
}
