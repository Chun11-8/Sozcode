import * as SecureStore from 'expo-secure-store';
import type { UserProfile } from '../types/api';

const KEYS = {
  accessToken: 'n2hub_access_token',
  refreshToken: 'n2hub_refresh_token',
  userProfile: 'n2hub_user_profile',
} as const;

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  user: UserProfile;
}

export async function saveSession(session: StoredSession): Promise<void> {
  await SecureStore.setItemAsync(KEYS.accessToken, session.accessToken);
  await SecureStore.setItemAsync(KEYS.refreshToken, session.refreshToken);
  await SecureStore.setItemAsync(KEYS.userProfile, JSON.stringify(session.user));
}

export async function loadSession(): Promise<StoredSession | null> {
  const [accessToken, refreshToken, rawUser] = await Promise.all([
    SecureStore.getItemAsync(KEYS.accessToken),
    SecureStore.getItemAsync(KEYS.refreshToken),
    SecureStore.getItemAsync(KEYS.userProfile),
  ]);
  if (!accessToken || !refreshToken || !rawUser) return null;
  try {
    const user = JSON.parse(rawUser) as UserProfile;
    if (!user?.id) return null;
    return { accessToken, refreshToken, user };
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEYS.accessToken),
    SecureStore.deleteItemAsync(KEYS.refreshToken),
    SecureStore.deleteItemAsync(KEYS.userProfile),
  ]);
}
