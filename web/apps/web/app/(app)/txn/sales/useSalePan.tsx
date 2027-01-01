'use client';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';

/**
 * SAL-451: after the save's "Please Insert Party PanNo in Party mast..." the desktop shows a PAN box with the cursor in it
 * (TR_SALE.cs:14958-14962). Enter with a number writes it to the party, says "Pancard is Update...", hides the box and
 * goes to Save (:20367-20378). It stands over the form above the action bar (`desk-saved`): under the form it was out of
 * sight (B450).
 */
export function useSalePan(acCode: string, onError: (message: string) => void) {
  const { post } = useScreenApi();
  const [pan, setPan] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const shown = pan !== null;
  useEffect(() => {
    if (shown) box.current?.focus();
  }, [shown]);
  // Another party: the refusal was the last one's.
  useEffect(() => setPan(null), [acCode]);
  const save = async () => {
    if (!pan?.trim()) return;
    try {
      await post('/sales/party-pan', { acCode, pan: pan.trim() });
      window.alert('Pancard is Update...');
      setPan(null);
      onError('');
      document.querySelector<HTMLButtonElement>('.voucher-actions [data-mnemonic="save"]')?.focus();
    } catch (e) {
      onError(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    }
  };
  return {
    /** The save's refusal: opens the box when it asks for the PAN. */
    refused: (message: string) => {
      if (message.startsWith('Please Insert Party PanNo')) setPan('');
    },
    hide: () => setPan(null),
    node: shown ? (
      <div
        className="panel desk-saved field"
        style={{ width: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6 }}
      >
        <label htmlFor="sales-party-pan">Pan No</label>
        <input
          id="sales-party-pan"
          ref={box}
          value={pan}
          maxLength={12}
          onChange={(e) => setPan(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void save();
          }}
        />
      </div>
    ) : null,
  };
}
