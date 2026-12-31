'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import ApprovalVoucherForm from '../../../../components/ApprovalVoucherForm';

function ApprovalReturnPage() {
  return <ApprovalVoucherForm kind="return" />;
}

export default keptScreen(
  { href: '/txn/tour-return', label: 'Approval Rtn', api: '/tour' },
  ApprovalReturnPage,
);
