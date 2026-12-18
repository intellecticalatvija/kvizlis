-- Kvizlis v5: ievada teksts pirms jautājuma ("TAGAD BŪS 5 JAUTĀJUMI PAR KRISTAPU")
-- Jautājumam var būt lauki intro (LV), intro_ru (RU) un intro_s (sekundes, noklusēti 10).
-- Ja intro ir aizpildīts, jautājums sākas pēc intro_s sekundēm: q_started tiek nobīdīts
-- nākotnē, un līdz tam ekrāns un telefoni rāda ievadu ar atskaiti. Atbildes līdz tam netiek pieņemtas.

-- Ievada ilgums sekundēs (0 = nav ievada)
create or replace function public._intro_s(q jsonb) returns int
language sql immutable as $$
  select case when length(btrim(coalesce(q->>'intro',''))) = 0 then 0
              else greatest(3, least(60, coalesce((q->>'intro_s')::int, 10))) end $$;

create or replace function public.h_start_game(p_room uuid, p_set uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare r rooms; s quiz_sets; g games; q jsonb; t int; st timestamptz;
begin
  r := _room_owned(p_room);
  if r.closed then raise exception 'room_closed'; end if;
  select * into s from quiz_sets where id = p_set and owner = auth.uid();
  if s.id is null then raise exception 'set_not_found'; end if;
  if jsonb_array_length(s.questions) = 0 then raise exception 'set_empty'; end if;
  if not exists (select 1 from players where room = p_room and not kicked) then raise exception 'no_players'; end if;
  update games set phase = 'end', ended_at = coalesce(ended_at, now())
   where room = p_room and phase <> 'end';
  q := s.questions->0;
  t := _qtime(q);
  st := now() + make_interval(secs => _intro_s(q));
  insert into games(room, owner, set_id, title, kind, snapshot, phase, q_index, q_started, q_deadline, player_count)
  values (p_room, auth.uid(), s.id, s.title, s.kind,
          jsonb_build_object('questions', s.questions, 'settings', s.settings),
          'question', 0, st, case when t is null then null else st + make_interval(secs => t) end,
          (select count(*) from players where room = p_room and not kicked))
  returning * into g;
  update rooms set current_game = g.id where id = p_room;
  return g;
end $$;

create or replace function public.h_next(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; q jsonb; t int; st timestamptz;
begin
  g := _game_owned(p_game);
  if g.phase = 'end' then return; end if;
  if _phase(g) = 'question' then raise exception 'question_open'; end if;
  if g.q_index + 1 >= _qcount(g) then
    update games set phase = 'end', ended_at = now(),
      player_count = (select count(distinct player) from answers where game = p_game)
      where id = p_game;
  else
    q := _q(g, g.q_index + 1);
    t := _qtime(q);
    st := now() + make_interval(secs => _intro_s(q));
    update games set phase = 'question', q_index = g.q_index + 1, q_started = st,
      q_deadline = case when t is null then null else st + make_interval(secs => t) end
      where id = p_game;
  end if;
end $$;

-- Vadītājs var ievadu izlaist un sākt jautājumu uzreiz
create or replace function public.h_skip_intro(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; t int;
begin
  g := _game_owned(p_game);
  if g.phase = 'question' and g.q_started > now() then
    t := _qtime(_q(g, g.q_index));
    update games set q_started = now(),
      q_deadline = case when t is null then null else now() + make_interval(secs => t) end
      where id = p_game;
  end if;
end $$;

-- Pirms jautājuma sākuma atbildes nepieņem
alter function public.p_answer(uuid, int, int[], text) rename to _p_answer_base;
revoke execute on function public._p_answer_base(uuid, int, int[], text) from public, anon, authenticated;
create or replace function public.p_answer(p_token uuid, p_q int, p_choices int[], p_text text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare st timestamptz;
begin
  select g.q_started into st from players p join rooms r on r.id = p.room join games g on g.id = r.current_game
   where p.token = p_token;
  if st is not null and now() < st then return jsonb_build_object('error','not_started'); end if;
  return _p_answer_base(p_token, p_q, p_choices, p_text);
end $$;

-- Stāvoklim pievieno ievadu: intro, intro_ru, start_ms (ms līdz jautājuma sākumam)
alter function public.p_state(uuid) rename to _p_state_base;
revoke execute on function public._p_state_base(uuid) from public, anon, authenticated;
create or replace function public.p_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb; g games; q jsonb;
begin
  res := _p_state_base(p_token);
  if res ? 'game' then
    select * into g from games where id = (res->'game'->>'id')::uuid;
    q := _q(g, g.q_index);
    res := jsonb_set(res, '{game,intro}', jsonb_build_object(
      'text', nullif(btrim(coalesce(q->>'intro','')), ''), 'text_ru', nullif(btrim(coalesce(q->>'intro_ru','')), ''),
      'start_ms', case when g.phase = 'question' and g.q_started > now()
                       then (extract(epoch from (g.q_started - now()))*1000)::int else 0 end));
  end if;
  return res;
end $$;

alter function public.h_state(uuid) rename to _h_state_base;
revoke execute on function public._h_state_base(uuid) from public, anon, authenticated;
create or replace function public.h_state(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb; g games; q jsonb;
begin
  res := _h_state_base(p_room);
  if res ? 'game' then
    select * into g from games where id = (res->'game'->>'id')::uuid;
    q := _q(g, g.q_index);
    res := jsonb_set(res, '{game,intro}', jsonb_build_object(
      'text', nullif(btrim(coalesce(q->>'intro','')), ''), 'text_ru', nullif(btrim(coalesce(q->>'intro_ru','')), ''),
      'start_ms', case when g.phase = 'question' and g.q_started > now()
                       then (extract(epoch from (g.q_started - now()))*1000)::int else 0 end));
  end if;
  return res;
end $$;

revoke execute on function public._intro_s(jsonb) from public, anon, authenticated;
revoke execute on function public.p_answer(uuid, int, int[], text) from public;
grant execute on function public.p_answer(uuid, int, int[], text) to anon, authenticated;
revoke execute on function public.p_state(uuid) from public;
grant execute on function public.p_state(uuid) to anon, authenticated;
revoke execute on function public.h_state(uuid) from public, anon;
grant execute on function public.h_state(uuid) to authenticated;
revoke execute on function public.h_skip_intro(uuid) from public, anon;
grant execute on function public.h_skip_intro(uuid) to authenticated;
