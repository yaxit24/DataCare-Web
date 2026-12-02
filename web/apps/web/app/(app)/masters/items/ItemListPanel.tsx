'use client';
import type { Dispatch, KeyboardEvent, RefObject, SetStateAction } from 'react';
import { SEARCH_TEXT, typed, type ListRow } from './itemModel';

/**
 * The SEARCH RECORD box and the Code / Name / Safe list on the left of the form (DGV_FILL, MS_ITEM.cs:2795-2843; the search
 * keeps the items whose name or code starts with the text, Text1_TextChanged :3118-3139). The keys of the list and the
 * opening of a row are the screen's (DGV_KeyDown :3366-3383, DGV_DoubleClick :3390-3395).
 */
export function ItemListPanel({
  search,
  setSearch,
  setCurrent,
  searchRef,
  listRef,
  shown,
  current,
  onKeyDown,
  onOpen,
}: {
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  setCurrent: (index: number) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  listRef: RefObject<HTMLTableSectionElement | null>;
  shown: ListRow[];
  current: number;
  onKeyDown: (event: KeyboardEvent<HTMLTableSectionElement>) => void;
  onOpen: (code: string) => void;
}) {
  return (
    <div className="panel" style={{ gridArea: 'list', width: 450 }}>
      <input
        ref={searchRef}
        aria-label="Search record"
        value={search}
        onFocus={() => setSearch((s) => (s === SEARCH_TEXT ? '' : s))}
        onChange={(e) => {
          setSearch(typed(e.target.value));
          setCurrent(0);
        }}
        style={{ width: '100%' }}
      />
      <table className="grid" style={{ marginTop: 6 }}>
        <thead>
          <tr>
            <th style={{ width: 75 }}>Code</th>
            <th>Name</th>
            <th style={{ width: 110 }}>Safe</th>
          </tr>
        </thead>
        <tbody ref={listRef} data-testid="item-list" onKeyDown={onKeyDown}>
          {shown.map((r, i) => (
            <tr
              key={r.code}
              tabIndex={0}
              aria-selected={i === current}
              data-code={r.code}
              className={i === current ? 'selected' : undefined}
              onFocus={() => setCurrent(i)}
              onDoubleClick={() => onOpen(r.code)}
            >
              <td>{r.code}</td>
              <td>{r.name}</td>
              <td>{r.safe}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
