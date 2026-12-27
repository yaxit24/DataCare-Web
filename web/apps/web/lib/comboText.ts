/**
 * The desktop's combo boxes complete a typed value from their list (AutoCompleteMode Append, AutoCompleteSource
 * ListItems: MS_ADD_MAST.cs:2688-2759, MS_ACCT.cs:4892-4893), so a value that is in the list is kept as the list has it:
 * GUJARAT becomes Gujarat (U387). Anything else stays as typed.
 */
export function comboText(value: string, items: readonly string[]): string {
  const wanted = value.trim().toUpperCase();
  if (!wanted) return value;
  return items.find((item) => item.trim().toUpperCase() === wanted) ?? value;
}
