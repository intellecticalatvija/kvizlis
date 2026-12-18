-- ============================================================
--  Kvizlis 003: selfiji pie vārda un aptaujas atbildes ar vārdiem.
--  Palaid PĒC 001 un 002. Drīkst palaist atkārtoti.
-- ============================================================

alter table public.players add column if not exists avatar text;
alter table public.players add column if not exists avatar_v int not null default 0;
grant select (avatar_v) on public.players to authenticated;

-- Pārbauda, vai attēls ir mazs JPEG/PNG/WebP data URL
create or replace function public._ok_avatar(a text) returns boolean
language sql immutable as $$
  select a is not null and a ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' and length(a) <= 80000 $$;

drop function if exists public.p_join(text, text);
create or replace function public.p_join(p_pin text, p_nick text, p_avatar text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r rooms; v_nick text; pl players; i int := 2;
begin
  v_nick := left(btrim(regexp_replace(coalesce(p_nick,''), '\s+', ' ', 'g')), 24);
  if length(v_nick) < 1 then return jsonb_build_object('error','nick_empty'); end if;
  select * into r from rooms where pin = btrim(p_pin) and not closed;
  if r.id is null then return jsonb_build_object('error','bad_pin'); end if;
  if r.locked then return jsonb_build_object('error','locked'); end if;
  if exists (select 1 from players where room = r.id and lower(nickname) = lower(v_nick)) then
    while exists (select 1 from players where room = r.id and lower(nickname) = lower(left(v_nick,21) || ' ' || i)) loop
      i := i + 1;
    end loop;
    return jsonb_build_object('error','nick_taken','suggest', left(v_nick,21) || ' ' || i);
  end if;
  insert into players(room, nickname, avatar, avatar_v)
  values (r.id, v_nick, case when _ok_avatar(p_avatar) then p_avatar end, case when _ok_avatar(p_avatar) then 1 else 0 end)
  returning * into pl;
  return jsonb_build_object('token', pl.token, 'nick', pl.nickname);
exception when unique_violation then
  return jsonb_build_object('error','nick_taken','suggest', left(v_nick,21) || ' ' || (floor(random()*90)+10)::int);
end $$;

-- Selfiju var pievienot vai nomainīt arī pēc pievienošanās
create or replace function public.p_set_avatar(p_token uuid, p_avatar text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_avatar is not null and not _ok_avatar(p_avatar) then return jsonb_build_object('error','bad_image'); end if;
  update players set avatar = p_avatar, avatar_v = avatar_v + 1 where token = p_token and not kicked;
  if not found then return jsonb_build_object('error','no_player'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Istabas selfiji vadītājam un projektoram (ielādē atsevišķi, tikai kad kaut kas mainās)
create or replace function public.h_avatars(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _room_owned(p_room);
  return (select coalesce(jsonb_object_agg(id, avatar), '{}'::jsonb) from players where room = p_room and avatar is not null);
end $$;

create or replace function public.h_state(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r rooms; g games; res jsonb; q jsonb; v_phase text; cnt jsonb; answered int; active int;
begin
  r := _room_owned(p_room);
  select count(*) into active from players where room = r.id and not kicked;
  res := jsonb_build_object(
    'now', now(),
    'room', jsonb_build_object('id', r.id, 'pin', r.pin, 'locked', r.locked, 'closed', r.closed),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'nick',nickname,'kicked',kicked,'av',avatar_v,
                 'online', last_seen > now() - interval '15 seconds') order by joined_at), '[]'::jsonb)
                from players where room = r.id),
    'active', active);
  if r.current_game is not null then
    select * into g from games where id = r.current_game;
    v_phase := _phase(g);
    q := _q(g, g.q_index);
    select count(*) into answered from answers a join players p on p.id = a.player
      where a.game = g.id and a.q_index = g.q_index and not p.kicked;
    -- sadalījums pa variantiem
    select coalesce(jsonb_agg(c order by i), '[]'::jsonb) into cnt from (
      select i, (select count(*) from answers a where a.game = g.id and a.q_index = g.q_index and (i - 1) = any(a.choices)) c
      from generate_series(1, jsonb_array_length(coalesce(q->'options','[]'::jsonb))) i) z;
    res := res || jsonb_build_object('game', jsonb_build_object(
      'id', g.id, 'title', g.title, 'kind', g.kind, 'phase', v_phase,
      'q_index', g.q_index, 'q_count', _qcount(g),
      'settings', g.snapshot->'settings',
      'question', (q - 'image') || jsonb_build_object('has_image', coalesce(q->>'image','') <> '',
                    'image_url', case when q->>'image' like 'https://%' then q->>'image' end),
      'remaining_ms', case when g.q_deadline is null then null
                      else greatest(0, (extract(epoch from (g.q_deadline - now()))*1000)::int) end,
      'time', _qtime(q),
      'answered', answered,
      'counts', cnt,
      'texts', case when q->>'type' = 'open' and v_phase <> 'question' then
                 (select coalesce(jsonb_agg(a.text_answer order by a.submitted_at), '[]'::jsonb)
                    from answers a where a.game = g.id and a.q_index = g.q_index and a.text_answer is not null)
               else null end,
      -- aptaujā: kas ko atbildēja (vārds + atbilde), tikai pēc atbilžu pieņemšanas beigām
      'named', case when g.kind = 'survey' and v_phase <> 'question' then
                 (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nick', p.nickname, 'text', a.text_answer, 'choices', to_jsonb(a.choices))
                    order by a.submitted_at), '[]'::jsonb)
                    from answers a join players p on p.id = a.player
                    where a.game = g.id and a.q_index = g.q_index and not p.kicked)
               else null end,
      'leaderboard', case when g.kind = 'quiz' then _leaderboard(g.id) else null end,
      'summary', case when v_phase = 'end' then (
         select coalesce(jsonb_agg(jsonb_build_object(
           'text', qq->>'text', 'type', coalesce(qq->>'type','choice'),
           'options', (select coalesce(jsonb_agg(o->>'text' order by ord), '[]'::jsonb)
                       from jsonb_array_elements(coalesce(qq->'options','[]'::jsonb)) with ordinality x(o,ord)),
           'correct', case when g.kind = 'quiz' then to_jsonb(_correct(qq)) end,
           'answered', (select count(*) from answers a where a.game = g.id and a.q_index = n - 1),
           'counts', (select coalesce(jsonb_agg((select count(*) from answers a where a.game = g.id and a.q_index = n - 1 and (k - 1) = any(a.choices)) order by k), '[]'::jsonb)
                      from generate_series(1, jsonb_array_length(coalesce(qq->'options','[]'::jsonb))) k)
         ) order by n), '[]'::jsonb)
         from jsonb_array_elements(g.snapshot->'questions') with ordinality y(qq, n)) end));
  end if;
  return res;
end $$;

revoke execute on function public._ok_avatar(text) from public, anon, authenticated;
grant execute on function public.p_join(text, text, text) to anon, authenticated;
grant execute on function public.p_set_avatar(uuid, text) to anon, authenticated;
grant execute on function public.h_avatars(uuid) to authenticated;
revoke execute on function public.h_avatars(uuid) from public, anon;
revoke execute on function public.p_set_avatar(uuid, text) from public;
grant execute on function public.p_set_avatar(uuid, text) to anon, authenticated;
