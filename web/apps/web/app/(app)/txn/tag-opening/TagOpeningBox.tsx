import type { ReactNode } from 'react';
import type { TagColumnView } from './tagOpeningColumns';
import type { Line } from './tagOpeningLine';
import { columnTotal } from './tagOpeningWork';

/**
 * B448: the tags scroll in a box as high as the desktop's grid (MSG 1158x220, TR_TAG_OPBL.cs:3320), so the tags entered
 * before stay in sight; its captions and its total line (MSG_TOT) stay too.
 */
export function TagOpeningBox({ children }: { children: ReactNode }) {
  return (
    <div
      data-testid="tag-opening-box"
      style={{
        overflow: 'auto',
        maxHeight: 'max(220px, calc(100vh - 548px))',
        scrollPaddingTop: 28,
        scrollPaddingBottom: 28,
      }}
    >
      {children}
    </div>
  );
}

/** TOP-052: MSG_TOT, the total line under the grid (:5406-5448). */
export function TagOpeningTotals({ columns, lines }: { columns: TagColumnView[]; lines: Line[] }) {
  return (
    <tfoot
      data-testid="tag-opening-totals"
      style={{ position: 'sticky', bottom: 0, background: '#fff' }}
    >
      <tr>
        <td />
        {columns.map((column) => (
          <td key={column.key} className={column.numeric ? 'num' : undefined}>
            {column.key === 'itCode' ? 'Total :' : columnTotal(lines, column.key)}
          </td>
        ))}
      </tr>
    </tfoot>
  );
}
