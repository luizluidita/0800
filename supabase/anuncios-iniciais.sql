-- Cole no SQL Editor do Supabase e clique em Run (passo 1 de 3). Mesmo conteúdo da migração 20261213200000.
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
