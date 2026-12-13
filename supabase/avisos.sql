-- Tá Fechado: avisos no celular (notificações) quando chega mensagem no chat.
-- Rodar UMA vez no Supabase: SQL Editor > New query > colar tudo > Run.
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
