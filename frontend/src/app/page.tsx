'use client';

import { useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  UploadCloud,
  Image,
  ImagePlus,
  Camera,
  GitMerge,
  Minimize2,
  FileOutput,
  ArrowRight,
  Bell,
  Mail,
} from 'lucide-react';
import clsx from 'clsx';
import { toolCards, type ToolCardConfig } from '@/lib/seoConfigs';
import { setPendingDroppedFiles } from '@/lib/droppedFilesStore';
import { InteractiveGridCanvas } from '@/components/InteractiveGridCanvas';
import { FeatureTiles } from '@/components/FeatureTiles';
import { KrocCrunchDemo } from '@/components/KrocCrunchDemo';
import { DualEngineSimulator } from '@/components/landing/DualEngineSimulator';
import { BenchmarkTelemetryConsole } from '@/components/landing/BenchmarkTelemetryConsole';
import { PrivacyWireInspector } from '@/components/landing/PrivacyWireInspector';
import { FaqAndLaunchpad } from '@/components/landing/FaqAndLaunchpad';

const iconMap: Record<ToolCardConfig['iconId'], React.ElementType> = {
  'image': Image,
  'image-plus': ImagePlus,
  'camera': Camera,
  'merge': GitMerge,
  'minimize': Minimize2,
  'file-output': FileOutput,
};

export default function HomePage() {
  const router = useRouter();
  const [dragActive, setDragActive] = useState(false);
  const [mixedFilesNotice, setMixedFilesNotice] = useState<string | null>(null);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);
  const [notifySubmitted, setNotifySubmitted] = useState<Set<string>>(new Set());
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);

  const routeWithFiles = useCallback((rawFiles: File[]) => {
    const files = rawFiles.filter(
      f =>
        f.type === 'image/jpeg' ||
        f.type === 'image/png' ||
        f.type === 'image/webp' ||
        f.type === 'application/pdf' ||
        /\.(jpe?g|png|webp|pdf)$/i.test(f.name)
    );

    if (files.length === 0) return;

    const hasPdf = files.some(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    const hasImages = files.some(f => f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf'));

    if (hasPdf && hasImages) {
      setMixedFilesNotice(
        'Mixed selection detected: please drop either PDFs or images separately so no files are lost.'
      );
      return;
    }

    setMixedFilesNotice(null);
    setPendingDroppedFiles(files);

    if (hasPdf) {
      router.push('/merge-pdf');
      return;
    }

    const hasPng = files.some(f => f.type === 'image/png' || f.name.toLowerCase().endsWith('.png'));
    const targetTool = hasPng ? 'png-to-pdf' : 'jpg-to-pdf';
    router.push(`/${targetTool}`);
  }, [router]);

  const handleHeroDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    routeWithFiles(Array.from(e.dataTransfer.files));
  }, [routeWithFiles]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragActive(false);
  }, []);

  const handleNotify = (slug: string) => {
    if (!notifyEmail.trim()) return;
    setNotifySubmitted(prev => new Set(prev).add(slug));
    setNotifyEmail('');
  };

  return (
    <div className="gradient-mesh min-h-screen relative overflow-hidden">
      {/* Interactive Reactive Grid Mesh Canvas */}
      <InteractiveGridCanvas />
      {/* ============================================
          Hero Section (Expanded Full-Screen Width)
          ============================================ */}
      <section className="relative py-16 sm:py-24 lg:py-28 px-4 sm:px-8 lg:px-12 xl:px-16 border-b border-zinc-900/80">
        <div className="w-full text-center relative z-10 fade-in-up">
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[1.06] mb-6 text-zinc-100 max-w-6xl mx-auto">
            Every Document Tool <br className="hidden sm:inline" />
            <span className="text-zinc-400 font-medium">You Need, Pure &amp; Private.</span>
          </h1>
          
          <p className="text-base sm:text-xl text-zinc-400 max-w-4xl mx-auto mb-10 leading-relaxed font-normal">
            Convert, merge, and organize your documents in seconds — right on your device. Your files never leave your computer, with no cookies, no file data collected, and no watermarks.{' '}
            <span className="text-zinc-200 font-medium">100% private, free, and open source.</span>
          </p>

          {/* Expansive Hero Drop Zone CTA (Edge-to-Edge) */}
          <div
            onDrop={handleHeroDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a, label, input')) return;
              heroFileInputRef.current?.click();
            }}
            className={clsx(
              "relative max-w-5xl xl:max-w-6xl w-full mx-auto border border-dashed rounded-3xl p-6 sm:p-12 lg:p-14 transition-all duration-300 cursor-pointer group shadow-2xl glass-card scale-border-beam scale-crosshair scale-crosshair-tl scale-crosshair-tr scale-crosshair-bl scale-crosshair-br",
              dragActive
                ? "border-zinc-100 bg-zinc-900/95 scale-[1.01] shadow-[0_0_50px_rgba(255,255,255,0.15)] ring-2 ring-white/20"
                : "border-zinc-800 hover:border-zinc-600 bg-zinc-950/80 hover:bg-zinc-900/60 pulse-glow-box"
            )}
          >
            <div className="flex flex-col items-center space-y-6">
              <div className={clsx(
                "w-20 h-20 rounded-3xl flex items-center justify-center transition-all duration-300 border shadow-inner",
                dragActive
                  ? "bg-zinc-100 text-zinc-950 border-white scale-110"
                  : "bg-zinc-900 border-zinc-700/80 text-zinc-300 group-hover:text-white group-hover:border-zinc-500 group-hover:scale-105 animate-float"
              )}>
                <UploadCloud className="w-10 h-10" aria-hidden="true" />
              </div>
              
              <div className="space-y-2">
                <p className="text-2xl sm:text-3xl lg:text-4xl font-semibold text-zinc-100 tracking-tight">
                  {dragActive ? 'Release to Convert Instantly' : 'Drag & Drop Any Images or PDFs Here'}
                </p>
                <p className="text-sm sm:text-base text-zinc-400 max-w-lg mx-auto">
                  Auto-detects JPG, PNG, WebP, or PDF and opens the matching tool with your files ready
                </p>
              </div>

              {/* Supported Formats Pills */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1 pb-2">
                {['.JPG', '.PNG', '.JPEG', '.WEBP', '.PDF'].map((ext) => (
                  <span
                    key={ext}
                    className="px-3 py-1.5 rounded-lg text-xs font-mono font-medium bg-zinc-900/90 border border-zinc-800 text-zinc-300 group-hover:border-zinc-700 transition-colors"
                  >
                    {ext}
                  </span>
                ))}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <label className="inline-flex items-center px-8 py-3.5 text-sm sm:text-base font-semibold bg-zinc-100 text-zinc-950 rounded-xl hover:bg-white transition-all shadow-xl hover:shadow-2xl hover:scale-[1.02] active:scale-[0.98] cursor-pointer focus-within:ring-2 focus-within:ring-white focus-within:ring-offset-2 focus-within:ring-offset-zinc-950">
                  Select Files to Convert
                  <input
                    ref={heroFileInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg, image/png, image/webp, application/pdf"
                    className="sr-only"
                    onChange={(e) => {
                      if (!e.target.files) return;
                      routeWithFiles(Array.from(e.target.files));
                      e.target.value = '';
                    }}
                  />
                </label>
                <Link
                  href="/jpg-to-pdf"
                  className="inline-flex items-center px-6 py-3.5 text-sm sm:text-base font-medium bg-zinc-900/90 text-zinc-200 border border-zinc-700 rounded-xl hover:bg-zinc-800 hover:text-white transition-all"
                >
                  Open JPG to PDF
                  <ArrowRight className="w-5 h-5 ml-2" aria-hidden="true" />
                </Link>
              </div>

              {mixedFilesNotice && (
                <p role="alert" className="text-xs sm:text-sm text-amber-300 bg-amber-950/40 border border-amber-800/60 px-4 py-2 rounded-xl">
                  {mixedFilesNotice}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ============================================
          Tool Cards Grid (Edge-to-Edge 6-Column Layout)
          ============================================ */}
      <section className="py-20 px-4 sm:px-8 lg:px-12 xl:px-16 relative">
        <div className="w-full">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-zinc-100 tracking-tight mb-3">
              Available Conversion Tools
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 max-w-xl mx-auto">
              Select an optimized tool below. Lossless client rendering or high-throughput batch workers.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-6 gap-5">
            {toolCards.map((tool) => (
              <ToolCard
                key={tool.slug}
                tool={tool}
                activeTooltip={activeTooltip}
                setActiveTooltip={setActiveTooltip}
                notifyEmail={notifyEmail}
                setNotifyEmail={setNotifyEmail}
                notifySubmitted={notifySubmitted}
                onNotify={handleNotify}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ============================================
          Why KrocPDF Features Section (Edge-to-Edge)
          ============================================ */}
      <section className="py-20 px-4 sm:px-8 lg:px-12 xl:px-16 border-t border-zinc-900/80 relative">
        <div className="w-full">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-zinc-100 tracking-tight mb-3">
              Why Choose KrocPDF?
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 max-w-xl mx-auto">
              Built for complete privacy, instant speed, and effortless document conversion.
            </p>
          </div>

          <FeatureTiles />
        </div>
      </section>

      {/* ============================================
          Submerged Mascot Crunch Video Showcase
          ============================================ */}
      <section className="py-16 sm:py-24 px-4 sm:px-8 lg:px-12 xl:px-16 border-t border-zinc-900/80 relative">
        <div className="w-full">
          <KrocCrunchDemo />
        </div>
      </section>

      {/* ============================================
          Dual-Engine Interactive Simulator
          ============================================ */}
      <section className="py-20 sm:py-28 px-4 sm:px-8 lg:px-12 xl:px-16 border-t border-zinc-900/80 relative">
        <DualEngineSimulator />
      </section>

      {/* ============================================
          Live Benchmark & Developer Telemetry Console
          ============================================ */}
      <section className="py-20 sm:py-28 px-4 sm:px-8 lg:px-12 xl:px-16 border-t border-zinc-900/80 relative">
        <BenchmarkTelemetryConsole />
      </section>

      {/* ============================================
          Zero-Knowledge Privacy Wire Inspector
          ============================================ */}
      <section className="py-20 sm:py-28 px-4 sm:px-8 lg:px-12 xl:px-16 border-t border-zinc-900/80 relative">
        <PrivacyWireInspector />
      </section>

      {/* ============================================
          Matrix FAQ & Cinematic Launchpad Banner
          ============================================ */}
      <section className="py-20 sm:py-28 px-4 sm:px-8 lg:px-12 xl:px-16 border-t border-zinc-900/80 relative">
        <FaqAndLaunchpad />
      </section>
    </div>
  );
}

/* ==========================================
   Sub-Components
   ========================================== */

function ToolCard({
  tool,
  activeTooltip,
  setActiveTooltip,
  notifyEmail,
  setNotifyEmail,
  notifySubmitted,
  onNotify,
}: {
  tool: ToolCardConfig;
  activeTooltip: string | null;
  setActiveTooltip: (slug: string | null) => void;
  notifyEmail: string;
  setNotifyEmail: (email: string) => void;
  notifySubmitted: Set<string>;
  onNotify: (slug: string) => void;
}) {
  const Icon = iconMap[tool.iconId];
  const isTooltipOpen = activeTooltip === tool.slug;

  if (tool.comingSoon) {
    return (
      <div className="tooltip-container relative h-full">
        <div
          className="card-glow-muted glass-card rounded-2xl p-6 text-center h-full flex flex-col justify-between"
          onClick={() => setActiveTooltip(isTooltipOpen ? null : tool.slug)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveTooltip(isTooltipOpen ? null : tool.slug);
            }
          }}
          role="button"
          tabIndex={0}
          aria-label={`${tool.name} — coming soon`}
          aria-expanded={isTooltipOpen}
        >
          <div>
            <div className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center mb-4 bg-zinc-900 border border-zinc-800">
              <Icon className="w-6 h-6 text-zinc-400" />
            </div>
            <div className="flex items-center justify-center space-x-2 mb-2">
              <h3 className="font-semibold text-zinc-300 text-base">{tool.name}</h3>
              <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-400">
                Soon
              </span>
            </div>
            <p className="text-xs text-zinc-500 leading-relaxed">{tool.shortDescription}</p>
          </div>
        </div>

        {/* Tooltip */}
        {isTooltipOpen && (
          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-72 scale-in">
            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4 shadow-2xl">
              <div className="flex items-center space-x-2 mb-2">
                <Bell className="w-3.5 h-3.5 text-zinc-200" />
                <p className="text-xs font-semibold text-zinc-200">Coming Soon</p>
              </div>
              <p className="text-xs text-zinc-400 mb-3">{tool.comingSoonBlurb}</p>

              {notifySubmitted.has(tool.slug) ? (
                <p className="text-xs text-zinc-200 font-medium">
                  ✓ We&apos;ll notify you when this ships!
                </p>
              ) : (
                <div className="flex space-x-1.5">
                  <div className="flex-1 relative">
                    <Mail className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="email"
                      placeholder="your@email.com"
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:border-zinc-400 outline-none transition"
                      aria-label="Email for notification"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onNotify(tool.slug);
                      }}
                    />
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onNotify(tool.slug);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-zinc-100 hover:bg-white text-zinc-950 rounded-lg transition-colors"
                  >
                    Notify
                  </button>
                </div>
              )}

              {/* Arrow */}
              <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-zinc-900" />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <Link
      href={`/${tool.slug}`}
      className="card-glow glass-card rounded-2xl p-6 text-center block h-full transition-all group scale-crosshair scale-crosshair-tl scale-crosshair-tr relative overflow-hidden"
      role="link"
      aria-label={`Open ${tool.name} converter`}
    >
      <div className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center mb-4 bg-zinc-900 border border-zinc-800 group-hover:border-zinc-700 group-hover:scale-105 transition-all">
        <Icon className="w-6 h-6 text-zinc-200 group-hover:text-white transition-colors" />
      </div>
      <h3 className="font-semibold text-zinc-100 text-base mb-2 group-hover:text-white transition-colors">{tool.name}</h3>
      <p className="text-xs text-zinc-400 leading-relaxed">{tool.shortDescription}</p>
    </Link>
  );
}
