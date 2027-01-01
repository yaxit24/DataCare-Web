import * as React from 'react';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE } from '../app/(public)/exampleBill';
import PublicLayout from '../app/(public)/layout';
import Home from '../app/(public)/page';
import { TERMS_DATE } from '@datacare/core';
import Privacy from '../app/(public)/privacy/page';
import SignUp from '../app/(public)/signup/page';
import Terms from '../app/(public)/terms/page';

(globalThis as { React?: typeof React }).React = React;

const draw = (page: () => ReactNode) =>
  renderToStaticMarkup(createElement(PublicLayout, null, createElement(page)));

/** S8: what anybody can read before signing in. A shop of its own (APP_MODE=single) has none of it. */
describe('the public pages', () => {
  afterEach(() => void vi.unstubAllEnvs());

  it('are not there in a shop of its own: the start opens the dashboard, the rest is not found', () => {
    vi.stubEnv('APP_MODE', 'single');
    expect(() => draw(Home)).toThrow('NEXT_REDIRECT');
    for (const page of [Privacy, Terms]) expect(() => draw(page)).toThrow('404');
  });

  it('offer a new shop only while the sign-up is open', () => {
    vi.stubEnv('APP_MODE', 'saas');
    for (const mode of ['', 'closed', 'invite']) {
      vi.stubEnv('SIGNUP_MODE', mode);
      expect(draw(Home)).not.toContain('/signup');
      expect(draw(Home)).toContain('href="/login"');
    }
    vi.stubEnv('SIGNUP_MODE', 'open');
    expect(draw(Home)).toContain('href="/signup"');
  });

  it('show the sign-up as its mode says: closed, with an invitation code, or open', async () => {
    const page = async (code?: string) => {
      const drawn = await SignUp({ searchParams: Promise.resolve({ code }) });
      return draw(() => drawn);
    };
    vi.stubEnv('APP_MODE', 'single');
    await expect(page()).rejects.toThrow('404');
    vi.stubEnv('APP_MODE', 'saas');
    for (const mode of ['', 'closed', 'something']) {
      vi.stubEnv('SIGNUP_MODE', mode);
      expect(await page()).toContain('New shops cannot be created yet.');
    }
    vi.stubEnv('SIGNUP_MODE', 'invite');
    expect(await page('AB-12')).toMatch(/name="inviteCode"[^>]*value="AB-12"/);
    vi.stubEnv('SIGNUP_MODE', 'open');
    expect(await page('AB-12')).not.toContain('inviteCode');
  });

  it('say that it is free for now, and the legal texts are dated and have no gap left to fill in', () => {
    vi.stubEnv('APP_MODE', 'saas');
    expect(draw(Home)).toContain('Free for now');
    for (const page of [Privacy, Terms]) {
      expect(draw(page)).not.toMatch(/[[\]]|draft|lawyer/i);
      expect(draw(page)).toContain(`dateTime="${TERMS_DATE}"`);
    }
  });

  it('show a bill that adds up', () => {
    const e = EXAMPLE;
    expect(e.gross - e.stone).toBeCloseTo(e.net, 3);
    expect(e.net * e.rate).toBeCloseTo(e.metal, 2);
    expect(e.metal * 0.08).toBeCloseTo(e.making, 2);
    const taxable = e.metal + e.making + e.stones;
    expect(taxable * 0.015).toBeCloseTo(e.cgst, 2);
    expect(e.sgst).toBe(e.cgst);
    expect(taxable + e.cgst + e.sgst).toBe(e.total);
    expect(e.total - e.oldGold).toBe(e.toPay);
  });
});
