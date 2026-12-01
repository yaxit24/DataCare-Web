'use client';

import { useEffect, useState } from 'react';
import { getBlob } from '../lib/api';

/**
 * The picture beside the Approval Isu / Rtn grid (PicImage, TR_APR_ISU.cs:2105-2113, :7033-7177): the selected
 * line's design image when it has a design and an image id, otherwise its tag image, read only, saved or not; a double click enlarges it (PicImage_DoubleClick, :7314-7330). Select, capture and
 * delete exist only on the karigar-order books of the shared form (:5649-5653), not on the approval menus.
 */
export function ApprovalImagePanel({
  route,
  coBook,
  tagNo,
  vchSrno,
  designNo,
  designImageId,
}: {
  route: string;
  coBook: string;
  tagNo: string;
  vchSrno: string;
  designNo: string;
  designImageId: string;
}) {
  const [src, setSrc] = useState('');
  const [zoom, setZoom] = useState(false);
  const tag = tagNo.trim();
  const design = designNo.trim();
  const imageId = designImageId.trim();
  const designShown = !!design && !!imageId && imageId.toUpperCase() !== 'N';
  useEffect(() => {
    setSrc('');
    setZoom(false);
    if (!coBook || (!designShown && (!tag || tag.toUpperCase() === 'N'))) return;
    let url = '';
    let live = true;
    const query = new URLSearchParams({ coBook, tagNo: tag, vchSrno: vchSrno || '0' });
    if (design) query.set('designNo', design);
    if (imageId) query.set('designImageId', imageId);
    getBlob(`${route}/image?${query.toString()}`)
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [route, coBook, tag, vchSrno, design, imageId, designShown]);
  return (
    <div
      className="panel"
      data-testid="approval-image"
      style={{ width: zoom ? '100%' : 190, minHeight: 150, textAlign: 'center' }}
    >
      {src ? (
        <img
          src={src}
          alt={designShown ? `Design ${design}` : `Tag ${tag}`}
          data-testid="approval-image-preview"
          title="Double click to enlarge"
          onDoubleClick={() => setZoom((value) => !value)}
          style={{
            maxWidth: zoom ? '100%' : 178,
            maxHeight: zoom ? 560 : 146,
            objectFit: 'contain',
          }}
        />
      ) : (
        <span className="muted" data-testid="approval-image-empty">
          {tag && tag.toUpperCase() !== 'N' ? 'No image' : ''}
        </span>
      )}
    </div>
  );
}
