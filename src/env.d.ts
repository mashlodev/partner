interface ImportMetaEnv {
  /** Lets phones check that reminders come from this app. Public. Without it, reminders are hidden. */
  readonly VITE_VAPID_PUBLIC_KEY?: string;
  readonly VITE_SUPABASE_URL?: string;
  /** The publishable key. Never the secret one. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Where people send privacy questions. Everyone can see it. */
  readonly VITE_PRIVACY_CONTACT?: string;
}
