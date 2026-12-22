import { useCallback, useEffect, useState } from 'react';
import { ChatMsg, Itinerary, Profile } from './types';
import { loadJSON, saveJSON } from './storage';

export function usePersisted<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => { loadJSON<T>(key, initial).then(v => { setValue(v); setReady(true); }); }, [key]);
  const set = useCallback((v: T) => { setValue(v); saveJSON(key, v); }, [key]);
  return [value, set, ready] as const;
}

export const K = { chat: 'ideas:chat', profile: 'profile', plan: 'ideas:plan', savedPlan: 'ideas:savedPlan', choice: 'ideas:choice' };
export const emptyProfile: Profile = { travelers: '', style: '' };
export type { ChatMsg, Itinerary, Profile };
