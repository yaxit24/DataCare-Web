'use client';
import { PrintMenu } from './WholesalePrintBar';

/**
 * The desktop "Print Menu" (MS_PRINT) that TR_SALE_RTN opens after every save (U20): BtnSave_Click clears the form
 * and calls BtnPrint_Click (TR_SALE_RTN.cs:13612-13616), which opens MS_PRINT (:15180) once the print right is
 * checked (:15172-15176). The menu has Original (ticked, MS_PRINT.cs:314), Duplicate (ticked when CO_SET.DUP_PRINT
 * is Y, MS_PRINT.cs:388-396, TR_SALE_RTN.cs:15178) and Triplicate, and the buttons &View, &Print and E&xit
 * (MS_PRINT.cs:283-310). Print prints one copy per ticked box with its InVoiceType caption (TR_SALE_RTN.cs:15228-15259);
 * View shows the document once without a caption (:15262-15266); Exit prints nothing (MsPrintOpt CANCEL, :15187).
 *
 * The window is `PrintMenu`. Web: Print and View open the credit-note document in a new window (Print once per ticked
 * copy, with `copy=O/D/T`); the browser prints it.
 */
export function SaleReturnPrintMenu({
  duplicate,
  onPrint,
  onExit,
}: {
  /** CO_SET.DUP_PRINT = 'Y' ticks Duplicate. */
  duplicate: boolean;
  /** Open the document; `copy` is O, D or T, or undefined for View. */
  onPrint: (copy?: 'O' | 'D' | 'T') => void;
  onExit: () => void;
}) {
  return (
    <PrintMenu
      duplicate={duplicate}
      onPrint={(copies) => {
        for (const copy of copies) onPrint(copy as 'O' | 'D' | 'T');
      }}
      onView={() => onPrint()}
      onExit={() => onExit()}
    />
  );
}
