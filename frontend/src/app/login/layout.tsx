import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Log In | KrocPDF',
  description: 'Log in to your optional KrocPDF cloud account.',
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
