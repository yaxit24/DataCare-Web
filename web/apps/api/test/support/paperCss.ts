/**
 * The rules of a style sheet in which a `font:` shorthand comes after `line-height` and so sets it back to normal
 * (the Mac's third mend of G394, 1 Jan 2027): the selectors of those rules.
 */
export const lineHeightLost = (css: string): string[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => /line-height:[^;]*;(?:[^;]*;)*?\s*font:/.test(body!))
    .map(([, selector]) => selector!.trim());

/** The style sheet of a printed page. */
export const styleOf = (html: string): string => /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? '';
