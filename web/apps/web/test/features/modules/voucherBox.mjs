/**
 * Fill a voucher screen's number box (`label`, Voucher No by default) with `vchNo` and wait until it holds exactly that.
 *
 * B38 (TR_SALE.cs:14197-14208, TR_CASH.cs:2674-2683, TR_CONTRA.cs:2396-2404): the box shows the book's next number,
 * written into it when the server answers the next-number read, on open and after every save, New and Delete. The
 * screens only offer that answer (lib/voucherNoBox: it never replaces a typed number), but a fill that lands before a
 * screen without that rule, or between Playwright's select and its typing, could lose its text ("0000200001" for 00001).
 * Use it whenever a Load, Enter or save follows: retry until the box reads back the number.
 */
export async function fillVoucherNo(page, vchNo, label = 'Voucher No') {
  const box = page.getByLabel(label, { exact: true });
  for (let i = 0; i < 20; i++) {
    await box.fill(vchNo);
    await page.waitForTimeout(100);
    if ((await box.inputValue()) === vchNo) return;
  }
  throw new Error(`${label} box would not hold ${vchNo}: ${await box.inputValue()}`);
}
