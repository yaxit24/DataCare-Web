'use client';
import { useFormEscape } from '../../../../components/useFormEscape';
import { useUpperCaseTyping } from '../../../../lib/upperCaseTyping';

/** The Sales form's own key handling (KeyPreview): Esc (SAL-658) and the capitals (SAL-457), on the same element. */
export function useSaleEscape(options: Parameters<typeof useFormEscape>[0]) {
  const form = useFormEscape(options);
  useUpperCaseTyping(form.ref);
  return form;
}
