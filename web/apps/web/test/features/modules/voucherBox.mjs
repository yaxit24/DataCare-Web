/**
 * Fill the Sales Invoice Voucher No box with `vchNo` and wait until it holds exactly that.
 *
 * B38 (TR_SALE.cs:14197-14208): the box shows the book's next number, written into it when GET /vouchers/next-number
 * answers. A fill that lands while that write is in flight loses its selection and is appended to the next number
 * ("0000200001" for 00001 on a slow runner), so Load asks for a number that does not exist. Retry until the box reads back.
 */
export async function fillVoucherNo(page, vchNo) {
  const box = page.getByLabel('Voucher No', { exact: true });
  for (let i = 0; i < 20; i++) {
    await box.fill(vchNo);
    await page.waitForTimeout(100);
    if ((await box.inputValue()) === vchNo) return;
  }
  throw new Error(`Voucher No box would not hold ${vchNo}: ${await box.inputValue()}`);
}
