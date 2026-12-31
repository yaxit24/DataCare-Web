/**
 * The rights a new user of the Lite edition starts with (owner decision, 1 Jan 2027, O12): a choice on User Create fills the
 * table of rights per menu, and every box can be changed after it. The desktop gives a new user everything
 * (MS_USER.cs:2012-2040), which stays the first choice. Delete is ticked by none of the others, and none of them holds a menu
 * of the Company tab.
 */
export interface MenuRightCell {
  view: boolean;
  edit: boolean;
  del: boolean;
  print: boolean;
}
export type MenuRightCells = Readonly<Record<string, MenuRightCell>>;

export const EVERYTHING = 'Everything';
export const OWN_SELECTION = 'Own selection';
export const NO_RIGHT: MenuRightCell = { view: false, edit: false, del: false, print: false };
const ALL: MenuRightCell = { view: true, edit: true, del: true, print: true };

/** `work`: View, Edit and Print; `look`: View and Print. */
interface Choice {
  name: string;
  work: readonly string[];
  look: readonly string[];
}

export const RIGHTS_CHOICES: readonly Choice[] = [
  {
    name: 'Sales counter',
    work: [
      'Sales/Sales Invoice',
      'Sales/Sales Order',
      'Sales/Sales Return',
      'Sales/Wholesale Sale',
      'Sales/Tour / Approval Sale',
      'Sales/Approval Return',
      'Cash / Bank/Cash Received',
      'Cash / Bank/Bank Received',
      'Masters/Party (rich)',
    ],
    look: [
      'Reports/Tag-Stock Report',
      'Reports/Sales Report',
      'Reports/Order Report',
      'Reports/Approval Report',
    ],
  },
  {
    name: 'Purchase',
    work: [
      'Purchase/Purchase Invoice',
      'Purchase/Purchase Return',
      'Cash / Bank/Cash Payment',
      'Cash / Bank/Bank Payment',
      'Masters/Party (rich)',
    ],
    look: ['Reports/Purchase Rpt', 'Reports/Stock Report'],
  },
  {
    name: 'Cash and Bank',
    work: [
      'Cash / Bank/Cash Received',
      'Cash / Bank/Cash Payment',
      'Cash / Bank/Bank Received',
      'Cash / Bank/Bank Payment',
      'Cash / Bank/Contra',
    ],
    look: ['Reports/Cash / Bank Book', 'Reports/Account Ledger'],
  },
  {
    name: 'Stock and Tags',
    work: [
      'Inventory/Tag Opening', // also Only Tag Entry
      'Inventory/Tag Print',
      'Inventory/Tag Cancel',
      'Inventory/Stock Adjust',
      'Inventory/Item Opening (non-tag)',
    ],
    look: ['Reports/Tag-Stock Report', 'Reports/Stock Report', 'Reports/HuId Report'],
  },
  {
    name: 'Reports only',
    work: [],
    look: [
      'Reports/Account Ledger',
      'Reports/Stock Report',
      'Reports/Tag-Stock Report',
      'Reports/Sales Report',
      'Reports/Purchase Rpt',
      'Reports/Approval Report',
      'Reports/Order Report',
      'Reports/Cash / Bank Book',
      'Reports/GST Report',
      'Reports/HuId Report',
    ],
  },
  { name: 'Nothing (tick below)', work: [], look: [] },
];

export const RIGHTS_CHOICE_NAMES: readonly string[] = [
  EVERYTHING,
  ...RIGHTS_CHOICES.map(({ name }) => name),
];

/** The boxes a choice ticks among `forms`, the menus of the table. */
export function rightsOfChoice(name: string, forms: readonly string[]): MenuRightCells {
  const choice = RIGHTS_CHOICES.find((candidate) => candidate.name === name);
  return Object.fromEntries(
    forms.map((form) => {
      if (name === EVERYTHING) return [form, ALL];
      const view = !!choice?.work.includes(form) || !!choice?.look.includes(form);
      return [form, { view, edit: !!choice?.work.includes(form), del: false, print: view }];
    }),
  );
}

/** The choice whose boxes these are, else "Own selection". */
export function choiceOfRights(cells: MenuRightCells, forms: readonly string[]): string {
  const same = (name: string) => {
    const wanted = rightsOfChoice(name, forms);
    return forms.every((form) => {
      const [is, was] = [cells[form] ?? NO_RIGHT, wanted[form]!];
      return (
        is.view === was.view && is.edit === was.edit && is.del === was.del && is.print === was.print
      );
    });
  };
  return RIGHTS_CHOICE_NAMES.find(same) ?? OWN_SELECTION;
}

/** Edit, Delete and Print need View, as the rights check reads them: ticking one ticks View, View taken away clears them. */
export function tickRight(
  cell: MenuRightCell | undefined,
  field: keyof MenuRightCell,
  on: boolean,
): MenuRightCell {
  if (field === 'view' && !on) return NO_RIGHT;
  return { ...(cell ?? NO_RIGHT), ...(on ? { view: true } : {}), [field]: on };
}
