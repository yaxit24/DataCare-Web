'use client';
import { useEffect, useState } from 'react';
import { voucherClock, weekdayOf } from '../lib/voucherClock';

/**
 * The form's clock, `mTime`: blank until the page has mounted, so the server-rendered page and the first client render
 * agree, then `Now`. `restart` sets it to `Now` again, as CLEAR_DATA does (TR_CONTRA.cs:2368); `setTime` shows the
 * clock a reopened voucher was saved with (:2449).
 */
export function useVoucherClock() {
  const [time, setTime] = useState('');
  useEffect(() => setTime(voucherClock()), []);
  return { time, setTime, restart: () => setTime(voucherClock()) };
}

/**
 * The Time and Day boxes of a desktop voucher header (`mTime` and `mDay`, TR_CONTRA.cs:1126-1143): two read-only boxes
 * right of Vch Date, Time first (x 378 and x 458, the date at x 297). The desktop puts them last in the tab order
 * (TabIndex 1132 and 1133) and no Enter chain stops in them, so here they take no cursor (`tabIndex` -1): the shared
 * Enter walk and Tab pass over them. Day is read from the date box, so it follows a date the operator changes.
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
