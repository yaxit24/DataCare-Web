import { formTier, isEditionCode, tierIncluded } from '@datacare/core';

/** The rights form the Purchase / Purchase Rtn date F1 sends a request to (TR_PURC.cs:14448, TR_KR_ISU.cs:5750). */
export const USER_REQUEST_FORM = 'Utilities/User Request';

/**
 * U14 / D33: whether the date F1 "user request" is offered in the running edition. The desktop form opens it in any
 * edition, but only Enterprise shows and grants the requests (MDI_FORM.cs:11249-11254, :16019-16043), and the web's
 * User Request route belongs to that edition, so a lower edition would refuse the save. `null` means no edition gate
 * is configured, where every route is served.
 */
export function userRequestOffered(editionCode: string | null): boolean {
  if (editionCode == null) return true;
  const tier = formTier(USER_REQUEST_FORM);
  return !!tier && isEditionCode(editionCode) && tierIncluded(tier, editionCode);
}
