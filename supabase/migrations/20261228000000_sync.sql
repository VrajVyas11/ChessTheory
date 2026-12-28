-- Optional sync: one row per thing a player keeps (a trained position, a setting, a repertoire).
-- Nobody reaches the tables directly. The three functions below only ever work on the caller's own rows.

create table public.sync_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Goes up by one with every push. A device sends the number it last saw, so it can't overwrite what it hasn't read.
  rev bigint not null default 0,
  changed_at timestamptz not null default now()
);

create table public.sync_items (
  user_id uuid not null references public.sync_accounts (user_id) on delete cascade,
  key text not null,
  -- Null once deleted, so that other devices hear about it.
  data jsonb,
  rev bigint not null,
  primary key (user_id, key)
);
create index sync_items_rev on public.sync_items (user_id, rev);

alter table public.sync_accounts enable row level security;
alter table public.sync_items enable row level security;
revoke all on public.sync_accounts, public.sync_items from public, anon, authenticated;

-- Everything that changed after `since`.
create function public.sync_pull(since bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  -- One statement, so the number and the rows belong together.
  return (
    select jsonb_build_object(
      'rev', coalesce((select a.rev from public.sync_accounts a where a.user_id = me), 0),
      'items', coalesce((select jsonb_agg(jsonb_build_array(i.key, i.data)) from public.sync_items i where i.user_id = me and i.rev > since), '[]'::jsonb)
    )
  );
end $$;

-- `items` is a list of [key, data]. Data null deletes. Answers with ok = false when another device was faster: pull, then try again.
create function public.sync_push(seen bigint, items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  now_at bigint;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 1000 then
    raise exception 'Between 1 and 1000 items, please' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(items) e
    where jsonb_typeof(e) <> 'array' or jsonb_array_length(e) <> 2 or jsonb_typeof(e -> 0) <> 'string'
      or (e ->> 0) !~ '^(card|day|saved|rep|pref|puzzles|rating|model|endgame|account|game):' or length(e ->> 0) > 300
      or octet_length((e -> 1)::text) > 2000000
  ) then
    raise exception 'An item is not valid' using errcode = '22023';
  end if;

  insert into public.sync_accounts (user_id) values (me) on conflict do nothing;
  -- The lock lets one device in at a time.
  select a.rev into now_at from public.sync_accounts a where a.user_id = me for update;
  if now_at <> seen then return jsonb_build_object('ok', false, 'rev', now_at); end if;
  now_at := now_at + 1;

  insert into public.sync_items (user_id, key, data, rev)
  select distinct on (e ->> 0) me, e ->> 0, nullif(e -> 1, 'null'::jsonb), now_at from jsonb_array_elements(items) e
  on conflict (user_id, key) do update set data = excluded.data, rev = excluded.rev;

  -- Room for years of training, but not for using this as a file store.
  if (select count(*) > 40000 or coalesce(sum(pg_column_size(i.data)), 0) > 10000000 from public.sync_items i where i.user_id = me) then
    raise exception 'This account is full' using errcode = '54000';
  end if;

  update public.sync_accounts a set rev = now_at, changed_at = now() where a.user_id = me;
  return jsonb_build_object('ok', true, 'rev', now_at);
end $$;

-- Removes the login and, through the foreign keys, everything stored for it.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.sync_pull(bigint), public.sync_push(bigint, jsonb), public.delete_account() from public, anon;
grant execute on function public.sync_pull(bigint), public.sync_push(bigint, jsonb), public.delete_account() to authenticated;
