'use client';
import { useState } from 'react';
import { SaleNewAddressQuestion } from './SaleNewAddress';

/**
 * A question whose default button is No (MsgBoxStyle 260 and 292), so Enter answers No. `window.confirm` always starts on
 * OK and serves only the questions the desktop starts on Yes. Put `question` in the page and await `ask`.
 */
export function useNoFirstQuestion() {
  const [asking, setAsking] = useState<{ text: string; answer: (yes: boolean) => void } | null>(
    null,
  );
  const ask = (text: string) =>
    new Promise<boolean>((answer) => {
      setAsking({ text, answer });
    });
  const question = (
    <SaleNewAddressQuestion
      open={asking !== null}
      text={asking?.text}
      onAnswer={(yes) => {
        setAsking(null);
        asking?.answer(yes);
      }}
    />
  );
  return { ask, question };
}
