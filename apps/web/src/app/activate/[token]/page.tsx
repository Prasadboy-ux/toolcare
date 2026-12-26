import type { Metadata } from 'next';
import { AuthCardLayout } from '@/components/auth/auth-card-layout';
import { SetPasswordForm } from '@/components/auth/set-password-form';

export const metadata: Metadata = { title: 'Activate account' };

export default async function ActivateTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <AuthCardLayout>
      <SetPasswordForm mode="activate" token={token} />
    </AuthCardLayout>
  );
}
