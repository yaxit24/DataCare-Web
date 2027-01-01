import Link from 'next/link';
import { isBackupOnly, SHOP_STATE_WORDS, type LimitedShopState } from '@datacare/core';

export const BACKUP_PAGE = '/backup';

/** S6: the one line over every screen of a shop in which less than everything is open. */
export function ShopStateLine({ state }: { state?: LimitedShopState }) {
  if (!state) return null;
  return (
    <p className="msg err" role="status" data-testid="shop-state">
      {SHOP_STATE_WORDS[state]} {isBackupOnly(state) && <Link href={BACKUP_PAGE}>Data Backup</Link>}
    </p>
  );
}

/** The menu of a shop that is suspended or closed: Data Backup. */
export const onlyBackup = <G extends { items: Array<{ href: string }> }>(groups: G[]): G[] =>
  groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.href === BACKUP_PAGE) }))
    .filter((group) => group.items.length > 0);
