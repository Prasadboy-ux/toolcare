import type { Metadata } from 'next';
import { AuthCardLayout } from '@/components/auth/auth-card-layout';
import { PasswordResetRequestForm } from '@/components/auth/password-reset-request-form';

export const metadata: Metadata = { title: 'Reset password' };

export default function PasswordResetPage() {
  return (
    <AuthCardLayout>
      <PasswordResetRequestForm />
    </AuthCardLayout>
  );
}
