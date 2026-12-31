'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { get } from '../../../lib/api';
import { useBusinessScope } from '../../../components/BusinessScope';
import { useMenuRights } from '../../../components/MenuRights';
import { DailyRateFirst } from '../../../components/DailyRateFirst';
import { DailyRateLabels } from '../../../components/DailyRateLabels';

export default function Dashboard() {
  const { coYear } = useBusinessScope();
  const [sales, setSales] = useState<{ count: number; total: number } | null>(null);
  const [tb, setTb] = useState<{ balanced: boolean; grandDr: number } | null>(null);

  const { mayView, mayOpen } = useMenuRights();
  // The figures are those of two reports: only for a user who may open them.
  const showSales = mayView('Reports/Sales Register');
  const showBalance = mayView('Reports/Trial Balance');
  const actions = [
    ['/txn/sales', 'New Sale'],
    ['/masters/items', 'Items'],
    ['/masters/accounts', 'Accounts'],
    ['/reports/sales-register', 'Sales Register'],
    ['/reports/trial-balance', 'Trial Balance'],
  ].filter(([href]) => mayOpen(href!));

  useEffect(() => {
    (async () => {
      if (showSales) {
        const sr = await get<any>(`/reports/sales-register?coYear=${coYear}`).catch(() => null);
        if (sr) setSales({ count: sr.rows?.length ?? 0, total: sr.totals?.totAmt ?? 0 });
      }
      if (!showBalance) return;
      const t = await get<any>(`/reports/trial-balance?coYear=${coYear}`).catch(() => null);
      if (t) setTb({ balanced: !!t.balanced, grandDr: t.grandDr ?? 0 });
    })();
  }, [coYear, showSales, showBalance]);

  return (
    <div>
      <h1>
        Dashboard <span className="muted">FY {coYear}</span>
      </h1>
      <DailyRateFirst />
      <DailyRateLabels />
      <div className="tiles">
        {showSales && (
          <>
            <div className="tile">
              <div className="muted">Sales Invoices</div>
              <div className="big kpi">{sales?.count ?? '—'}</div>
            </div>
            <div className="tile">
              <div className="muted">Sales Total (₹)</div>
              <div className="big kpi">{sales ? sales.total.toLocaleString('en-IN') : '—'}</div>
            </div>
          </>
        )}
        {showBalance && (
          <>
            <div className="tile">
              <div className="muted">Trial Balance</div>
              <div className="big" style={{ color: tb?.balanced ? 'var(--ok)' : 'var(--err)' }}>
                {tb ? (tb.balanced ? 'Balanced' : 'Off') : '—'}
              </div>
            </div>
            <div className="tile">
              <div className="muted">Ledger Total (₹)</div>
              <div className="big kpi">{tb ? tb.grandDr.toLocaleString('en-IN') : '—'}</div>
            </div>
          </>
        )}
      </div>

      {actions.length > 0 && (
        <div className="panel">
          <h2>Quick actions</h2>
          <div className="toolbar">
            {actions.map(([href, name], i) => (
              <Link
                key={href}
                className={i ? 'ghost' : 'primary'}
                href={href!}
                style={{ padding: '7px 14px', borderRadius: 4 }}
              >
                {name}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
