import Link from 'next/link';
import { APP_NAME } from '@datacare/core';
import { BrandMark } from '../../components/BrandMark';
import { signUpOpen } from '../../lib/publicSite';
import styles from './public.module.css';

export const dynamic = 'force-dynamic';

/** The pages anybody can read without signing in. Only the service for many shops has them (APP_MODE=saas). */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.site}>
      <header className={styles.top}>
        <div className={styles.inner}>
          <Link href="/" className={styles.brand}>
            <BrandMark size={32} />
            {APP_NAME}
          </Link>
          <nav aria-label="Site">
            <Link href="/#work" className={styles.wide}>
              What it does
            </Link>
            <Link href="/#price" className={styles.wide}>
              Price
            </Link>
            <Link href="/login">Sign in</Link>
            {signUpOpen() && (
              <Link href="/signup" className={styles.button}>
                Create a shop
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className={styles.foot}>
        <div className={styles.inner}>
          <span>{APP_NAME}, software for jewellery shops</span>
          <nav aria-label="Legal">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
