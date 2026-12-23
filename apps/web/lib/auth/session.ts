import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE } from './cookies';
import { readSession, type SessionUser, type StaffRole } from './store';
import { getUserLicenseByUserId } from '../licenses';

export interface CurrentSession {
  accessToken: string;
  user: SessionUser;
}

export async function getCurrentSession(): Promise<CurrentSession | null> {
  const accessToken = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) return null;
  const user = await readSession(accessToken);
  if (!user || user.scope === 'device') return null;
  return { accessToken, user };
}

export async function requireSession(): Promise<CurrentSession> {
  const session = await getCurrentSession();
  if (!session) {
    redirect('/login');
  }
  return session;
}

export async function requireLicensed(): Promise<CurrentSession> {
  const session = await requireSession();
  const { user } = session;
  // Staff bypass: admins/owners may access the customer dashboard without a license.
  if (user.licensed || user.role === 'admin' || user.role === 'owner') {
    return session;
  }

  // The `licensed` flag means the desktop license has been activated by
  // an agent. The web dashboard should also be available to purchased but
  // unused licenses so customers can reveal/resend their key and finish setup.
  const license = await getUserLicenseByUserId(user.sub);
  if (!license) {
    redirect('/?reason=no_license');
  }

  return session;
}

export async function requireStaff(): Promise<CurrentSession & { user: SessionUser & { role: StaffRole } }> {
  const session = await getCurrentSession();
  if (session?.user.scope !== 'staff') {
    redirect('/admin/login');
  }

  if (session.user.role !== 'admin' && session.user.role !== 'owner') {
    redirect('/forbidden');
  }

  return session as CurrentSession & { user: SessionUser & { role: StaffRole } };
}

export async function requireOwner(): Promise<CurrentSession & { user: SessionUser & { role: 'owner' } }> {
  const session = await requireStaff();
  if (session.user.role !== 'owner') {
    redirect('/forbidden');
  }

  return session as CurrentSession & { user: SessionUser & { role: 'owner' } };
}
