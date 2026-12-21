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
