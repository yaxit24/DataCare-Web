import { describe, expect, it } from 'vitest';
import { whatsappMessage, whatsappPhone, whatsappShareUrl } from '../lib/whatsappShare';

const base = {
  coName: 'Shree Jewellers',
  party: 'Ravi Shah',
  voucherType: 'Sales Invoice',
  vchNo: '00012',
  date: '05/12/2026',
  amount: '63,609',
};

describe('WhatsApp share link (X03, D6)', () => {
  it('adds 91 to a 10-digit mobile and strips punctuation', () => {
    expect(whatsappPhone('98250 12345')).toBe('919825012345');
    expect(whatsappPhone('+91-98250-12345')).toBe('919825012345');
    expect(whatsappPhone('09825012345')).toBe('919825012345');
  });
  it('keeps a number that already has a country code and refuses a short one', () => {
    expect(whatsappPhone('919825012345')).toBe('919825012345');
    expect(whatsappPhone('+971 50 123 4567')).toBe('971501234567');
    expect(whatsappPhone('12345')).toBe('');
    expect(whatsappPhone('')).toBe('');
    expect(whatsappPhone(null)).toBe('');
  });
  it('builds the desktop style message with company, type, number, date and amount', () => {
    expect(whatsappMessage(base)).toBe(
      'Dear : Ravi Shah Sales Invoice No = 00012 Date : 05/12/2026 Total :63,609 - Shree Jewellers',
    );
  });
  it('builds a wa.me link carrying only the encoded message', () => {
    const url = whatsappShareUrl({ ...base, mobile: '9825012345' })!;
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://wa.me/919825012345');
    expect([...parsed.searchParams.keys()]).toEqual(['text']);
    expect(parsed.searchParams.get('text')).toBe(whatsappMessage(base));
  });
  it('has no link without a party mobile', () => {
    expect(whatsappShareUrl({ ...base, mobile: '' })).toBeNull();
  });
});
