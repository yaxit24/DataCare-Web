/** LOGIN_BLOCKED_UNTIL of a user an administrator has paused; the back-off after wrong passwords ends within minutes. */
export const PAUSED_UNTIL = '9999-12-31T00:00:00Z';

/** True for a LOGIN_MAST row that is not paused. `alias` is the table's alias. */
export const notPausedSql = (alias = ''): string =>
  `(coalesce(${alias && `${alias}.`}"LOGIN_BLOCKED_UNTIL",'-infinity')<'${PAUSED_UNTIL}'::timestamptz)`;

/** What LOGIN_BLOCKED_UNTIL becomes where a new password ends the back-off: a pause stays. */
export const KEEP_PAUSE_SQL = `CASE WHEN ${notPausedSql()} THEN NULL ELSE "LOGIN_BLOCKED_UNTIL" END`;
