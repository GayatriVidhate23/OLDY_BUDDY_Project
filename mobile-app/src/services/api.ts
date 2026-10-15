import { Platform } from 'react-native';
import { storage } from './storage';

const getApiUrl = () => {
  // If running in a web browser, use current host (localhost / 127.0.0.1)
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      return `http://${window.location.hostname}:8000`;
    }
    return 'http://localhost:8000';
  }

  // If on Android emulator
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8000';
  }

  // Explicit URL if provided (and not emulator-only 10.0.2.2 on non-Android platforms)
  if (process.env.EXPO_PUBLIC_API_URL && !process.env.EXPO_PUBLIC_API_URL.includes('10.0.2.2')) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  return 'http://localhost:8000';
};

const API_URL = getApiUrl();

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
