'use client';
import { useRef, useState } from 'react';
import { ImportQuestion } from '../../../components/ImportQuestion';
import { postCommand, post } from '../../../lib/api';
import { fileBase64 } from '../../../lib/fileBase64';
import { abandonEntries, mayClosePage } from '../../../lib/keptScreens';
import { useIdempotencyKey } from '../../../lib/idempotencyKey';

const COMPLETE = 'Data is Import Ok....'; // MS_ADD_MAST.cs:4655, MS_ACCT.cs:8628-8976, MS_ITEM.cs:3907

/**
 * The hidden Exel Import button of the Address, Party and Item masters' bottom panel (btnAcImport, btnExcel): the
 * desktop's question, the file box for .xls and .xlsx, the import, "Data is Import Ok....", and Application.Exit, which on
 * the web is signing out, as after Data Import.
 */
export function ExcelImport({
  url,
  question,
  busy,
  setBusy,
  onError,
}: {
  /** The import route of the master. */
  url: string;
  question: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onError: (error: unknown) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState(false);
  /** One key per press of the button: a repeated request answers the first import. */
  const command = useIdempotencyKey();

  async function run(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      await postCommand(url, { data: await fileBase64(file) }, command.key);
      window.alert(COMPLETE);
      await post('/auth/logout').catch(() => {});
      abandonEntries();
      window.location.assign('/login');
    } catch (error) {
      onError(error);
      setBusy(false);
    } finally {
      if (input.current) input.current.value = '';
    }
  }

  return (
    <>
      <button
        type="button"
        className="ghost"
        disabled={busy}
        onClick={() => {
          if (!mayClosePage('The import')) return;
          command.renew();
          setAsking(true);
        }}
      >
        Exel Import
      </button>
      <input
        ref={input}
        type="file"
        accept=".xls,.xlsx"
        aria-label="Excel file"
        style={{ display: 'none' }}
        onChange={(event) => void run(event.target.files?.[0])}
      />
      {asking && (
        <ImportQuestion
          question={question}
          onAnswer={(yes) => {
            setAsking(false);
            if (yes) input.current?.click();
          }}
        />
      )}
    </>
  );
}
