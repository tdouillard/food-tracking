// Public values only (safe to commit): the Supabase project of the platform, its publishable key, the OAuth client id of this
// app on the Hub, the Hub URL, and the storage keys the app and auth/callback.html share. The app is served from https://food.tdouillard.fr/.
// Leave oauthClientId empty until the app is registered on the Hub: the app then runs local-only.
window.APP_CONFIG = {
  supabaseUrl: "https://mjmgvomutmbvrkipszlv.supabase.co",
  supabaseKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1qbWd2b211dG1idnJraXBzemx2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM2MTgxMjcsImV4cCI6MjEwOTE5NDEyN30.meGuBkjuAMx0v0bogTmJ7KThp_fQC6Uy2nUkWhZUEJM",
  oauthClientId: "f0912f0f-2278-49bd-aaf7-b19a6e62c6f8",
  hubUrl: "https://hub.tdouillard.fr/",
  storageKey: "food-tracking.session",
  oauthStorageKey: "food-tracking.oauth",
};
