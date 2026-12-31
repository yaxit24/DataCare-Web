'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import ApprovalVoucherForm from '../../../../components/ApprovalVoucherForm';

function ApprovalIssuePage() {
  return <ApprovalVoucherForm kind="issue" />;
}

export default keptScreen(
  { href: '/txn/tour', label: 'Approval Isu', api: '/tour' },
  ApprovalIssuePage,
);
