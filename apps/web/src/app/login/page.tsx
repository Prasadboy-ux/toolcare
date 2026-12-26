import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthCardLayout } from '@/components/auth/auth-card-layout';
import { LoginForm } from '@/components/auth/login-form';
import { getServerSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage() {
  const session = await getServerSession();
  if (session) {
    redirect(session.state === 'ACTIVE' ? '/dashboard' : '/mfa');
  }
  return (
    <AuthCardLayout>
      <LoginForm />
    </AuthCardLayout>
  );
}
