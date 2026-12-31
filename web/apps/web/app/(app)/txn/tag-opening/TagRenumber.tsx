'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useWindowHome } from '../../../../components/KeptScreens';
import type { Line } from './tagOpeningLine';

/** BtnTagReNumber_Click's question (TR_TAG_OPBL.cs:13092). */
const RENUMBER_CONFIRM = 'This Item Tag No Re Numbaring ?';

/**
 * TOP-088: "Tag Re Number" of a saved opening voucher and the list of new and old numbers (TagReNumberVch.rpt, :13210) with
 * its Print. The server renumbers the saved voucher, so changes still on the screen are saved or cancelled first.
 */
export function TagRenumber({
  vchNo,
  vchDate,
  lines,
  canPrint,
  request,
  print,
  changed,
  reopen,
  say,
  fail,
}: {
  vchNo: string;
  vchDate: string;
  lines: Line[];
  canPrint: boolean;
  request: () => Promise<unknown>;
  /** Opens the list as TagReNumberVch.rpt draws it (U358). */
  print: () => void;
  changed: () => boolean;
  reopen: () => Promise<boolean>;
  say: (message: string) => void;
  fail: (error: unknown) => void;
}) {
  const home = useWindowHome();
  const [listed, setListed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!vchNo) return null;
  const numbered = lines.filter((line) => line.sfNo.trim());

  async function renumber() {
    if (changed()) return say('Save or cancel the changes of this voucher first.');
    if (!window.confirm(RENUMBER_CONFIRM)) return;
    setBusy(true);
    say('');
    try {
      await request();
      if (await reopen()) setListed(true);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="ghost" disabled={busy} onClick={() => void renumber()}>
        Tag Re Number
      </button>
      {numbered.length > 0 && (
        <button type="button" className="ghost" onClick={() => setListed(true)}>
          New / Old Tag No
        </button>
      )}
      {listed &&
        numbered.length > 0 &&
        createPortal(
          <div
            role="presentation"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              background: 'rgba(0,0,0,.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <section
              className="panel"
              style={{ padding: 10, maxWidth: '92vw' }}
              role="dialog"
              aria-modal="true"
              aria-label="New and old tag numbers"
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                setListed(false);
              }}
            >
              <h2>
                Tag Re Number · Vch No {vchNo} · {vchDate.split('-').reverse().join('/')}
              </h2>
              <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
                <table className="grid">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>New TagNo</th>
                      <th>Old TagNo</th>
                      <th className="num">Pcs</th>
                      <th className="num">Gr Wt</th>
                      <th className="num">Net Wt</th>
                      <th className="num">Lbr Amt</th>
                      <th className="num">Oth Amt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {numbered.map((line) => (
                      <tr key={line.tagNo}>
                        <td>{line.itCode}</td>
                        <td>{line.tagNo}</td>
                        <td>{line.sfNo}</td>
                        <td className="num">{line.pcs}</td>
                        <td className="num">{line.grossWt}</td>
                        <td className="num">{line.netWt}</td>
                        <td className="num">{line.lbrAmt}</td>
                        <td className="num">{line.othAmt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="row" style={{ gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    if (canPrint) return print();
                    setListed(false);
                    say('You Have No Print Rights.....');
                  }}
                >
                  Print
                </button>
                <button type="button" className="ghost" autoFocus onClick={() => setListed(false)}>
                  Close
                </button>
              </div>
            </section>
          </div>,
          home,
        )}
    </>
  );
}
