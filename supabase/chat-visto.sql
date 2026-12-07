-- 0800: Enviado e visto no chat (rode uma vez no SQL Editor do Supabase e clique em Run).
-- Mesmo conteúdo de supabase/migrations/20261207030000_mensagem_vista.sql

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
