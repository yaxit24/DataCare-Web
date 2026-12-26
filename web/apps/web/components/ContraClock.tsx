'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { get } from '../lib/api';
import { weekdayOf } from '../lib/contraKeys';

/**
 * The form's clock, `mTime` of the TR_CONTRA screens, Contra Entry and Fine Jv Entry. A blank form opens with `Now`
 * (CLEAR_DATA, TR_CONTRA.cs:2367-2368), and the save stores VCH_TIME as the voucher date and this clock (:2800-2801), so
 * the box must hold the very clock that is stored. The server is the one clock (desktop-adaptations.md, Business
 * clock): the hook asks it, and a create sends the answer back as `vchTime`.
 *
 * - `time` is blank until the first answer, and again while a new answer is awaited or when the read failed. A blank
 *   clock is not sent, and the server then stamps its own at the save.
 * - `restart` is the blank form that follows a save, a Cancel or a delete: it asks again.
 * - `show` is the clock a reopened voucher was saved with (:2447-2449).
 * - An answer that arrives after a restart or a `show` is dropped, so a slow read never overwrites a reopened voucher.
 */
export function useContraClock(path: '/contra/clock' | '/fine-jv/clock') {
  const [time, setTime] = useState('');
  const latest = useRef(0);
  const issue = useCallback(() => {
    latest.current++;
    const mine = latest.current;
    void get<{ time: string }>(path)
      .then((clock) => {
        if (latest.current === mine) setTime(String(clock.time ?? ''));
      })
      .catch(() => {
        if (latest.current === mine) setTime('');
      });
  }, [path]);
  useEffect(() => {
    issue();
  }, [issue]);
  return {
    time,
    restart: () => {
      setTime('');
      issue();
    },
    show: (clock: string) => {
      latest.current++;
      setTime(clock);
    },
  };
}

/**
 * The Time and Day boxes of the TR_CONTRA header (`mTime` and `mDay`, TR_CONTRA.cs:1126-1143): two read-only boxes right
 * of Vch Date, Time first (x 378 and x 458, the date at x 297). On the desktop they are the last two stops of the tab
 * order (TabIndex 1132 and 1133) and no Enter chain visits them. The web takes them out of the cursor path with
 * `tabIndex` -1, as the Win(2) comparison asks (U212, U216): the shared Enter walk and Tab pass over them. `date`
 * is the date the form was cleared with or the voucher was saved with: a date typed over it leaves Day as it is (:2369).
 */
export function ContraClockBoxes({ time, date }: { time: string; date: string }) {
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
