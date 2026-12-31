/**
 * The version each voucher was opened with, for the screens that never kept it (Cash and Bank, Tag Cancel, Stock
 * Adjust): their change and delete send it back as `expectedVersion`, so a voucher that someone else changed in the
 * meantime is not overwritten. A screen that sends its own version is left alone. `owner` is the screen that read it
 * (lib/keptScreens.ts): one that reads the same voucher later must not renew the version of the one that waits.
 */
const VOUCHER = /^\/(receipts|payments|stock\/tag-cancel|stock\/stock-adjust)\/(?:multi\/)?(\d+)$/;

type Body = Record<string, unknown> | undefined;

export function createOpenedVersions() {
  const versions = new Map<string, string>();
  const keyOf = (owner: number | null, path: string, body?: Body): string | null => {
    const [address, query = ''] = path.split('?', 2);
    const voucher = VOUCHER.exec(address!);
    if (!voucher) return null;
    const coBook = new URLSearchParams(query).get('coBook') ?? body?.coBook ?? '';
    return `${owner ?? ''}|${voucher[1]}|${Number(voucher[2])}|${String(coBook)}`;
  };
  return {
    /** A voucher was read. */
    opened(owner: number | null, path: string, voucher: unknown): void {
      const key = keyOf(owner, path);
      const version = (voucher as { version?: unknown } | null)?.version;
      if (key && typeof version === 'string') versions.set(key, version);
    },
    /** The body to send with a change or a delete. */
    bodyFor(owner: number | null, path: string, body: Body): Body {
      const key = keyOf(owner, path, body);
      const version = key ? versions.get(key) : undefined;
      if (!version || body?.expectedVersion !== undefined || /[?&]expectedVersion=/.test(path))
        return body;
      return { ...body, expectedVersion: version };
    },
    /** The change or the delete was saved: the version it replaced is gone. */
    written(owner: number | null, path: string, body: Body): void {
      const key = keyOf(owner, path, body);
      if (key) versions.delete(key);
    },
  };
}
