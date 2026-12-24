import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const API_BASE_URL = 'https://sportsmack-api-staging-production.up.railway.app';

export type DeviceSession = { id: string; deviceName: string; createdAt: string; lastUsedAt: string; expiresAt: string };

export type CurrentUser = {
  id: number;
  username: string;
  email: string;
  profile_pic: string | null;
  postPrivacy: string;
  isVerified?: boolean;
  role?: string;
};

type TokenPair = { accessToken: string; accessTokenExpiresIn: number; refreshToken: string; sessionId: string };
const REFRESH_KEY = 'sportsmack.mobile.refresh.v1';
let accessToken: string | null = null;
let currentSessionId: string | null = null;
let refreshInFlight: Promise<string> | null = null;

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.message || `Request failed (${response.status})`) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return payload as T;
}

async function saveRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
}

async function clearCredentials(): Promise<void> {
  accessToken = null;
  currentSessionId = null;
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

async function rotateAccessToken(): Promise<string> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
    if (!refreshToken) throw new Error('Please sign in to continue.');
    try {
      const response = await fetch(`${API_BASE_URL}/api/mobile-auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
      const pair = await parseResponse<TokenPair>(response);
      await saveRefreshToken(pair.refreshToken);
      accessToken = pair.accessToken;
      currentSessionId = pair.sessionId;
      return pair.accessToken;
    } catch (error) {
      if ((error as Error & { status?: number }).status === 401) await clearCredentials();
      throw error;
    }
  })();
  try { return await refreshInFlight; } finally { refreshInFlight = null; }
}

export async function signIn(email: string, password: string): Promise<CurrentUser> {
  const response = await fetch(`${API_BASE_URL}/api/mobile-auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      email, password,
      deviceName: Platform.OS === 'ios' ? 'iPhone / iPad' : 'Android device'
    })
  });
  const result = await parseResponse<TokenPair & { user: CurrentUser }>(response);
  await saveRefreshToken(result.refreshToken);
  accessToken = result.accessToken;
  currentSessionId = result.sessionId;
  return result.user;
}

export async function restoreSession(): Promise<CurrentUser> {
  await rotateAccessToken();
  return apiRequest<CurrentUser>('/api/auth/me');
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = accessToken || await rotateAccessToken();
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  let response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  if (response.status === 401) {
    const refreshed = await rotateAccessToken();
    headers.set('Authorization', `Bearer ${refreshed}`);
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  }
  return parseResponse<T>(response);
}

export async function signOut(): Promise<void> {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  try {
    if (refreshToken) {
      await fetch(`${API_BASE_URL}/api/mobile-auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
    }
  } catch {
    // The local credential is still cleared; an unreachable server-side
    // session expires naturally at its fixed 90-day expiry.
  } finally {
    await clearCredentials();
  }
}

export function getCurrentSessionId(): string | null {
  return currentSessionId;
}

export async function listDeviceSessions(): Promise<DeviceSession[]> {
  return apiRequest<DeviceSession[]>('/api/mobile-auth/sessions');
}

export async function revokeDeviceSession(sessionId: string): Promise<void> {
  await apiRequest<{ success: boolean }>(`/api/mobile-auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE'
  });
  if (sessionId === currentSessionId) await clearCredentials();
}
