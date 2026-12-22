'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';

/**
 * The picture of the grid row the cursor is on, read only: the design's when the row has a design and its image, else the tag's
 * (TR_WH_SALE.cs:14077-14169, TR_SALE_RTN.cs:15276-15345). A double click enlarges it and the next one closes it
 * (PicImage_DoubleClick / PicZoom_DoubleClick, TR_WH_SALE.cs:14471-14488). It is taken or removed on the tag's own screen.
 */
export function RowPicture({
  endpoint,
  tagNo,
  vchSrno,
  designNo,
  designImageId,
  testId,
}: {
  /** The form's entry-helps read. */
  endpoint: string;
  tagNo: string;
  vchSrno: string;
  designNo: string;
  designImageId: string;
  testId: string;
}) {
  const [src, setSrc] = useState('');
  const [zoom, setZoom] = useState(false);
  const image = designImageId.trim();
  const design = image && image.toUpperCase() !== 'N' && designNo.trim() ? image : '';
  const typed = tagNo.trim();
  const tag = typed.toUpperCase() === 'N' ? '' : typed;
  useEffect(() => {
    setSrc('');
    setZoom(false);
    if (!design && !tag) return;
    let live = true;
    const query = new URLSearchParams({
      pictureOf: tag || 'N',
      vchSrno: vchSrno.trim() || '0',
      ...(design ? { designImageId: design } : {}),
    });
    // A tag still being typed is not looked up at every key.
    const timer = setTimeout(() => {
      get<{ picture: string | null }>(`${endpoint}?${query}`)
        .then(({ picture }) => {
          if (live) setSrc(picture ?? '');
        })
        .catch(() => {});
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [endpoint, tag, vchSrno, design]);
  if (!src) return null;
  return (
    <div
      className="panel"
      data-testid={testId}
      style={{ width: zoom ? '100%' : 190, textAlign: 'center' }}
    >
      <img
        src={src}
        alt={design ? `Design ${designNo.trim()}` : `Tag ${tag}`}
        title="Double click to enlarge"
        onDoubleClick={() => setZoom((value) => !value)}
        style={{
          maxWidth: zoom ? '100%' : 178,
          maxHeight: zoom ? 560 : 146,
          objectFit: 'contain',
        }}
      />
    </div>
  );
}
