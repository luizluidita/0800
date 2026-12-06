-- 0800: atualização da tela Conta (rode uma vez no SQL Editor do Supabase e clique em Run).
-- Pode rodar de novo sem problema. Mesmo conteúdo de supabase/migrations/20261206080000_conta_completa.sql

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
