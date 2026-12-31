/**
 * B407: reads of every signed-in user of the company, with company and location still checked (business scope). The
 * desktop loads CO_SET for every user when a company opens, without a right (`MS_OPNCOMP.cs:657-684`), and every voucher
 * screen and print reads it; the `Utilities/Settings` row is not in Lite's rights table, so no administrator could give
 * it. What a reader gets is decided in the handler (`settings/settingsRead.ts`). Saving stays on `Utilities/Settings`.
 */
export const SIGNED_IN_SCOPED: ReadonlySet<string> = new Set([
  'GET /settings',
  'GET /integrations/device-settings',
]);
