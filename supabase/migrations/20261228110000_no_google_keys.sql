-- While someone logs in, Google's own key to their account passes through this table. The app never uses it, so it isn't kept.
create function public.no_google_keys() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.provider_access_token is not null then new.provider_access_token := ''; end if;
  if new.provider_refresh_token is not null then new.provider_refresh_token := ''; end if;
  return new;
end $$;
revoke all on function public.no_google_keys() from public, anon, authenticated;

create trigger no_google_keys before insert or update on auth.flow_state
  for each row execute function public.no_google_keys();

update auth.flow_state set provider_access_token = provider_access_token where provider_access_token <> '';
