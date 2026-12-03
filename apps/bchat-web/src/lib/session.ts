'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SocialUser } from '@bazaara/social-ui';
import { api, BASE } from "./client";
import { setActiveAccount } from "./device-store";

export function useBChatSession() {
  const [user, setUser] = useState<SocialUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError(''); setUnauthenticated(false);
    try {
      const health = await api.get<{ service: string; apiVersion: number }>(BASE + '/health', { signal: controller.signal, maxRetries: 0 });
      if (health?.service !== 'bchat' || health.apiVersion !== 2) throw Error('BChat needs a server update. Try again after the update finishes.');
      const result = await api.get<{ user: SocialUser }>('/v1/social/me', { signal: controller.signal, maxRetries: 0 });
      if (!result?.user?.id) throw Error('BChat could not verify your account. Try signing in again.');
      if (!controller.signal.aborted) { setActiveAccount(result.user.id); setUser(result.user); }
    } catch (cause) {
      if (controller.signal.aborted) return;
      const status = (cause as { status?: number }).status;
      setUser(null); setActiveAccount('');
      if (status === 401) setUnauthenticated(true);
      else setError(status === 404 ? 'BChat needs a server update. Try again after the update finishes.' : cause instanceof Error ? cause.message : 'BChat is temporarily unavailable. Try again.');
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); return () => request.current?.abort(); }, [refresh]);
  return { user, loading, unauthenticated, error, refresh };
}

