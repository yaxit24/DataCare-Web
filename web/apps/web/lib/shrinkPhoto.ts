/**
 * A photograph made smaller before it is sent, as BtnImgS_Click does before it saves one (TR_TAG_OPBL.cs:11851-11885): the
 * picture is scaled by its width, then saved as a JPEG whose quality follows the size of the scaled file. The server keeps
 * its limit of 4 MB; a file small enough in both ways goes as it is.
 */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const WHOLE_FILE_BYTES = 1_000_000;

/** The scale by width (:11853). */
export function photoScale(width: number): number {
  if (width > 5000) return 0.5;
  if (width > 4500) return 0.6;
  if (width > 4000) return 0.7;
  if (width > 3500) return 0.8;
  if (width > 3000) return 0.75;
  if (width > 2500) return 0.8;
  return width > 2000 ? 0.9 : 1;
}

/** The JPEG quality by the size of the scaled file, in whole megabytes (:11868-11885). */
export function photoQuality(bytes: number): number {
  if (bytes <= WHOLE_FILE_BYTES) return 100;
  const mb = Math.floor(bytes / 1_000_000);
  if (mb > 30) return 20;
  if (mb > 25) return 30;
  if (mb > 20) return 35;
  if (mb > 15) return 40;
  if (mb > 10) return 50;
  if (mb > 7) return 55;
  if (mb > 5) return 70;
  if (mb > 3) return 75;
  if (mb > 2) return 80;
  return mb > 1 ? 85 : 90;
}

const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('The picture could not be made smaller.')),
      'image/jpeg',
      quality / 100,
    ),
  );

export async function shrinkPhoto(file: File): Promise<File> {
  if (!file.size || (file.type && !['image/jpeg', 'image/png'].includes(file.type))) return file;
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    // Not a picture the browser can read: the server names the problem.
    return file;
  }
  try {
    const scale = photoScale(picture.width);
    if (scale === 1 && file.size <= WHOLE_FILE_BYTES) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const context = canvas.getContext('2d');
    if (!context) return file;
    // A JPEG has no transparency: a clear PNG background becomes white.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    // The desktop writes temp.jpg at GDI+'s own quality of 75 and reads its size.
    let quality = photoQuality((await jpeg(canvas, 75)).size);
    let blob = await jpeg(canvas, quality);
    while (blob.size > MAX_PHOTO_BYTES && quality > 20) {
      quality -= 10;
      blob = await jpeg(canvas, quality);
    }
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
  } finally {
    picture.close();
  }
}
