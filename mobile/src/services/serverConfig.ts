import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL as DEFAULT_API_BASE_URL } from '../config';

/**
 * Runtime-configurable API base URL.
 *
 * The value compiled into the build (`EXPO_PUBLIC_API_URL` / default) is only
 * the initial default. The user can change it from the app's Server Settings
 * (e.g. when the laptop's Wi-Fi IP changes), and the choice is persisted in
 * AsyncStorage so no rebuild is needed.
 */
const KEY = 'campusshare.api.baseUrl';

let currentBaseUrl = DEFAULT_API_BASE_URL;
let loaded = false;
let loadPromise: Promise<string> | null = null;

/** Normalise user input like "10.0.0.5:3000" or "http://host:3000/" → "http://host:3000/v1". */
export const normalizeBaseUrl = (raw: string): string => {
  let url = raw.trim();
  if (!url) return DEFAULT_API_BASE_URL;
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  url = url.replace(/\/+$/, '');
  if (!/\/v1$/i.test(url)) url = `${url}/v1`;
  return url;
};

/** Load the saved URL once; safe to call before every request. */
export const loadApiBaseUrl = async (): Promise<string> => {
  if (loaded) return currentBaseUrl;
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const saved = await AsyncStorage.getItem(KEY);
        if (saved && saved.trim()) currentBaseUrl = normalizeBaseUrl(saved);
      } catch {
        // ignore storage errors — fall back to the compiled default
      }
      loaded = true;
      return currentBaseUrl;
    })();
  }
  return loadPromise;
};

/** Synchronous read of the currently effective URL (after loadApiBaseUrl). */
export const getApiBaseUrl = (): string => currentBaseUrl;

/**
 * Resolve an asset path returned by the API (e.g. `/images/labcoat.png`) into a
 * full URL on the currently configured server. Absolute URLs and local photo
 * URIs (`file://`, `content://`, `data:`, `ph:`) pass through unchanged.
 */
export const resolveApiAssetUrl = (raw: string): string => {
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw;
  const base = currentBaseUrl.replace(/\/+$/, '');
  const origin = base.replace(/\/v1$/i, '');
  return `${origin}/${raw.replace(/^\/+/, '')}`;
};

/** Persist a new server URL and use it immediately. */
export const saveApiBaseUrl = async (raw: string): Promise<string> => {
  const next = normalizeBaseUrl(raw);
  currentBaseUrl = next;
  loaded = true;
  try {
    await AsyncStorage.setItem(KEY, next);
  } catch {
    // keep the in-memory value even if persistence fails
  }
  return next;
};

/** Forget the saved override and go back to the URL compiled into the build. */
export const resetApiBaseUrl = async (): Promise<string> => {
  currentBaseUrl = DEFAULT_API_BASE_URL;
  loaded = true;
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  return currentBaseUrl;
};

/** The default baked into this build (shown in Server Settings for reference). */
export const defaultApiBaseUrl = DEFAULT_API_BASE_URL;
