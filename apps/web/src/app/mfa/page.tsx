import type { Metadata } from 'next';
import { AuthCardLayout } from '@/components/auth/auth-card-layout';
import { MfaClient } from '@/components/auth/mfa-client';
import { requireMfaPageSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Two-factor authentication' };

export default async function MfaPage() {
  const session = await requireMfaPageSession();
  return (
    <AuthCardLayout>
      <MfaClient mode={session.state === 'MFA_PENDING' ? 'MFA_PENDING' : 'MFA_ENROLL_REQUIRED'} />
    </AuthCardLayout>
  );
}
