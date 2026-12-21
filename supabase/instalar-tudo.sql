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

-- ===== supabase/migrations/20261207050000_pedido_compra.sql =====
-- 0800: botão "Comprar" (pedido de compra). O pagamento NÃO passa pelo app:
-- o comprador paga em mãos, na entrega (Pix ou dinheiro).
-- Fluxo: comprador pede -> vendedor aceita (anúncio fica Reservado) ou recusa ->
-- os dois combinam local, dia e horário -> os dois confirmam "Negócio concluído" -> anúncio vai para Vendidos.
-- Cada passo deixa um aviso no chat (conta como mensagem não lida para a outra pessoa).
-- Pode rodar mais de uma vez sem estragar nada.

-- Anúncio reservado para um comprador (continua na busca, com a etiqueta "Reservado")
alter table public.listings add column if not exists reserved_at timestamptz;

-- Quem conversou sobre um anúncio continua vendo ele depois de vendido/pausado/vencido.
-- (Sem isso o comprador não via "Vendido" no chat e não conseguia avaliar o vendedor.)
drop policy if exists "participantes da conversa veem o anúncio" on public.listings;
create policy "participantes da conversa veem o anúncio" on public.listings for select to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.listing_id = listings.id and (select auth.uid()) in (c.buyer_id, c.seller_id)
  ));

-- ========== PEDIDOS ==========
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  price numeric(12, 2) not null,                       -- preço do anúncio na hora do pedido
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'canceled', 'done')),
  meet_place text check (char_length(meet_place) <= 200),
  meet_day date,
  meet_time text check (meet_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  buyer_done_at timestamptz,
  seller_done_at timestamptz,
  last_actor uuid,                                     -- quem fez a última mudança (para avisar só a outra pessoa)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (buyer_id <> seller_id)
);

-- Um pedido aberto por comprador em cada anúncio, e só um aceito (reservado) por anúncio
create unique index if not exists orders_open_idx on public.orders (listing_id, buyer_id)
  where status in ('pending', 'accepted');
create unique index if not exists orders_accepted_idx on public.orders (listing_id) where status = 'accepted';
create index if not exists orders_buyer_idx on public.orders (buyer_id, created_at desc);
create index if not exists orders_seller_idx on public.orders (seller_id, created_at desc);
create index if not exists orders_conversation_idx on public.orders (conversation_id, created_at desc);

alter table public.orders enable row level security;
-- Só comprador e vendedor veem o pedido. Ninguém grava direto: tudo pelas funções abaixo.
drop policy if exists "participantes veem o pedido" on public.orders;
create policy "participantes veem o pedido" on public.orders for select to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id));

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

-- Pedido chega na hora para a outra pessoa (aviso no topo do app)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;

-- ========== AVISOS DO PEDIDO NO CHAT ==========
-- kind = 'text' (mensagem normal) ou 'order' (aviso automático do pedido, aparece no meio do chat)
alter table public.messages add column if not exists kind text not null default 'text';
alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'order'));

-- Pelo app, as pessoas só mandam mensagens normais; os avisos do pedido quem grava é o banco
drop policy if exists "participantes enviam mensagens" on public.messages;
create policy "participantes enviam mensagens" on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid()) and kind = 'text' and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.seller_id)
    )
  );

-- R$ 1.234,50
create or replace function public.brl(p numeric) returns text
language sql immutable set search_path = '' as $$
  select 'R$ ' || translate(to_char(p, 'FM999,999,990.00'), ',.', '.,');
$$;

create or replace function public.order_note(p_order public.orders, p_sender uuid, p_body text) returns void
language sql security definer set search_path = '' as $$
  insert into public.messages (conversation_id, sender_id, body, kind)
  values (p_order.conversation_id, p_sender, p_body, 'order');
$$;
revoke all on function public.order_note(public.orders, uuid, text) from public, anon, authenticated;

-- Lê o pedido e confere se quem chamou participa dele
create or replace function public.my_order(p_order_id uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar na conta';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if o.id is null or auth.uid() not in (o.buyer_id, o.seller_id) then
    raise exception 'Pedido não encontrado';
  end if;
  return o;
end;
$$;
revoke all on function public.my_order(uuid) from public, anon, authenticated;

-- ========== COMPRAR ==========
-- Cria o pedido (ou devolve o que já está aberto) e a conversa. Devolve { order_id, conversation_id }.
create or replace function public.create_order(p_listing_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.listings;
  v_conv uuid;
  o public.orders;
begin
  if auth.uid() is null then
    raise exception 'É preciso entrar na conta';
  end if;

  select * into l from public.listings where id = p_listing_id for update;
  if l.id is null or l.status <> 'active' or l.expires_at <= now() then
    raise exception 'Este anúncio não está mais disponível';
  end if;
  if l.user_id = auth.uid() then
    raise exception 'Você não pode comprar o seu próprio anúncio';
  end if;

  insert into public.conversations (listing_id, buyer_id, seller_id)
  values (l.id, auth.uid(), l.user_id)
  on conflict (listing_id, buyer_id) do update set listing_id = excluded.listing_id
  returning id into v_conv;

  -- Já tem pedido aberto: só volta para ele
  select * into o from public.orders
  where listing_id = l.id and buyer_id = auth.uid() and status in ('pending', 'accepted');
  if o.id is not null then
    return jsonb_build_object('order_id', o.id, 'conversation_id', v_conv, 'existing', true);
  end if;

  if l.reserved_at is not null then
    raise exception 'Este anúncio está reservado para outra pessoa';
  end if;

  insert into public.orders (listing_id, conversation_id, buyer_id, seller_id, price, last_actor)
  values (l.id, v_conv, auth.uid(), l.user_id, l.price, auth.uid())
  returning * into o;

  perform public.order_note(o, auth.uid(),
    '🛒 Quero comprar! Pedido de compra por ' || public.brl(l.price) ||
    '. O pagamento é na entrega, em mãos. Vamos combinar o local, o dia e o horário?');

  return jsonb_build_object('order_id', o.id, 'conversation_id', v_conv, 'existing', false);
end;
$$;

-- ========== VENDEDOR ACEITA OU RECUSA ==========
create or replace function public.answer_order(p_order_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  o := public.my_order(p_order_id);
  if auth.uid() <> o.seller_id then
    raise exception 'Só o vendedor pode responder o pedido';
  end if;
  if o.status <> 'pending' then
    raise exception 'Este pedido já foi respondido';
  end if;

  if p_accept then
    if exists (select 1 from public.orders where listing_id = o.listing_id and status = 'accepted') then
      raise exception 'Este anúncio já está reservado para outro comprador. Cancele a outra reserva antes.';
    end if;
    if not exists (
      select 1 from public.listings where id = o.listing_id and status = 'active' and expires_at > now()
    ) then
      raise exception 'Reative o anúncio antes de aceitar o pedido';
    end if;
    update public.orders set status = 'accepted', last_actor = auth.uid() where id = o.id;
    update public.listings set reserved_at = now() where id = o.listing_id;
    perform public.order_note(o, auth.uid(),
      '✅ Pedido aceito! O anúncio ficou reservado para você. Agora vamos combinar o local, o dia e o horário da entrega. O pagamento é na hora, em mãos.');
  else
    update public.orders set status = 'declined', last_actor = auth.uid() where id = o.id;
    perform public.order_note(o, auth.uid(), '❌ Não posso fechar este pedido agora. Obrigado pelo interesse!');
  end if;
end;
$$;

-- ========== COMBINAR A ENTREGA ==========
create or replace function public.set_order_meeting(p_order_id uuid, p_place text, p_day date, p_time text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_place text := nullif(trim(p_place), '');
begin
  o := public.my_order(p_order_id);
  if o.status not in ('pending', 'accepted') then
    raise exception 'Este pedido já foi encerrado';
  end if;
  if v_place is null or p_day is null or nullif(trim(p_time), '') is null then
    raise exception 'Escolha o local, o dia e o horário';
  end if;
  if p_day < (now() at time zone 'America/Asuncion')::date then
    raise exception 'Escolha um dia de hoje em diante';
  end if;

  update public.orders
     set meet_place = left(v_place, 200), meet_day = p_day, meet_time = trim(p_time), last_actor = auth.uid()
   where id = o.id;
  perform public.order_note(o, auth.uid(),
    '📍 Proposta de entrega: ' || left(v_place, 200) || ' · ' || to_char(p_day, 'DD/MM') || ' às ' || trim(p_time) ||
    '. Combinado? Responda aqui no chat.');
end;
$$;

-- ========== DESISTIR / CANCELAR A RESERVA ==========
create or replace function public.cancel_order(p_order_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  o := public.my_order(p_order_id);
  if o.status not in ('pending', 'accepted') then
    raise exception 'Este pedido já foi encerrado';
  end if;

  update public.orders set status = 'canceled', last_actor = auth.uid() where id = o.id;
  if o.status = 'accepted' then
    update public.listings set reserved_at = null where id = o.listing_id;
  end if;
  perform public.order_note(o, auth.uid(),
    case when auth.uid() = o.buyer_id then '🚫 Desisti da compra.' else '🚫 Cancelei a reserva.' end ||
    coalesce(' Motivo: ' || left(v_reason, 200), ''));
end;
$$;

-- ========== NEGÓCIO CONCLUÍDO ==========
-- Cada um confirma do seu lado. Quando os dois confirmam, o anúncio vai para Vendidos.
create or replace function public.confirm_order_done(p_order_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  other public.orders;
begin
  o := public.my_order(p_order_id);
  if o.status <> 'accepted' then
    raise exception 'O vendedor precisa aceitar o pedido antes';
  end if;

  if auth.uid() = o.buyer_id then
    update public.orders set buyer_done_at = coalesce(buyer_done_at, now()), last_actor = auth.uid()
     where id = o.id returning * into o;
  else
    update public.orders set seller_done_at = coalesce(seller_done_at, now()), last_actor = auth.uid()
     where id = o.id returning * into o;
  end if;

  if o.buyer_done_at is null or o.seller_done_at is null then
    perform public.order_note(o, auth.uid(),
      '🤝 Confirmei que o negócio foi feito' ||
      case when auth.uid() = o.buyer_id then ' (recebi o produto e paguei).' else ' (entreguei e recebi o pagamento).' end ||
      ' Confirme você também, por favor.');
    return 'waiting';
  end if;

  update public.orders set status = 'done' where id = o.id;
  -- Marca como vendido; o gatilho abaixo encerra os outros pedidos deste anúncio
  update public.listings set status = 'sold', reserved_at = null where id = o.listing_id;
  perform public.order_note(o, auth.uid(), '🎉 Negócio concluído! Agora vocês podem se avaliar aqui no chat.');
  return 'done';
end;
$$;

-- Anúncio vendido, pausado ou vencido por fora do pedido (ex.: "Marcar como vendido" em Meus anúncios):
-- encerra os pedidos que estavam esperando e avisa cada comprador.
create or replace function public.close_orders_on_listing_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  if new.status = old.status or new.status = 'active' then
    return new;
  end if;
  if new.status = 'sold' then
    -- Quem estava com a reserva: o negócio é dado como concluído
    update public.orders set status = 'done', last_actor = new.user_id
     where listing_id = new.id and status = 'accepted';
    new.reserved_at := null;
  end if;
  for o in
    select * from public.orders where listing_id = new.id and status in ('pending', 'accepted')
  loop
    update public.orders set status = 'declined', last_actor = new.user_id where id = o.id;
    perform public.order_note(o, new.user_id,
      case when new.status = 'sold' then 'ℹ️ Este anúncio foi vendido. Obrigado pelo interesse!'
           else 'ℹ️ O anúncio foi pausado e o pedido foi encerrado.' end);
  end loop;
  if new.status <> 'active' then
    new.reserved_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists listings_close_orders on public.listings;
create trigger listings_close_orders before update of status on public.listings
  for each row execute function public.close_orders_on_listing_change();

revoke all on function public.create_order(uuid) from public, anon;
revoke all on function public.answer_order(uuid, boolean) from public, anon;
revoke all on function public.set_order_meeting(uuid, text, date, text) from public, anon;
revoke all on function public.cancel_order(uuid, text) from public, anon;
revoke all on function public.confirm_order_done(uuid) from public, anon;
grant execute on function public.create_order(uuid) to authenticated;
grant execute on function public.answer_order(uuid, boolean) to authenticated;
grant execute on function public.set_order_meeting(uuid, text, date, text) to authenticated;
grant execute on function public.cancel_order(uuid, text) to authenticated;
grant execute on function public.confirm_order_done(uuid) to authenticated;


-- Tá Fechado: avisos no celular (notificações) quando chega mensagem no chat.
-- Migração equivalente a supabase/avisos.sql.
-- Pode rodar de novo sem problema.

-- 1) Aparelhos que aceitaram receber avisos (um por celular/navegador)
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "cada um cuida dos seus aparelhos" on public.push_subscriptions;
create policy "cada um cuida dos seus aparelhos" on public.push_subscriptions for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 1b) Chaves dos avisos: criadas pela função "avisos" na primeira vez. Ninguém do site lê (sem regra = só o servidor)
create table if not exists public.push_keys (
  id int primary key check (id = 1),
  public_key text not null,
  private_key text not null
);
alter table public.push_keys enable row level security;

-- 2) Marca de "aviso já enviado" (evita aviso repetido)
alter table public.messages add column if not exists push_sent_at timestamptz;

-- 3) Mensagem nova -> chama a função "avisos", que manda o aviso para a outra pessoa
create extension if not exists pg_net with schema extensions;

create or replace function public.messages_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://kdxpkxfjeouflybpznuc.supabase.co/functions/v1/avisos',
    body := jsonb_build_object('message_id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
exception when others then
  -- Se o aviso falhar, a mensagem continua sendo enviada normalmente
  return new;
end;
$$;

drop trigger if exists messages_push on public.messages;
create trigger messages_push after insert on public.messages
  for each row execute function public.messages_push();

-- ===== supabase/migrations/20261213200000_anuncios_iniciais.sql =====
-- Tá Fechado: anúncios iniciais (contas inventadas para o app não abrir vazio)
-- - profiles.is_seed / listings.is_seed marcam tudo o que é inicial (para apagar ou esconder de uma vez
--   e para não contar em números do app).
-- - Essas contas não têm senha nem e-mail de verdade: ninguém entra nelas.
-- - Quem está na tabela admins lê e responde os chats dessas contas pela tela Conta › Contas iniciais.
-- Pode rodar mais de uma vez sem estragar nada. Não cria nenhum anúncio (isso é o anuncios-iniciais-dados.sql).

-- ========== MARCA "INICIAL" ==========
alter table public.profiles add column if not exists is_seed boolean not null default false;
alter table public.listings add column if not exists is_seed boolean not null default false;
create index if not exists profiles_seed_idx on public.profiles (id) where is_seed;
create index if not exists listings_seed_idx on public.listings (user_id) where is_seed;

-- Pelo app ninguém liga nem desliga essa marca (a regra do perfil deixa editar qualquer coluna)
create or replace function public.guard_seed_flag() returns trigger
language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.is_seed := false;
    else
      new.is_seed := old.is_seed;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_seed_guard on public.profiles;
create trigger profiles_seed_guard before insert or update on public.profiles
  for each row execute function public.guard_seed_flag();
drop trigger if exists listings_seed_guard on public.listings;
create trigger listings_seed_guard before insert or update on public.listings
  for each row execute function public.guard_seed_flag();

-- ========== ADMINISTRADORES ==========
-- Sem nenhuma regra de leitura: pelo app, só a função is_admin() consulta esta tabela.
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.assert_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins where user_id = auth.uid()) then
    raise exception 'Só para administradores';
  end if;
end;
$$;
revoke all on function public.assert_admin() from public, anon, authenticated;

-- A conversa é de uma conta inicial? (devolve a conversa ou dá erro)
create or replace function public.seed_conversation(p_conversation_id uuid) returns public.conversations
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.conversations;
begin
  perform public.assert_admin();
  select cv.* into c from public.conversations cv
  join public.profiles p on p.id = cv.seller_id and p.is_seed
  where cv.id = p_conversation_id;
  if c.id is null then
    raise exception 'Conversa não encontrada';
  end if;
  return c;
end;
$$;
revoke all on function public.seed_conversation(uuid) from public, anon, authenticated;

-- ========== CAIXA DE ENTRADA DAS CONTAS INICIAIS ==========
-- Todas as conversas em que o vendedor é uma conta inicial, da mais recente para a mais antiga
create or replace function public.admin_seed_inbox()
returns table (
  conversation_id uuid,
  listing_id uuid,
  listing_title text,
  listing_photo text,
  listing_price numeric,
  listing_status public.listing_status,
  seller_id uuid,
  seller_name text,
  buyer_id uuid,
  buyer_name text,
  last_body text,
  last_at timestamptz,
  last_from_buyer boolean,
  unread int,
  open_order_id uuid,
  open_order_status text
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select c.id, l.id, l.title, l.photos[1], l.price, l.status,
         s.id, s.name, b.id, b.name,
         m.body, coalesce(m.created_at, c.last_message_at), m.sender_id = c.buyer_id,
         (select count(*)::int from public.messages u
           where u.conversation_id = c.id and u.sender_id = c.buyer_id and u.read_at is null),
         o.id, o.status
  from public.conversations c
  join public.profiles s on s.id = c.seller_id and s.is_seed
  join public.profiles b on b.id = c.buyer_id
  join public.listings l on l.id = c.listing_id
  left join lateral (
    select mm.body, mm.created_at, mm.sender_id from public.messages mm
    where mm.conversation_id = c.id order by mm.created_at desc, mm.id desc limit 1
  ) m on true
  left join lateral (
    select oo.id, oo.status from public.orders oo
    where oo.conversation_id = c.id and oo.status in ('pending', 'accepted')
    order by oo.created_at desc limit 1
  ) o on true
  order by coalesce(m.created_at, c.last_message_at) desc
  limit 300;
end;
$$;
revoke all on function public.admin_seed_inbox() from public, anon;
grant execute on function public.admin_seed_inbox() to authenticated;

-- Quantas mensagens de compradores ainda não foram lidas nas contas iniciais (bolinha na aba Conta).
-- Para quem não é admin devolve 0 (o app chama para todo mundo sem dar erro).
create or replace function public.admin_seed_unread() returns int
language sql stable security definer set search_path = '' as $$
  select case when not exists (select 1 from public.admins where user_id = auth.uid()) then 0 else (
    select count(*)::int from public.messages m
    join public.conversations c on c.id = m.conversation_id
    join public.profiles s on s.id = c.seller_id and s.is_seed
    where m.sender_id = c.buyer_id and m.read_at is null
  ) end;
$$;
revoke all on function public.admin_seed_unread() from public, anon;
grant execute on function public.admin_seed_unread() to authenticated;

-- Mensagens de uma conversa de conta inicial
create or replace function public.admin_seed_messages(p_conversation_id uuid)
returns table (id bigint, sender_id uuid, body text, created_at timestamptz, read_at timestamptz, kind text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.seed_conversation(p_conversation_id);
  return query
  select m.id, m.sender_id, m.body, m.created_at, m.read_at, m.kind
  from public.messages m where m.conversation_id = p_conversation_id
  order by m.created_at, m.id;
end;
$$;
revoke all on function public.admin_seed_messages(uuid) from public, anon;
grant execute on function public.admin_seed_messages(uuid) to authenticated;

-- Marca como vistas as mensagens do comprador (ele vê o ✓✓ azul, como em qualquer conversa)
create or replace function public.admin_seed_mark_read(p_conversation_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  c public.conversations;
  n int;
begin
  c := public.seed_conversation(p_conversation_id);
  update public.messages set read_at = now()
  where conversation_id = c.id and sender_id = c.buyer_id and read_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.admin_seed_mark_read(uuid) from public, anon;
grant execute on function public.admin_seed_mark_read(uuid) to authenticated;

-- Responde como o vendedor da conta inicial
create or replace function public.admin_seed_send(p_conversation_id uuid, p_body text)
returns table (id bigint, sender_id uuid, body text, created_at timestamptz, read_at timestamptz, kind text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  c public.conversations;
  v_body text := trim(coalesce(p_body, ''));
begin
  c := public.seed_conversation(p_conversation_id);
  if char_length(v_body) < 1 or char_length(v_body) > 2000 then
    raise exception 'Escreva uma mensagem (até 2000 letras)';
  end if;
  update public.messages set read_at = now()
  where conversation_id = c.id and sender_id = c.buyer_id and read_at is null;
  return query
  insert into public.messages as m (conversation_id, sender_id, body, kind)
  values (c.id, c.seller_id, v_body, 'text')
  returning m.id, m.sender_id, m.body, m.created_at, m.read_at, m.kind;
end;
$$;
revoke all on function public.admin_seed_send(uuid, text) from public, anon;
grant execute on function public.admin_seed_send(uuid, text) to authenticated;

-- Recusa o pedido de compra aberto nesta conversa (mesmo aviso que o vendedor de verdade mandaria)
create or replace function public.admin_seed_decline_order(p_conversation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.conversations;
  o public.orders;
begin
  c := public.seed_conversation(p_conversation_id);
  select * into o from public.orders
  where conversation_id = c.id and status in ('pending', 'accepted')
  order by created_at desc limit 1 for update;
  if o.id is null then
    raise exception 'Não há pedido aberto nesta conversa';
  end if;
  update public.messages set read_at = now()
  where conversation_id = c.id and sender_id = c.buyer_id and read_at is null;
  update public.orders set status = 'declined', last_actor = c.seller_id where id = o.id;
  if o.status = 'accepted' then
    update public.listings set reserved_at = null where id = o.listing_id;
  end if;
  perform public.order_note(o, c.seller_id, '❌ Não posso fechar este pedido agora. Obrigado pelo interesse!');
end;
$$;
revoke all on function public.admin_seed_decline_order(uuid) from public, anon;
grant execute on function public.admin_seed_decline_order(uuid) to authenticated;

-- Marca o anúncio de uma conta inicial como vendido, pausado ou ativo de novo
create or replace function public.admin_seed_listing_status(p_listing_id uuid, p_status public.listing_status) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  update public.listings set status = p_status where id = p_listing_id and is_seed;
  if not found then
    raise exception 'Anúncio não encontrado';
  end if;
end;
$$;
revoke all on function public.admin_seed_listing_status(uuid, public.listing_status) from public, anon;
grant execute on function public.admin_seed_listing_status(uuid, public.listing_status) to authenticated;


-- Ofertas e contrapropostas reutilizam o pedido de compra e a reserva existentes.
-- A revisão exige que o destinatário responda exatamente à versão que leu.
begin;
alter table public.orders add column if not exists proposed_by uuid;
alter table public.orders add column if not exists offer_revision integer not null default 0;
alter table public.orders drop constraint if exists orders_offer_revision_check;
alter table public.orders add constraint orders_offer_revision_check
  check ((offer_revision = 0 and proposed_by is null) or
         (offer_revision > 0 and proposed_by is not null and proposed_by in (buyer_id, seller_id)));

create or replace function public.validate_offer_price(p_price numeric) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_price is null or p_price::text in ('NaN','Infinity','-Infinity')
     or p_price < 0.01 or p_price > 999999999.99 or p_price <> round(p_price, 2) then
    raise exception 'Informe um valor positivo válido, com até duas casas decimais';
  end if;
end;
$$;
revoke all on function public.validate_offer_price(numeric) from public, anon, authenticated;

-- Evita que alguém de fora da conversa sequer obtenha um lock sobre o pedido.
create or replace function public.my_order(p_order_id uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_listing_id uuid;
begin
  if auth.uid() is null then raise exception 'É preciso entrar na conta'; end if;
  -- Mesma ordem de locks de create_order e do gatilho de mudança de anúncio.
  select listing_id into v_listing_id from public.orders
    where id = p_order_id and auth.uid() in (buyer_id, seller_id);
  if v_listing_id is null then raise exception 'Pedido não encontrado'; end if;
  perform 1 from public.listings where id = v_listing_id for update;
  select * into o from public.orders where id = p_order_id and auth.uid() in (buyer_id, seller_id) for update;
  if o.id is null then raise exception 'Pedido não encontrado'; end if;
  return o;
end;
$$;
revoke all on function public.my_order(uuid) from public, anon, authenticated;

-- Somente o comprador da conversa pode iniciar uma oferta, sem criar outro pedido aberto.
create or replace function public.create_offer(p_conversation_id uuid, p_price numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.conversations;
  l public.listings;
  o public.orders;
begin
  if auth.uid() is null then raise exception 'É preciso entrar na conta'; end if;
  perform public.validate_offer_price(p_price);
  select * into c from public.conversations where id = p_conversation_id and buyer_id = auth.uid();
  if c.id is null then raise exception 'Conversa não encontrada'; end if;
  select * into l from public.listings where id = c.listing_id for update;
  if l.id is null or l.user_id <> c.seller_id or l.is_seed or l.status <> 'active'
     or l.expires_at <= now() or l.reserved_at is not null then
    raise exception 'Este anúncio não está disponível para negociar';
  end if;
  if exists (select 1 from public.orders where listing_id = l.id and buyer_id = c.buyer_id
             and status in ('pending', 'accepted')) then
    raise exception 'Já existe um pedido ou oferta aberta nesta conversa';
  end if;
  insert into public.orders (listing_id, conversation_id, buyer_id, seller_id, price, last_actor, proposed_by, offer_revision)
  values (l.id, c.id, c.buyer_id, c.seller_id, p_price, auth.uid(), auth.uid(), 1)
  returning * into o;
  perform public.order_note(o, auth.uid(), '💬 Oferta de compra: ' || public.brl(o.price) || '. Aguardo sua resposta.');
  return o.id;
end;
$$;

-- A contraproposta substitui o valor pendente e passa a vez para a outra pessoa.
create or replace function public.counter_offer(p_order_id uuid, p_revision integer, p_price numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  l public.listings;
begin
  perform public.validate_offer_price(p_price);
  o := public.my_order(p_order_id);
  if o.status <> 'pending' or o.offer_revision is distinct from p_revision then
    raise exception 'A proposta mudou ou já foi respondida. Confira o valor atual.';
  end if;
  if auth.uid() = coalesce(o.proposed_by, o.buyer_id) then
    raise exception 'Aguarde a resposta da outra pessoa';
  end if;
  if p_price = o.price then raise exception 'Informe um valor diferente da proposta atual'; end if;
  select * into l from public.listings where id = o.listing_id for update;
  if l.id is null or l.user_id <> o.seller_id or l.is_seed or l.status <> 'active' or l.expires_at <= now()
     or l.reserved_at is not null then
    raise exception 'Este anúncio não está disponível para negociar';
  end if;
  update public.orders set price = p_price, proposed_by = auth.uid(),
    offer_revision = offer_revision + 1, last_actor = auth.uid()
    where id = o.id returning * into o;
  perform public.order_note(o, auth.uid(), '💬 Contraproposta: ' || public.brl(o.price) || '. Aguardo sua resposta.');
end;
$$;

-- Só quem recebeu a proposta pode aceitá-la/recusá-la. A aceitação reserva o anúncio
-- pelo valor negociado, mantendo o restante do fluxo de entrega e confirmação.
create or replace function public.answer_offer(p_order_id uuid, p_revision integer, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  l public.listings;
begin
  o := public.my_order(p_order_id);
  if p_accept is null then raise exception 'Selecione aceitar ou recusar'; end if;
  if o.status <> 'pending' or o.offer_revision is distinct from p_revision then
    raise exception 'A proposta mudou ou já foi respondida. Confira o valor atual.';
  end if;
  if auth.uid() = coalesce(o.proposed_by, o.buyer_id) then
    raise exception 'Só quem recebeu a proposta pode responder';
  end if;
  if p_accept then
    select * into l from public.listings where id = o.listing_id for update;
    if l.id is null or l.user_id <> o.seller_id or l.status <> 'active' or l.expires_at <= now() or l.reserved_at is not null
       or exists (select 1 from public.orders where listing_id = o.listing_id and status = 'accepted') then
      raise exception 'O anúncio não está disponível para reservar';
    end if;
    update public.orders set status = 'accepted', last_actor = auth.uid() where id = o.id;
    update public.listings set reserved_at = now() where id = o.listing_id;
    perform public.order_note(o, auth.uid(), '✅ Proposta aceita por ' || public.brl(o.price) ||
      '! Anúncio reservado. Combinem a entrega; o pagamento é na hora, em mãos.');
  else
    update public.orders set status = 'declined', last_actor = auth.uid() where id = o.id;
    perform public.order_note(o, auth.uid(), '❌ Proposta de ' || public.brl(o.price) || ' recusada.');
  end if;
end;
$$;

-- Apps antigos continuam respondendo aos pedidos sem negociação; não podem aceitar
-- uma oferta revisada sem informar a versão que exibiram.
create or replace function public.answer_order(p_order_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  o := public.my_order(p_order_id);
  if o.offer_revision <> 0 then raise exception 'Atualize o app para responder esta proposta'; end if;
  perform public.answer_offer(p_order_id, 0, p_accept);
end;
$$;

revoke all on function public.create_offer(uuid, numeric) from public, anon;
revoke all on function public.counter_offer(uuid, integer, numeric) from public, anon;
revoke all on function public.answer_offer(uuid, integer, boolean) from public, anon;
grant execute on function public.create_offer(uuid, numeric) to authenticated;
grant execute on function public.counter_offer(uuid, integer, numeric) to authenticated;
grant execute on function public.answer_offer(uuid, integer, boolean) to authenticated;
-- Retirada de contraproposta e ordem de locks consistente também no painel de contas iniciais.
create or replace function public.cancel_order(p_order_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  o := public.my_order(p_order_id);
  if o.status not in ('pending', 'accepted') then
    raise exception 'Este pedido já foi encerrado';
  end if;

  update public.orders set status = 'canceled', last_actor = auth.uid() where id = o.id;
  if o.status = 'accepted' then
    update public.listings set reserved_at = null where id = o.listing_id;
  end if;
  perform public.order_note(o, auth.uid(),
    case when o.status = 'pending' and o.offer_revision > 0 and auth.uid() = o.proposed_by then '🚫 Retirei a proposta.'
         when auth.uid() = o.buyer_id then '🚫 Desisti da compra.' else '🚫 Cancelei a reserva.' end ||
    coalesce(' Motivo: ' || left(v_reason, 200), ''));
end;
$$;


create or replace function public.admin_seed_decline_order(p_conversation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.conversations;
  o public.orders;
begin
  c := public.seed_conversation(p_conversation_id);
  perform 1 from public.listings where id = c.listing_id for update;
  select * into o from public.orders
  where conversation_id = c.id and status in ('pending', 'accepted')
  order by created_at desc limit 1 for update;
  if o.id is null then
    raise exception 'Não há pedido aberto nesta conversa';
  end if;
  update public.messages set read_at = now()
  where conversation_id = c.id and sender_id = c.buyer_id and read_at is null;
  update public.orders set status = 'declined', last_actor = c.seller_id where id = o.id;
  if o.status = 'accepted' then
    update public.listings set reserved_at = null where id = o.listing_id;
  end if;
  perform public.order_note(o, c.seller_id, '❌ Não posso fechar este pedido agora. Obrigado pelo interesse!');
end;
$$;
revoke all on function public.admin_seed_decline_order(uuid) from public, anon;
grant execute on function public.admin_seed_decline_order(uuid) to authenticated;


-- Retira apenas a proposta pendente que o autor está vendo, não uma reserva já aceita.
create or replace function public.withdraw_offer(p_order_id uuid, p_revision integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  o := public.my_order(p_order_id);
  if o.status <> 'pending' or o.offer_revision <= 0 or o.offer_revision is distinct from p_revision
     or auth.uid() <> o.proposed_by then
    raise exception 'A proposta mudou ou já foi respondida. Confira o valor atual.';
  end if;
  perform public.cancel_order(p_order_id, null);
end;
$$;
revoke all on function public.withdraw_offer(uuid, integer) from public, anon;
grant execute on function public.withdraw_offer(uuid, integer) to authenticated;

commit;
