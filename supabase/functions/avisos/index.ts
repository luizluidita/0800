// Tá Fechado: manda o aviso no celular (notificação) quando chega mensagem no chat.
//
// Quem chama: o próprio banco (gatilho messages_push, em supabase/avisos.sql), com { message_id }.
// Segurança: a função não confia em nada do pedido além do número da mensagem. Ela relê a mensagem no banco,
// só avisa mensagens recém-criadas e marca push_sent_at, então cada mensagem gera no máximo um aviso.
//
// GET devolve a chave PÚBLICA dos avisos (o site usa para registrar o celular).
// As chaves são criadas aqui mesmo na primeira vez e guardadas na tabela push_keys, que só o servidor lê.
// Não precisa de secret. Na hora de publicar, deixe "Verify JWT" DESLIGADO (o banco e o site chamam sem login).

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

type Keys = { public_key: string; private_key: string };
let cached: Keys | undefined;

// Lê as chaves dos avisos; na primeira vez, cria e guarda
async function getKeys(): Promise<Keys> {
  if (cached) return cached;
  const read = () => admin.from('push_keys').select('public_key, private_key').eq('id', 1).maybeSingle();
  let { data } = await read();
  if (!data) {
    const k = webpush.generateVAPIDKeys();
    await admin.from('push_keys').upsert({ id: 1, public_key: k.publicKey, private_key: k.privateKey }, { onConflict: 'id', ignoreDuplicates: true });
    ({ data } = await read());
  }
  if (!data) throw new Error('Rode supabase/avisos.sql (falta a tabela push_keys)');
  cached = data;
  return data;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let keys: Keys;
  try {
    keys = await getKeys();
  } catch (e) {
    return reply({ erro: (e as Error).message }, 500);
  }
  if (req.method === 'GET') return reply({ publicKey: keys.public_key });
  if (req.method !== 'POST') return reply({ ok: false }, 405);
  webpush.setVapidDetails('https://tafechado.app', keys.public_key, keys.private_key);

  let messageId: number;
  try {
    messageId = Number((await req.json()).message_id);
  } catch {
    return reply({ ok: false }, 400);
  }
  if (!Number.isSafeInteger(messageId)) return reply({ ok: false }, 400);

  // Pega a mensagem uma única vez (recente e ainda sem aviso)
  const since = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data: msg } = await admin
    .from('messages')
    .update({ push_sent_at: new Date().toISOString() })
    .eq('id', messageId)
    .is('push_sent_at', null)
    .gte('created_at', since)
    .select('id, conversation_id, sender_id, body')
    .maybeSingle();
  if (!msg) return reply({ ok: true, enviado: 0 });

  const { data: conv } = await admin
    .from('conversations')
    .select('id, buyer_id, seller_id, listing:listings(title)')
    .eq('id', msg.conversation_id)
    .maybeSingle();
  if (!conv) return reply({ ok: true, enviado: 0 });
  const to = conv.buyer_id === msg.sender_id ? conv.seller_id : conv.buyer_id;

  const [{ data: prefs }, { data: sender }, { data: subs }, { count }] = await Promise.all([
    admin.from('profiles').select('notify_messages').eq('id', to).maybeSingle(),
    admin.from('profiles').select('name').eq('id', msg.sender_id).maybeSingle(),
    admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', to),
    admin
      .from('messages')
      .select('id, conversations!inner(buyer_id, seller_id)', { count: 'exact', head: true })
      .is('read_at', null)
      .neq('sender_id', to)
      .or(`buyer_id.eq.${to},seller_id.eq.${to}`, { referencedTable: 'conversations' }),
  ]);
  if (prefs && prefs.notify_messages === false) return reply({ ok: true, enviado: 0 });
  if (!subs?.length) return reply({ ok: true, enviado: 0 });

  const name = sender?.name?.trim().split(/\s+/)[0] || 'Alguém';
  const listing = (conv.listing as { title?: string } | null)?.title;
  const text = msg.body.length > 140 ? msg.body.slice(0, 137) + '…' : msg.body;
  const payload = JSON.stringify({
    title: listing ? `${name} · ${listing}` : `Mensagem de ${name}`,
    body: text,
    url: `/chat/${conv.id}`,
    tag: `chat-${conv.id}`,
    badge: count ?? undefined,
  });

  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          TTL: 60 * 60 * 24,
          urgency: 'high',
        });
        sent++;
      } catch (e) {
        // Aparelho desinstalou ou bloqueou: apaga para não tentar de novo
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
      }
    }),
  );
  return reply({ ok: true, enviado: sent });
});
