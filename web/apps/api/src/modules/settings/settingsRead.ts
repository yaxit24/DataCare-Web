import { settingVisibleTo, type SettingsReader } from '@datacare/core';
import {
  authorizeForm,
  FormForbiddenError,
  loadPrincipal,
  type Principal,
} from '../rbac/authorization.js';
import { getSettings, SETTING_FIELDS } from './settings.js';

/**
 * B407: `GET /settings` for every signed-in user of the company (company and location still checked by the route
 * policy), as the desktop loads CO_SET for every user without a right (`MS_OPNCOMP.cs:657-684`).
 *
 * What each reader gets (`@datacare/core` screenSettings):
 *   - an administrator: every setting;
 *   - a user with the View right of `Utilities/Settings` (who may open the Settings page): every setting but those that
 *     name an outside service;
 *   - any other user: only the settings that screens and prints read.
 */
interface SettingsSession {
  tenantId: string;
  coCode: string;
  lcCode: string;
  loginCoCode: string;
  sub: string;
}

export async function settingsReaderOf(
  prisma: any,
  session: SettingsSession,
  known?: Principal,
): Promise<SettingsReader> {
  const principal =
    known ??
    (await loadPrincipal(prisma, {
      tenantId: session.tenantId,
      coCode: session.coCode,
      loginCoCode: session.loginCoCode,
      loginName: session.sub,
    }));
  if (principal.isAdmin) return 'admin';
  try {
    await authorizeForm(prisma, {
      tenantId: session.tenantId,
      coCode: session.coCode,
      lcCode: session.lcCode,
      principal,
      form: 'Utilities/Settings',
      action: 'read',
    });
    return 'settings-user';
  } catch (error) {
    if (error instanceof FormForbiddenError) return 'screen-user';
    throw error;
  }
}

/** The fields and values `reader` may see. */
export async function readSettingsFor(
  prisma: any,
  scope: { tenantId: string; coCode: string },
  reader: SettingsReader,
) {
  const values = await getSettings(prisma, scope);
  return {
    fields: SETTING_FIELDS.filter((field) => settingVisibleTo(reader, field.id)),
    values: Object.fromEntries(
      Object.entries(values).filter(([id]) => settingVisibleTo(reader, id)),
    ),
  };
}
