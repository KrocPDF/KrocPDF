'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { track } from '@vercel/analytics';
import { useConversion } from '@/hooks/useConversion';
import { uploadFileToS3 } from '@/lib/uploader';
import {
  generateLocalPdf,
  mergePdfsLocally,
  compressPdfLocally,
  convertPdfToJpgLocally,
  LayoutSettings,
} from '@/lib/localConverter';
import { DEFAULT_FILTER_OPTIONS, FilterOptions } from '@/lib/documentFilter';
import { ScanPreviewModal, PreviewImageItem } from '@/components/ScanPreviewModal';
import { API_BASE_URL } from '@/lib/api';
import { validateImageHeader } from '@/lib/sanitizer';
import { validatePdfBinary } from '@/lib/binaryValidator';
import { consumePendingDroppedFiles } from '@/lib/droppedFilesStore';
import { PrivacyTimer } from '@/components/PrivacyTimer';
import {
  UploadCloud,
  GripVertical,
  X,
  FileImage,
  Settings,
  Loader2,
  Sparkles,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import clsx from 'clsx';

interface ImageFile extends PreviewImageItem {
  rawPreviewUrl: string;
  mimeType: string;
  isEnhanced?: boolean;
}

function getCanonicalMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}

function revokeImageUrls(items: ImageFile[]): void {
  items.forEach((img) => {
    URL.revokeObjectURL(img.previewUrl);
    if (img.rawPreviewUrl !== img.previewUrl) {
      URL.revokeObjectURL(img.rawPreviewUrl);
    }
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function getDownloadFilename(tool: string, images: ImageFile[]): string {
  const firstFile = images[0]?.file.name || 'document';
  const baseName = firstFile.replace(/\.[^.]+$/, '') || 'document';

  if (tool === 'pdf-to-jpg') return `${baseName}-pages.zip`;
  if (tool === 'compress-pdf') return `${baseName}-compressed.pdf`;
  if (tool === 'merge-pdf') {
    return images.length > 1 ? `${baseName}-merged.pdf` : `${baseName}.pdf`;
  }
  return images.length === 1 ? `${baseName}.pdf` : `${baseName}-bundle.pdf`;
}

async function fetchWithColdStartRetry(
  url: string,
  options: RequestInit,
  onWaitMessage?: (msg: string) => void,
  maxAttempts: number = 10,
): Promise<Response> {
  let attempt = 0;
  while (attempt < maxAttempts) {
    attempt++;
    try {
      const res = await fetch(url, options);
      if (res.ok) return res;

      if (res.status >= 400 && res.status < 500) {
        return res;
      }

      if (attempt < maxAttempts) {
        onWaitMessage?.(`Waking up cloud server (attempt ${attempt}/${maxAttempts})...`);
        await new Promise((resolve) => setTimeout(resolve, 3000));
        continue;
      }
      return res;
    } catch (err: unknown) {
      if (attempt < maxAttempts) {
        const remainingSec = Math.max(0, (maxAttempts - attempt) * 3);
        onWaitMessage?.(`Connecting to cloud conversion server (~${remainingSec}s remaining)...`);
        await new Promise((resolve) => setTimeout(resolve, 3000));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Connection timed out. Please ensure the backend is running.');
}

export function ConverterWidget({ tool = 'unified' }: { tool?: string }) {
  const [images, setImages] = useState<ImageFile[]>([]);
  const [compressedSizeBytes, setCompressedSizeBytes] = useState<number | null>(null);
  const [cloudConsent, setCloudConsent] = useState<boolean>(false);
  const [settings, setSettings] = useState<
    LayoutSettings & { engine: string; compressionLevel?: string; imageQuality?: number }
  >({
    pageSize: 'A4',
    orientation: 'PORTRAIT',
    margins: 'NONE',
    dpi: 150,
    engine: 'local',
    transparencyMode: 'flatten_white',
    compressionLevel: 'MEDIUM',
    imageQuality: 80,
    documentScannerMode: false,
    filterOptions: DEFAULT_FILTER_OPTIONS,
    perImageOptions: {},
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [activePreviewIndex, setActivePreviewIndex] = useState<number>(0);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState<boolean>(false);

  const imagesRef = useRef<ImageFile[]>([]);
  const statusBannerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    status,
    setStatus,
    progress,
    setProgress,
    message,
    setMessage,
    downloadUrl,
    setDownloadUrl,
    jobId,
    triggerJobAndListen,
    cleanupSSE,
  } = useConversion();

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  // Revoke object URLs strictly on component unmount (never on batch addition)
  useEffect(() => {
    return () => {
      revokeImageUrls(imagesRef.current);
      cleanupSSE();
    };
  }, [cleanupSSE]);

  // Scroll to and focus the status banner on conversion completion or error
  useEffect(() => {
    if (status === 'READY' || status === 'ERROR') {
      statusBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      statusBannerRef.current?.focus({ preventScroll: true });
    }
  }, [status]);

  const isPdfOnlyTool = tool === 'merge-pdf' || tool === 'compress-pdf' || tool === 'pdf-to-jpg';

  const isAcceptedType = useCallback(
    (file: File): boolean => {
      const lowerName = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
      const isSupportedImg =
        file.type === 'image/jpeg' ||
        file.type === 'image/png' ||
        file.type === 'image/webp' ||
        /\.(jpe?g|png|webp)$/i.test(lowerName);

      if (isPdfOnlyTool) return isPdf;
      if (tool !== 'unified') return isSupportedImg;
      return isSupportedImg || isPdf;
    },
    [isPdfOnlyTool, tool],
  );

  const ingestFiles = useCallback(
    async (rawFiles: File[]) => {
      if (rawFiles.length === 0) return;
      if (status !== 'IDLE' && status !== 'ERROR') return;

      const rejectedNames: string[] = [];
      const candidateFiles: File[] = [];

      for (const f of rawFiles) {
        if (isAcceptedType(f)) {
          candidateFiles.push(f);
        } else {
          rejectedNames.push(f.name);
        }
      }

      const validFiles: File[] = [];
      for (const f of candidateFiles) {
        const mimeType = getCanonicalMimeType(f);
        if (mimeType === 'application/pdf') {
          if (await validatePdfBinary(f)) {
            validFiles.push(f);
          } else {
            rejectedNames.push(`${f.name} (invalid or corrupt PDF)`);
          }
        } else {
          if (await validateImageHeader(f)) {
            validFiles.push(f);
          } else {
            rejectedNames.push(`${f.name} (unsupported or corrupt image)`);
          }
        }
      }

      if (rejectedNames.length > 0) {
        const expected = isPdfOnlyTool ? '.PDF' : '.JPG, .JPEG, .PNG, or .WEBP';
        setStatus('ERROR');
        setMessage(`Unsupported or invalid file(s): ${rejectedNames.join(', ')}. Accepted formats: ${expected}.`);
      } else if (status === 'ERROR') {
        setStatus('IDLE');
        setMessage('');
      }

      if (validFiles.length === 0) return;

      const isSingleFileTool = tool === 'compress-pdf' || tool === 'pdf-to-jpg';
      const filesToRetain = isSingleFileTool ? [validFiles[0]] : validFiles;

      const newImages: ImageFile[] = filesToRetain.map((file) => {
        const url = URL.createObjectURL(file);
        return {
          id: crypto.randomUUID(),
          file,
          mimeType: getCanonicalMimeType(file),
          previewUrl: url,
          rawPreviewUrl: url,
          isEnhanced: false,
        };
      });

      setImages((prev) => {
        if (isSingleFileTool) {
          revokeImageUrls(prev);
          return newImages;
        }
        return [...prev, ...newImages];
      });

      track('file_added', { tool, count: filesToRetain.length });
    },
    [isAcceptedType, isPdfOnlyTool, setMessage, setStatus, status, tool],
  );

  // Ingest files passed from the homepage hero dropzone
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const pending = consumePendingDroppedFiles();
      if (pending.length > 0) {
        void ingestFiles(pending);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [ingestFiles]);

  const onDragOver = (e: React.DragEvent) => e.preventDefault();

  const onDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      await ingestFiles(Array.from(e.dataTransfer.files));
    },
    [ingestFiles],
  );

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;

    const items = Array.from(images);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);

    setImages(items);
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const img = prev.find((i) => i.id === id);
      if (img) {
        URL.revokeObjectURL(img.previewUrl);
        if (img.rawPreviewUrl !== img.previewUrl) {
          URL.revokeObjectURL(img.rawPreviewUrl);
        }
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleApplyToPage = (
    imageId: string,
    options: FilterOptions,
    enhancedBlob: Blob,
  ) => {
    const targetImg = images.find((i) => i.id === imageId);
    if (!targetImg) return;

    const newPreviewUrl = URL.createObjectURL(enhancedBlob);

    setImages((prev) =>
      prev.map((img) => {
        if (img.id === imageId) {
          if (img.previewUrl !== img.rawPreviewUrl) {
            URL.revokeObjectURL(img.previewUrl);
          }
          return {
            ...img,
            previewUrl: newPreviewUrl,
            filterOptions: options,
            isEnhanced: true,
          };
        }
        return img;
      }),
    );

    setSettings((s) => ({
      ...s,
      perImageOptions: {
        ...(s.perImageOptions || {}),
        [targetImg.file.name]: options,
      },
    }));

    setToastMsg(`Filter applied to ${targetImg.file.name}`);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleApplyToAll = (options: FilterOptions) => {
    setSettings((s) => ({
      ...s,
      documentScannerMode: true,
      filterOptions: options,
    }));

    setImages((prev) =>
      prev.map((img) => ({
        ...img,
        filterOptions: options,
        isEnhanced: true,
      })),
    );

    setToastMsg(`Scanner filter applied to all ${images.length} pages`);
    setTimeout(() => setToastMsg(null), 4000);
  };

  const startConversion = async () => {
    if (images.length === 0) return;
    if (settings.engine === 'cloud' && !cloudConsent) {
      setStatus('ERROR');
      setMessage('Please confirm the server upload notice before starting server processing.');
      return;
    }

    if (downloadUrl && downloadUrl.startsWith('blob:')) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }

    track('convert_started', { tool, engine: settings.engine, count: images.length });

    try {
      setStatus('UPLOADING');
      setProgress(0);

      if (settings.engine === 'local') {
        setMessage('Generating locally on your device...');
        let url: string;
        if (tool === 'pdf-to-jpg') {
          url = await convertPdfToJpgLocally(images[0].file, settings, (percent) => setProgress(percent));
        } else if (tool === 'compress-pdf') {
          const res = await compressPdfLocally(
            images[0].file,
            settings.compressionLevel,
            (percent) => setProgress(percent),
          );
          url = res.url;
          setCompressedSizeBytes(res.sizeBytes);
        } else {
          const hasPdf = images.some((img) => img.mimeType === 'application/pdf');
          if (hasPdf) {
            url = await mergePdfsLocally(
              images.map((img) => img.file),
              (percent) => setProgress(percent),
            );
          } else {
            url = await generateLocalPdf(
              images.map((img) => img.file),
              settings,
              (percent) => setProgress(percent),
            );
          }
        }
        setMessage('Conversion complete on this device!');
        setDownloadUrl(url);
        setStatus('READY');
        track('convert_succeeded', { tool, engine: 'local' });
        return;
      }

      setMessage('Requesting upload URLs...');
      const hasAnyPdf = images.some((img) => img.mimeType === 'application/pdf');

      const jobType =
        tool === 'compress-pdf'
          ? 'COMPRESS_PDF'
          : tool === 'pdf-to-jpg'
            ? 'PDF_TO_JPG'
            : hasAnyPdf || tool === 'merge-pdf'
              ? 'MERGE_PDF'
              : 'IMAGE_TO_PDF';

      const payload = {
        jobType,
        settings,
        files: images.map((img) => ({
          fileName: img.file.name,
          mimeType: img.mimeType,
          sizeBytes: img.file.size,
        })),
      };

      const res = await fetchWithColdStartRetry(
        `${API_BASE_URL}/api/v1/conversions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        (waitMsg) => setMessage(waitMsg),
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        const detail = Array.isArray(errJson?.message)
          ? errJson.message.join(', ')
          : errJson?.message || 'Failed to initiate conversion. Please verify backend is live.';
        throw new Error(detail);
      }
      const data = await res.json();

      setMessage('Uploading files securely to server...');

      let completedUploads = 0;

      const uploadPromises = images.map((img, i) => {
        const target = data.uploadTargets.find(
          (t: { sequenceOrder: number; presignedPutUrl: string }) => t.sequenceOrder === i,
        );
        if (!target) throw new Error('Missing upload target for sequence ' + i);

        return uploadFileToS3(img.file, target.presignedPutUrl).then(() => {
          completedUploads++;
          setProgress((completedUploads / images.length) * 100);
        });
      });

      await Promise.all(uploadPromises);
      await triggerJobAndListen(data.jobId);
      track('convert_succeeded', { tool, engine: 'cloud' });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Conversion failed';
      track('convert_failed', { tool, engine: settings.engine });
      setStatus('ERROR');
      setMessage(errorMessage);
    }
  };

  const totalInputBytes = images.reduce((sum, img) => sum + img.file.size, 0);
  const compressionSavedBytes =
    compressedSizeBytes !== null ? totalInputBytes - compressedSizeBytes : 0;

  return (
    <div className="w-full space-y-8 relative">
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-zinc-100 text-zinc-950 px-6 py-3 rounded-xl shadow-2xl shadow-black/40 whitespace-nowrap animate-in fade-in slide-in-from-bottom-2 flex items-center gap-2 text-sm font-semibold border border-zinc-200"
        >
          {toastMsg}
        </div>
      )}

      {/* Status Banner */}
      {status !== 'IDLE' && (
        <div
          ref={statusBannerRef}
          tabIndex={-1}
          role="status"
          aria-live="polite"
          className={clsx(
            'p-6 rounded-2xl border text-center space-y-4 outline-none focus:ring-2 focus:ring-zinc-400',
            status === 'ERROR'
              ? 'bg-red-950/30 border-red-900/50 text-red-300'
              : status === 'READY'
                ? 'bg-zinc-900/80 border-zinc-700 text-zinc-100'
                : 'bg-blue-950/30 border-blue-900/50 text-blue-300',
          )}
        >
          <div className="font-medium text-lg flex items-center justify-center">
            {(status === 'UPLOADING' || status === 'PROCESSING') && (
              <Loader2 className="w-5 h-5 mr-3 animate-spin" aria-hidden="true" />
            )}
            <span>{message}</span>
          </div>

          {(status === 'UPLOADING' || status === 'PROCESSING') && (
            <div
              className="w-full bg-neutral-900 rounded-full h-3 overflow-hidden border border-neutral-800"
              role="progressbar"
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="bg-blue-500 h-full transition-all duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}

          {status === 'READY' && (
            <div className="space-y-4 mt-2">
              {tool === 'compress-pdf' && images.length > 0 && (
                <div className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800 max-w-md mx-auto flex items-center justify-around gap-4 text-center">
                  <div>
                    <div className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">
                      Original
                    </div>
                    <div className="text-base font-bold text-zinc-300">
                      {formatBytes(totalInputBytes)}
                    </div>
                  </div>
                  <div className="text-zinc-400 text-lg font-extrabold" aria-hidden="true">
                    →
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">
                      Compressed
                    </div>
                    <div className="text-base font-bold text-zinc-100">
                      {compressedSizeBytes !== null ? formatBytes(compressedSizeBytes) : 'Optimized'}
                    </div>
                  </div>
                  {compressedSizeBytes !== null && totalInputBytes > 0 && (
                    compressionSavedBytes > 0 ? (
                      <div className="px-2.5 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-100 font-extrabold text-xs">
                        -{Math.max(1, Math.round((compressionSavedBytes / totalInputBytes) * 100))}%
                      </div>
                    ) : (
                      <div className="px-2.5 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-300 font-semibold text-xs">
                        Already compact
                      </div>
                    )
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                {downloadUrl && (
                  <a
                    href={downloadUrl}
                    download={getDownloadFilename(tool, images)}
                    target={downloadUrl.startsWith('blob:') ? undefined : '_blank'}
                    rel={downloadUrl.startsWith('blob:') ? undefined : 'noreferrer'}
                    onClick={() => track('download_clicked', { tool })}
                    className="inline-flex items-center px-6 py-3 bg-zinc-100 text-zinc-950 font-semibold rounded-lg hover:bg-white transition shadow-lg shadow-black/20 focus:outline-none focus:ring-2 focus:ring-white"
                  >
                    {tool === 'pdf-to-jpg' ? 'Download Images (ZIP)' : 'Download PDF'}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    revokeImageUrls(images);
                    if (downloadUrl && downloadUrl.startsWith('blob:')) {
                      URL.revokeObjectURL(downloadUrl);
                    }
                    setImages([]);
                    setDownloadUrl(null);
                    setCompressedSizeBytes(null);
                    setStatus('IDLE');
                  }}
                  className="px-6 py-3 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-white font-medium transition"
                >
                  {tool === 'merge-pdf'
                    ? 'Merge More'
                    : tool === 'compress-pdf'
                      ? 'Compress Another'
                      : tool === 'pdf-to-jpg'
                        ? 'Convert Another PDF'
                        : 'Convert Another'}
                </button>
              </div>
            </div>
          )}

          {status === 'READY' && jobId && (
            <PrivacyTimer
              jobId={jobId}
              onDelete={() => {
                revokeImageUrls(images);
                if (downloadUrl && downloadUrl.startsWith('blob:')) {
                  URL.revokeObjectURL(downloadUrl);
                }
                setDownloadUrl(null);
                setCompressedSizeBytes(null);
                setStatus('IDLE');
                setImages([]);
                setMessage('Files successfully deleted from server.');
              }}
            />
          )}

          {status === 'ERROR' && (
            <button
              type="button"
              onClick={() => setStatus('IDLE')}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-white text-sm font-medium"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Main Workspace */}
      {(status === 'IDLE' || status === 'ERROR') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Dropzone + Page Thumbnails (keeps natural top-to-bottom order on mobile) */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-6">
            <div
              onDragOver={onDragOver}
              onDrop={onDrop}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  fileInputRef.current?.click();
                }
              }}
              className="border border-dashed border-zinc-800 hover:border-zinc-500 bg-zinc-950/80 hover:bg-zinc-900/40 rounded-3xl p-8 sm:p-12 flex flex-col items-center justify-center text-center transition-all duration-300 cursor-pointer min-h-[340px] lg:min-h-[420px] pulse-glow-box shadow-2xl glass-card scale-border-beam scale-crosshair scale-crosshair-tl scale-crosshair-tr scale-crosshair-bl scale-crosshair-br relative overflow-hidden group"
            >
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center transition-all duration-300 border border-zinc-700/80 bg-zinc-900 text-zinc-300 group-hover:text-white group-hover:border-zinc-500 group-hover:scale-105 animate-float mb-5 shadow-inner pointer-events-none">
                <UploadCloud className="w-8 h-8" aria-hidden="true" />
              </div>

              <h2 className="text-2xl sm:text-3xl font-semibold mb-2.5 text-zinc-100 tracking-tight pointer-events-none">
                {tool === 'merge-pdf'
                  ? 'Drag & Drop PDFs here'
                  : tool === 'compress-pdf' || tool === 'pdf-to-jpg'
                    ? 'Drag & Drop PDF here'
                    : 'Drag & Drop images here'}
              </h2>
              <p className="text-zinc-400 mb-6 max-w-md text-sm sm:text-base leading-relaxed pointer-events-none">
                {isPdfOnlyTool
                  ? 'Supports .PDF files — processed locally on your device'
                  : 'Supports .JPG, .JPEG, .PNG & .WEBP — processed locally on your device'}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2 mb-7 pointer-events-none">
                {(isPdfOnlyTool
                  ? ['.PDF', 'On-Device', 'Multi-file']
                  : ['.JPG', '.PNG', '.JPEG', '.WEBP']
                ).map((tag) => (
                  <span
                    key={tag}
                    className="px-2.5 py-1 rounded-md text-[11px] font-mono font-medium bg-zinc-900/90 border border-zinc-800 text-zinc-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <label className="px-7 py-3.5 bg-zinc-100 text-zinc-950 font-semibold rounded-xl hover:bg-white transition-all cursor-pointer shadow-xl hover:shadow-2xl hover:scale-[1.02] active:scale-[0.98] focus-within:ring-2 focus-within:ring-white focus-within:ring-offset-2 focus-within:ring-offset-zinc-950">
                Browse Files
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple={tool !== 'compress-pdf' && tool !== 'pdf-to-jpg'}
                  accept={
                    isPdfOnlyTool
                      ? 'application/pdf'
                      : tool === 'unified'
                        ? 'image/jpeg, image/png, image/webp, application/pdf'
                        : 'image/jpeg, image/png, image/webp'
                  }
                  className="sr-only"
                  onChange={async (e) => {
                    if (!e.target.files) return;
                    await ingestFiles(Array.from(e.target.files));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {/* Sortable Grid directly beneath Dropzone */}
            {images.length > 0 && (
              <div className="glass-card rounded-3xl p-6 sm:p-8 border border-zinc-800 shadow-2xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-5 border-b border-zinc-800/80">
                  <div>
                    <h3 className="text-xl sm:text-2xl font-bold flex items-center text-zinc-100 tracking-tight">
                      <FileImage className="w-5 h-5 mr-2.5 text-zinc-300" aria-hidden="true" />
                      Reorder &amp; Manage Pages
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1">
                      Drag pages to reorder sequence ({images.length}{' '}
                      {images.length === 1 ? 'page' : 'pages'} total)
                    </p>
                  </div>
                  {!isPdfOnlyTool && (
                    <button
                      type="button"
                      onClick={() => {
                        setActivePreviewIndex(0);
                        setIsPreviewModalOpen(true);
                      }}
                      className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 bg-zinc-900 border border-zinc-700 px-4 py-2 rounded-xl hover:bg-zinc-800 hover:border-zinc-500 transition shadow-sm w-fit"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                      Multi-Page Scanner Editor
                    </button>
                  )}
                </div>

                <DragDropContext onDragEnd={handleDragEnd}>
                  <Droppable droppableId="images" direction="horizontal">
                    {(provided) => (
                      <div
                        {...provided.droppableProps}
                        ref={provided.innerRef}
                        className="flex flex-wrap gap-4 sm:gap-5 justify-start items-start"
                      >
                        {images.map((img, index) => (
                          <Draggable key={img.id} draggableId={img.id} index={index}>
                            {(provided, snapshot) => (
                              <div
                                ref={provided.innerRef}
                                {...provided.draggableProps}
                                className={clsx(
                                  'relative group w-32 h-44 rounded-xl overflow-hidden border-2 flex flex-col justify-between',
                                  snapshot.isDragging
                                    ? 'border-zinc-100 shadow-xl shadow-black/50'
                                    : img.isEnhanced
                                      ? 'border-zinc-300 shadow-md'
                                      : 'border-zinc-800',
                                )}
                                style={{
                                  backgroundImage: `url("data:image/svg+xml,%3Csvg width='16' height='16' viewBox='0 0 16 16' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0h8v8H0zM8 8h8v8H8z' fill='%231a1a1a' fill-rule='evenodd'/%3E%3C/svg%3E")`,
                                  backgroundSize: '16px 16px',
                                  backgroundColor: '#18181b',
                                }}
                              >
                                {img.isEnhanced && (
                                  <div className="absolute top-1.5 left-1.5 z-10 px-1.5 py-0.5 bg-zinc-100 text-[9px] font-black text-zinc-950 rounded shadow-md flex items-center gap-0.5">
                                    <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                    {img.filterOptions?.mode === 'monochrome'
                                      ? 'B&W'
                                      : img.filterOptions?.mode === 'high-contrast'
                                        ? 'Contrast'
                                        : 'Color'}
                                  </div>
                                )}

                                {/* Top Right Remove (>= 24x24px WCAG 2.2 AA target) */}
                                <div className="absolute top-1 right-1 z-10">
                                  <button
                                    type="button"
                                    onClick={() => removeImage(img.id)}
                                    className="min-w-6 min-h-6 p-1.5 rounded-md bg-red-600/95 hover:bg-red-500 text-white shadow-md transition flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-white"
                                    aria-label={`Remove ${img.file.name}`}
                                    title="Remove page"
                                  >
                                    <X className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                </div>

                                {img.mimeType === 'application/pdf' ? (
                                  <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-900 p-2">
                                    <FileText className="w-10 h-10 text-zinc-300 mb-1" aria-hidden="true" />
                                    <span className="text-[10px] text-zinc-300 font-medium text-center truncate w-full">
                                      {img.file.name}
                                    </span>
                                  </div>
                                ) : (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={img.previewUrl}
                                    alt={img.file.name}
                                    className="w-full h-full object-cover"
                                  />
                                )}

                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition flex flex-col items-center justify-center p-2 gap-2">
                                  {img.mimeType !== 'application/pdf' && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActivePreviewIndex(index);
                                        setIsPreviewModalOpen(true);
                                      }}
                                      title="Edit Scanner Filter for this page"
                                      className="bg-zinc-100 hover:bg-white text-zinc-950 font-bold px-2 py-1 rounded-lg text-[10px] flex items-center gap-1 shadow-lg transition"
                                    >
                                      <Sparkles className="w-3 h-3" aria-hidden="true" /> Edit Scan
                                    </button>
                                  )}

                                  <div
                                    {...provided.dragHandleProps}
                                    className="p-1 cursor-grab active:cursor-grabbing text-white"
                                    title="Drag to reorder"
                                  >
                                    <GripVertical className="w-5 h-5 text-slate-200" aria-hidden="true" />
                                  </div>
                                </div>

                                <div className="absolute bottom-0 left-0 right-0 bg-neutral-950/90 text-[10px] text-zinc-200 text-center py-1 truncate px-2 font-medium z-10 border-t border-neutral-800">
                                  {index + 1}. {img.file.name}
                                </div>
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </DragDropContext>
              </div>
            )}
          </div>

          {/* Right Column: Settings */}
          <div className="lg:col-span-5 xl:col-span-4 bg-zinc-900/50 border border-zinc-800/80 p-6 sm:p-7 rounded-3xl flex flex-col justify-between glass-card shadow-xl space-y-6">
            <div>
              <div className="flex items-center space-x-2 text-zinc-200 mb-6">
                <Settings className="w-5 h-5 text-zinc-300" aria-hidden="true" />
                <h2 className="font-semibold text-base">Document Settings</h2>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                    Where to Process
                  </span>
                  <div className="flex bg-zinc-950 border border-zinc-800 rounded-lg p-1">
                    <button
                      type="button"
                      aria-pressed={settings.engine === 'local'}
                      onClick={() => {
                        setSettings({ ...settings, engine: 'local' });
                        setCloudConsent(false);
                      }}
                      className={clsx(
                        'flex-1 py-1.5 text-xs font-medium rounded-md transition-all',
                        settings.engine === 'local'
                          ? 'bg-zinc-100 text-zinc-950 font-semibold shadow-sm'
                          : 'text-zinc-300 hover:text-white',
                      )}
                    >
                      On this device
                    </button>
                    <button
                      type="button"
                      aria-pressed={settings.engine === 'cloud'}
                      onClick={() => setSettings({ ...settings, engine: 'cloud' })}
                      className={clsx(
                        'flex-1 py-1.5 text-xs font-medium rounded-md transition-all',
                        settings.engine === 'cloud'
                          ? 'bg-zinc-100 text-zinc-950 font-semibold shadow-sm'
                          : 'text-zinc-300 hover:text-white',
                      )}
                    >
                      Upload to server
                    </button>
                  </div>

                  {settings.engine === 'cloud' && (
                    <label className="mt-2 p-3 rounded-xl bg-amber-950/30 border border-amber-800/60 flex items-start gap-2.5 text-xs text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cloudConsent}
                        onChange={(e) => setCloudConsent(e.target.checked)}
                        className="mt-0.5 accent-zinc-100"
                      />
                      <span>
                        Upload selected files to KrocPDF servers for conversion. Files are automatically purged within 24 hours (or immediately via Delete Now).
                      </span>
                    </label>
                  )}
                </div>

                {tool === 'compress-pdf' ? (
                  <div className="space-y-3">
                    <span className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                      Compression Preset
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        {
                          id: 'LOW',
                          label: 'Low',
                          badge: 'Max Quality',
                          desc: 'High resolution & quality',
                        },
                        {
                          id: 'MEDIUM',
                          label: 'Medium',
                          badge: 'Recommended',
                          desc: 'Balanced size & clarity',
                        },
                        {
                          id: 'HIGH',
                          label: 'High',
                          badge: 'Small File',
                          desc: 'Compact for sharing',
                        },
                        {
                          id: 'MAXIMUM',
                          label: 'Maximum',
                          badge: 'Smallest',
                          desc: 'Strictest size reduction',
                        },
                      ].map((preset) => {
                        const isSelected = (settings.compressionLevel || 'MEDIUM') === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() =>
                              setSettings({ ...settings, compressionLevel: preset.id })
                            }
                            className={clsx(
                              'p-3 rounded-xl border text-left transition-all flex flex-col gap-2 cursor-pointer min-h-[112px]',
                              isSelected
                                ? 'bg-zinc-800 border-zinc-400 text-zinc-100 shadow-sm'
                                : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100',
                            )}
                          >
                            <div className="flex flex-col gap-1.5">
                              <span className="font-semibold text-xs text-zinc-100">
                                {preset.label}
                              </span>
                              <span
                                className={clsx(
                                  'text-[10px] uppercase font-bold px-2 py-0.5 rounded border inline-block w-fit',
                                  isSelected
                                    ? 'bg-zinc-100 text-zinc-950 border-zinc-200'
                                    : 'bg-zinc-800 text-zinc-300 border-zinc-700',
                                )}
                              >
                                {preset.badge}
                              </span>
                            </div>
                            <p className="text-[11px] leading-tight text-zinc-400">
                              {preset.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-400">
                      Re-encodes heavy image pages per preset; selectable text on compressed pages may be rasterized.
                    </p>
                  </div>
                ) : tool === 'pdf-to-jpg' ? (
                  <div className="space-y-4">
                    <label className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                      Image Quality ({settings.imageQuality}%)
                      <input
                        type="range"
                        min="10"
                        max="100"
                        step="5"
                        value={settings.imageQuality}
                        onChange={(e) =>
                          setSettings({ ...settings, imageQuality: Number(e.target.value) })
                        }
                        className="mt-2 block w-full accent-zinc-100"
                      />
                    </label>
                  </div>
                ) : tool !== 'merge-pdf' ? (
                  <>
                    <label className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                      Page Size
                      <select
                        value={settings.pageSize}
                        onChange={(e) => setSettings({ ...settings, pageSize: e.target.value })}
                        className="mt-1 block w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:border-zinc-400 focus:ring-1 focus:ring-zinc-400 outline-none transition"
                      >
                        <option value="A4">A4</option>
                        <option value="LETTER">Letter</option>
                        <option value="FIT_TO_IMAGE">Fit to Image</option>
                      </select>
                    </label>

                    <label className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                      Orientation
                      <select
                        value={settings.orientation}
                        onChange={(e) =>
                          setSettings({ ...settings, orientation: e.target.value })
                        }
                        className="mt-1 block w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:border-zinc-400 focus:ring-1 focus:ring-zinc-400 outline-none transition"
                      >
                        <option value="PORTRAIT">Portrait</option>
                        <option value="LANDSCAPE">Landscape</option>
                        <option value="AUTO">Auto</option>
                      </select>
                    </label>

                    <label className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                      Margins
                      <select
                        value={settings.margins}
                        onChange={(e) => setSettings({ ...settings, margins: e.target.value })}
                        className="mt-1 block w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:border-zinc-400 focus:ring-1 focus:ring-zinc-400 outline-none transition"
                      >
                        <option value="NONE">None</option>
                        <option value="SMALL">Small</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="LARGE">Large</option>
                      </select>
                    </label>

                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                        Transparency Mode
                      </span>
                      <div className="flex bg-zinc-950 border border-zinc-800 rounded-lg p-1">
                        <button
                          type="button"
                          aria-pressed={settings.transparencyMode === 'flatten_white'}
                          onClick={() =>
                            setSettings({ ...settings, transparencyMode: 'flatten_white' })
                          }
                          className={clsx(
                            'flex-1 py-1.5 text-xs font-medium rounded-md transition',
                            settings.transparencyMode === 'flatten_white'
                              ? 'bg-zinc-100 text-zinc-950 shadow-md font-semibold'
                              : 'text-zinc-300 hover:text-white',
                          )}
                        >
                          White
                        </button>
                        <button
                          type="button"
                          aria-pressed={settings.transparencyMode === 'flatten_black'}
                          onClick={() =>
                            setSettings({ ...settings, transparencyMode: 'flatten_black' })
                          }
                          className={clsx(
                            'flex-1 py-1.5 text-xs font-medium rounded-md transition',
                            settings.transparencyMode === 'flatten_black'
                              ? 'bg-zinc-800 text-white shadow-md border border-zinc-700 font-semibold'
                              : 'text-zinc-300 hover:text-white',
                          )}
                        >
                          Black
                        </button>
                        <button
                          type="button"
                          aria-pressed={settings.transparencyMode === 'keep_transparent'}
                          onClick={() =>
                            setSettings({ ...settings, transparencyMode: 'keep_transparent' })
                          }
                          className={clsx(
                            'flex-1 py-1.5 text-xs font-medium rounded-md transition',
                            settings.transparencyMode === 'keep_transparent'
                              ? 'bg-zinc-100 text-zinc-950 shadow-md font-semibold'
                              : 'text-zinc-300 hover:text-white',
                          )}
                        >
                          Preserve
                        </button>
                      </div>
                    </div>

                    {/* Document Scanner Mode */}
                    <div className="pt-3 border-t border-zinc-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-zinc-300" aria-hidden="true" />
                          <span id="scanner-mode-label" className="text-xs font-semibold text-zinc-200">
                            Scanner Mode
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(settings.documentScannerMode)}
                          aria-labelledby="scanner-mode-label"
                          onClick={() =>
                            setSettings((s) => ({
                              ...s,
                              documentScannerMode: !s.documentScannerMode,
                            }))
                          }
                          className={clsx(
                            'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-zinc-300',
                            settings.documentScannerMode ? 'bg-zinc-100' : 'bg-zinc-700',
                          )}
                        >
                          <span
                            className={clsx(
                              'pointer-events-none inline-block h-4 w-4 transform rounded-full shadow ring-0 transition duration-200 ease-in-out',
                              settings.documentScannerMode
                                ? 'translate-x-4 bg-zinc-950'
                                : 'translate-x-0 bg-zinc-300',
                            )}
                          />
                        </button>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-tight">
                        Whitens yellow paper, flattens shadows &amp; sharpens document text.
                      </p>

                      {settings.documentScannerMode && (
                        <div className="space-y-2 pt-1 animate-in fade-in slide-in-from-top-1">
                          <div className="grid grid-cols-3 gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                            {(['color-enhance', 'monochrome', 'high-contrast'] as const).map(
                              (mode) => (
                                <button
                                  key={mode}
                                  type="button"
                                  aria-pressed={settings.filterOptions?.mode === mode}
                                  onClick={() =>
                                    setSettings((s) => ({
                                      ...s,
                                      filterOptions: {
                                        ...(s.filterOptions || DEFAULT_FILTER_OPTIONS),
                                        mode,
                                      },
                                    }))
                                  }
                                  className={clsx(
                                    'py-1 text-[10px] font-medium rounded transition text-center',
                                    settings.filterOptions?.mode === mode
                                      ? 'bg-zinc-100 text-zinc-950 font-bold'
                                      : 'text-zinc-300 hover:text-white',
                                  )}
                                >
                                  {mode === 'color-enhance'
                                    ? 'Color'
                                    : mode === 'monochrome'
                                      ? 'B&W'
                                      : 'Contrast'}
                                </button>
                              ),
                            )}
                          </div>

                          {images.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setActivePreviewIndex(0);
                                setIsPreviewModalOpen(true);
                              }}
                              className="w-full py-1.5 px-3 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                            >
                              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> Open Scanner Editor
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                ) : null}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                <ShieldCheck className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                <span>
                  {settings.engine === 'local'
                    ? 'Runs 100% locally — files never leave this device'
                    : 'Server processing selected — explicit upload consent required'}
                </span>
              </div>

              <button
                type="button"
                onClick={startConversion}
                disabled={images.length === 0 || (settings.engine === 'cloud' && !cloudConsent)}
                className="w-full py-3 bg-zinc-100 text-zinc-950 hover:bg-white disabled:bg-zinc-900 disabled:text-zinc-500 font-semibold rounded-lg transition-all shadow-lg shadow-black/20"
              >
                {tool === 'merge-pdf'
                  ? 'Merge PDFs'
                  : tool === 'compress-pdf'
                    ? 'Compress PDF'
                    : tool === 'pdf-to-jpg'
                      ? 'Convert PDF to JPG'
                      : 'Convert to PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Page Scanner Comparison Modal */}
      <ScanPreviewModal
        isOpen={isPreviewModalOpen}
        onClose={() => setIsPreviewModalOpen(false)}
        images={images}
        initialActiveIndex={activePreviewIndex}
        globalOptions={settings.filterOptions || DEFAULT_FILTER_OPTIONS}
        onApplyToPage={handleApplyToPage}
        onApplyToAll={handleApplyToAll}
      />
    </div>
  );
}
