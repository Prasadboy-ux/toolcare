import { hasPermission, type Permission } from '@toolcare/domain';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { resolveSessionByToken, sessionCookieName, type AuthenticatedSession } from './session';

/**
 * Server-component authentication helpers.
 * - Unauthenticated -> redirect('/login')
 * - MFA_PENDING / MFA_ENROLL_REQUIRED -> redirect('/mfa') (C-13)
 * - Missing required permission -> redirect('/403')
 */
export async function getServerSession(): Promise<AuthenticatedSession | null> {
  const store = await cookies();
  const rawToken = store.get(sessionCookieName())?.value ?? null;
  return resolveSessionByToken(rawToken);
}

export async function requireActiveSession(permission?: Permission): Promise<AuthenticatedSession> {
  const session = await getServerSession();
  if (!session) redirect('/login');
  if (session.state !== 'ACTIVE') redirect('/mfa');
  if (permission && !hasPermission(session.user.role, permission)) redirect('/403');
  return session;
}

export async function requireMfaPageSession(): Promise<AuthenticatedSession> {
  const session = await getServerSession();
  if (!session) redirect('/login');
  if (session.state === 'ACTIVE') redirect('/dashboard');
  return session;
}
