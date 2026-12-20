'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { openDocument } from '../lib/openDocument';
import { PrintMenu } from './WholesalePrintBar';

const NO_PRINT_RIGHTS = 'You Have No Print Rights.....'; // TR_PURC.cs:13953-13957

/**
 * G04 (WP-P1F): the print button of TR_PURC.BtnPrint_Click (TR_PURC.cs:13950-13966): the print right, then the Print Menu
 * (MS_PRINT) with Original ticked and Duplicate ticked when CO_SET.DUP_PRINT = 'Y'; Print opens one document with a copy
 * per ticked box, View opens the original. `documentUrl` is the print route without `copies`.
 */
export function VoucherPrintMenuButton({
  label,
  documentUrl,
  canPrint,
  onDenied,
  duplicateHelpsPath,
  testId,
}: {
  label: string;
  documentUrl: string;
  canPrint: boolean;
  onDenied: (message: string) => void;
  /** A GET that answers `duplicatePrint` (CO_SET.DUP_PRINT), e.g. `/purchases/entry-helps`. */
  duplicateHelpsPath?: string;
  testId?: string;
}) {
  const [menu, setMenu] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  useEffect(() => {
    if (!duplicateHelpsPath) return;
    get<{ duplicatePrint?: boolean }>(duplicateHelpsPath)
      .then((r) => setDuplicate(Boolean(r.duplicatePrint)))
      .catch(() => setDuplicate(false));
  }, [duplicateHelpsPath]);
  return (
    <>
      <button
        type="button"
        className="ghost"
        data-testid={testId}
        onClick={() => (canPrint ? setMenu(true) : onDenied(NO_PRINT_RIGHTS))}
      >
        {label}
      </button>
      {menu && (
        <PrintMenu
          duplicate={duplicate}
          onPrint={(copies) => openDocument(`${documentUrl}&copies=${copies}`)}
          onExit={() => setMenu(false)}
        />
      )}
    </>
  );
}
