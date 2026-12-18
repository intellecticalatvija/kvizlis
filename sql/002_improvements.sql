-- ============================================================
--  Kvizlis 002: uzlabojumi (līderi uzreiz pēc jautājuma, krievu tulkojumi,
--  attēli/GIF ar saiti). Palaid PĒC 001_schema.sql. Drīkst palaist atkārtoti.
-- ============================================================

create or replace function public._phase(g public.games) returns text
language sql stable as $$
  select case when g.phase = 'question' and g.q_deadline is not null
                   and now() > g.q_deadline + interval '1.5 seconds'
              then case when g.kind = 'quiz' then 'leaderboard' else 'results' end
              else g.phase end $$;

create or replace function public._leaderboard(p_game uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with g as (select * from games where id = p_game),
  s as (
    select p.id, p.nickname, coalesce(sum(a.points),0)::int as score,
           coalesce(max(a.points) filter (where a.q_index = (select q_index from g)),0)::int as last,
           max(a.ms) filter (where a.q_index = (select q_index from g)) as ms,
           bool_or(a.correct) filter (where a.q_index = (select q_index from g)) as ok
    from players p
    join g on g.room = p.room
    left join answers a on a.player = p.id and a.game = p_game
    where not p.kicked
    group by p.id, p.nickname)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'nick',nickname,'score',score,'last',last,'ms',ms,'ok',ok,'rank',rk)
                  order by rk, nickname), '[]'::jsonb)
  from (select *, rank() over (order by score desc) rk from s) x $$;

create or replace function public.h_close_question(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  g := _game_owned(p_game);
  if g.phase = 'question' then
    update games set phase = case when g.kind = 'quiz' then 'leaderboard' else 'results' end, q_deadline = least(coalesce(q_deadline, now()), now())
     where id = p_game;
  end if;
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
    'question', jsonb_build_object('text', q->>'text', 'text_ru', q->>'text_ru', 'type', coalesce(q->>'type','choice'),
                 'options_ru', (select coalesce(jsonb_agg(o->>'text_ru' order by ord), '[]'::jsonb)
                                from jsonb_array_elements(coalesce(q->'options','[]'::jsonb)) with ordinality x(o, ord)),
                 'image_url', case when q->>'image' like 'https://%' then q->>'image' end,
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
        'text', qq->>'text', 'text_ru', qq->>'text_ru',
        'type', coalesce(qq->>'type','choice'),
        'options', (select jsonb_agg(o->>'text' order by ord) from jsonb_array_elements(coalesce(qq->'options','[]'::jsonb)) with ordinality x(o,ord)),
        'options_ru', (select jsonb_agg(o->>'text_ru' order by ord) from jsonb_array_elements(coalesce(qq->'options','[]'::jsonb)) with ordinality x(o,ord)),
        'correct', case when g.kind = 'quiz' then to_jsonb(_correct(qq)) end,
        'mine', (select jsonb_build_object('choices', to_jsonb(aa.choices), 'text', aa.text_answer,
                   'correct', aa.correct, 'points', aa.points)
                 from answers aa where aa.game = g.id and aa.q_index = (n - 1) and aa.player = pl.id)
      ) order by n), '[]'::jsonb)
      from jsonb_array_elements(g.snapshot->'questions') with ordinality y(qq, n)));
  end if;
  return res;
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
      'question', (q - 'image') || jsonb_build_object('has_image', coalesce(q->>'image','') <> '',
                    'image_url', case when q->>'image' like 'https://%' then q->>'image' end),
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

revoke execute on function public._phase(public.games) from public, anon, authenticated;
revoke execute on function public._leaderboard(uuid) from public, anon, authenticated;
