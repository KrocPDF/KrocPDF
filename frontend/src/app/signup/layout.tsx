import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sign Up | KrocPDF',
  description: 'Create an optional KrocPDF account for server batch processing.',
};

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
