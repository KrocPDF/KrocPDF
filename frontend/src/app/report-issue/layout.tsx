import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Report an Issue | KrocPDF',
  description: 'Report bugs, conversion issues, or feature requests to the KrocPDF maintainers.',
};

export default function ReportIssueLayout({ children }: { children: React.ReactNode }) {
  return children;
}
