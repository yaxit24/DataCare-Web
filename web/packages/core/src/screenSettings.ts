/**
 * B407: the company settings every signed-in user of the company may read.
 *
 * The desktop loads CO_SET and CO_SET_NEW into its globals when a company opens, for every user and without a right
 * (`MS_OPNCOMP.cs:657-684`), and each voucher screen and print reads those globals. The web reads them through
 * `GET /settings`, so a user without the `Utilities/Settings` row (a row Lite's rights table does not even show) must
 * still get the values a screen needs, or Sales, both returns, Approval, Contra and the print window fall back to their
 * blank defaults and Purchase cannot save.
 *
 * A user who is not an administrator gets only these: the settings that screens and prints of the web read (the web
<<<<<<< HEAD
 * test `screenSettings.test.ts` scans the screens and fails when one reads a setting missing here). The rest of the list
 * is the Settings page's business.
=======
 * test `apps/web/test/companySettingsRead.test.ts` scans the screens and fails when one reads a setting missing here).
 * The rest of the list is the Settings page's business.
>>>>>>> agent/w3-o12-new-user-rights
 */
export const SCREEN_SETTING_IDS = [
  'CO_SET.ALL_ROF_REMOVE',
  'CO_SET.CASH_PURC_AC',
  'CO_SET.DUP_PRINT',
  'CO_SET.EMP_CODE_MANDATORY',
  'CO_SET.HELP_SERCH',
  'CO_SET.ITM_RATE_ROF',
  'CO_SET.LBR_RATE_GEN',
  'CO_SET.LBR_ROF',
  'CO_SET.LBR_TYPE',
  'CO_SET.PR_AMT_TYPE',
  'CO_SET.RATE_MAST_OPEN',
  'CO_SET.RATE_PAR',
  'CO_SET.SL_AMT_TYPE',
  'CO_SET.TAX_ROF',
  'CO_SET.TOUCH_AUTO_SAVE',
  'CO_SET.WEIGHT_PORT',
  'CO_SET_NEW.DESIGN_HELP',
  'CO_SET_NEW.EMP_AS_USER',
  'CO_SET_NEW.ESTMATE_BANK_LOCK',
  'CO_SET_NEW.ITM_FINE_LOCK',
  'CO_SET_NEW.ITM_WITH_LOT_STK',
  'CO_SET_NEW.LBR_WITH_GHT',
  'CO_SET_NEW.OLD_PURC_TOUCH',
  'CO_SET_NEW.OTH_ITM_WT_REMOVE',
  'CO_SET_NEW.PRINT_FORM_BTN',
  'CO_SET_NEW.PR_RATE_ROF',
  'CO_SET_NEW.PR_TDS_TAX',
  'CO_SET_NEW.PURC_LOT',
  'CO_SET_NEW.PURC_WITH_HMTAX',
  'CO_SET_NEW.SALES_WITH_HMTAX',
  'CO_SET_NEW.SL_NWT_LOCK',
  'CO_SET_NEW.SL_TDS_TAX',
  'CO_SET_NEW.WH_BILL_IMG',
] as const;

/**
 * The settings that name an outside service (the SMS gateway and its templates, WhatsApp, the web image store). They
 * stay with administrators: a user who may open the Settings page without being one sees every other setting.
 */
export const OUTSIDE_SERVICE_SETTING_IDS = [
  'CO_SET.SMS_LINK',
  'CO_SET.ADMIN_SMS',
  'CO_SET.CUST_SMS',
  'CO_SET.DHRN_WAPP',
  'CO_SET.SCHM_WAPP',
  'CO_SET_NEW.OS_BILL_SMS',
  'CO_SET_NEW.WAPP_DELAY',
  'CO_SET_NEW.WAP_DELAY',
  'CO_SET_NEW.WAPP_IMG_GWT',
  'CO_SET_NEW.WAPP_SL_PRINT',
  'CO_SET_NEW.WEB_IMAGE',
  'CO_SET_NEW.WEB_PATH',
] as const;

/** Who reads `GET /settings`: an administrator, a user who may open the Settings page, or any other user. */
export type SettingsReader = 'admin' | 'settings-user' | 'screen-user';

/** Whether `reader` may see the setting `id` (`<table>.<column>`). */
export function settingVisibleTo(reader: SettingsReader, id: string): boolean {
  if (reader === 'admin') return true;
  if (reader === 'settings-user')
    return !(OUTSIDE_SERVICE_SETTING_IDS as readonly string[]).includes(id);
  return (SCREEN_SETTING_IDS as readonly string[]).includes(id);
}
