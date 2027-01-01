import Link from 'next/link';
import { redirect } from 'next/navigation';
import { APP_NAME, OFFER } from '@datacare/core';
import { manyShops, signUpOpen } from '../../lib/publicSite';
import { EXAMPLE } from './exampleBill';
import styles from './public.module.css';

export const metadata = {
  title: `${APP_NAME}: billing, stock and accounts for jewellery shops`,
  description:
    'Gold and silver billing, old gold, tags, orders, approvals, stock, GST reports and accounts for a jewellery shop, in the browser.',
};

const WORK: ReadonlyArray<readonly [title: string, text: string]> = [
  [
    'Sell',
    'Bills by tag or by weight, with making charge, stones, HUID and GST. Old gold comes off the same bill, and the rest can be paid by cash, card or bank.',
  ],
  [
    'Buy',
    'Purchases and purchase returns, with fine weight and labour. What you owe a supplier is kept in rupees and in metal.',
  ],
  [
    'Orders and approvals',
    'Take an order with its advance, or send pieces out on approval. You see what is still out, and with whom.',
  ],
  [
    'Tags and stock',
    'Give every piece a tag with its weights. Stock by item, group and tag, in pieces, gross, net and fine.',
  ],
  [
    'Accounts',
    'Cash, bank and contra entries, party ledgers and the day’s cash book. Each bill posts itself.',
  ],
  [
    'GST',
    'GSTR 1, 2 and 3B figures from your own bills, on the screen and in Excel for your accountant.',
  ],
];

const QUESTIONS: ReadonlyArray<readonly [question: string, answer: string]> = [
  [
    'What do I need?',
    'A computer with a current browser and an internet connection. There is nothing to install.',
  ],
  [
    'Can my staff use it too?',
    'Yes. Give each person their own user name and choose what they may see, change, delete and print. You can pause a user at any time.',
  ],
  [
    'I know a desktop jewellery program. Is this different?',
    'The screens, the keys and the order of the fields follow the desktop way of working: Enter moves on, and a voucher can be typed without the mouse.',
  ],
  [
    'Can I take my data with me?',
    'Yes. You can download a backup of the whole shop, and reports go to PDF and Excel.',
  ],
  [
    'What happens when the free time ends?',
    'You can still sign in, look everything up, print it and back it up. New entries wait until you choose a plan.',
  ],
];

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const grams = (weight: number) => `${weight.toFixed(3)} g`;

export default function Home() {
  if (!manyShops()) redirect('/dashboard');
  const open = signUpOpen();
  const start = open ? (
    <Link href="/signup" className={styles.button}>
      Create your shop
    </Link>
  ) : (
    <p className={styles.soon}>New shops cannot be created yet. Opening soon.</p>
  );
  return (
    <>
      <section className={styles.hero}>
        <div className={styles.inner}>
          <div>
            <h1>The whole jewellery shop, from the tag to the GST return</h1>
            <p className={styles.lead}>
              {APP_NAME} makes your bills, counts your gold and keeps your accounts. It runs in the
              browser, so the counter and the back office work on the same books.
            </p>
            {start}
            {open && <p className={styles.small}>{OFFER.trialDays} days free.</p>}
          </div>
          <figure className={styles.bill}>
            <figcaption>An example bill</figcaption>
            <table>
              <tbody>
                <tr className={styles.piece}>
                  <th scope="row">
                    Ring, 22 carat
                    <small>Tag R-118, HUID AB12CD</small>
                  </th>
                  <td>{grams(EXAMPLE.gross)}</td>
                </tr>
                <tr>
                  <th scope="row">Less stones</th>
                  <td>{grams(EXAMPLE.stone)}</td>
                </tr>
                <tr className={styles.sum}>
                  <th scope="row">Net weight</th>
                  <td>{grams(EXAMPLE.net)}</td>
                </tr>
                <tr>
                  <th scope="row">Gold at {rupees(EXAMPLE.rate)} a gram</th>
                  <td>{rupees(EXAMPLE.metal)}</td>
                </tr>
                <tr>
                  <th scope="row">Making, 8%</th>
                  <td>{rupees(EXAMPLE.making)}</td>
                </tr>
                <tr>
                  <th scope="row">Stones</th>
                  <td>{rupees(EXAMPLE.stones)}</td>
                </tr>
                <tr>
                  <th scope="row">CGST 1.5%</th>
                  <td>{rupees(EXAMPLE.cgst)}</td>
                </tr>
                <tr>
                  <th scope="row">SGST 1.5%</th>
                  <td>{rupees(EXAMPLE.sgst)}</td>
                </tr>
                <tr className={styles.sum}>
                  <th scope="row">Bill total</th>
                  <td>{rupees(EXAMPLE.total)}</td>
                </tr>
                <tr>
                  <th scope="row">Less old gold</th>
                  <td>{rupees(EXAMPLE.oldGold)}</td>
                </tr>
                <tr className={styles.pay}>
                  <th scope="row">To pay</th>
                  <td>{rupees(EXAMPLE.toPay)}</td>
                </tr>
              </tbody>
            </table>
          </figure>
        </div>
      </section>

      <section id="work" className={styles.section}>
        <div className={styles.inner}>
          <h2>What you can do with it</h2>
          <dl className={styles.work}>
            {WORK.map(([title, text]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="price" className={styles.price}>
        <div className={styles.inner}>
          <h2>Price</h2>
          {OFFER.plans.map((plan) => (
            <div key={plan.name} className={styles.plan}>
              <h3>{plan.name}</h3>
              <p>
                {plan.perMonth === null || plan.perYear === null
                  ? 'The price is not announced yet.'
                  : `${rupees(plan.perMonth)} a month or ${rupees(plan.perYear)} a year, plus GST.`}
              </p>
              <p>
                Everything above, for one shop and its staff. The first {OFFER.trialDays} days are
                free.
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.inner}>
          <h2>Questions</h2>
          <dl className={styles.questions}>
            {QUESTIONS.map(([question, answer]) => (
              <div key={question}>
                <dt>{question}</dt>
                <dd>{answer}</dd>
              </div>
            ))}
          </dl>
          {open && start}
        </div>
      </section>
    </>
  );
}
