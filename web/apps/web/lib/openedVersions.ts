/**
 * The version each voucher was opened with, for the screens that never kept it (Cash and Bank, Tag Cancel, Stock
 * Adjust): their change and delete send it back as `expectedVersion`, so a voucher that someone else changed in the
 * meantime is not overwritten. A screen that sends its own version is left alone.
 */
const VOUCHER = /^\/(receipts|payments|stock\/tag-cancel|stock\/stock-adjust)\/(?:multi\/)?(\d+)$/;

type Body = Record<string, unknown> | undefined;

export function createOpenedVersions() {
  const versions = new Map<string, string>();
  const keyOf = (path: string, body?: Body): string | null => {
    const [address, query = ''] = path.split('?', 2);
    const voucher = VOUCHER.exec(address!);
    if (!voucher) return null;
    const coBook = new URLSearchParams(query).get('coBook') ?? body?.coBook ?? '';
    return `${voucher[1]}|${Number(voucher[2])}|${String(coBook)}`;
  };
  return {
    /** A voucher was read. */
    opened(path: string, voucher: unknown): void {
      const key = keyOf(path);
      const version = (voucher as { version?: unknown } | null)?.version;
      if (key && typeof version === 'string') versions.set(key, version);
    },
    /** The body to send with a change or a delete. */
    bodyFor(path: string, body: Body): Body {
      const key = keyOf(path, body);
      const version = key ? versions.get(key) : undefined;
      if (!version || body?.expectedVersion !== undefined || /[?&]expectedVersion=/.test(path))
        return body;
      return { ...body, expectedVersion: version };
    },
    /** The change or the delete was saved: the version it replaced is gone. */
    written(path: string, body: Body): void {
      const key = keyOf(path, body);
      if (key) versions.delete(key);
    },
  };
}
