// API key lives in the device keychain (SecureStore); on web it falls back to localStorage.
// Chats, profile and saved plans live in AsyncStorage.
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'gemini_api_key';

export async function getApiKey(): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
  return SecureStore.getItemAsync(KEY);
}
export async function setApiKey(v: string): Promise<void> {
  if (Platform.OS === 'web') { globalThis.localStorage?.setItem(KEY, v); return; }
  await SecureStore.setItemAsync(KEY, v);
}
export async function clearApiKey(): Promise<void> {
  if (Platform.OS === 'web') { globalThis.localStorage?.removeItem(KEY); return; }
  await SecureStore.deleteItemAsync(KEY);
}

export async function loadJSON<T>(key: string, fallback: T): Promise<T> {
  try { const v = await AsyncStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
export async function saveJSON(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}
