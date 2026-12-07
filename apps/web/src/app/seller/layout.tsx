import { SellerShell } from '@seller/components/SellerShell';

export default function SellerLayout({ children }: { children: React.ReactNode }) {
  return <SellerShell>{children}</SellerShell>;
}
