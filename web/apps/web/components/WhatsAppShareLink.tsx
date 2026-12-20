'use client';
import { type WhatsAppShare, whatsappShareUrl } from '../lib/whatsappShare';

export const NO_MOBILE_TIP = 'The party has no mobile number';

/**
 * X03 (D6): the WhatsApp share button of a voucher print row. A link to wa.me in a new tab; without a party mobile it is
 * a disabled button with a tooltip. Used by the shared recent-voucher list, which every voucher screen carries.
 */
export function WhatsAppShareLink({ share }: { share: WhatsAppShare }) {
  const href = whatsappShareUrl(share);
  if (!href)
    return (
      <button
        type="button"
        className="ghost"
        disabled
        title={NO_MOBILE_TIP}
        data-testid="whatsapp-share"
        style={{ marginLeft: 4 }}
      >
        WhatsApp
      </button>
    );
  return (
    <a
      className="ghost"
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      title="Share on WhatsApp"
      data-testid="whatsapp-share"
      style={{ marginLeft: 4 }}
    >
      WhatsApp
    </a>
  );
}
