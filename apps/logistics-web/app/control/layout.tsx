import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Logistics 2.0 | Bazaara',
  description: 'Bazaara delivery control, custody verification and Operations approvals.',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
