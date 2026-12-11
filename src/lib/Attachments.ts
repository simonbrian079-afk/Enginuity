// src/lib/attachments.ts
//
// Turns whatever the student attaches into something the solver can use:
// text, pictures, or both. Images are shrunk, PDFs are read for their text, and
// scanned or short PDFs are also turned into page pictures so diagrams and
// handwriting are not lost.

import type { ImageInput } from './ask';

export interface Attachment {
  name: string;
  kind: 'image' | 'document';
  text?: string; // text pulled out of a document
  images?: ImageInput[]; // the picture itself, or page pictures of a PDF
  preview?: string; // object URL for a thumbnail
  warning?: string; // shown under the file name, e.g. when only some pages were read
}

export const ACCEPT_IMAGES = 'image/*';
export const ACCEPT_FILES = '.pdf,.docx,.txt,.md,.csv,.tex';

const MAX_PAGES_AS_IMAGES = 6;
const SHORT_PDF_PAGES = 3; // short PDFs also get page pictures, so figures are seen

function canvasToImage(canvas: HTMLCanvasElement): ImageInput {
  let data = '';
  for (const quality of [0.8, 0.7, 0.55]) {
    data = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
    if (data && data.length < 900_000) break;
  }
  if (!data) throw new Error('Could not read that file.');
  return { mimeType: 'image/jpeg', data };
}

// Shrinks a photo or screenshot so it is small enough to send
export async function prepareImage(file: Blob): Promise<ImageInput> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That image format isn't supported. Try a screenshot, a JPG or a PNG.");
  }

  const attempts: [number, number][] = [[1600, 0.85], [1280, 0.8], [1024, 0.7]];
  let data = '';
  for (const [maxSide, quality] of attempts) {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not read that image.');
    ctx.fillStyle = '#ffffff'; // flatten transparent PNGs onto white
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    data = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
    if (data.length < 1_500_000) break;
  }
  bitmap.close?.();

  if (!data) throw new Error('Could not read that image.');
  return { mimeType: 'image/jpeg', data };
}

async function renderPdfPage(page: any): Promise<ImageInput> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2, 1400 / base.width) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not read that PDF.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, canvas, viewport } as any).promise;
  return canvasToImage(canvas);
}

async function readPdf(file: File, name: string): Promise<Attachment> {
  const pdfjsLib = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;

  // The text, keeping the line breaks the PDF has
  let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    for (const item of content.items) {
      if (!('str' in item)) continue;
      line += item.str + ((item as any).hasEOL ? '\n' : ' ');
    }
    text += line + '\n\n';
  }
  text = text.replace(/[ \t]+\n/g, '\n').trim();

  // Almost no text means a scanned paper: the pages have to be read as pictures
  const scanned = text.replace(/\s/g, '').length < 40 * pdf.numPages;
  const wantPictures = scanned || pdf.numPages <= SHORT_PDF_PAGES;

  const images: ImageInput[] = [];
  if (wantPictures) {
    const pages = Math.min(pdf.numPages, MAX_PAGES_AS_IMAGES);
    for (let i = 1; i <= pages; i++) images.push(await renderPdfPage(await pdf.getPage(i)));
  }

  if (!text && !images.length) throw new Error('Nothing could be read from that PDF.');

  const warning =
    scanned && pdf.numPages > MAX_PAGES_AS_IMAGES
      ? `Scanned PDF: only the first ${MAX_PAGES_AS_IMAGES} of ${pdf.numPages} pages were read.`
      : undefined;

  return {
    name,
    kind: 'document',
    text: scanned ? undefined : text,
    images: images.length ? images : undefined,
    warning,
  };
}

export async function readAttachment(file: File): Promise<Attachment> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  // A pasted screenshot arrives as "image.png"
  const name = file.name && file.name !== 'image.png' ? file.name : 'Screenshot';

  if (file.type.startsWith('image/')) {
    return {
      name,
      kind: 'image',
      images: [await prepareImage(file)],
      preview: URL.createObjectURL(file),
    };
  }

  if (['txt', 'md', 'csv', 'tex'].includes(ext)) {
    const text = (await file.text()).trim();
    if (!text) throw new Error('That file is empty.');
    return { name, kind: 'document', text };
  }

  if (ext === 'docx') {
    const mammoth = await import('mammoth');
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    const text = value.trim();
    if (!text) throw new Error('Nothing could be read from that Word file.');
    return { name, kind: 'document', text };
  }

  if (ext === 'pdf') return readPdf(file, name);

  if (ext === 'doc') throw new Error("Old .doc files aren't supported. Re-save it as .docx and try again.");
  throw new Error(`.${ext || 'that'} files aren't supported yet. Try a PDF, a Word file (.docx), a text file or an image.`);
}

// Several files on one question: the pictures and the text are combined, so a paper and its diagram sheet travel together
export function mergeAttachments(a: Attachment, b: Attachment): Attachment {
  const MAX_IMAGES = 8;
  const images = [...(a.images ?? []), ...(b.images ?? [])];
  const kept = images.slice(0, MAX_IMAGES);
  const text = [a.text && '--- ' + a.name + ' ---\n' + a.text, b.text && '--- ' + b.name + ' ---\n' + b.text].filter(Boolean).join('\n\n') || undefined;
  const names = [...a.name.split(' + '), b.name];
  const warning = [a.warning, b.warning, images.length > MAX_IMAGES ? 'Only the first ' + MAX_IMAGES + ' pictures were kept.' : undefined].filter(Boolean).join(' ');
  return {
    name: names.length > 3 ? names.slice(0, 2).join(' + ') + ' + ' + (names.length - 2) + ' more' : names.join(' + '),
    kind: a.kind === 'image' && b.kind === 'image' ? 'image' : 'document',
    text,
    images: kept.length ? kept : undefined,
    preview: a.preview ?? b.preview,
    warning: warning || undefined,
  };
}
