import { APP_NAME, OFFER } from '@datacare/core';
import { LegalPage } from '../LegalPage';

export const metadata = { title: `Terms, ${APP_NAME}`, robots: { index: false } };

export default function Terms() {
  return (
    <LegalPage
      title="Terms"
      parts={[
        [
          'The service',
          `${APP_NAME} is software for the bills, stock and accounts of a jewellery shop. You use it over the internet. We may improve it at any time.`,
        ],
        [
          'Your shop and your users',
          'Give correct details when you create a shop, and keep passwords secret. You are responsible for what your users do.',
        ],
        [
          'Free time and payment',
          `The first ${OFFER.trialDays} days are free. After that you pay for a plan in advance, plus GST: [prices and refunds].`,
          'Without a plan the shop can be read, printed and backed up, but nothing new can be saved. Nothing is deleted without notice: [number] days.',
        ],
        [
          'Your figures',
          'Check your bills, taxes and returns before you use or file them. The service helps you keep books; it does not replace your accountant.',
        ],
        [
          'Your data',
          'What you enter stays yours, and you can take a backup at any time. We make our own backups too: [how often and how long].',
        ],
        [
          'What is not allowed',
          'Breaking the law, trying to reach the data of other shops, disturbing the service, or selling access to it.',
        ],
        [
          'Liability, ending and law',
          '[To be written with a lawyer: limits of liability, notice on both sides, place of jurisdiction.]',
        ],
      ]}
    />
  );
}
