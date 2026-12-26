'use client';
import { LookupPicker, type LookupRow } from '../../../../components/LookupPicker';
import { pickSource, type PickSource } from './partyPick';

/**
 * The Party Code box of Party Opening (tAcCode).
 *
 * Loading an existing opening ends with `EntryMode = "E"` and `tAcCode.ReadOnly = true` (TR_AC_OPBL.cs:2621-2622), so the
 * opening on the screen is saved under its own party and no other (B110: the web let the code be retyped, and a save
 * then wrote the loaded opening, its bills and its ledger legs for the new party). While `locked` the box is a plain
 * read-only input: the lookup opens its list on F1 whatever its own read-only flag says, and a pick from that list would
 * change the party. Cancel, Save and Delete clear the screen (CLEAR_DATA, :2474-2524) and the lookup comes back.
 * (The desktop never resets the flag, so after the first loaded opening its box stays read-only until the form is closed;
 * the web unlocks it with the clear, see desktop-adaptations.md.)
 *
 * The lookup opens no list when it takes the focus: the form opens with the cursor here (:2248), and the desktop shows
 * its help only when Enter finds no account for the code (:2968-3014). It moves no focus after a pick either; the page
 * decides once the opening has loaded, and `from` tells it how the party was chosen: a whole code typed and Enter takes the
 * cursor to the bill grid (:3015-3030), a party chosen from the list leaves it in Party Code (:3007-3014).
 */
export function PartyCodeBox({
  value,
  locked,
  onChange,
  onPick,
  onEnterLocked,
}: {
  value: string;
  locked: boolean;
  onChange: (code: string) => void;
  onPick: (row: LookupRow, from: PickSource) => void;
  /** Enter in the locked box: the desktop reads the party again and enters the grid (:2959-3030). */
  onEnterLocked: () => void;
}) {
  if (locked)
    return (
      <input
        aria-label="Party Code"
        value={value}
        readOnly
        style={{ width: '100%', background: 'var(--muted-bg,#f3f4f6)' }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          onEnterLocked();
        }}
      />
    );
  return (
    // tAcCode_KeyDown (TR_AC_OPBL.cs:2959-3032): a code AC_MAST does not have, blank included, opens the party help (B141).
    <LookupPicker
      entity="accounts"
      ariaLabel="Party Code"
      newAccountGroup="" // TR_AC_OPBL.cs:2953-2960: F1 in the help
      resolveTypedCode
      required
      advanceOnPick={false}
      openOnFocus={false}
      value={value}
      onChange={onChange}
      onPick={(row) => onPick(row, pickSource(value, String(row.code)))}
    />
  );
}
