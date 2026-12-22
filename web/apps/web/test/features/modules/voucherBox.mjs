/**
 * Fill a voucher screen's number box (`label`, Voucher No by default) with `vchNo` and wait until it holds exactly that.
 *
 * B38 (TR_SALE.cs:14197-14208, TR_CASH.cs:2674-2683, TR_CONTRA.cs:2396-2404): the box shows the book's next number,
 * written into it when the server answers the next-number read, on open and after every save, New and Delete. The
 * screens only offer that answer (lib/voucherNoBox: it never replaces a typed number), but a fill that lands before a
 * screen without that rule, or between Playwright's select and its typing, could lose its text ("0000200001" for 00001).
 * Use it whenever a Load, Enter or save follows: retry until the box reads back the number.
 *
 * The Sales box is read-only until a double click (SAL-404, TR_SALE.cs:4814, :14678, :16834), as an operator does it.
 */
export async function fillVoucherNo(page, vchNo, label = 'Voucher No') {
  const box = page.getByLabel(label, { exact: true });
  for (let i = 0; i < 20; i++) {
    if (await box.evaluate((el) => el.readOnly)) await box.dblclick();
    await box.fill(vchNo);
    await page.waitForTimeout(100);
    if ((await box.inputValue()) === vchNo) return;
  }
  throw new Error(`${label} box would not hold ${vchNo}: ${await box.inputValue()}`);
}

/**
 * F1 in the read-only Vch No box of Tag Cancel / Stock Adjust opens the voucher help (BtnF1_Click,
 * TR_TAG_CAN.cs:5475-5504). After a save the screen reads its list again, then shows the saved line and the print menu,
 * whose Print button takes the cursor (TR_TAG_CAN.cs:5386-5440). An F1 sent while that is still on its way lands on the
 * Print button instead (CI: the menu's Print button focused, no help, a 30 s wait), so press it until the help opens.
 */
export async function openVoucherHelp(page) {
  const box = page.getByLabel('Vch No', { exact: true });
  const help = page.getByRole('dialog', { name: 'Voucher help' });
  for (let i = 0; i < 5; i++) {
    await box.focus();
    await box.press('F1');
    if (
      await help.waitFor({ timeout: 3000 }).then(
        () => true,
        () => false,
      )
    )
      return;
  }
  await help.waitFor();
}
