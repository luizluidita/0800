-- 0800: cria todo o banco de uma vez (cole no SQL Editor do Supabase e clique em Run).
-- Gerado a partir de supabase/migrations e supabase/seed.sql. Rode só uma vez num projeto novo.

-- ===== supabase/migrations/20261204120000_mvp.sql =====
-- APPVENDAS: banco do MVP (perfis, categorias, anúncios, favoritos, chat, denúncias, fotos)

-- ========== PERFIS ==========
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  phone text,
  city text,
  avatar_path text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
create policy "perfis são públicos" on public.profiles for select using (true);
create policy "usuário edita o próprio perfil" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

-- Cria o perfil automaticamente quando alguém se cadastra
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, city)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'name', ''),
          new.raw_user_meta_data ->> 'city');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ========== CATEGORIAS ==========
create table public.categories (
  id serial primary key,
  name text not null,
  slug text not null unique,
  icon text not null default '📦',
  sort int not null default 0
);

alter table public.categories enable row level security;
create policy "categorias são públicas" on public.categories for select using (true);

-- ========== ANÚNCIOS ==========
create type public.listing_status as enum ('active', 'paused', 'sold');
create type public.item_condition as enum ('new', 'used');

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  category_id int not null references public.categories (id),
  title text not null check (char_length(title) between 3 and 90),
  description text not null default '' check (char_length(description) <= 4000),
  price numeric(12, 2) not null check (price >= 0),
  condition public.item_condition not null default 'used',
  city text not null,
  neighborhood text,
  photos text[] not null default '{}',  -- caminhos no bucket listing-photos
  status public.listing_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    to_tsvector('portuguese', coalesce(title, '') || ' ' || coalesce(description, ''))
  ) stored
);

create index listings_search_idx on public.listings using gin (search);
create index listings_feed_idx on public.listings (status, created_at desc);
create index listings_category_idx on public.listings (category_id);
create index listings_user_idx on public.listings (user_id);

alter table public.listings enable row level security;
create policy "anúncios ativos são públicos; dono vê os seus" on public.listings for select
  using (status = 'active' or auth.uid() = user_id);
create policy "usuário logado cria anúncio" on public.listings for insert to authenticated
  with check (auth.uid() = user_id);
create policy "dono edita anúncio" on public.listings for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "dono apaga anúncio" on public.listings for delete to authenticated
  using (auth.uid() = user_id);

create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger listings_touch before update on public.listings
  for each row execute function public.touch_updated_at();

-- ========== FAVORITOS ==========
create table public.favorites (
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

alter table public.favorites enable row level security;
create policy "favoritos são privados" on public.favorites for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ========== CHAT ==========
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (listing_id, buyer_id),
  check (buyer_id <> seller_id)
);

create index conversations_buyer_idx on public.conversations (buyer_id, last_message_at desc);
create index conversations_seller_idx on public.conversations (seller_id, last_message_at desc);

alter table public.conversations enable row level security;
create policy "participantes veem a conversa" on public.conversations for select to authenticated
  using (auth.uid() in (buyer_id, seller_id));

-- Abre (ou reaproveita) a conversa do comprador com o vendedor de um anúncio
create function public.start_conversation(p_listing_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_seller uuid;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar na conta';
  end if;

  select user_id into v_seller from public.listings
  where id = p_listing_id and status = 'active';
  if v_seller is null then
    raise exception 'Anúncio não encontrado';
  end if;
  if v_seller = auth.uid() then
    raise exception 'Você não pode conversar com você mesmo';
  end if;

  insert into public.conversations (listing_id, buyer_id, seller_id)
  values (p_listing_id, auth.uid(), v_seller)
  on conflict (listing_id, buyer_id) do update set listing_id = excluded.listing_id
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.start_conversation(uuid) to authenticated;

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);

alter table public.messages enable row level security;
create policy "participantes leem mensagens" on public.messages for select to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and auth.uid() in (c.buyer_id, c.seller_id)
  ));
create policy "participantes enviam mensagens" on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid() and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and auth.uid() in (c.buyer_id, c.seller_id)
    )
  );

create function public.bump_conversation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_bump after insert on public.messages
  for each row execute function public.bump_conversation();

-- Mensagens chegam na hora (Realtime)
alter publication supabase_realtime add table public.messages;

-- ========== DENÚNCIAS ==========
create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
);

alter table public.reports enable row level security;
create policy "usuário denuncia" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());
create policy "usuário vê as próprias denúncias" on public.reports for select to authenticated
  using (reporter_id = auth.uid());

-- ========== FOTOS (Storage) ==========
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Cada usuário só grava na própria pasta: listing-photos/<id do usuário>/arquivo.jpg
create policy "fotos: envia na própria pasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos: apaga da própria pasta" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== supabase/migrations/20261205140000_login_google.sql =====
-- Login com Google: o Google manda o nome em "full_name" (ou "name").
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, city)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data ->> 'name', ''),
                   new.raw_user_meta_data ->> 'full_name', ''),
          new.raw_user_meta_data ->> 'city');
  return new;
end;
$$;

-- ===== supabase/migrations/20261206004500_perfis_faltantes.sql =====
-- Cria perfil para quem entrou antes do banco existir (ex.: login Google feito antes do SQL)
insert into public.profiles (id, name)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- Deixa o próprio usuário criar o perfil dele, se faltar (o app faz isso sozinho ao entrar)
create policy "usuário cria o próprio perfil" on public.profiles for insert
  with check ((select auth.uid()) = id);

-- ===== supabase/migrations/20261206080000_conta_completa.sql =====
-- 0800: tela Conta completa
-- Expiração em 30 dias, visitas, destaque, avaliações, buscas salvas, preferências e excluir conta.
-- Pode rodar mais de uma vez sem estragar nada.

-- ========== PERFIS ==========
-- Cria perfil para quem entrou antes do banco existir e deixa o usuário criar o próprio perfil
insert into public.profiles (id, name)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

drop policy if exists "usuário cria o próprio perfil" on public.profiles;
drop policy if exists "usuario cria o proprio perfil" on public.profiles;
create policy "usuário cria o próprio perfil" on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);

-- ========== ANÚNCIOS: expiração, subida, visitas, destaque ==========
alter table public.listings add column if not exists expires_at timestamptz;
alter table public.listings add column if not exists bumped_at timestamptz;
alter table public.listings add column if not exists views int not null default 0;
alter table public.listings add column if not exists featured_until timestamptz;

update public.listings set expires_at = greatest(created_at + interval '30 days', now() + interval '7 days')
  where expires_at is null;
update public.listings set bumped_at = created_at where bumped_at is null;

alter table public.listings alter column expires_at set default now() + interval '30 days';
alter table public.listings alter column expires_at set not null;
alter table public.listings alter column bumped_at set default now();
alter table public.listings alter column bumped_at set not null;

create index if not exists listings_expires_idx on public.listings (expires_at);
create index if not exists listings_bumped_idx on public.listings (status, bumped_at desc);

-- Público vê só anúncio ativo e dentro do prazo; o dono vê todos os seus
drop policy if exists "anúncios ativos são públicos; dono vê os seus" on public.listings;
drop policy if exists "anúncios ativos e no prazo são públicos; dono vê os seus" on public.listings;
create policy "anúncios ativos e no prazo são públicos; dono vê os seus" on public.listings for select
  using ((status = 'active' and expires_at > now()) or (select auth.uid()) = user_id);

-- O dono não mexe em visitas nem em destaque (destaque é pago), e o prazo vai no máximo a 30 dias
create or replace function public.guard_listing_fields() returns trigger
language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.views := 0;
      new.featured_until := null;
      new.expires_at := now() + interval '30 days';
      new.bumped_at := now();
    else
      new.views := old.views;
      new.featured_until := old.featured_until;
      new.bumped_at := old.bumped_at;
      new.created_at := old.created_at;
      if new.expires_at is distinct from old.expires_at then
        new.expires_at := least(new.expires_at, now() + interval '30 days');
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists listings_guard on public.listings;
create trigger listings_guard before insert or update on public.listings
  for each row execute function public.guard_listing_fields();

-- "Anunciar de novo": volta a valer 30 dias e sobe para o topo
create or replace function public.relist_listing(p_listing_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.listings
  set status = 'active', expires_at = now() + interval '30 days', bumped_at = now()
  where id = p_listing_id and user_id = auth.uid();
  if not found then raise exception 'Anúncio não encontrado'; end if;
end;
$$;
grant execute on function public.relist_listing(uuid) to authenticated;

-- Conta uma visita (não conta o próprio dono)
create or replace function public.count_view(p_listing_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.listings set views = views + 1
  where id = p_listing_id and status = 'active' and user_id is distinct from auth.uid();
$$;
grant execute on function public.count_view(uuid) to anon, authenticated;

-- Números dos meus anúncios: visitas, favoritos e contatos (conversas)
create or replace function public.my_listing_stats()
returns table (listing_id uuid, views int, favorites bigint, contacts bigint)
language sql stable security definer set search_path = '' as $$
  select l.id, l.views,
         (select count(*) from public.favorites f where f.listing_id = l.id),
         (select count(*) from public.conversations c where c.listing_id = l.id)
  from public.listings l
  where l.user_id = auth.uid();
$$;
grant execute on function public.my_listing_stats() to authenticated;

-- ========== AVALIAÇÕES ==========
create table if not exists public.reviews (
  id bigint generated always as identity primary key,
  listing_id uuid references public.listings (id) on delete set null,
  reviewer_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  reviewed_id uuid not null references public.profiles (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (listing_id, reviewer_id),
  check (reviewer_id <> reviewed_id)
);
create index if not exists reviews_reviewed_idx on public.reviews (reviewed_id, created_at desc);

alter table public.reviews enable row level security;
drop policy if exists "avaliações são públicas" on public.reviews;
create policy "avaliações são públicas" on public.reviews for select using (true);
-- Quem avalia são os participantes de uma conversa do anúncio, depois de marcado como vendido
drop policy if exists "participante do negócio avalia" on public.reviews;
create policy "participante do negócio avalia" on public.reviews for insert to authenticated
  with check (
    reviewer_id = (select auth.uid()) and exists (
      select 1 from public.conversations c
      join public.listings l on l.id = c.listing_id
      where c.listing_id = reviews.listing_id and l.status = 'sold'
        and (
          (c.buyer_id = (select auth.uid()) and c.seller_id = reviews.reviewed_id) or
          (c.seller_id = (select auth.uid()) and c.buyer_id = reviews.reviewed_id)
        )
    )
  );

-- Resumo público de um perfil: nota média, nº de avaliações, vendidos e ativos
create or replace function public.profile_summary(p_user_id uuid)
returns table (rating numeric, reviews bigint, sold bigint, active bigint)
language sql stable security definer set search_path = '' as $$
  select (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.reviewed_id = p_user_id),
         (select count(*) from public.reviews r where r.reviewed_id = p_user_id),
         (select count(*) from public.listings l where l.user_id = p_user_id and l.status = 'sold'),
         (select count(*) from public.listings l where l.user_id = p_user_id and l.status = 'active' and l.expires_at > now());
$$;
grant execute on function public.profile_summary(uuid) to anon, authenticated;

-- ========== BUSCAS SALVAS ==========
create table if not exists public.saved_searches (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  query text not null default '',
  category_id int references public.categories (id) on delete set null,
  city text,
  min_price numeric(12, 2),
  max_price numeric(12, 2),
  alert boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists saved_searches_user_idx on public.saved_searches (user_id, created_at desc);

alter table public.saved_searches enable row level security;
drop policy if exists "buscas salvas são privadas" on public.saved_searches;
create policy "buscas salvas são privadas" on public.saved_searches for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ========== PREFERÊNCIAS DE AVISOS ==========
alter table public.profiles add column if not exists notify_messages boolean not null default true;
alter table public.profiles add column if not exists notify_searches boolean not null default true;
alter table public.profiles add column if not exists notify_tips boolean not null default false;

-- ========== EXCLUIR CONTA ==========
-- Apaga o usuário; perfil, anúncios, favoritos, conversas etc. vão junto (on delete cascade)
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'É preciso entrar na conta'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;
grant execute on function public.delete_my_account() to authenticated;

-- ===== supabase/seed.sql =====
-- As 16 categorias do 0800 (produtos, comida e serviços)
insert into public.categories (name, slug, icon, sort) values
  ('Eletrônicos', 'eletronicos', '📱', 1),
  ('Móveis e casa', 'casa', '🛋️', 2),
  ('Moda', 'moda', '👕', 3),
  ('Veículos', 'veiculos', '🚗', 4),
  ('Imóveis', 'imoveis', '🏠', 5),
  ('Esportes', 'esportes', '⚽', 6),
  ('Bebês e crianças', 'infantil', '🧸', 7),
  ('Animais', 'animais', '🐶', 8),
  ('Comida', 'comida', '🍔', 9),
  ('Reformas e reparos', 'reformas', '🔨', 10),
  ('Beleza', 'beleza', '💇', 11),
  ('Limpeza e diarista', 'limpeza', '🧹', 12),
  ('Fretes', 'fretes', '🚚', 13),
  ('Conserto de celular e PC', 'conserto', '🛠️', 14),
  ('Aulas', 'aulas', '📚', 15),
  ('Festas e eventos', 'festas', '🎉', 16)
on conflict (slug) do nothing;

-- ===== supabase/migrations/20261206190000_pagamentos.sql =====
-- 0800: pagamentos do Destacar e do Subir (Mercado Pago, API de Orders)
-- Pode rodar mais de uma vez sem estragar nada.

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  kind text not null check (kind in ('destacar', 'subir')),
  days int not null default 0,
  amount numeric(10, 2) not null,
  method text not null default 'pix',
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'expired')),
  mp_order_id text unique,
  pix_code text,
  pix_qr_base64 text,
  pix_url text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  applied_at timestamptz
);

create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

-- Cada um vê só os próprios pagamentos. Ninguém cria nem muda pelo app:
-- só a função "pagamento" do Supabase (com a chave de servidor) escreve aqui.
alter table public.payments enable row level security;
drop policy if exists "usuário vê os próprios pagamentos" on public.payments;
create policy "usuário vê os próprios pagamentos" on public.payments for select to authenticated
  using ((select auth.uid()) = user_id);

-- Ativa o que foi pago (uma vez só, mesmo se o aviso do Mercado Pago chegar repetido)
create or replace function public.apply_payment(p_payment_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
begin
  update public.payments
  set status = 'paid', paid_at = coalesce(paid_at, now()), applied_at = now()
  where id = p_payment_id and applied_at is null
  returning * into p;
  if not found then return false; end if;

  if p.kind = 'destacar' then
    update public.listings
    set featured_until = greatest(coalesce(featured_until, now()), now()) + make_interval(days => p.days),
        bumped_at = now()
    where id = p.listing_id;
    -- O anúncio não pode vencer antes do fim do destaque
    update public.listings
    set expires_at = greatest(expires_at, featured_until)
    where id = p.listing_id;
  else
    update public.listings set bumped_at = now() where id = p.listing_id;
  end if;
  return true;
end;
$$;
revoke execute on function public.apply_payment(uuid) from public, anon, authenticated;
grant execute on function public.apply_payment(uuid) to service_role;

-- ===== supabase/migrations/20261207020000_fale_conosco.sql =====
-- 0800: Fale conosco (reclamações, sugestões e problemas enviados pela tela Conta)
-- Pode rodar mais de uma vez sem estragar nada.

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('reclamacao', 'sugestao', 'pagamento', 'problema', 'outro')),
  message text not null check (char_length(message) between 5 and 2000),
  payment_id uuid references public.payments (id) on delete set null,
  email text,
  device text,
  status text not null default 'novo' check (status in ('novo', 'lido', 'respondido')),
  reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists contact_messages_user_idx on public.contact_messages (user_id, created_at desc);
create index if not exists contact_messages_status_idx on public.contact_messages (status, created_at desc);

-- Cada pessoa manda e vê só as próprias mensagens.
-- A resposta (colunas reply/status) só o dono do 0800 escreve, pelo Table Editor do Supabase.
alter table public.contact_messages enable row level security;

drop policy if exists "usuário vê as próprias mensagens" on public.contact_messages;
create policy "usuário vê as próprias mensagens" on public.contact_messages for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "usuário manda mensagem" on public.contact_messages;
create policy "usuário manda mensagem" on public.contact_messages for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and status = 'novo' and reply is null and replied_at is null
    and (payment_id is null or exists (
      select 1 from public.payments p where p.id = payment_id and p.user_id = (select auth.uid())
    ))
  );

-- Quando o dono escreve a resposta, marca como respondido e guarda a hora sozinho.
create or replace function public.contact_messages_on_reply() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.reply is not null and new.reply <> '' and (old.reply is distinct from new.reply) then
    new.status := 'respondido';
    new.replied_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists contact_messages_reply on public.contact_messages;
create trigger contact_messages_reply before update on public.contact_messages
  for each row execute function public.contact_messages_on_reply();

-- ===== supabase/migrations/20261207030000_mensagem_vista.sql =====
-- 0800: "visto" no chat (✓ enviado, ✓✓ azul visualizado, como no WhatsApp)
-- Pode rodar mais de uma vez sem estragar nada.

-- Hora em que quem recebeu abriu a conversa e viu a mensagem
alter table public.messages add column if not exists read_at timestamptz;

-- Ajuda a achar rápido as mensagens ainda não vistas de uma conversa
create index if not exists messages_unread_idx on public.messages (conversation_id) where read_at is null;

-- Marca como vistas as mensagens que a OUTRA pessoa mandou nesta conversa.
-- Só quem participa da conversa consegue; ninguém marca as próprias mensagens.
create or replace function public.mark_conversation_read(p_conversation_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if auth.uid() is null then return 0; end if;
  if not exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id and auth.uid() in (c.buyer_id, c.seller_id)
  ) then
    return 0;
  end if;
  update public.messages
     set read_at = now()
   where conversation_id = p_conversation_id
     and sender_id <> auth.uid()
     and read_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
