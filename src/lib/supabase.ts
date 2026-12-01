/**
 * The app's Supabase client, shared by data queries and Supabase Auth.
 *
 * Sessions are saved on the device (AsyncStorage; localStorage on web), so a user stays signed
 * in across restarts until they sign out. Tokens refresh while the app is in the foreground.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type Session } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import "react-native-url-polyfill/auto";

const SUPABASE_URL = "https://ikrllfopztpxnkgcbavk.supabase.co";
// Publishable key: safe to ship in the app; access is decided by Row Level Security
const SUPABASE_KEY = "sb_publishable_tnNUM04RrKyi5pIxmrEHTg_Mg0JroBx";

// Web pages are pre-rendered in Node, where there is no localStorage to keep a session in
const canStoreSession = Platform.OS !== "web" || typeof window !== "undefined";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: canStoreSession ? AsyncStorage : undefined,
    persistSession: canStoreSession,
    autoRefreshToken: canStoreSession,
    detectSessionInUrl: false,
  },
});

// On phones, refresh tokens only while the app is open (Supabase's recommended setup for React Native)
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

// Sensor rows are tagged with a username (the Pi's SUPABASE_USERNAME), so each account stores
// the username it signed up with in its user metadata.
export function usernameOf(session: Session): string {
  const fromMetadata = session.user.user_metadata?.username;
  if (typeof fromMetadata === "string" && fromMetadata.trim()) return fromMetadata.trim();
  return (session.user.email ?? "").split("@")[0];
}

// Supabase's error text, reworded where it would confuse a user
export function authErrorMessage(error: { message?: string } | null | undefined): string {
  const message = error?.message ?? "Something went wrong. Try again.";
  if (/invalid login credentials/i.test(message)) return "Incorrect email or password";
  if (/already registered/i.test(message)) return "An account with this email already exists. Sign in instead.";
  if (/email not confirmed/i.test(message)) return "Confirm your email first (check your inbox), then sign in.";
  if (/rate limit/i.test(message)) return "Too many attempts. Wait a minute and try again.";
  if (/failed to fetch|network request failed/i.test(message)) return "Can't reach the server. Check your internet connection.";
  return message;
}
