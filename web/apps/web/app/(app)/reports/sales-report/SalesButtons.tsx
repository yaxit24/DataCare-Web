import { MnemonicCaption, mnemonicProps } from '../../../../components/MnemonicCaption';
import { SALES_BUTTONS, type SalesButton } from './types';

/**
 * PanelSale (RP_ALL.cs:4364-4378): the 13 Lite buttons in tab order, each served by the API (G53). The caption's
 * access letter is underlined; Alt+letter is the page's report mnemonic handler (components/MnemonicCaption.tsx).
 */
export function SalesButtons({
  busy,
  onRun,
}: {
  busy: boolean;
  onRun: (button: SalesButton, element: HTMLButtonElement) => void;
}) {
  return (
    <div className="row" data-panel="sale" style={{ marginTop: 10 }}>
      {SALES_BUTTONS.map((button) => (
        <button
          key={button.caption}
          type="button"
          className="ghost"
          {...mnemonicProps(button.caption)}
          disabled={busy}
          onClick={(event) => onRun(button, event.currentTarget)}
        >
          <MnemonicCaption caption={button.caption} />
        </button>
      ))}
    </div>
  );
}
