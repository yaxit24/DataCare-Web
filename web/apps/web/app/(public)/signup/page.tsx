import { notFound } from 'next/navigation';
import { APP_NAME, isSignUpMode, OFFER } from '@datacare/core';
import { manyShops } from '../../../lib/publicSite';
import styles from '../public.module.css';
import { SignUpForm } from './SignUpForm';

export const metadata = { title: `Create your shop, ${APP_NAME}` };

/** S2: a shop makes itself. `?code=` fills in the invitation code of a link that we sent. */
export default async function SignUp({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  if (!manyShops()) notFound();
  const mode = process.env.SIGNUP_MODE?.trim() || 'closed';
  const { code } = await searchParams;
  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        {!isSignUpMode(mode) || mode === 'closed' ? (
          <>
            <h1>Create your shop</h1>
            <p>New shops cannot be created yet. Opening soon.</p>
          </>
        ) : (
          <SignUpForm
            invited={mode === 'invite'}
            code={typeof code === 'string' ? code : ''}
            trialDays={OFFER.trialDays}
          />
        )}
      </div>
    </section>
  );
}
