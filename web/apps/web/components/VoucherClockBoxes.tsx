import { weekdayOf } from '../lib/voucherClock';

/**
 * The Time and Day boxes of a desktop voucher header (`mTime` and `mDay`, TR_CASH.cs:1282-1283, :1364-1381; the Contra and Fine
 * Jv forms draw the same pair, TR_CONTRA.cs:1126-1143): two read-only boxes right of Vch Date, Time first. The desktop puts
 * them last in the tab order (TabIndex 1132 and 1133) and no Enter chain stops in them, so here they take no cursor
 * (`tabIndex` -1): the shared Enter walk and Tab pass over them. Day is read from the date box, so it follows a date the
 * operator changes.
 *
 * Shared by the screens that draw the pair; Cash/Bank (WP-V1F round 2, U204) is the first. The Contra and Fine Jv screens
 * (WP-V2G) keep their own `ContraClockBoxes` with the same markup, and can take this one when both are merged.
 */
export function VoucherClockBoxes({ time, date }: { time: string; date: string }) {
  return (
    <>
      <div className="field">
        <label>Time</label>
        <input aria-label="Time" value={time} readOnly tabIndex={-1} style={{ width: 90 }} />
      </div>
      <div className="field">
        <label>Day</label>
        <input
          aria-label="Day"
          value={weekdayOf(date)}
          readOnly
          tabIndex={-1}
          style={{ width: 110 }}
        />
      </div>
    </>
  );
}
