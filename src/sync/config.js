// Supabase project for planner sync. Both values are PUBLIC by design: the publishable key only works within the
// row-level-security rules in supabase/schema.sql (each signed-in person reads and writes only their own rows).
// Never put the secret / service_role key here or anywhere in this repo.
export const SUPABASE_URL = 'https://tsjoczmiooutinettawg.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_OPnMJxrsazEw9AI-QBziLQ_P1GA56kT';
export const AUTH_STORAGE_KEY = 'hub.v1.auth';
// The calendars function's address in Supabase. The dashboard made this name up and it can't be changed after the first deploy.
export const CALENDARS_FUNCTION = 'bright-service';
