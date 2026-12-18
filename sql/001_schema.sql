-- ============================================================
--  Kvizlis: datubāzes shēma un servera noteikumi (Supabase)
--  Ielīmē visu šo failu Supabase -> SQL Editor -> New query -> Run.
--  Failu drīkst palaist atkārtoti: tas neizdzēš esošos datus.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Tabulas ----------

create table if not exists public.quiz_sets (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null default 'Jauna viktorīna',
  kind        text not null default 'quiz' check (kind in ('quiz','survey')),
  questions   jsonb not null default '[]'::jsonb,
  settings    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.rooms (
  id           uuid primary key default gen_random_uuid(),
  owner        uuid not null references auth.users(id) on delete cascade,
  pin          text not null,
  locked       boolean not null default false,
  closed       boolean not null default false,
  current_game uuid,
  created_at   timestamptz not null default now()
);
create unique index if not exists rooms_open_pin on public.rooms(pin) where not closed;

create table if not exists public.players (
  id         uuid primary key default gen_random_uuid(),
  room       uuid not null references public.rooms(id) on delete cascade,
  nickname   text not null,
  token      uuid not null default gen_random_uuid(),
  kicked     boolean not null default false,
  joined_at  timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
create unique index if not exists players_room_nick on public.players(room, lower(nickname));
create unique index if not exists players_token on public.players(token);

create table if not exists public.games (
  id          uuid primary key default gen_random_uuid(),
  room        uuid not null references public.rooms(id) on delete cascade,
  owner       uuid not null references auth.users(id) on delete cascade,
  set_id      uuid,
  title       text not null,
  kind        text not null,
  snapshot    jsonb not null,           -- jautājumu kopija spēles sākuma brīdī
  phase       text not null default 'question'
              check (phase in ('question','results','leaderboard','end')),
  q_index     int not null default 0,
  q_started   timestamptz,
  q_deadline  timestamptz,
  player_count int not null default 0,
  created_at  timestamptz not null default now(),
  ended_at    timestamptz
);
create index if not exists games_owner on public.games(owner, created_at desc);

create table if not exists public.answers (
  id           bigint generated always as identity primary key,
  game         uuid not null references public.games(id) on delete cascade,
  q_index      int not null,
  player       uuid not null references public.players(id) on delete cascade,
  choices      int[] not null default '{}',
  text_answer  text,
  submitted_at timestamptz not null default now(),
  ms           int not null,
  correct      boolean,
  points       int not null default 0,
  unique (game, q_index, player)
);

-- ---------- Piekļuves noteikumi (RLS) ----------
-- Dalībnieki tabulām tieši nepiekļūst; viss notiek caur p_* funkcijām.

alter table public.quiz_sets enable row level security;
alter table public.rooms     enable row level security;
alter table public.players   enable row level security;
alter table public.games     enable row level security;
alter table public.answers   enable row level security;

drop policy if exists sets_owner on public.quiz_sets;
create policy sets_owner on public.quiz_sets for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

drop policy if exists rooms_owner_read on public.rooms;
create policy rooms_owner_read on public.rooms for select to authenticated using (owner = auth.uid());

drop policy if exists games_owner_read on public.games;
create policy games_owner_read on public.games for select to authenticated using (owner = auth.uid());
drop policy if exists games_owner_del on public.games;
create policy games_owner_del on public.games for delete to authenticated using (owner = auth.uid());

drop policy if exists players_owner_read on public.players;
create policy players_owner_read on public.players for select to authenticated
  using (exists (select 1 from public.rooms r where r.id = room and r.owner = auth.uid()));

drop policy if exists answers_owner_read on public.answers;
create policy answers_owner_read on public.answers for select to authenticated
  using (exists (select 1 from public.games g where g.id = game and g.owner = auth.uid()));

-- Spēlētāju slepenais tokens vadītājam nav vajadzīgs
revoke all on public.players, public.rooms, public.games, public.answers from anon;
revoke select on public.players from authenticated;
grant select (id, room, nickname, kicked, joined_at, last_seen) on public.players to authenticated;

-- ---------- Palīgfunkcijas ----------

create or replace function public._q(g public.games, i int) returns jsonb
language sql immutable as $$ select g.snapshot->'questions'->i $$;

create or replace function public._qcount(g public.games) returns int
language sql immutable as $$ select jsonb_array_length(g.snapshot->'questions') $$;

-- Atbildes laiks sekundēs (null = bez taimera)
create or replace function public._qtime(q jsonb) returns int
language sql immutable as $$
  select case when coalesce((q->>'timer')::boolean, true) = false then null
              else greatest(5, least(120, coalesce((q->>'time')::int, 20))) end $$;

-- Pareizo variantu indeksi
create or replace function public._correct(q jsonb) returns int[]
language sql immutable as $$
  select coalesce(array_agg((o.ord - 1)::int order by o.ord), '{}')
  from jsonb_array_elements(coalesce(q->'options','[]'::jsonb)) with ordinality o(v, ord)
  where coalesce((o.v->>'correct')::boolean, false) $$;

-- Vai pareizās atbildes drīkst rādīt dalībniekiem šajā brīdī
create or replace function public._may_reveal(g public.games) returns boolean
language sql stable as $$
  select g.kind = 'quiz' and (
    g.phase = 'end' or
    (g.phase in ('results','leaderboard') and coalesce(g.snapshot->'settings'->>'reveal','each') = 'each'))
$$;

-- Ja laiks beidzies, bet vadītājs vēl nav nospiedis pogu, uzskatām jautājumu par slēgtu
create or replace function public._phase(g public.games) returns text
language sql stable as $$
  select case when g.phase = 'question' and g.q_deadline is not null
                   and now() > g.q_deadline + interval '1.5 seconds' then 'results'
              else g.phase end $$;

create or replace function public._leaderboard(p_game uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with g as (select * from games where id = p_game),
  s as (
    select p.id, p.nickname, coalesce(sum(a.points),0)::int as score,
           coalesce(max(a.points) filter (where a.q_index = (select q_index from g)),0)::int as last
    from players p
    join g on g.room = p.room
    left join answers a on a.player = p.id and a.game = p_game
    where not p.kicked
    group by p.id, p.nickname)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'nick',nickname,'score',score,'last',last,'rank',rk)
                  order by rk, nickname), '[]'::jsonb)
  from (select *, rank() over (order by score desc) rk from s) x $$;

create or replace function public._room_owned(p_room uuid) returns public.rooms
language plpgsql stable security definer set search_path = public as $$
declare r rooms;
begin
  select * into r from rooms where id = p_room;
  if r.id is null or r.owner is distinct from auth.uid() then raise exception 'not_owner'; end if;
  return r;
end $$;

create or replace function public._game_owned(p_game uuid) returns public.games
language plpgsql stable security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game;
  if g.id is null or g.owner is distinct from auth.uid() then raise exception 'not_owner'; end if;
  return g;
end $$;

-- ---------- Vadītāja funkcijas ----------

create or replace function public.h_create_room() returns public.rooms
language plpgsql security definer set search_path = public as $$
declare r rooms; v_pin text; n int := 0;
begin
  if auth.uid() is null then raise exception 'not_logged_in'; end if;
  loop
    v_pin := lpad((floor(random()*1000000))::int::text, 6, '0');
    exit when not exists (select 1 from rooms where pin = v_pin and not closed);
    n := n + 1; if n > 50 then raise exception 'no_pin'; end if;
  end loop;
  insert into rooms(owner, pin) values (auth.uid(), v_pin) returning * into r;
  return r;
end $$;

create or replace function public.h_close_room(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _room_owned(p_room);
  update games set phase = 'end', ended_at = coalesce(ended_at, now())
   where room = p_room and phase <> 'end';
  update rooms set closed = true, current_game = null where id = p_room;
end $$;

create or replace function public.h_lock(p_room uuid, p_locked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _room_owned(p_room);
  update rooms set locked = p_locked where id = p_room;
end $$;

create or replace function public.h_kick(p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_room uuid;
begin
  select room into v_room from players where id = p_player;
  perform _room_owned(v_room);
  update players set kicked = true where id = p_player;
end $$;

create or replace function public.h_unkick(p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_room uuid;
begin
  select room into v_room from players where id = p_player;
  perform _room_owned(v_room);
  update players set kicked = false where id = p_player;
end $$;

create or replace function public.h_start_game(p_room uuid, p_set uuid) returns public.games
language plpgsql security definer set search_path = public as $$
declare r rooms; s quiz_sets; g games; q jsonb; t int;
begin
  r := _room_owned(p_room);
  if r.closed then raise exception 'room_closed'; end if;
  select * into s from quiz_sets where id = p_set and owner = auth.uid();
  if s.id is null then raise exception 'set_not_found'; end if;
  if jsonb_array_length(s.questions) = 0 then raise exception 'set_empty'; end if;
  if not exists (select 1 from players where room = p_room and not kicked) then raise exception 'no_players'; end if;
  -- pabeidz iepriekšējo spēli, ja tā vēl nav beigusies
  update games set phase = 'end', ended_at = coalesce(ended_at, now())
   where room = p_room and phase <> 'end';
  q := s.questions->0;
  t := _qtime(q);
  insert into games(room, owner, set_id, title, kind, snapshot, phase, q_index, q_started, q_deadline, player_count)
  values (p_room, auth.uid(), s.id, s.title, s.kind,
          jsonb_build_object('questions', s.questions, 'settings', s.settings),
          'question', 0, now(), case when t is null then null else now() + make_interval(secs => t) end,
          (select count(*) from players where room = p_room and not kicked))
  returning * into g;
  update rooms set current_game = g.id where id = p_room;
  return g;
end $$;

create or replace function public.h_close_question(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  g := _game_owned(p_game);
  if g.phase = 'question' then
    update games set phase = 'results', q_deadline = least(coalesce(q_deadline, now()), now())
     where id = p_game;
  end if;
end $$;

create or replace function public.h_leaderboard(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  g := _game_owned(p_game);
  if g.phase = 'question' then perform h_close_question(p_game); end if;
  update games set phase = 'leaderboard' where id = p_game and phase <> 'end';
end $$;

create or replace function public.h_next(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; q jsonb; t int;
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
    update games set phase = 'question', q_index = g.q_index + 1, q_started = now(),
      q_deadline = case when t is null then null else now() + make_interval(secs => t) end
      where id = p_game;
  end if;
end $$;

create or replace function public.h_end_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _game_owned(p_game);
  update games set phase = 'end', ended_at = coalesce(ended_at, now()),
    player_count = greatest(player_count, (select count(distinct player) from answers where game = p_game))
   where id = p_game;
end $$;

-- Atgriež istabu uzgaidāmajā stāvoklī (dalībnieki paliek istabā)
create or replace function public.h_to_lobby(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _room_owned(p_room);
  update games set phase = 'end', ended_at = coalesce(ended_at, now()) where room = p_room and phase <> 'end';
  update rooms set current_game = null where id = p_room;
end $$;

-- Viss, kas vajadzīgs vadītāja un projektora skatam
create or replace function public.h_state(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r rooms; g games; res jsonb; q jsonb; v_phase text; cnt jsonb; answered int; active int;
begin
  r := _room_owned(p_room);
  select count(*) into active from players where room = r.id and not kicked;
  res := jsonb_build_object(
    'now', now(),
    'room', jsonb_build_object('id', r.id, 'pin', r.pin, 'locked', r.locked, 'closed', r.closed),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'nick',nickname,'kicked',kicked,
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
      'question', (q - 'image') || jsonb_build_object('has_image', coalesce(q->>'image','') <> ''),
      'remaining_ms', case when g.q_deadline is null then null
                      else greatest(0, (extract(epoch from (g.q_deadline - now()))*1000)::int) end,
      'time', _qtime(q),
      'answered', answered,
      'counts', cnt,
      'texts', case when q->>'type' = 'open' and v_phase <> 'question' then
                 (select coalesce(jsonb_agg(text_answer order by submitted_at), '[]'::jsonb)
                    from answers where game = g.id and q_index = g.q_index and text_answer is not null)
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

create or replace function public.h_image(p_game uuid, p_q int) returns text
language plpgsql stable security definer set search_path = public as $$
declare g games;
begin
  g := _game_owned(p_game);
  return g.snapshot->'questions'->p_q->>'image';
end $$;

-- ---------- Dalībnieku funkcijas (bez reģistrācijas) ----------

create or replace function public.p_join(p_pin text, p_nick text) returns jsonb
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
  insert into players(room, nickname) values (r.id, v_nick) returning * into pl;
  return jsonb_build_object('token', pl.token, 'nick', pl.nickname);
exception when unique_violation then
  return jsonb_build_object('error','nick_taken','suggest', left(v_nick,21) || ' ' || (floor(random()*90)+10)::int);
end $$;

create or replace function public.p_state(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl players; r rooms; g games; q jsonb; v_phase text; res jsonb; a answers;
        lb jsonb; me jsonb; opts jsonb; reveal boolean;
begin
  update players set last_seen = now() where token = p_token returning * into pl;
  if pl.id is null then return jsonb_build_object('error','no_player'); end if;
  select * into r from rooms where id = pl.room;
  res := jsonb_build_object('nick', pl.nickname, 'kicked', pl.kicked, 'pin', r.pin, 'closed', r.closed);
  if pl.kicked or r.closed or r.current_game is null then return res; end if;

  select * into g from games where id = r.current_game;
  v_phase := _phase(g);
  q := _q(g, g.q_index);
  reveal := _may_reveal(g) and v_phase <> 'question';
  select * into a from answers where game = g.id and q_index = g.q_index and player = pl.id;

  -- varianti bez pareizības atzīmes
  select coalesce(jsonb_agg(o->>'text' order by ord), '[]'::jsonb) into opts
    from jsonb_array_elements(coalesce(q->'options','[]'::jsonb)) with ordinality x(o, ord);

  res := res || jsonb_build_object('game', jsonb_build_object(
    'id', g.id, 'title', g.title, 'kind', g.kind, 'phase', v_phase,
    'q_index', g.q_index, 'q_count', _qcount(g),
    'question', jsonb_build_object('text', q->>'text', 'type', coalesce(q->>'type','choice'),
                 'multi', coalesce((q->>'multi')::boolean,false), 'options', opts,
                 'has_image', coalesce(q->>'image','') <> ''),
    'remaining_ms', case when g.q_deadline is null then null
                    else greatest(0, (extract(epoch from (g.q_deadline - now()))*1000)::int) end,
    'time', _qtime(q),
    'answer', case when a.id is null then null else jsonb_build_object(
       'choices', to_jsonb(a.choices), 'text', a.text_answer,
       'correct', case when reveal then a.correct end,
       'points', case when reveal then a.points end) end,
    'correct', case when reveal then to_jsonb(_correct(q)) end));

  if g.kind = 'quiz' and v_phase in ('leaderboard','end') then
    lb := _leaderboard(g.id);
    select x into me from jsonb_array_elements(lb) x where x->>'id' = pl.id::text;
    res := jsonb_set(res, '{game,me}', coalesce(me, 'null'::jsonb));
    res := jsonb_set(res, '{game,top}', coalesce((select jsonb_agg(x) from (select x from jsonb_array_elements(lb) x limit 5) z), '[]'::jsonb));
    res := jsonb_set(res, '{game,total}', to_jsonb(jsonb_array_length(lb)));
  end if;

  -- spēles beigās: dalībnieka paša atbildes (un pareizie varianti viktorīnā)
  if v_phase = 'end' then
    res := jsonb_set(res, '{game,summary}', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'text', qq->>'text',
        'type', coalesce(qq->>'type','choice'),
        'options', (select jsonb_agg(o->>'text' order by ord) from jsonb_array_elements(coalesce(qq->'options','[]'::jsonb)) with ordinality x(o,ord)),
        'correct', case when g.kind = 'quiz' then to_jsonb(_correct(qq)) end,
        'mine', (select jsonb_build_object('choices', to_jsonb(aa.choices), 'text', aa.text_answer,
                   'correct', aa.correct, 'points', aa.points)
                 from answers aa where aa.game = g.id and aa.q_index = (n - 1) and aa.player = pl.id)
      ) order by n), '[]'::jsonb)
      from jsonb_array_elements(g.snapshot->'questions') with ordinality y(qq, n)));
  end if;
  return res;
end $$;

-- Attēls tiek ielādēts atsevišķi, lai biežie stāvokļa pieprasījumi paliktu mazi
create or replace function public.p_image(p_token uuid, p_game uuid, p_q int) returns text
language sql stable security definer set search_path = public as $$
  select g.snapshot->'questions'->p_q->>'image'
  from players p join rooms r on r.id = p.room join games g on g.id = p_game and g.room = r.id
  where p.token = p_token and not p.kicked and p_q <= g.q_index $$;

create or replace function public.p_answer(p_token uuid, p_q int, p_choices int[], p_text text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl players; r rooms; g games; q jsonb; t int; v_ms int; v_ok boolean; v_pts int := 0;
        v_cor int[]; nopt int; v_ch int[]; a answers;
begin
  select * into pl from players where token = p_token;
  if pl.id is null then return jsonb_build_object('error','no_player'); end if;
  if pl.kicked then return jsonb_build_object('error','kicked'); end if;
  select * into r from rooms where id = pl.room;
  select * into g from games where id = r.current_game for update;
  if g.id is null or g.phase <> 'question' or g.q_index <> p_q then
    return jsonb_build_object('error','closed');
  end if;
  if g.q_deadline is not null and now() > g.q_deadline + interval '1.5 seconds' then
    return jsonb_build_object('error','too_late');
  end if;
  -- atkārtots pieprasījums: atgriežam jau saglabāto, otru reizi neieskaitām
  select * into a from answers where game = g.id and q_index = p_q and player = pl.id;
  if a.id is not null then return jsonb_build_object('ok', true, 'duplicate', true); end if;

  q := _q(g, p_q);
  t := _qtime(q);
  v_ms := greatest(0, (extract(epoch from (now() - g.q_started))*1000)::int);
  if t is not null then v_ms := least(v_ms, t*1000); end if;

  if coalesce(q->>'type','choice') = 'open' then
    if g.kind <> 'survey' then return jsonb_build_object('error','bad_answer'); end if;
    if length(btrim(coalesce(p_text,''))) = 0 then return jsonb_build_object('error','empty'); end if;
    insert into answers(game, q_index, player, choices, text_answer, ms, correct, points)
    values (g.id, p_q, pl.id, '{}', left(btrim(p_text), 500), v_ms, null, 0)
    on conflict (game, q_index, player) do nothing;
    return jsonb_build_object('ok', true);
  end if;

  nopt := jsonb_array_length(coalesce(q->'options','[]'::jsonb));
  select coalesce(array_agg(distinct c order by c), '{}') into v_ch from unnest(p_choices) c where c >= 0 and c < nopt;
  if cardinality(v_ch) = 0 or cardinality(v_ch) <> cardinality(array(select distinct unnest(p_choices))) then
    return jsonb_build_object('error','bad_answer');
  end if;
  if not coalesce((q->>'multi')::boolean, false) and cardinality(v_ch) <> 1 then
    return jsonb_build_object('error','bad_answer');
  end if;

  if g.kind = 'quiz' then
    v_cor := _correct(q);
    v_ok := (v_ch = v_cor);
    if v_ok then
      if t is not null and coalesce((q->>'speed')::boolean, true) then
        -- 1000 punktu uzreiz, lineāri mazāk līdz 0 laika beigās
        v_pts := greatest(0, round(1000.0 * (1 - v_ms::numeric / (t*1000))))::int;
      else
        v_pts := 1000;
      end if;
    end if;
  end if;

  insert into answers(game, q_index, player, choices, ms, correct, points)
  values (g.id, p_q, pl.id, v_ch, v_ms, v_ok, v_pts)
  on conflict (game, q_index, player) do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Tiesības ----------

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.p_join(text, text) to anon, authenticated;
grant execute on function public.p_state(uuid) to anon, authenticated;
grant execute on function public.p_answer(uuid, int, int[], text) to anon, authenticated;
grant execute on function public.p_image(uuid, uuid, int) to anon, authenticated;
grant execute on function public.h_create_room() to authenticated;
grant execute on function public.h_close_room(uuid) to authenticated;
grant execute on function public.h_lock(uuid, boolean) to authenticated;
grant execute on function public.h_kick(uuid) to authenticated;
grant execute on function public.h_unkick(uuid) to authenticated;
grant execute on function public.h_start_game(uuid, uuid) to authenticated;
grant execute on function public.h_close_question(uuid) to authenticated;
grant execute on function public.h_leaderboard(uuid) to authenticated;
grant execute on function public.h_next(uuid) to authenticated;
grant execute on function public.h_end_game(uuid) to authenticated;
grant execute on function public.h_to_lobby(uuid) to authenticated;
grant execute on function public.h_state(uuid) to authenticated;
grant execute on function public.h_image(uuid, int) to authenticated;
