-- Conversations on every device of an account. Off until the user turns it on (once, for all their devices); turning
-- it off deletes the copies here, and each device keeps its own.
-- Server-only table: users reach it only through the functions below, which act for auth.uid().

-- null: not asked yet. 0: off. Otherwise on, as a number that changes each time it is turned on, so a device that
-- missed an off-and-on starts over instead of trusting what it sent before.
alter table public.profiles add column sync_chats bigint;
-- "Clear history": every copy up to this number is gone, on the user's devices too.
alter table public.profiles add column chats_cleared bigint not null default 0;

create sequence public.chats_seq;
create table public.chats (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  seq bigint not null,    -- this version of the conversation
  updated text not null check (char_length(updated) <= 30), -- the device's own time (ISO, so it sorts)
  data text not null check (char_length(data) <= 500000),   -- text, not jsonb: jsonb refuses some characters chats contain
  size int not null generated always as (char_length(data)) stored,
  primary key (user_id, id)
);
create index chats_user_seq on public.chats (user_id, seq);
alter table public.chats enable row level security;

create function public.set_chat_sync(p_on boolean) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v bigint;
begin
  if me is null then raise exception 'auth'; end if;
  perform pg_advisory_xact_lock(hashtextextended('chats:' || me, 0));
  insert into public.profiles (id) values (me) on conflict do nothing;
  update public.profiles set sync_chats = case when not p_on then 0 when coalesce(sync_chats, 0) > 0 then sync_chats else nextval('public.chats_seq') end
  where id = me returning sync_chats into v;
  if v = 0 then delete from public.chats where user_id = me; end if;
  return v;
end $$;

-- One exchange: what this device changed goes in, what the others changed since p_since comes out. A change is taken
-- only if it was made on the version stored here (base): nobody's messages are overwritten, the device sorts it out.
create function public.sync_chats(p_on bigint, p_since bigint, p_clear boolean, p_changes jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_on bigint;
  v_cleared bigint;
  c record;
  s bigint;
  taken jsonb := '{}';
begin
  if me is null then raise exception 'auth'; end if;
  perform pg_advisory_xact_lock(hashtextextended('chats:' || me, 0)); -- one device at a time
  select sync_chats, chats_cleared into v_on, v_cleared from public.profiles where id = me;
  if coalesce(v_on, 0) = 0 or p_on is distinct from v_on then return jsonb_build_object('on', v_on); end if;

  if p_clear then
    v_cleared := nextval('public.chats_seq');
    update public.profiles set chats_cleared = v_cleared where id = me;
    delete from public.chats where user_id = me;
  end if;

  for c in select * from jsonb_to_recordset(p_changes) as x(id text, base bigint, updated text, data text) limit 50 loop
    continue when c.id is null or char_length(c.id) not between 1 and 64 or c.updated is null or char_length(c.updated) > 30
      or c.data is null or char_length(c.data) > 500000;
    continue when c.base > 0 and c.base <= v_cleared;
    insert into public.chats as t (user_id, id, seq, updated, data) values (me, c.id, nextval('public.chats_seq'), c.updated, c.data)
    on conflict (user_id, id) do update set seq = excluded.seq, updated = excluded.updated, data = excluded.data where t.seq = c.base
    returning t.seq into s;
    if found then taken := taken || jsonb_build_object(c.id, s); end if;
  end loop;

  -- The newest 50 conversations, 3 million characters in all; devices keep what they already have.
  if taken <> '{}' then
    delete from public.chats t using (
      select id, row_number() over w as n, sum(size) over w as total from public.chats where user_id = me
      window w as (order by updated collate "C" desc, seq desc)
    ) k where t.user_id = me and t.id = k.id and (k.n > 50 or k.total > 3000000);
  end if;

  return jsonb_build_object(
    'on', v_on, 'cleared', v_cleared, 'taken', taken,
    'cursor', greatest(p_since, (select max(seq) from public.chats where user_id = me)),
    'chats', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'seq', seq, 'updated', updated, 'data', data) order by seq)
      from public.chats where user_id = me and seq > p_since and not taken ? id), '[]'));
end $$;

grant execute on function public.set_chat_sync(boolean), public.sync_chats(bigint, bigint, boolean, jsonb) to authenticated;
