import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { storage } from './storage';

let customApiUrl: string | null = null;
let customApiUrlLoaded = false;

async function ensureCustomApiUrlLoaded(): Promise<void> {
  if (customApiUrlLoaded) return;
  try {
    const saved = await storage.getItem('custom_api_url');
    if (saved && saved.trim()) {
      customApiUrl = saved.trim().replace(/\/+$/, '');
    }
  } catch {}
  customApiUrlLoaded = true;
}

// Initialize custom URL asynchronously on start
ensureCustomApiUrlLoaded();

export async function setCustomApiUrl(url: string | null): Promise<void> {
  customApiUrlLoaded = true;
  if (url && url.trim().length > 0) {
    customApiUrl = url.trim().replace(/\/+$/, '');
    await storage.setItem('custom_api_url', customApiUrl);
  } else {
    customApiUrl = null;
    await storage.deleteItem('custom_api_url');
  }
}

function isLocalPrivateUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url);
}

export const getApiUrl = (): string => {
  if (customApiUrl) {
    return customApiUrl;
  }
  // 1. If running in a web browser, connect directly to localhost or the active host
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return 'http://localhost:8000';
      }
      return `http://${window.location.hostname}:8000`;
    }
    return 'http://localhost:8000';
  }

  // 2. If EXPO_PUBLIC_API_URL is a deployed remote HTTPS/public URL, prefer it
  const envUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && !envUrl.includes('10.0.2.2') && !isLocalPrivateUrl(envUrl)) {
    return envUrl;
  }

  // 3. Dynamic Metro host extraction for physical phones running Expo Go (survives Wi-Fi IP changes)
  const debuggerHost =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoClient?.hostUri ||
    (Constants as any).manifest?.debuggerHost;

  if (debuggerHost) {
    const host = debuggerHost.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:8000`;
    }
  }

  // 4. Local EXPO_PUBLIC_API_URL fallback (e.g. standalone dev APK on known LAN IP)
  if (envUrl && !envUrl.includes('10.0.2.2')) {
    return envUrl;
  }

  // 5. If on Android emulator
  if (Platform.OS === 'android' && !Device.isDevice) {
    return 'http://10.0.2.2:8000';
  }

  // 6. Fallback LAN IP for physical device
  return 'http://192.168.1.45:8000';
};


let authErrorHandler: (() => void) | null = null;
export function setAuthErrorHandler(handler: () => void) {
  authErrorHandler = handler;
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const refreshToken = await storage.getItem('refresh_token');
      if (!refreshToken) {
        return null;
      }

      const baseUrl = getApiUrl();
      const res = await fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      if (!res.ok) {
        return null;
      }

      const data = await res.json();
      if (data.access_token) {
        await storage.setItem('access_token', data.access_token);
        if (data.refresh_token) {
          await storage.setItem('refresh_token', data.refresh_token);
        }
        return data.access_token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function fetchApi(endpoint: string, options: RequestInit = {}, isRetry = false): Promise<any> {
  await ensureCustomApiUrlLoaded();
  const token = await storage.getItem('access_token');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const baseUrl = getApiUrl();
  const url = `${baseUrl}${endpoint}`;
  
  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    // If not already retrying, and not an auth attempt endpoint
    const isAuthEndpoint = endpoint.includes('/auth/login') || endpoint.includes('/auth/refresh') || endpoint.includes('/v1/auth/pair');
    if (!isRetry && !isAuthEndpoint) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        return fetchApi(endpoint, options, true);
      }
      // If refresh failed, clear credentials and notify
      await storage.deleteItem('access_token');
      await storage.deleteItem('refresh_token');
      if (authErrorHandler) {
        authErrorHandler();
      }
    }
    throw new Error('Unauthorized');
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    let msg = 'API request failed';
    if (typeof errData.detail === 'string') {
      msg = errData.detail;
    } else if (Array.isArray(errData.detail)) {
      msg = errData.detail.map((d: any) => d.msg || d.detail || JSON.stringify(d)).join('\n');
    } else if (errData.detail && typeof errData.detail === 'object') {
      msg = errData.detail.msg || JSON.stringify(errData.detail);
    } else if (errData.message) {
      msg = errData.message;
    }
    throw new Error(msg);
  }

  return response.json();
}
