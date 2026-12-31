'use client';
import { useId } from 'react';
import { brandSvg } from '../lib/brandDrawing';

/** The app's icon beside its name; the name says it, so the picture is silent. The drawing is our own constant text. */
export function BrandMark({ size }: { size: number }) {
  const gradient = `brand${useId().replace(/[^\w-]/g, '')}`;
  return (
    <span
      className="brand-mark"
      style={{ width: size, height: size }}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: brandSvg(size > 32 ? 'normal' : 'small', gradient) }}
    />
  );
}
