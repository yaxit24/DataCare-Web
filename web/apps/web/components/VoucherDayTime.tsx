'use client';
import { useEffect, useState } from 'react';
import { weekdayOf } from '../lib/contraKeys';

const now = () => new Date().toTimeString().slice(0, 8);

/**
 * The day and time boxes beside a voucher date (`mDay`, `mTime`): the saved time of an opened voucher, else the time the new
 * one was opened (CLEAR_DATA, TR_SALE_RTN.cs:9891-9893; TR_SALE_ORD.cs:8541). `voucher` names the voucher; blank is a new one.
 */
export function VoucherDayTime({
  date,
  savedTime,
  voucher,
  testId,
}: {
  date: string;
  savedTime: string;
  voucher: string;
  testId: string;
}) {
  const [opened, setOpened] = useState('');
  useEffect(() => {
    if (!voucher) setOpened(now());
  }, [voucher]);
  return (
    <small className="muted">
      <span data-testid={`${testId}-day`}>{date ? weekdayOf(date) : ''}</span>{' '}
      <span data-testid={`${testId}-time`}>{(voucher ? savedTime : opened).slice(0, 8)}</span>
    </small>
  );
}
