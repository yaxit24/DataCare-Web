'use client';
import { useEffect, useRef } from 'react';
import { ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';

/**
 * TR_AC_OPBL.cs:2246 runs OpStk_Val() when the form loads: the opening of each balance group's closing account is
 * moved to its opening account by a contra voucher of book 017 (TR_AC_OPBL.cs:3314-3360). A company with more than one
 * location is asked first (:3319-3322, Yes/No) and No leaves everything as it was. The desktop shows no result.
 */
type ContraOpening = { needsConfirmation: boolean; message?: string };

export function useOpeningContra(onError: (text: string) => void): void {
  const { post } = useScreenApi();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        let out = await post<ContraOpening>('/ac-opbl/contra-opening', {});
        if (out.needsConfirmation) {
          if (!window.confirm(out.message ?? '')) return;
          out = await post<ContraOpening>('/ac-opbl/contra-opening', { confirmed: true });
        }
      } catch (e) {
        // A user without the right to write openings simply does not get the contra opening (the 403 has no screen text).
        if (e instanceof ApiError && e.status === 403) return;
        onError(e instanceof ApiError ? e.body?.message || e.message : 'failed');
      }
    })();
    // The screen loads once; the error callback of that render is the one wanted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
