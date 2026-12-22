/**
 * Supabase Client Configuration
 * Shared across all pages
 */

// Supabase Configuration
export const SUPABASE_CONFIG = {
  url: 'https://iqhmgefdshmeozcdtrah.supabase.co',
  anonKey: 'sb_publishable_YS9o0VEh-K5smzRSioA8kQ_AqYH2YLj'
};

// Create and export Supabase client
let supabaseClient = null;

export function getSupabaseClient() {
  if (!supabaseClient) {
    if (typeof supabase === 'undefined') {
      throw new Error('Supabase library not loaded. Ensure @supabase/supabase-js is included.');
    }
    supabaseClient = supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
  }
  return supabaseClient;
}

// For backward compatibility with existing code
export function initSupabaseClient() {
  return getSupabaseClient();
}

// Export for global access (legacy support)
if (typeof window !== 'undefined') {
  window.supabaseClient = getSupabaseClient();
}

export default getSupabaseClient();