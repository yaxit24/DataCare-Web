'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import PaymentForm from '../../../../components/PaymentForm';
function PaymentPage() {
  return <PaymentForm kind="payment" />;
}

export default keptScreen(
  (search) =>
    search.get('mode') === 'BANK'
      ? { href: '/txn/payment?mode=BANK', label: 'Bank Payment', api: '/payments' }
      : { href: '/txn/payment', label: 'Cash Payment', api: '/payments' },
  PaymentPage,
);
