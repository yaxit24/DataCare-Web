'use client';
import { useCallback, useRef, useState } from 'react';
import { get, post } from '../lib/api';

const LIMIT = 4 * 1024 * 1024;

/**
 * SOR-269: the picture of a row chosen before the order is saved (BtnImgS_Click, TR_SALE_ORD.cs:11468-11541). The desktop
 * writes the file at once under the row's design number and the order's number; here the order has no number yet, so the
 * picture waits with the row and is stored right after the save, through the saved order's own picture route.
 */
export function useNewOrderPictures() {
  const files = useRef(new Map<string, File>());
  const [, redraw] = useState(0);
  const put = (clientKey: string, file: File | null) => {
    if (file) files.current.set(clientKey, file);
    else files.current.delete(clientKey);
    redraw((count) => count + 1);
  };
  /** One function for the screen's life: the form's reset depends on it. */
  const clear = useCallback(() => files.current.clear(), []);
  return {
    of: (clientKey: string) => files.current.get(clientKey),
    put,
    clear,
    /** Stores the waiting pictures on the saved order's rows; answers the reason when one could not be stored. */
    store: async (
      vchNo: string,
      scopeQuery: string,
      rows: ReadonlyArray<{ clientKey: string; srNo?: string }>,
    ): Promise<string | null> => {
      for (const row of rows) {
        const file = files.current.get(row.clientKey);
        if (!file || !row.srNo) continue;
        const path = `/sales-orders/${encodeURIComponent(vchNo)}/image?${scopeQuery}&srNo=${row.srNo}`;
        try {
          const { version } = await get<{ version: string }>(path);
          const bytes = new Uint8Array(await file.arrayBuffer());
          let binary = '';
          for (let at = 0; at < bytes.length; at += 8192)
            binary += String.fromCharCode(...bytes.subarray(at, at + 8192));
          await post(path, { version, mimeType: file.type, data: btoa(binary) });
        } catch (error) {
          return `The picture of item ${row.srNo} was not saved: ${error instanceof Error ? error.message : String(error)}`;
        }
      }
      return null;
    },
  };
}

/** The picture box of a row that is not saved yet. */
export function SalesOrderNewPicture({
  index,
  named,
  file,
  onFile,
}: {
  index: number;
  /** The row has a design or tag number, which names the picture. */
  named: boolean;
  file: File | undefined;
  onFile: (file: File | null) => void;
}) {
  const [error, setError] = useState('');
  return (
    <div className="panel" data-testid="sales-order-new-image">
      <h2>Picture of item {index + 1}</h2>
      <div className="toolbar">
        <label>
          JPEG / PNG (max 4 MB){' '}
          <input
            type="file"
            accept="image/jpeg,image/png"
            data-testid="sales-order-new-image-file"
            onClick={(event) => {
              if (named) return;
              event.preventDefault();
              window.alert('Please Insert Design No and Try..'); // :11472-11476
            }}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              event.target.value = '';
              if (!chosen) return;
              const right = ['image/jpeg', 'image/png'].includes(chosen.type);
              setError(
                right && chosen.size && chosen.size <= LIMIT
                  ? ''
                  : 'Select a JPEG or PNG image up to 4 MB.',
              );
              if (right && chosen.size && chosen.size <= LIMIT) onFile(chosen);
            }}
          />
        </label>
        {file && (
          <>
            <span data-testid="sales-order-new-image-name">
              {file.name} is stored when the order is saved
            </span>
            <button type="button" className="ghost" onClick={() => onFile(null)}>
              Remove picture
            </button>
          </>
        )}
      </div>
      {error && (
        <p className="msg err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
