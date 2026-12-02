/** What the Address master's keys do to a typed value (MS_ADD_MAST). */

/** MS_ADD_MAST_KeyPress: every typed key upper-cased, the apostrophe refused (MS_ADD_MAST.cs:3604-3617). */
export const typed = (value: string) => value.toUpperCase().replace(/'/g, '');

/** tEmail lower-cases what the form upper-cased (CharacterCasing Lower, MS_ADD_MAST.cs:2790); the apostrophe is still refused. */
export const typedEmail = (value: string) => value.toLowerCase().replace(/'/g, '');

/** The masked date boxes (mask 00/00/0000): digits only, with the slashes the mask shows. */
export const maskDate = (value: string) => {
  const d = value.replace(/\D/g, '').slice(0, 8);
  if (d.length > 4) return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};
