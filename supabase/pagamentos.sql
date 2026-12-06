-- 0800: pagamentos do Destacar e do Subir (rode uma vez no SQL Editor do Supabase e clique em Run).
-- Pode rodar de novo sem problema. Mesmo conteúdo de supabase/migrations/20261206190000_pagamentos.sql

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
