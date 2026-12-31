import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_NAME } from '@datacare/core';
import { describe, expect, it } from 'vitest';
import { brandSvg } from '../lib/brandDrawing';

const root = join(import.meta.dirname, '..');
const filesOf = (folder: string) =>
  readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(root, folder, name));
/** The program without its comments: they cite the desktop source, whose name stays. */
const withoutComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

describe('the name and look of the web app (owner decision, 31 Dec 2026)', () => {
  it('no text a user reads names the app DataCare', () => {
    const files = [
      ...['app', 'components', 'lib', '../api/src', '../../packages/core/src'].flatMap(filesOf),
    ];
    expect(files.length).toBeGreaterThan(900);
    // The layout specs are files on the server, named after the desktop's forms.
    const allowed = /'DataCareNext\.' \+ n \+|\^DataCareNext\\\./;
    const found = files.flatMap((file) =>
      withoutComments(readFileSync(file, 'utf8'))
        .split('\n')
        .filter((line) => /Data ?Care(Next| Next)?\b/.test(line) && !allowed.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(found).toEqual([]);
    expect(APP_NAME).toBe('HemaCloud');
  });

  it("the browser tab's icon is the small drawing of lib/brandDrawing.ts; after a change there write it to app/icon.svg", () => {
    expect(readFileSync(join(root, 'app/icon.svg'), 'utf8').trim()).toBe(brandSvg('small'));
    expect(brandSvg('normal')).not.toBe(brandSvg('small'));
  });

  it('every text of the look has a contrast of 4.5 or more, and the waiting dot is not the gold of the open menu', () => {
    const css = readFileSync(join(root, 'app/globals.css'), 'utf8');
    const colour = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)![1]!;
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => {
        const part = parseInt(hex.slice(at, at + 2), 16) / 255;
        return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (one: string, other: string) => {
      const [low, high] = [light(one), light(other)].sort((a, b) => a - b);
      return (high! + 0.05) / (low! + 0.05);
    };
    const pairs = [
      ...['ink', 'muted', 'accent', 'ok', 'err'].flatMap((text) => [
        [text, 'panel'],
        [text, 'bg'],
      ]),
      ['accent-ink', 'accent'],
      ['side-ink', 'side'],
      ['side-ink', 'side-hover'],
    ];
    const poor = pairs.filter(([text, back]) => contrast(colour(text!), colour(back!)) < 4.5);
    expect(poor).toEqual([]);
    for (const grey of ['#8297ad', '#8aa0b6'])
      expect(contrast(grey, colour('side'))).toBeGreaterThan(4.5);
    expect(css).toContain('box-shadow: inset 4px 0 var(--gold);');
    expect(css.match(/var\(--gold\)/g)).toHaveLength(1);
    expect(css).toMatch(/\.waiting \{[^}]*border-radius: 50%;\s*background: #ffb020;/);
  });
});
