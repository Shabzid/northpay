import { Suspense } from 'react';
import { LoginForm } from '@/components/public/login-form';

export const metadata = { title: 'Sign in · NorthPay' };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-sidebar px-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
