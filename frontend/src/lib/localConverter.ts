import { PDFDocument, PageSizes } from 'pdf-lib';
import { enhanceDocumentImage, FilterOptions, DEFAULT_FILTER_OPTIONS } from './documentFilter';

export interface LayoutSettings {
  pageSize: string;
  orientation: string;
  margins: string;
  dpi: number;
  transparencyMode?: string;
  documentScannerMode?: boolean;
  filterOptions?: FilterOptions;
  perImageOptions?: Record<string, FilterOptions>;
}

const PAGE_DIMENSIONS: Record<string, [number, number]> = {
  A4: PageSizes.A4,
  LETTER: PageSizes.Letter,
  LEGAL: [612, 1008], // Legal size in points
};

const getScaleFromMargins = (margins: string): number => {
  switch (margins) {
    case 'SMALL': return 0.95;
    case 'MEDIUM': return 0.90;
    case 'LARGE': return 0.80;
    default: return 1.0;
  }
};

function getCanonicalImageMime(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return '';
}

/**
 * Reads EXIF Orientation tag (0x0112) from a JPEG byte buffer.
 * Returns 1 when EXIF or orientation tag is absent.
 */
function getJpegExifOrientation(bytes: Uint8Array): number {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
  let offset = 2;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  while (offset + 4 < bytes.length) {
    const marker = view.getUint16(offset, false);
    offset += 2;

    if (marker === 0xffe1) {
      // APP1 Exif header: "Exif\0\0"
      if (offset + 8 >= bytes.length) return 1;
      const segLen = view.getUint16(offset, false);
      if (
        bytes[offset + 2] === 0x45 &&
        bytes[offset + 3] === 0x78 &&
        bytes[offset + 4] === 0x69 &&
        bytes[offset + 5] === 0x66
      ) {
        const tiffStart = offset + 8;
        if (tiffStart + 8 > bytes.length) return 1;
        const littleEndian = view.getUint16(tiffStart, false) === 0x4949;
        const ifdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const dirStart = tiffStart + ifdOffset;
        if (dirStart + 2 > bytes.length) return 1;
        const entries = view.getUint16(dirStart, littleEndian);
        for (let i = 0; i < entries; i++) {
          const entryOffset = dirStart + 2 + i * 12;
          if (entryOffset + 12 > bytes.length) break;
          const tag = view.getUint16(entryOffset, littleEndian);
          if (tag === 0x0112) {
            return view.getUint16(entryOffset + 8, littleEndian);
          }
        }
      }
      offset += segLen;
    } else if ((marker & 0xff00) !== 0xff00) {
      break;
    } else if (marker === 0xffda || marker === 0xffd9) {
      break;
    } else {
      if (offset + 2 > bytes.length) break;
      const segLen = view.getUint16(offset, false);
      offset += segLen;
    }
  }
  return 1;
}

function isEncryptedPdfError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  const name = err.name.toLowerCase();
  return (
    name.includes('password') ||
    name.includes('encrypted') ||
    msg.includes('encrypted') ||
    msg.includes('password')
  );
}

function getSafeCanvasBounds(): number {
  if (typeof window === 'undefined') return 4096;
  const isMobile = window.innerWidth <= 1024 || (navigator.maxTouchPoints || 0) > 0;
  // @ts-expect-error - deviceMemory is non-standard
  const isLowMemory = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory < 8;
  return isMobile || isLowMemory ? 3200 : 4800;
}

async function loadHtmlImage(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(`Failed to decode image "${file.name}".`));
      img.src = objectUrl;
    });
    return { img, objectUrl };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function renderToConstrainedCanvas(
  htmlImage: HTMLImageElement,
  maxDimension: number,
  backgroundFill?: string
): HTMLCanvasElement {
  const scale = Math.min(1, maxDimension / Math.max(1, htmlImage.width, htmlImage.height));
  const width = Math.max(1, Math.round(htmlImage.width * scale));
  const height = Math.max(1, Math.round(htmlImage.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (backgroundFill) {
      ctx.fillStyle = backgroundFill;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(htmlImage, 0, 0, width, height);
  }
  return canvas;
}

export async function generateLocalPdf(
  files: File[],
  settings: LayoutSettings,
  onProgress: (percent: number) => void
): Promise<string> {
  const pdfDoc = await PDFDocument.create();
  const maxCanvasDimension = getSafeCanvasBounds();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const mime = getCanonicalImageMime(file);
    const specificOptions = settings.perImageOptions?.[file.name];
    const shouldEnhance = Boolean(specificOptions || settings.documentScannerMode);

    let bytes: Uint8Array;
    let outputMime: 'image/jpeg' | 'image/png';

    let canPassthroughJpeg = false;
    let rawJpegBytes: Uint8Array | null = null;

    if (!shouldEnhance && mime === 'image/jpeg') {
      rawJpegBytes = new Uint8Array(await file.arrayBuffer());
      // Only passthrough raw JPEG bytes when EXIF orientation is absent or normal (1);
      // rotated phone photos route through canvas so browser EXIF orientation is baked upright.
      canPassthroughJpeg = getJpegExifOrientation(rawJpegBytes) === 1;
    }

    if (canPassthroughJpeg && rawJpegBytes) {
      bytes = rawJpegBytes;
      outputMime = 'image/jpeg';
    } else if (!shouldEnhance && mime === 'image/png' && settings.transparencyMode === 'keep_transparent') {
      // Direct passthrough for transparent PNGs to avoid canvas pre-multiplied alpha artifacts.
      bytes = new Uint8Array(await file.arrayBuffer());
      outputMime = 'image/png';
    } else {
      const { img: htmlImage, objectUrl } = await loadHtmlImage(file);
      try {
        if (shouldEnhance) {
          const filterOpts = specificOptions || settings.filterOptions || DEFAULT_FILTER_OPTIONS;
          const needsDownscale = Math.max(htmlImage.width, htmlImage.height) > maxCanvasDimension;
          let source: HTMLImageElement | HTMLCanvasElement = htmlImage;
          let tempCanvas: HTMLCanvasElement | null = null;

          if (needsDownscale) {
            tempCanvas = renderToConstrainedCanvas(htmlImage, maxCanvasDimension, '#FFFFFF');
            source = tempCanvas;
          }

          try {
            const enhancedBlob = await enhanceDocumentImage(source, filterOpts);
            bytes = new Uint8Array(await enhancedBlob.arrayBuffer());
            outputMime = 'image/jpeg';
          } finally {
            if (tempCanvas) {
              tempCanvas.width = 0;
              tempCanvas.height = 0;
            }
          }
        } else {
          const preserveAlpha =
            settings.transparencyMode === 'keep_transparent' &&
            (mime === 'image/png' || mime === 'image/webp');
          const bgFill = preserveAlpha
            ? undefined
            : settings.transparencyMode === 'flatten_black'
              ? '#000000'
              : '#FFFFFF';
          const canvas = renderToConstrainedCanvas(htmlImage, maxCanvasDimension, bgFill);
          const exportMime: 'image/jpeg' | 'image/png' =
            mime === 'image/png' || preserveAlpha ? 'image/png' : 'image/jpeg';

          try {
            const blob = await new Promise<Blob | null>((resolve) => {
              canvas.toBlob(resolve, exportMime, 0.92);
            });
            if (!blob) throw new Error(`Failed to process image "${file.name}".`);
            bytes = new Uint8Array(await blob.arrayBuffer());
            outputMime = exportMime;
          } finally {
            const ctx = canvas.getContext('2d');
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }

    const image =
      outputMime === 'image/png'
        ? await pdfDoc.embedPng(bytes)
        : await pdfDoc.embedJpg(bytes);

    let [pageWidth, pageHeight] = PAGE_DIMENSIONS[settings.pageSize] || PageSizes.A4;

    if (settings.pageSize === 'FIT_TO_IMAGE') {
      pageWidth = image.width;
      pageHeight = image.height;
    } else if (settings.pageSize === 'CUSTOM') {
      pageWidth = PageSizes.A4[0];
      pageHeight = PageSizes.A4[1];
    }

    if (settings.pageSize !== 'FIT_TO_IMAGE') {
      if (settings.orientation === 'LANDSCAPE') {
        [pageWidth, pageHeight] = [Math.max(pageWidth, pageHeight), Math.min(pageWidth, pageHeight)];
      } else if (settings.orientation === 'PORTRAIT') {
        [pageWidth, pageHeight] = [Math.min(pageWidth, pageHeight), Math.max(pageWidth, pageHeight)];
      } else if (settings.orientation === 'AUTO') {
        if (image.width > image.height) {
          [pageWidth, pageHeight] = [Math.max(pageWidth, pageHeight), Math.min(pageWidth, pageHeight)];
        } else {
          [pageWidth, pageHeight] = [Math.min(pageWidth, pageHeight), Math.max(pageWidth, pageHeight)];
        }
      }
    }

    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    const scale = getScaleFromMargins(settings.margins);

    const imgDims = image.scale(1);
    const widthRatio = (pageWidth * scale) / imgDims.width;
    const heightRatio = (pageHeight * scale) / imgDims.height;
    const bestRatio = Math.min(widthRatio, heightRatio);

    const finalWidth = imgDims.width * bestRatio;
    const finalHeight = imgDims.height * bestRatio;

    const x = (pageWidth - finalWidth) / 2;
    const y = (pageHeight - finalHeight) / 2;

    page.drawImage(image, {
      x,
      y,
      width: finalWidth,
      height: finalHeight,
    });

    await new Promise((r) => setTimeout(r, 10));
    onProgress(Math.round(((i + 1) / files.length) * 100));
  }

  if (pdfDoc.getPageCount() === 0) {
    throw new Error('No supported image pages were generated.');
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  return URL.createObjectURL(blob);
}

export async function mergePdfsLocally(
  files: File[],
  onProgress: (percent: number) => void
): Promise<string> {
  const mergedPdf = await PDFDocument.create();
  let progress = 10;
  onProgress(progress);

  const step = 80 / Math.max(1, files.length);

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const arrayBuffer = await file.arrayBuffer();
    let pdf: PDFDocument;
    try {
      pdf = await PDFDocument.load(arrayBuffer);
    } catch (err: unknown) {
      if (isEncryptedPdfError(err)) {
        throw new Error(`"${file.name}" is password-protected or encrypted. Please unlock it before merging.`);
      }
      throw new Error(`Unable to read PDF "${file.name}". It may be corrupted or use an unsupported PDF feature.`);
    }

    if (pdf.isEncrypted) {
      throw new Error(`"${file.name}" is password-protected or encrypted. Please unlock it before merging.`);
    }

    const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
    copiedPages.forEach((page) => mergedPdf.addPage(page));

    progress += step;
    onProgress(Math.round(progress));
  }

  onProgress(90);
  const mergedPdfBytes = await mergedPdf.save();
  onProgress(100);

  const blob = new Blob([mergedPdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  return URL.createObjectURL(blob);
}

const COMPRESSION_PRESETS: Record<string, { scale: number; quality: number }> = {
  LOW: { scale: 1.6, quality: 0.85 },
  MEDIUM: { scale: 1.25, quality: 0.72 },
  HIGH: { scale: 1.0, quality: 0.55 },
  MAXIMUM: { scale: 0.75, quality: 0.38 },
};

export async function compressPdfLocally(
  file: File,
  level: string = 'MEDIUM',
  onProgress: (percent: number) => void
): Promise<{ url: string; sizeBytes: number }> {
  onProgress(5);
  const arrayBuffer = await file.arrayBuffer();
  const originalSize = arrayBuffer.byteLength;

  // 1. Structural lossless pass first (handles pure vector/uncompressed object streams)
  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(arrayBuffer);
  } catch (err: unknown) {
    if (isEncryptedPdfError(err)) {
      throw new Error(`"${file.name}" is password-protected or encrypted. Please unlock it before compressing.`);
    }
    throw new Error(`Unable to read PDF "${file.name}". It may be corrupted.`);
  }

  const structuralBytes = await pdfDoc.save({ useObjectStreams: true });
  onProgress(20);

  // 2. Resample & re-encode page content via PDF.js + JPEG at the selected preset
  const preset = COMPRESSION_PRESETS[level] || COMPRESSION_PRESETS.MEDIUM;
  let resampledBytes: Uint8Array | null = null;
  let loadingTask: { promise: Promise<unknown>; destroy: () => Promise<void> } | null = null;

  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

    const task = pdfjsLib.getDocument({
      data: arrayBuffer.slice(0),
      wasmUrl: '/pdfjs-wasm/',
    });
    loadingTask = task;
    const pdf = await task.promise;
    const outDoc = await PDFDocument.create();
    const numPages = pdf.numPages;

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1.0 });
      const renderViewport = page.getViewport({ scale: preset.scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(renderViewport.width));
      canvas.height = Math.max(1, Math.round(renderViewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Cannot get 2D context');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport: renderViewport,
      }).promise;

      const jpegBlob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', preset.quality);
      });

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      if (!jpegBlob) throw new Error('Failed to encode compressed page');
      const jpgBytes = new Uint8Array(await jpegBlob.arrayBuffer());
      const embeddedJpg = await outDoc.embedJpg(jpgBytes);

      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(embeddedJpg, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      });

      await new Promise((r) => setTimeout(r, 10));
      onProgress(20 + Math.round((pageNum / numPages) * 70));
    }

    resampledBytes = await outDoc.save({ useObjectStreams: true });
  } catch (err: unknown) {
    if (isEncryptedPdfError(err)) {
      throw new Error(`"${file.name}" is password-protected or encrypted. Please unlock it before compressing.`);
    }
    // Fall back to structural compression if rasterization fails
    resampledBytes = null;
  } finally {
    await loadingTask?.destroy().catch(() => undefined);
  }

  onProgress(95);

  // Pick the smallest representation that improves on the original size
  let bestBytes: Uint8Array = new Uint8Array(arrayBuffer);
  if (structuralBytes.byteLength < bestBytes.byteLength) {
    bestBytes = structuralBytes;
  }
  if (resampledBytes && resampledBytes.byteLength < bestBytes.byteLength) {
    bestBytes = resampledBytes;
  }
  if (bestBytes.byteLength > originalSize) {
    bestBytes = new Uint8Array(arrayBuffer);
  }

  onProgress(100);
  const blob = new Blob([bestBytes as unknown as BlobPart], { type: 'application/pdf' });
  return {
    url: URL.createObjectURL(blob),
    sizeBytes: blob.size,
  };
}

export async function convertPdfToJpgLocally(
  file: File,
  settings: LayoutSettings & { imageQuality?: number },
  onProgress: (percent: number) => void
): Promise<string> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const { zipSync } = await import('fflate');

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: arrayBuffer,
    wasmUrl: '/pdfjs-wasm/',
  });

  try {
    let pdf;
    try {
      pdf = await loadingTask.promise;
    } catch (err: unknown) {
      if (isEncryptedPdfError(err)) {
        throw new Error(`"${file.name}" is password-protected or encrypted. Please unlock it before converting.`);
      }
      throw err;
    }

    const numPages = pdf.numPages;
    const quality = (settings.imageQuality || 80) / 100;
    const scale = (settings.dpi || 150) / 72;

    const filesToZip: Record<string, Uint8Array> = {};

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Cannot get 2D context');

      canvas.height = viewport.height;
      canvas.width = viewport.width;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', quality);
      });

      if (!blob) throw new Error('Canvas toBlob failed');
      const imgBuffer = await blob.arrayBuffer();
      filesToZip[`page_${pageNum}.jpg`] = new Uint8Array(imgBuffer);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      await new Promise((r) => setTimeout(r, 10));
      onProgress(Math.round((pageNum / numPages) * 90));
    }

    const zipped = zipSync(filesToZip, { level: 0 });
    onProgress(100);

    const zipBlob = new Blob([zipped], { type: 'application/zip' });
    return URL.createObjectURL(zipBlob);
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}
