import type { FastifyReply, FastifyRequest } from 'fastify';
import { toIsoDate } from '@datacare/core';
import { businessWallClock } from '../shared/businessClock.js';
import { voucherTimestamp } from '../vouchers/lifecycle.js';
import { FinanceLifecycleValidationError } from './lifecycle.js';

/**
 * The entry clock of the TR_CONTRA screens, Contra Entry and Fine Jv Entry (U216).
 *
 * The header's Time box is `mTime`: CLEAR_DATA fills it with `Now` as "HH:mm:ss" when the form opens
 * (TR_CONTRA.cs:2367-2368), and the save writes `VCH_TIME = mVchDate.Text + " " + mTime.Text` on every CONTRA_DATA row
 * (:2800-2801, :2868-2869), which the ledger legs copy as ENTRY_TIME (Ac_Ledr.cs:64). What the header shows is what the
 * voucher stores; a reopened voucher shows the clock it was saved with (:2447-2449) and an edit writes it back.
 *
 * The web server is the one clock (B37, B41): it issues the clock a blank form opens with (`entryClock`), and a create
 * that carries it stores it with the voucher date the operator chose (`entryVoucherTime`). An edit keeps the saved
 * clock (`editIdentityTx`), so a request that names a clock on an edit is refused (`refuseEntryClockOnEdit`).
 */

/** `HH:mm:ss`, 24-hour: the body field `vchTime` of a create. */
export const ENTRY_CLOCK_PATTERN = '^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$';
const ENTRY_CLOCK = new RegExp(ENTRY_CLOCK_PATTERN);

/** GET /contra/clock and GET /fine-jv/clock: the shop's clock now, to the second (`Format(Now, "HH:mm:ss")`). */
export function entryClock(instant?: Date): { time: string } {
  return { time: businessWallClock(instant).seconds };
}

/**
 * VCH_TIME of a new voucher dated `date` that carries the clock its form opened with: that day and that clock. No clock
 * (a client that sends none) is `undefined`, and the writer stamps the shop's clock at the save as before.
 *
 * A clock cannot be in the future on today's date: the desktop reads it from the PC clock when the form opens, so it is
 * never ahead of the save. A clock ahead of the shop's now, on the shop's today, is the shop's now (a form opened before
 * midnight and saved after it, on the new day's date, is the one honest case).
 */
export function entryVoucherTime(
  date: Date,
  clock: string | null | undefined,
  instant?: Date,
): Date | undefined {
  if (clock === undefined || clock === null || clock === '') return undefined;
  if (typeof clock !== 'string' || !ENTRY_CLOCK.test(clock))
    throw new FinanceLifecycleValidationError(
      `entry clock must be HH:mm:ss (got ${String(clock)})`,
    );
  const now = businessWallClock(instant);
  return voucherTimestamp(
    date,
    toIsoDate(date) === now.date && clock > now.seconds ? now.time : clock,
  );
}

/**
 * A PUT that names `vchTime` is refused: an edit keeps the clock the voucher was saved with (TR_CONTRA.cs:2447-2449,
 * :2800-2801), so the field would be silently ignored.
 */
export function refuseEntryClockOnEdit(screen: string) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const raw = req.body;
    if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'vchTime' in raw)
      await reply.code(400).send({
        error: 'invalid-input',
        message: `${screen} edit contains unsupported field(s): vchTime (an edit keeps the clock the voucher was saved with)`,
      });
  };
}
