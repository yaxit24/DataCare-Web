import { notFound } from 'next/navigation';
import { OPERATOR, TERMS_DATE } from '@datacare/core';
import { manyShops } from '../../lib/publicSite';
import styles from './public.module.css';

/**
 * A legal text. We wrote it ourselves for now (owner decision, 2 Jan 2027); who runs the service is named once it is filled
 * in (core offer.ts), and must be before anybody outside uses it.
 */
export function LegalPage({
  title,
  parts,
}: {
  title: string;
  parts: ReadonlyArray<readonly [heading: string, ...paragraphs: string[]]>;
}) {
  if (!manyShops()) notFound();
  const { name, address, email } = OPERATOR;
  return (
    <article className={styles.legal}>
      <h1>{title}</h1>
      <p>
        Text of <time dateTime={TERMS_DATE}>{TERMS_DATE.split('-').reverse().join('/')}</time>.
      </p>
      {parts.map(([heading, ...paragraphs]) => (
        <section key={heading}>
          <h2>{heading}</h2>
          {paragraphs.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </section>
      ))}
      {name && address && email && (
        <section>
          <h2>Who we are</h2>
          <p>
            {name}, {address}. Write to {email}.
          </p>
        </section>
      )}
    </article>
  );
}
