/** A row of the company's grid column setup (COL_MAST), as GET /sales-returns/entry-helps gives it. */
export interface GridColumnSetup {
  name: string;
  caption: string;
  hidden: boolean;
}

/**
 * The columns a grid shows under the company's setup: a caption with YES_NO 'N' has no width, any other found one takes
 * its COL_NEW_NAME (TR_SALE_RTN.cs:3734-3748, :5930-5945). `title` is the header to show.
 */
export function gridColumns<T extends { caption: string }>(
  columns: readonly T[],
  setup: readonly GridColumnSetup[],
): Array<T & { title: string }> {
  const byName = new Map(setup.map((row) => [row.name.trim().toUpperCase(), row]));
  return columns.flatMap((column) => {
    const row = byName.get(column.caption.toUpperCase());
    return row?.hidden ? [] : [{ ...column, title: row?.caption || column.caption }];
  });
}
