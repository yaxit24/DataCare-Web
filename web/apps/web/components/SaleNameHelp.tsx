'use client';
import { useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { get } from '../lib/api';
import type { HelpColumn } from '../lib/msHelp';
import { saleFreeNameAccount } from '../lib/saleEntryRules';
import { HelpDialog } from './HelpDialog';

/** An address book row (ADD_MAST) as `/lookup/addresses?help=Y` returns it. */
export interface SaleAddressRow extends Record<string, unknown> {
  code: string;
  name: string;
  AC_ADD1?: string | null;
  AC_CITY?: string | null;
  AC_MOBILE?: string | null;
}

/** What a pick fills: the name box and the address panel's Add1, City and Mobile (TR_SALE.cs:19523-19528, :19569-19575). */
export interface SaleNameFill {
  name: (v: string) => void;
  address1: (v: string) => void;
  city: (v: string) => void;
  mobile: (v: string) => void;
}

/** F1 in the name box: AcNameL 300, AcCodeL 100, AddressL 300, CityL 200, MobileL 120 (TR_SALE.cs:19547-19554). */
const NAME_COLUMNS: HelpColumn[] = [
  { key: 'name', name: 'AcNameL', width: 300 },
  { key: 'code', name: 'AcCodeL', width: 100 },
  { key: 'AC_ADD1', name: 'AddressL', width: 300 },
  { key: 'AC_CITY', name: 'CityL', width: 200 },
  { key: 'AC_MOBILE', name: 'MobileL', width: 120 },
];
/** The mobile search: MobileL 120, AcNameL 300, AcCodeL 100, AddressL 300, CityL 200 (TR_SALE.cs:19501-19508). */
const MOBILE_COLUMNS: HelpColumn[] = [
  { key: 'AC_MOBILE', name: 'MobileL', width: 120 },
  { key: 'name', name: 'AcNameL', width: 300 },
  { key: 'code', name: 'AcCodeL', width: 100 },
  { key: 'AC_ADD1', name: 'AddressL', width: 300 },
  { key: 'AC_CITY', name: 'CityL', width: 200 },
];

const cell = (v: unknown) => String(v ?? '');
/** Versioned.IsNumeric on the typed name: digits only (a phone number being typed). */
const numeric = (v: string) => /^\s*\d+(\.\d+)?\s*$/.test(v);

/**
 * tAcName_TextChanged (TR_SALE.cs:19484-19532): a typed name of 2 or 3 characters that is a number opens the address
 * book of the company and location whose mobile starts with its first two digits, by mobile, with the typed text in the
 * help's search box (MsMobileLen, MS_HELP.cs:972-979). Longer texts set MobileSearch and open nothing.
 */
export function saleMobileSearchWanted(text: string): boolean {
  return text.length >= 2 && text.length <= 3 && numeric(text);
}

/** The mobile search's rows: SUBSTRING(AC_MOBILE,1,2) = the first two typed characters, ORDER BY AC_MOBILE (:19501). */
export function saleMobileSearchRows(rows: SaleAddressRow[], typed: string): SaleAddressRow[] {
  const head = typed.slice(0, 2);
  return rows
    .filter((row) => cell(row.AC_MOBILE).slice(0, 2) === head)
    .sort((a, b) =>
      cell(a.AC_MOBILE) < cell(b.AC_MOBILE) ? -1 : cell(a.AC_MOBILE) > cell(b.AC_MOBILE) ? 1 : 0,
    );
}

/**
 * The Sales Party Name box's address help (TR_SALE.cs:19484-19580):
 *
 * - F1 opens the address book (ADD_MAST of the company and location, ORDER BY AC_NAME); a pick with a name fills the
 *   name, Add1, City and Mobile and the cursor stays in the name box; Esc changes nothing (HelpClose).
 * - On a free-name party (00045 / 00040 / 00100, the only parties whose name box can be typed, :19474-19480) typing a
 *   2- or 3-digit number opens the same book narrowed to the mobiles starting with those two digits (the mobile search).
 * - F1 inside either help sets MsCreat: the help closes and the Address master opens (:19514-19520, :19560-19566). The web
 *   opens it in a new browser tab so the bill being typed stays as it is (desktop-adaptations.md).
 */
export function useSaleNameHelp(acCode: string, fill: SaleNameFill, focusName: () => void) {
  const [help, setHelp] = useState<{
    columns: HelpColumn[];
    rows: SaleAddressRow[];
    text: string;
  } | null>(null);

  async function addressBook(): Promise<SaleAddressRow[]> {
    return ((await get('/lookup/addresses?help=Y')) || []) as SaleAddressRow[];
  }
  async function openNames() {
    setHelp({ columns: NAME_COLUMNS, rows: await addressBook(), text: '' });
  }
  async function openMobiles(typed: string) {
    setHelp({
      columns: MOBILE_COLUMNS,
      rows: saleMobileSearchRows(await addressBook(), typed),
      text: typed,
    });
  }
  const close = () => {
    setHelp(null);
    focusName();
  };

  return {
    onKeyDown(e: KeyboardEvent<HTMLInputElement>): boolean {
      if (e.key !== 'F1') return false;
      e.preventDefault();
      e.stopPropagation();
      void openNames();
      return true;
    },
    onChange(e: ChangeEvent<HTMLInputElement>) {
      const typed = e.target.value;
      fill.name(typed);
      if (saleFreeNameAccount(acCode) && saleMobileSearchWanted(typed)) void openMobiles(typed);
    },
    dialog: help ? (
      <HelpDialog
        label="Address help"
        testId="sale-name-help"
        columns={help.columns}
        rows={help.rows}
        initialText={help.text}
        rowKey={(row) => cell(row.code)}
        onPick={(row) => {
          if (cell(row.name) !== '') {
            fill.name(cell(row.name));
            fill.address1(cell(row.AC_ADD1));
            fill.city(cell(row.AC_CITY));
            fill.mobile(cell(row.AC_MOBILE));
          }
          close();
        }}
        onClose={close}
        onF1={() => {
          setHelp(null);
          window.open('/masters/addresses', '_blank');
        }}
      />
    ) : null,
  };
}
