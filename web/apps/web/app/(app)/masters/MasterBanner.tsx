'use client';
import { useRefusalBarrier, type MasterMessage } from './refusal';

/**
 * The banner a master screen draws for a refusal (`err`) or a result (`ok`), in the one place the eight screens share. While
 * a refusal shows, the first key the operator presses is the OK of the desktop's modal message box: the banner goes and the
 * key does nothing else, except a character typed into a text box, which goes on into it (U132; `refusalKeyEffect`).
 */
export function MasterBanner({ msg, dismiss }: { msg: MasterMessage; dismiss: () => void }) {
  useRefusalBarrier(msg, dismiss);
  if (!msg) return null;
  return (
    <div className={`msg ${msg.kind}`} role={msg.kind === 'err' ? 'alert' : 'status'}>
      {msg.text}
    </div>
  );
}
