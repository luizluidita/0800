-- 0800: botão Comprar (rode uma vez no SQL Editor do Supabase e clique em Run).
-- Mesmo conteúdo de supabase/migrations/20261207050000_pedido_compra.sql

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
