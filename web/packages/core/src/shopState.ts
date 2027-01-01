/** The states of a shop of the service in which less than everything is open, and the one line that says so. */
export const SHOP_STATE_WORDS = {
  read_only:
    'This shop can only be read now. You can look up, print and back up everything, but nothing can be saved.',
  suspended:
    'This shop is paused. Its data is kept, and an administrator can take a backup. Nothing else is open.',
  closed:
    'This shop is closed. Its data is kept, and an administrator can take a backup. Nothing else is open.',
} as const;
export type LimitedShopState = keyof typeof SHOP_STATE_WORDS;

export const isLimitedShopState = (status: unknown): status is LimitedShopState =>
  typeof status === 'string' && Object.hasOwn(SHOP_STATE_WORDS, status);

/** Suspended or closed: only an administrator comes in, and only for the backup. */
export const isBackupOnly = (status: unknown): status is 'suspended' | 'closed' =>
  status === 'suspended' || status === 'closed';
