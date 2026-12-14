import { PayLinkView } from '@/components/public/pay-link';

export const metadata = { title: 'Pay with Bangla QR · NorthPay' };

export default async function PayPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  return (
    <main className="flex min-h-screen items-start justify-center bg-surface-sidebar px-4 py-10 sm:items-center">
      <PayLinkView reference={reference} />
    </main>
  );
}
