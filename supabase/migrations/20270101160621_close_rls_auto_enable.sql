-- Supabase's own event trigger calls this after a table is made. Nobody has to be able to call it over the API.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
