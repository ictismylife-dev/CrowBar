import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function getEnvConfig(): { url: string; anonKey: string } | null {
  const rawUrl = process.env.SUPABASE_URL?.trim();
  const rawKey = process.env.SUPABASE_ANON_KEY?.trim();

  if (!rawUrl || !rawKey) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }

  return { url: rawUrl, anonKey: rawKey };
}

export function isSupabaseConfigured(): boolean {
  return getEnvConfig() !== null;
}

export function createSupabaseAuthClient(): SupabaseClient {
  const config = getEnvConfig();
  if (!config) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }
  return createClient(config.url, config.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseUserClient(accessToken: string): SupabaseClient {
  const config = getEnvConfig();
  if (!config) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }
  return createClient(config.url, config.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}
