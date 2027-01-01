import { APP_NAME } from '@datacare/core';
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
          'Price',
          'The service is free for now. If it is to cost something, we tell you at least 60 days before, and you decide whether to go on.',
          'If you do not go on, you can still read, print and back up your shop for 90 days.',
        ],
        [
          'Your figures',
          'Check your bills, taxes and returns before you use or file them. The service helps you keep books; it does not replace your accountant.',
        ],
        [
          'Your data',
          'What you enter stays yours, and you can download a backup of your shop at any time. We also make backups of the whole service several times a day, so that we can bring it back after a fault.',
        ],
        [
          'What is not allowed',
          'Breaking the law, trying to reach the data of other shops, disturbing the service, or selling access to it.',
        ],
        [
          'When something goes wrong',
          'We work with care, but we cannot promise that the service is always there or free of mistakes. Tell us when something is wrong, and we mend it as soon as we can.',
          'As far as the law allows, we are not liable for lost business or profit, or for taxes and penalties that come from figures nobody checked. Nothing here takes away a right that the law gives you.',
        ],
        [
          'Ending',
          'You can stop at any time; download a backup first. We may stop a shop that breaks these terms. Its administrator can still download the backup.',
          'If we end the whole service, we tell you at least 90 days before.',
        ],
        [
          'Changes and law',
          'When we change these terms in something that matters to you, we tell you in the program at least 30 days before. The law of India applies.',
        ],
      ]}
    />
  );
}
