import * as SecureStore from 'expo-secure-store';

export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://affects-expert-settled-emissions.trycloudflare.com';

export async function getApiUrl(): Promise<string> {
  const custom = await SecureStore.getItemAsync('custom_api_url');
  if (custom && custom.trim().length > 0) {
    return custom.trim().replace(/\/+$/, '');
  }
  return DEFAULT_API_URL.replace(/\/+$/, '');
}

export async function setCustomApiUrl(url: string | null): Promise<void> {
  if (url && url.trim().length > 0) {
    await SecureStore.setItemAsync('custom_api_url', url.trim().replace(/\/+$/, ''));
  } else {
    await SecureStore.deleteItemAsync('custom_api_url');
  }
}

export async function fetchApi(endpoint: string, options: RequestInit = {}) {
  const token = await SecureStore.getItemAsync('access_token');
  const baseUrl = await getApiUrl();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${baseUrl}${cleanEndpoint}`;
  
  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    throw new Error('Unauthorized');
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.detail || 'API request failed');
  }

  return response.json();
}
