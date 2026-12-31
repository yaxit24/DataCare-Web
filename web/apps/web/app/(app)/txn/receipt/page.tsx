'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import PaymentForm from '../../../../components/PaymentForm';
function ReceiptPage() {
  return <PaymentForm kind="receipt" />;
}

export default keptScreen(
  (search) =>
    search.get('mode') === 'BANK'
      ? { href: '/txn/receipt?mode=BANK', label: 'Bank Received', api: '/receipts' }
      : { href: '/txn/receipt', label: 'Cash Received', api: '/receipts' },
  ReceiptPage,
);
