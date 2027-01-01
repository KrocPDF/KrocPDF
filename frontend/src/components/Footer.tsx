import Link from 'next/link';
import Image from 'next/image';
import { MessageSquare } from 'lucide-react';
import { getActiveTools } from '@/lib/seoConfigs';

export function Footer() {
  const activeTools = getActiveTools();
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-zinc-900 bg-zinc-950 text-zinc-300" role="contentinfo">
      <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 py-14">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          {/* Column 1 — Product */}
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="flex items-center space-x-2.5 group mb-3" aria-label="KrocPDF Home">
              <div className="relative w-7 h-7 rounded-lg flex items-center justify-center">
                <Image
                  src="/brand/logo-without-bg.png"
                  alt="KrocPDF Logo"
                  width={28}
                  height={28}
                  className="w-7 h-7 object-contain group-hover:scale-105 transition-transform duration-200 brightness-110"
                />
              </div>
              <span className="text-base font-bold tracking-tight">
                <span className="text-zinc-100 font-extrabold">Kroc</span>
                <span className="text-zinc-400">PDF</span>
              </span>
            </Link>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-xs">
              Privacy-first document conversion.
              Every file converted safely on your own device — no cookies, no file data collected.
            </p>
          </div>

          {/* Column 2 — Tools */}
          <div>
            <h3 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider mb-3">Tools</h3>
            <ul className="space-y-2">
              {activeTools.map((tool) => (
                <li key={tool.slug}>
                  <Link
                    href={`/${tool.slug}`}
                    className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
                  >
                    {tool.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3 — Privacy & Legal */}
          <div>
            <h3 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider mb-3">Privacy &amp; Legal</h3>
            <ul className="space-y-2 text-xs text-zinc-400">
              <li>
                <Link href="/privacy" className="hover:text-zinc-100 transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-zinc-100 transition-colors">
                  Terms of Service
                </Link>
              </li>
              <li>100% On-Device Default</li>
              <li>No File Watermarking</li>
            </ul>
          </div>

          {/* Column 4 — Open Source */}
          <div>
            <h3 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider mb-3">Community</h3>
            <ul className="space-y-2">
              <li>
                <a
                  href="https://github.com/KrocPDF/KrocPDF/discussions"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors inline-flex items-center space-x-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Discussions</span>
                </a>
              </li>
              <li>
                <Link
                  href="/report-issue"
                  className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
                >
                  Report an Issue
                </Link>
              </li>
              <li>
                <a
                  href="https://github.com/KrocPDF/KrocPDF/blob/main/CONTRIBUTING.md"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
                >
                  Contributing
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-10 pt-6 border-t border-zinc-900 flex flex-col sm:flex-row items-center justify-between text-xs text-zinc-400 space-y-2 sm:space-y-0">
          <p>© {currentYear} KrocPDF. Open source software.</p>
          <div className="flex items-center space-x-4">
            <Link href="/privacy" className="hover:text-zinc-200 transition-colors">
              Privacy
            </Link>
            <span aria-hidden="true">•</span>
            <Link href="/terms" className="hover:text-zinc-200 transition-colors">
              Terms
            </Link>
            <span aria-hidden="true">•</span>
            <a
              href="https://github.com/KrocPDF/KrocPDF/blob/main/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-200 transition-colors"
            >
              MIT License
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
