-- Tá Fechado: venda, doação gratuita e troca.
-- Execute depois das migrações existentes; os anúncios anteriores ficam como venda.
begin;

alter table public.listings
  add column if not exists listing_type text not null default 'sale';
alter table public.listings drop constraint if exists listings_type_check;
alter table public.listings add constraint listings_type_check
  check (listing_type in ('sale', 'donation', 'trade'));
alter table public.listings drop constraint if exists listings_type_price_check;
alter table public.listings add constraint listings_type_price_check
  check (listing_type = 'sale' or price = 0);
alter table public.listings drop constraint if exists listings_trade_description_check;
alter table public.listings add constraint listings_trade_description_check
  check (listing_type <> 'trade' or char_length(btrim(description)) > 0);

create index if not exists listings_type_feed_idx
  on public.listings (listing_type, status, bumped_at desc);

-- Buscas salvas: null representa todos os tipos.
alter table public.saved_searches
  add column if not exists listing_type text;
alter table public.saved_searches drop constraint if exists saved_searches_type_check;
alter table public.saved_searches add constraint saved_searches_type_check
  check (listing_type is null or listing_type in ('sale', 'donation', 'trade'));
alter table public.saved_searches drop constraint if exists saved_searches_type_price_check;
alter table public.saved_searches add constraint saved_searches_type_price_check
  check (listing_type is null or listing_type = 'sale' or (min_price is null and max_price is null));

-- Não se pode trocar o tipo de um anúncio com histórico de pedidos.
-- Security definer é necessário para enxergar todos os pedidos, sem depender da RLS do usuário.
create or replace function public.guard_listing_type_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.listing_type is distinct from old.listing_type
     and exists (select 1 from public.orders where listing_id = old.id) then
    raise exception 'Este anúncio tem histórico de pedidos; crie outro para mudar o tipo.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_listing_type_change() from public, anon, authenticated;
drop trigger if exists listings_type_change_guard on public.listings;
create trigger listings_type_change_guard
  before update of listing_type on public.listings
  for each row execute function public.guard_listing_type_change();

-- Pedidos de compra são exclusivos de vendas, inclusive se o cliente chamar a RPC diretamente.
-- FOR SHARE serializa a validação com uma mudança concorrente de tipo do anúncio.
create or replace function public.guard_order_listing_type() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_type text;
begin
  select listing_type into v_type from public.listings where id = new.listing_id for share;
  if v_type is distinct from 'sale' then
    raise exception 'Doações e trocas são combinadas pelo chat, sem pedido de compra.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_order_listing_type() from public, anon, authenticated;
drop trigger if exists orders_listing_type_guard on public.orders;
create trigger orders_listing_type_guard
  before insert or update of listing_id on public.orders
  for each row execute function public.guard_order_listing_type();

commit;
