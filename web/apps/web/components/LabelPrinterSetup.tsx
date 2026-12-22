'use client';
import { useEffect, useState } from 'react';
import { openDocument } from '../lib/openDocument';
import {
  LABEL_PRINTER_DEFAULT,
  labelSheetUrl,
  millimetres,
  readLabelPrinter,
  saveLabelPrinter,
} from '../lib/labelPrinter';

/**
 * Label printer setup: a web addition below the desktop's own controls of Tag Print, closed until it is opened. The saved
 * values apply to every tag label this browser prints (Tag Print, Tag Opening and Only Tag Entry).
 */
export function LabelPrinterSetup({ file, canPrint }: { file: string; canPrint: boolean }) {
  const [x, setX] = useState('0');
  const [y, setY] = useState('0');
  const [dpi, setDpi] = useState<203 | 300>(LABEL_PRINTER_DEFAULT.dpi);
  const [note, setNote] = useState('');

  useEffect(() => {
    const saved = readLabelPrinter();
    setX(String(saved.x));
    setY(String(saved.y));
    setDpi(saved.dpi);
  }, []);

  /** Leaving a box saves it, as the value that will be used. */
  function save(next: { x?: string; y?: string; dpi?: 203 | 300 } = {}) {
    const value = {
      x: millimetres(next.x ?? x),
      y: millimetres(next.y ?? y),
      dpi: next.dpi ?? dpi,
    };
    setX(String(value.x));
    setY(String(value.y));
    setDpi(value.dpi);
    setNote(
      saveLabelPrinter(value)
        ? 'Saved on this computer.'
        : 'This browser does not keep the setting.',
    );
    return value;
  }

  const box = (label: string, value: string, set: (v: string) => void) => (
    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      {label}
      <input
        type="number"
        aria-label={label}
        step={0.1}
        min={-60}
        max={60}
        value={value}
        style={{ width: 72 }}
        onChange={(e) => set(e.target.value)}
        onBlur={() => save()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />
    </label>
  );

  return (
    <details data-testid="label-printer-setup" style={{ marginTop: 8 }}>
      <summary>Label printer setup</summary>
      <div
        className="row"
        style={{ gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}
      >
        {box('Move right (mm)', x, setX)}
        {box('Move down (mm)', y, setY)}
        <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          Printer dpi
          <select
            aria-label="Printer dpi"
            value={dpi}
            onChange={(e) => save({ dpi: Number(e.target.value) === 300 ? 300 : 203 })}
          >
            <option value={203}>203</option>
            <option value={300}>300</option>
          </select>
        </label>
        <button
          type="button"
          className="ghost"
          disabled={!canPrint}
          onClick={() => openDocument(labelSheetUrl(file, save(), true))}
        >
          Test Label
        </button>
        <span className="muted" role="status">
          {note || 'Use a minus sign to move left or up.'}
        </span>
      </div>
    </details>
  );
}
