-- Google also sends a name and a picture. The app only needs the email address, so the rest is dropped before it is saved.
create function public.only_what_login_needs() returns trigger
language plpgsql set search_path = '' as $$
declare
  extra constant text[] := array['name', 'full_name', 'given_name', 'family_name', 'user_name', 'preferred_username', 'nickname', 'avatar_url', 'picture', 'locale', 'custom_claims', 'phone_verified'];
begin
  if tg_table_name = 'users' then
    new.raw_user_meta_data := new.raw_user_meta_data - extra;
  else
    new.identity_data := new.identity_data - extra;
  end if;
  return new;
end $$;
revoke all on function public.only_what_login_needs() from public, anon, authenticated;

create trigger only_what_login_needs before insert or update on auth.users
  for each row execute function public.only_what_login_needs();
create trigger only_what_login_needs before insert or update on auth.identities
  for each row execute function public.only_what_login_needs();

-- Those who are here already.
update auth.users set raw_user_meta_data = raw_user_meta_data;
update auth.identities set identity_data = identity_data;
