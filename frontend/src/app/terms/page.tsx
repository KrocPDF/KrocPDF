import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Terms of Service | KrocPDF',
  description: 'Terms of Service and Acceptable Use guidelines for KrocPDF.',
};

export default function TermsPage() {
  return (
    <div className="min-h-[80vh] max-w-4xl mx-auto px-4 sm:px-8 py-14 space-y-8 text-zinc-200">
      <div className="space-y-3 border-b border-zinc-800 pb-6">
        <p className="text-xs font-mono uppercase tracking-wider text-zinc-400">Legal</p>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-100">
          Terms of Service
        </h1>
        <p className="text-sm text-zinc-400">
          Last updated: January 2027 · Open-source MIT licensed software
        </p>
      </div>

      <section className="space-y-4 text-sm text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-100">1. Service Description</h2>
        <p>
          KrocPDF provides browser-based document conversion utilities (image-to-PDF, PDF merge, compression, and PDF-to-JPG) free of charge without watermarks.
        </p>

        <h2 className="text-xl font-bold text-zinc-100">2. Acceptable Use</h2>
        <p>
          You agree not to use KrocPDF&apos;s optional server endpoints, issue reporting API, or infrastructure to distribute malware, run automated abuse/denial-of-service traffic, or process unlawful material.
        </p>

        <h2 className="text-xl font-bold text-zinc-100">3. No Warranty</h2>
        <p>
          KrocPDF is provided &ldquo;as is&rdquo;, without warranty of any kind under the MIT License. Always keep backups of critical original documents.
        </p>

        <h2 className="text-xl font-bold text-zinc-100">4. Privacy</h2>
        <p>
          Use of KrocPDF is also governed by our{' '}
          <Link href="/privacy" className="text-zinc-100 underline hover:text-white">
            Privacy Policy
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
