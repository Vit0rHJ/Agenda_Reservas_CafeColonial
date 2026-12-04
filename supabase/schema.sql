-- =====================================================================
-- Juliatto Café Colonial · Sistema de reservas
-- Rode este arquivo inteiro no Supabase: SQL Editor > New query > Run.
-- Pode rodar de novo sem perder reservas (só recria funções e regras).
-- =====================================================================

-- ---------- Configuração (uma linha só) ------------------------------
create table if not exists public.configuracao (
  id                 int primary key default 1 check (id = 1),
  horarios           text[]       not null default array['12:00','13:00','14:00','15:00','16:00','17:00'],
  sinal_pct          numeric(5,2) not null default 20 check (sinal_pct > 0 and sinal_pct <= 100),
  preco_adulto       numeric(10,2) not null default 75,
  preco_meia         numeric(10,2) not null default 37.50,
  preco_crianca      numeric(10,2) not null default 0,
  chave_pix          text         not null default 'chave Pix da Juliatto (a definir)',
  nome_recebedor_pix text         not null default '',  -- nome que aparece no Pix (sem acento, até 25 letras)
  cidade_pix         text         not null default '',  -- cidade de quem recebe (até 15 letras)
  whatsapp           text         not null default '',  -- só números, com 55 e DDD. Ex.: 5554999999999
  meses_antecedencia int          not null default 3 check (meses_antecedencia between 0 and 12),
  max_pessoas_reserva int         not null default 40 check (max_pessoas_reserva > 0)
);
alter table public.configuracao add column if not exists cidade_pix text not null default '';
insert into public.configuracao (id) values (1) on conflict (id) do nothing;

-- ---------- Áreas ----------------------------------------------------
create table if not exists public.areas (
  id         text primary key,
  nome       text not null,
  descricao  text not null default '',
  capacidade int  not null check (capacidade >= 0),  -- lugares por sábado inteiro
  ordem      int  not null default 0,
  ativa      boolean not null default true
);
insert into public.areas (id, nome, descricao, capacidade, ordem) values
  ('salao', 'Salão', 'Ambiente interno', 80, 1),
  ('deck',  'Deck',  'Área externa',     90, 2)
on conflict (id) do nothing;

-- ---------- Sábados fechados (feriado, evento fechado, férias) --------
create table if not exists public.sabados_fechados (
  data   date primary key,
  motivo text not null default ''
);

-- ---------- Reservas -------------------------------------------------
create table if not exists public.reservas (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique,
  data          date not null,
  horario       text not null,
  area          text not null references public.areas(id),
  preferencia   text not null,              -- área escolhida pelo cliente ou 'any' (sem preferência)
  adultos       int  not null check (adultos >= 1),
  meia          int  not null default 0 check (meia >= 0),
  criancas      int  not null default 0 check (criancas >= 0),
  pessoas       int  generated always as (adultos + meia + criancas) stored,
  total         numeric(10,2) not null,
  sinal         numeric(10,2) not null,
  nome          text not null check (char_length(nome) between 3 and 120),
  telefone      text not null check (telefone ~ '^[0-9]{10,11}$'),
  observacoes   text not null default '' check (char_length(observacoes) <= 500),
  pago          boolean not null default false,
  pago_em       timestamptz,
  cancelada     boolean not null default false,
  cancelada_em  timestamptz,
  criado_em     timestamptz not null default now()
);
create index if not exists reservas_data_idx on public.reservas (data) where not cancelada;

-- ---------- Quem pode ver o painel -----------------------------------
-- Só usuários listados aqui entram no relatório. Veja o LEIAME/SETUP.
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);

create or replace function public.eh_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------- Regras de acesso (RLS) -----------------------------------
alter table public.configuracao     enable row level security;
alter table public.areas            enable row level security;
alter table public.sabados_fechados enable row level security;
alter table public.reservas         enable row level security;
alter table public.admins           enable row level security;

drop policy if exists "config publica" on public.configuracao;
create policy "config publica" on public.configuracao for select using (true);
drop policy if exists "admin altera config" on public.configuracao;
create policy "admin altera config" on public.configuracao for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "areas publicas" on public.areas;
create policy "areas publicas" on public.areas for select using (true);

drop policy if exists "fechados publicos" on public.sabados_fechados;
create policy "fechados publicos" on public.sabados_fechados for select using (true);
drop policy if exists "admin gerencia fechados" on public.sabados_fechados;
create policy "admin gerencia fechados" on public.sabados_fechados for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Clientes NÃO leem nem gravam a tabela direto: usam as funções abaixo.
drop policy if exists "admin le reservas" on public.reservas;
create policy "admin le reservas" on public.reservas for select to authenticated using (public.eh_admin());
drop policy if exists "admin atualiza reservas" on public.reservas;
create policy "admin atualiza reservas" on public.reservas for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "admin ve a si mesmo" on public.admins;
create policy "admin ve a si mesmo" on public.admins for select to authenticated using (user_id = auth.uid());

-- Painel só pode mudar situação (pago / cancelada), não valores nem dados do cliente.
revoke update on public.reservas from authenticated, anon;
grant  update (pago, pago_em, cancelada, cancelada_em) on public.reservas to authenticated;
revoke insert, delete on public.reservas from authenticated, anon;

-- ---------- Ocupação pública (sem dados pessoais) --------------------
create or replace function public.ocupacao(p_inicio date, p_fim date)
returns table (data date, area text, ocupados int)
language sql stable security definer set search_path = public as $$
  select r.data, r.area, sum(r.pessoas)::int
  from public.reservas r
  where not r.cancelada and r.data between p_inicio and least(p_fim, p_inicio + 120)
  group by r.data, r.area;
$$;

-- ---------- Criar reserva (valida tudo no servidor) ------------------
create or replace function public.criar_reserva(
  p_data date, p_area text, p_horario text,
  p_adultos int, p_meia int, p_criancas int,
  p_nome text, p_telefone text, p_observacoes text default ''
) returns table (codigo text, area text, total numeric, sinal numeric)
language plpgsql volatile security definer set search_path = public as $$
declare
  cfg      public.configuracao;
  hoje     date := (now() at time zone 'America/Sao_Paulo')::date;
  n        int;
  tel      text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  nm       text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
  obs      text := btrim(coalesce(p_observacoes, ''));
  escolhida text;
  livre    int;
  v_total  numeric(10,2);
  v_sinal  numeric(10,2);
  v_codigo text;
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select * into cfg from public.configuracao where id = 1;

  if p_data is null or extract(isodow from p_data) <> 6 then
    raise exception 'Reservas só aos sábados.' using errcode = 'P0001';
  end if;
  if p_data < hoje or p_data > (date_trunc('month', hoje) + make_interval(months => cfg.meses_antecedencia + 1) - interval '1 day')::date then
    raise exception 'Data fora do período de reservas.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sabados_fechados f where f.data = p_data) then
    raise exception 'Este sábado está fechado para reservas.' using errcode = 'P0001';
  end if;
  if not (p_horario = any (cfg.horarios)) then
    raise exception 'Horário inválido.' using errcode = 'P0001';
  end if;
  if coalesce(p_adultos, 0) < 1 or coalesce(p_meia, 0) < 0 or coalesce(p_criancas, 0) < 0 then
    raise exception 'A reserva precisa de pelo menos 1 adulto.' using errcode = 'P0001';
  end if;
  n := p_adultos + p_meia + p_criancas;
  if n > cfg.max_pessoas_reserva then
    raise exception 'Para grupos com mais de % pessoas, fale com a gente pelo WhatsApp.', cfg.max_pessoas_reserva using errcode = 'P0001';
  end if;
  if char_length(nm) < 3 then
    raise exception 'Informe seu nome completo.' using errcode = 'P0001';
  end if;
  if tel !~ '^[0-9]{10,11}$' then
    raise exception 'Informe um telefone com DDD.' using errcode = 'P0001';
  end if;
  if char_length(obs) > 500 then obs := left(obs, 500); end if;

  -- Uma reserva por vez para o mesmo sábado, para não vender lugar duas vezes.
  perform pg_advisory_xact_lock(hashtext('juliatto-reserva-' || p_data::text));

  if p_area = 'any' then
    select a.id, a.capacidade - coalesce(sum(r.pessoas), 0)
      into escolhida, livre
    from public.areas a
    left join public.reservas r on r.area = a.id and r.data = p_data and not r.cancelada
    where a.ativa
    group by a.id, a.capacidade, a.ordem
    order by a.capacidade - coalesce(sum(r.pessoas), 0) desc, a.ordem
    limit 1;
  else
    select a.id, a.capacidade - coalesce((select sum(r.pessoas) from public.reservas r
                                          where r.area = a.id and r.data = p_data and not r.cancelada), 0)
      into escolhida, livre
    from public.areas a where a.id = p_area and a.ativa;
  end if;

  if escolhida is null then
    raise exception 'Área inválida.' using errcode = 'P0001';
  end if;
  if livre < n then
    raise exception 'Só restam % lugares livres nesta área. Escolha outra área ou outro sábado.', greatest(livre, 0) using errcode = 'P0001';
  end if;

  v_total := p_adultos * cfg.preco_adulto + p_meia * cfg.preco_meia + p_criancas * cfg.preco_crianca;
  v_sinal := round(v_total * cfg.sinal_pct / 100, 2);

  loop
    v_codigo := 'JU' || (select string_agg(substr(alfabeto, 1 + floor(random() * length(alfabeto))::int, 1), '')
                         from generate_series(1, 5));
    exit when not exists (select 1 from public.reservas x where x.codigo = v_codigo);
  end loop;

  insert into public.reservas (codigo, data, horario, area, preferencia, adultos, meia, criancas,
                               total, sinal, nome, telefone, observacoes)
  values (v_codigo, p_data, p_horario, escolhida, p_area, p_adultos, p_meia, p_criancas,
          v_total, v_sinal, nm, tel, obs);

  return query select v_codigo, escolhida, v_total, v_sinal;
end;
$$;

revoke all on function public.criar_reserva(date, text, text, int, int, int, text, text, text) from public;
revoke all on function public.ocupacao(date, date) from public;
grant execute on function public.criar_reserva(date, text, text, int, int, int, text, text, text) to anon, authenticated;
grant execute on function public.ocupacao(date, date) to anon, authenticated;
grant execute on function public.eh_admin() to authenticated;
