'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { get } from '../../../lib/api';
import { useBusinessScope, useEditionCode } from '../../../components/BusinessScope';
import { DASHBOARD_REPORTS, dashboardOffers, tileFailure } from '../../../lib/dashboardTiles';
import { DailyRateFirst } from '../../../components/DailyRateFirst';
import { DailyRateLabels } from '../../../components/DailyRateLabels';

export default function Dashboard() {
  const { coYear } = useBusinessScope();
  const [sales, setSales] = useState<{ count: number; total: number } | null>(null);
  const [tb, setTb] = useState<{ balanced: boolean; grandDr: number } | null>(null);
  // A failed read is said on its tiles, never left as a blank (B388; lib/dashboardTiles.ts tileFailure).
  const [salesFailed, setSalesFailed] = useState('');
  const [tbFailed, setTbFailed] = useState('');
  // B388: only the tiles whose report the running edition has (lib/dashboardTiles.ts); the others are not drawn and
  // their report is not asked for.
  const edition = useEditionCode();
  const offers = (path: string) => dashboardOffers(path, edition);
  const salesOn = offers(DASHBOARD_REPORTS.sales);
  const trialOn = offers(DASHBOARD_REPORTS.trialBalance);

  useEffect(() => {
    (async () => {
      if (salesOn) {
        setSalesFailed('');
        const sr = await get<any>(`${DASHBOARD_REPORTS.sales}?coYear=${coYear}`).catch((e) => {
          setSalesFailed(tileFailure(e));
          return null;
        });
        if (sr) setSales({ count: sr.rows?.length ?? 0, total: sr.totals?.totAmt ?? 0 });
      }
      if (trialOn) {
        setTbFailed('');
        const t = await get<any>(`${DASHBOARD_REPORTS.trialBalance}?coYear=${coYear}`).catch(
          (e) => {
            setTbFailed(tileFailure(e));
            return null;
          },
        );
        if (t) setTb({ balanced: !!t.balanced, grandDr: t.grandDr ?? 0 });
      }
    })();
  }, [coYear, salesOn, trialOn]);

  return (
    <div>
      <h1>
        Dashboard <span className="muted">FY {coYear}</span>
      </h1>
      <DailyRateFirst />
      <DailyRateLabels />
      <div className="tiles">
        {salesOn && (
          <>
            <div className="tile" data-testid="dashboard-tile-sales-count">
              <div className="muted">Sales Invoices</div>
              {salesFailed ? (
                <div className="msg err">{salesFailed}</div>
              ) : (
                <div className="big kpi">{sales?.count ?? '—'}</div>
              )}
            </div>
            <div className="tile" data-testid="dashboard-tile-sales-total">
              <div className="muted">Sales Total (₹)</div>
              {salesFailed ? (
                <div className="msg err">{salesFailed}</div>
              ) : (
                <div className="big kpi">{sales ? sales.total.toLocaleString('en-IN') : '—'}</div>
              )}
            </div>
          </>
        )}
        {trialOn && (
          <>
            <div className="tile" data-testid="dashboard-tile-trial-balance">
              <div className="muted">Trial Balance</div>
              {tbFailed ? (
                <div className="msg err">{tbFailed}</div>
              ) : (
                <div className="big" style={{ color: tb?.balanced ? 'var(--ok)' : 'var(--err)' }}>
                  {tb ? (tb.balanced ? 'Balanced' : 'Off') : '—'}
                </div>
              )}
            </div>
            <div className="tile" data-testid="dashboard-tile-ledger-total">
              <div className="muted">Ledger Total (₹)</div>
              {tbFailed ? (
                <div className="msg err">{tbFailed}</div>
              ) : (
                <div className="big kpi">{tb ? tb.grandDr.toLocaleString('en-IN') : '—'}</div>
              )}
            </div>
          </>
        )}
      </div>

      <div className="panel">
        <h2>Quick actions</h2>
        <div className="toolbar">
          <Link
            className="primary"
            href="/txn/sales"
            style={{ padding: '7px 14px', borderRadius: 4 }}
          >
            New Sale
          </Link>
          <Link
            className="ghost"
            href="/masters/accounts"
            style={{ padding: '7px 12px', borderRadius: 4 }}
          >
            Accounts
          </Link>
          <Link
            className="ghost"
            href="/masters/items"
            style={{ padding: '7px 12px', borderRadius: 4 }}
          >
            Items
          </Link>
          <Link
            className="ghost"
            href="/reports/sales-register"
            style={{ padding: '7px 12px', borderRadius: 4 }}
          >
            Sales Register
          </Link>
          <Link
            className="ghost"
            href="/reports/trial-balance"
            style={{ padding: '7px 12px', borderRadius: 4 }}
          >
            Trial Balance
          </Link>
        </div>
      </div>
    </div>
  );
}
