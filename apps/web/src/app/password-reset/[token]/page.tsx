import type { Metadata } from 'next';
import { AuthCardLayout } from '@/components/auth/auth-card-layout';
import { SetPasswordForm } from '@/components/auth/set-password-form';

export const metadata: Metadata = { title: 'Set new password' };

export default async function PasswordResetTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <AuthCardLayout>
      <SetPasswordForm mode="reset" token={token} />
    </AuthCardLayout>
  );
}
