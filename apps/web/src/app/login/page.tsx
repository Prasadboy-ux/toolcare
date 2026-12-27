import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { sanitizeRedirectPath } from '@toolcare/domain';
import { AuthCardLayout } from '@/components/auth/auth-card-layout';
import { LoginForm } from '@/components/auth/login-form';
import { getServerSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; notice?: string }>;
}) {
  const session = await getServerSession();
  const params = await searchParams;
  const safeNext = sanitizeRedirectPath(params.next, { fallback: '/dashboard' });

  if (session) {
    redirect(session.state === 'ACTIVE' ? safeNext : '/mfa');
  }

  const notice =
    params.notice === 'session_expired' || params.notice === 'logged_out'
      ? params.notice
      : undefined;

  return (
    <AuthCardLayout>
      <LoginForm redirectTo={safeNext} notice={notice} />
    </AuthCardLayout>
  );
}
