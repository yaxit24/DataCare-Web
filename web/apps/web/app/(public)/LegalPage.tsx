import { notFound } from 'next/navigation';
import { OPERATOR, TERMS_DATE } from '@datacare/core';
import { manyShops } from '../../lib/publicSite';
import styles from './public.module.css';

/** A legal text that is still a draft: it says so itself, and what only the owner can fill in stands in brackets. */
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
      <p role="note" className={styles.draft}>
        This is a draft. It is not in force until it has been checked.
      </p>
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
      <section>
        <h2>Who we are</h2>
        <p>
          {name ?? '[name of the business]'}, {address ?? '[address]'}. Write to{' '}
          {email ?? '[email address]'}.
        </p>
      </section>
    </article>
  );
}
