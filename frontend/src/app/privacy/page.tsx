import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck, Lock, Clock, EyeOff } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Privacy Policy | KrocPDF',
  description:
    'Learn how KrocPDF processes files locally on your device by default, uses cookie-free analytics, and purges optional server uploads within 1 hour.',
};

export default function PrivacyPage() {
  return (
    <div className="min-h-[80vh] max-w-4xl mx-auto px-4 sm:px-8 py-14 space-y-10 text-zinc-200">
      <div className="space-y-3 border-b border-zinc-800 pb-6">
        <p className="text-xs font-mono uppercase tracking-wider text-zinc-400">Privacy Charter</p>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-100">
          KrocPDF Privacy Policy
        </h1>
        <p className="text-sm text-zinc-400">
          Last updated: January 2027 · Open-source &amp; verifiable on GitHub
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2">
          <Lock className="w-5 h-5 text-zinc-200" aria-hidden="true" />
          <h2 className="font-semibold text-zinc-100 text-base">On-Device by Default</h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Local mode runs directly inside your browser using JavaScript and HTML5 Canvas (`pdf-lib`, `pdfjs-dist`, `fflate`). No files leave your device.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2">
          <Clock className="w-5 h-5 text-zinc-200" aria-hidden="true" />
          <h2 className="font-semibold text-zinc-100 text-base">Opt-In Server Mode (24h Purge)</h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Server processing never runs automatically. Only if you explicitly select server upload and confirm consent are files transferred, and they are purged within 24 hours (or immediately via Delete Now).
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2">
          <EyeOff className="w-5 h-5 text-zinc-200" aria-hidden="true" />
          <h2 className="font-semibold text-zinc-100 text-base">No Cookies or File Telemetry</h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            We use cookie-free Vercel Web Analytics to measure aggregate page views and conversion success counts. File names, file contents, and personal documents are never logged or collected.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2">
          <ShieldCheck className="w-5 h-5 text-zinc-200" aria-hidden="true" />
          <h2 className="font-semibold text-zinc-100 text-base">Issue Reports</h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            If you submit the optional Issue Report form, we use your email address solely to reply to your report.
          </p>
        </div>
      </div>

      <section className="space-y-4 text-sm text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-100">1. Local In-Browser Processing</h2>
        <p>
          Every conversion tool on KrocPDF defaults to on-device execution. Large photos, multi-page PDFs, WebP images, and document scanner enhancements stay strictly inside your browser tab memory and are cleared when you close or reset the tool.
        </p>

        <h2 className="text-xl font-bold text-zinc-100">2. Optional Server Processing</h2>
        <p>
          If you explicitly choose &ldquo;Upload to server&rdquo; and check the upload confirmation box, your files are transmitted over TLS to temporary object storage and automatically purged within 24 hours via bucket lifecycle policies (or immediately if you click the Delete Now button in the UI).
        </p>

        <h2 className="text-xl font-bold text-zinc-100">3. Contact</h2>
        <p>
          Questions or security disclosures? Reach us via{' '}
          <Link href="/report-issue" className="text-zinc-100 underline hover:text-white">
            Report an Issue
          </Link>{' '}
          or email <span className="font-mono text-zinc-200">security@krocpdf.app</span>.
        </p>
      </section>
    </div>
  );
}
