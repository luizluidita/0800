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
