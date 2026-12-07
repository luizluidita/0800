-- 0800: Fale conosco (rode uma vez no SQL Editor do Supabase e clique em Run).
-- Pode rodar de novo sem problema. Mesmo conteúdo de supabase/migrations/20261207020000_fale_conosco.sql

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
