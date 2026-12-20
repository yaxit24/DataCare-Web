/**
 * The typed dd/MM/yyyy date box (DesktopDateInput, DC_Main.SetDate) shows 20/12/2026 where the old native picker held
 * 2026-12-20. `isoOfBox` turns what a box shows back into the ISO day a case compares with; any other text is returned
 * as it is.
 */
export const isoOfBox = (text) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text).trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : text;
};
