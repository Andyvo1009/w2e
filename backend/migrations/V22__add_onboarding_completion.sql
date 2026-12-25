-- When the user finished the first-time setup in the app. NULL shows it at the next sign-in.
-- The temporary default marks every account that exists now as finished.
ALTER TABLE users ADD COLUMN onboarded_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE users ALTER COLUMN onboarded_at DROP DEFAULT;
