import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const MAX_LONG_SIDE = 2000;

export interface ProcessedImagePage {
  dataUrl: string;
  width: number;
  height: number;
  pageIndexInFile: number;
}

function resizeCanvasIfNeeded(
  sourceCanvas: HTMLCanvasElement,
  maxLongSide = MAX_LONG_SIDE
): { dataUrl: string; width: number; height: number } {
  const { width, height } = sourceCanvas;
  const longSide = Math.max(width, height);

  if (longSide <= maxLongSide) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/jpeg', 0.88),
      width,
      height,
    };
  }

  const scale = maxLongSide / longSide;
  const targetW = Math.round(width * scale);
  const targetH = Math.round(height * scale);

  const resized = document.createElement('canvas');
  resized.width = targetW;
  resized.height = targetH;
  const ctx = resized.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
  }

  return {
    dataUrl: resized.toDataURL('image/jpeg', 0.88),
    width: targetW,
    height: targetH,
  };
}

export async function processImageFile(file: File): Promise<ProcessedImagePage> {
  const bitmap = await createImageBitmap(file);
  const longSide = Math.max(bitmap.width, bitmap.height);
  const scale = longSide > MAX_LONG_SIDE ? MAX_LONG_SIDE / longSide : 1;
  const targetW = Math.round(bitmap.width * scale);
  const targetH = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Canvas konteksti yaradıla bilmədi.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.88),
    width: targetW,
    height: targetH,
    pageIndexInFile: 1,
  };
}

export async function processPdfFile(file: File): Promise<ProcessedImagePage[]> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;
  const pages: ProcessedImagePage[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const longSide = Math.max(baseViewport.width, baseViewport.height);
    const targetScale = Math.min(2.6, Math.max(1.5, MAX_LONG_SIDE / longSide));
    const viewport = page.getViewport({ scale: targetScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(`PDF səhifə ${pageNum} render edilə bilmədi.`);
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    const resized = resizeCanvasIfNeeded(canvas, MAX_LONG_SIDE);
    pages.push({
      dataUrl: resized.dataUrl,
      width: resized.width,
      height: resized.height,
      pageIndexInFile: pageNum,
    });
  }

  return pages;
}

export async function processUploadedFile(file: File): Promise<ProcessedImagePage[]> {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (isPdf) {
    return processPdfFile(file);
  }
  const single = await processImageFile(file);
  return [single];
}

export function dataUrlToInlinePayload(dataUrl: string): { mimeType: string; data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) {
    return { mimeType: 'image/jpeg', data: dataUrl };
  }
  return {
    mimeType: match[1],
    data: match[2],
  };
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}
