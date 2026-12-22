'use client';
import { useRef, useState } from 'react';
import type { SalePrintSetup } from '../../../../components/SaleResidualPanel';
import { PrintMenu } from '../../../../components/WholesalePrintBar';
import { getDownload } from '../../../../lib/api';
import { usePrintGate } from '../../../../lib/formRights';

/**
 * BtnPrint_Click of TR_SALE (TR_SALE.cs:16249-16380): the print right, the Print Menu (MS_PRINT, :16260) with Original
 * ticked and Duplicate when CO_SET.DUP_PRINT = 'Y' (:16256-16258), then the HUID print, or the file chosen in the print
 * box (:16296-16315), one copy per ticked box (:16352-16370). It prints `CurPrnVch`: the loaded bill, else the one just
 * saved. After a save the web shows the chosen file in the page instead of opening the menu (desktop-adaptations.md,
 * "After the save (B122)").
 */
export function useSalePrint(
  scope: { coBook: string; coYear: string; lcCode: string; loadedVchNo: string },
  onDenied: (message: string) => void,
) {
  const printGate = usePrintGate('Sales/Sales Invoice', onDenied); // TR_SALE.cs:16248-16254
  const [setup, onSetup] = useState<SalePrintSetup>({ file: '', huid: false, duplicate: false });
  const [printDoc, setPrintDoc] = useState('');
  const [menuFor, setMenuFor] = useState('');
  /** The bill just saved, with its own book (the box may be on another book by the time of Print). */
  const current = useRef({ vchNo: '', coBook: '', coYear: '', lcCode: '' });

  const documentPath = (vchNo: string, from = scope) => {
    const { file, huid } = setup;
    const query = new URLSearchParams({
      ...{ coBook: from.coBook, coYear: from.coYear, lcCode: from.lcCode },
      ...{ file, huid: huid ? '1' : '0', format: 'html' },
    });
    return `/sales/${encodeURIComponent(vchNo)}/print?${query}`;
  };
  const target = () =>
    scope.loadedVchNo
      ? documentPath(scope.loadedVchNo)
      : documentPath(current.current.vchNo, { ...current.current, loadedVchNo: '' });

  return {
    printGate,
    printDoc,
    setPrintDoc,
    /** The print box reports its choice here. */
    onSetup,
    href: (vchNo: string) => `/api${documentPath(vchNo)}&copy=O`,
    /** The bar's Print. */
    print: () => {
      const vchNo = scope.loadedVchNo || current.current.vchNo;
      if (!vchNo) return;
      if (printGate.canPrint) setMenuFor(vchNo);
      else onDenied('You Have No Print Rights.....');
    },
    /** BtnPrint_Click after a save: needs the print right ("You Have No Print Rights....."). */
    printSaved: async (vchNo: string) => {
      const { coBook, coYear, lcCode } = scope;
      current.current = { vchNo, coBook, coYear, lcCode };
      setPrintDoc('');
      if (!printGate.canPrint) {
        onDenied('You Have No Print Rights.....');
        return;
      }
      try {
        const { blob } = await getDownload(`${documentPath(vchNo)}&copy=O`);
        setPrintDoc(await blob.text());
      } catch {
        setPrintDoc('');
      }
    },
    menu: menuFor ? (
      <PrintMenu
        duplicate={setup.duplicate}
        onPrint={(copies) => printGate.open(`/api${target()}&copies=${copies}`)}
        onExit={() => setMenuFor('')}
      />
    ) : null,
  };
}
