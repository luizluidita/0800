// Tá Fechado: pagamento do Destacar e do Subir com o Mercado Pago (API de Orders).
//
// Faz três coisas:
//  1. { acao: "criar", listing_id, modo: "destacar" | "subir", dias } -> cria o Pix e devolve QR + copia e cola
//  2. { acao: "cartao", listing_id, modo, dias, token, payment_method_id, payment_type, identification }
//     -> cobra no cartão (o número do cartão nunca passa por aqui: só o token do Mercado Pago)
//  3. { acao: "verificar", payment_id } -> pergunta ao Mercado Pago se já foi pago e ativa
//  4. Aviso (webhook) do Mercado Pago com type=order -> confere a order e ativa quando foi paga
//
// Precisa do secret MP_ACCESS_TOKEN (Edge Functions > Secrets). MP_WEBHOOK_SECRET é opcional.
// Na hora de publicar, deixe "Verify JWT" DESLIGADO: o Mercado Pago não manda login.
// O login do usuário é conferido aqui dentro.

import { createClient } from 'npm:@supabase/supabase-js@2';

const MP_API = 'https://api.mercadopago.com';
const PLANS: Record<number, number> = { 7: 4.9, 15: 8.9, 30: 14.9 };
const BUMP_PRICE = 0.99;
// Promoção: destaque pago com Pix sai 20% mais barato (o valor é calculado só aqui, no servidor)
const PIX_FEATURE_DISCOUNT = 0.2;
const round2 = (n: number) => Math.round(n * 100) / 100;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

function mpToken(): string {
  const t = Deno.env.get('MP_ACCESS_TOKEN')?.trim();
  if (!t) throw new Error('Falta o secret MP_ACCESS_TOKEN no Supabase.');
  return t;
}

async function mp(path: string, init: RequestInit = {}) {
  const res = await fetch(MP_API + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${mpToken()}`,
      'Content-Type': 'application/json',
      accept: 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

/** O que o app mostra: nunca devolve dados de outros usuários. */
function publicPayment(p: any) {
  return {
    id: p.id,
    status: p.status,
    method: p.method,
    kind: p.kind,
    days: p.days,
    amount: Number(p.amount),
    pix_code: p.pix_code,
    pix_qr_base64: p.pix_qr_base64,
    pix_url: p.pix_url,
    expires_at: p.expires_at,
  };
}

function statusFromOrder(order: any): 'paid' | 'failed' | 'expired' | 'pending' {
  const s = String(order?.status ?? '');
  if (s === 'processed') return 'paid';
  if (s === 'expired') return 'expired';
  if (s === 'failed' || s === 'canceled' || s === 'cancelled' || s === 'refunded' || s === 'charged_back') return 'failed';
  return 'pending';
}

/** Lê a order no Mercado Pago (fonte da verdade) e atualiza o pagamento. */
async function syncOrder(orderId: string) {
  const { ok, data: order } = await mp(`/v1/orders/${encodeURIComponent(orderId)}`);
  if (!ok || !order) return null;
  const paymentId = order.external_reference;
  if (!paymentId) return null;

  const { data: pay } = await admin.from('payments').select('*').eq('id', paymentId).maybeSingle();
  if (!pay || (pay.mp_order_id && pay.mp_order_id !== order.id)) return null;

  const st = statusFromOrder(order);
  if (st === 'paid') {
    // Confere o valor antes de ativar
    if (Math.abs(Number(order.total_amount) - Number(pay.amount)) > 0.001) {
      console.error('Valor diferente do esperado', order.id, order.total_amount, pay.amount);
      return pay;
    }
    await admin.rpc('apply_payment', { p_payment_id: pay.id });
  } else if (st !== 'pending' && pay.status === 'pending') {
    await admin.from('payments').update({ status: st }).eq('id', pay.id);
  }
  const { data: fresh } = await admin.from('payments').select('*').eq('id', pay.id).single();
  return fresh;
}

// ---------- Aviso do Mercado Pago ----------

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function signatureOk(req: Request, dataId: string) {
  const secret = Deno.env.get('MP_WEBHOOK_SECRET')?.trim();
  if (!secret) return true; // sem assinatura configurada: a segurança vem de reler a order no Mercado Pago
  const header = req.headers.get('x-signature') ?? '';
  const requestId = req.headers.get('x-request-id') ?? '';
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.trim().split('=') as [string, string]));
  if (!parts.ts || !parts.v1) return false;
  for (const id of [dataId.toLowerCase(), dataId]) {
    const manifest = `id:${id};request-id:${requestId};ts:${parts.ts};`;
    if ((await hmacHex(secret, manifest)) === parts.v1) return true;
  }
  return false;
}

async function handleWebhook(req: Request, url: URL, body: any) {
  const dataId = String(url.searchParams.get('data.id') ?? body?.data?.id ?? '');
  if (!dataId) return json({ ok: true });
  if (!(await signatureOk(req, dataId))) return json({ error: 'assinatura inválida' }, 401);
  await syncOrder(dataId);
  return json({ ok: true });
}

// ---------- Pedidos do app ----------

async function currentUser(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  return data.user ?? null;
}

async function handleCreate(user: any, body: any) {
  const listingId = String(body.listing_id ?? '');
  const kind = body.modo === 'subir' ? 'subir' : 'destacar';
  const days = kind === 'subir' ? 0 : Number(body.dias);
  const amount = kind === 'subir' ? BUMP_PRICE : PLANS[days] ? round2(PLANS[days] * (1 - PIX_FEATURE_DISCOUNT)) : 0;
  if (!amount) return json({ error: 'Plano inválido.' }, 400);

  const { data: listing } = await admin.from('listings').select('id,user_id,title').eq('id', listingId).maybeSingle();
  if (!listing || listing.user_id !== user.id) return json({ error: 'Anúncio não encontrado.' }, 404);

  // Reaproveita um Pix ainda válido do mesmo pedido (ex.: a pessoa recarregou a tela)
  const { data: open } = await admin
    .from('payments')
    .select('*')
    .eq('user_id', user.id)
    .eq('listing_id', listingId)
    .eq('kind', kind)
    .eq('days', days)
    .eq('amount', amount)
    .eq('status', 'pending')
    .gt('expires_at', new Date(Date.now() + 5 * 60_000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open?.pix_code) return json({ payment: publicPayment(open) });

  if (!user.email) return json({ error: 'Sua conta precisa de um e-mail para pagar.' }, 400);

  const { data: pay, error } = await admin
    .from('payments')
    .insert({ user_id: user.id, listing_id: listingId, kind, days, amount, method: 'pix' })
    .select('*')
    .single();
  if (error || !pay) return json({ error: 'Não foi possível começar o pagamento.' }, 500);

  const value = amount.toFixed(2);
  const { ok, status, data: order } = await mp('/v1/orders', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': pay.id },
    body: JSON.stringify({
      type: 'online',
      total_amount: value,
      external_reference: pay.id,
      processing_mode: 'automatic',
      description: kind === 'subir' ? 'Ta Fechado - Subir anuncio' : `Ta Fechado - Destaque ${days} dias`,
      transactions: {
        payments: [{ amount: value, payment_method: { id: 'pix', type: 'bank_transfer' }, expiration_time: 'PT1H' }],
      },
      payer: { email: user.email },
    }),
  });

  const pm = order?.transactions?.payments?.[0]?.payment_method;
  if (!ok || !pm?.qr_code) {
    console.error('Mercado Pago recusou', status, JSON.stringify(order));
    await admin.from('payments').update({ status: 'failed' }).eq('id', pay.id);
    return json({ error: 'O Mercado Pago não gerou o Pix. Tente de novo em instantes.' }, 502);
  }

  const { data: saved } = await admin
    .from('payments')
    .update({
      mp_order_id: order.id,
      pix_code: pm.qr_code,
      pix_qr_base64: pm.qr_code_base64 ?? null,
      pix_url: pm.ticket_url ?? null,
      expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    })
    .eq('id', pay.id)
    .select('*')
    .single();
  return json({ payment: publicPayment(saved) });
}

const CARD_ERRORS: Record<string, string> = {
  insufficient_amount: 'Saldo ou limite insuficiente.',
  bad_filled_card_data: 'Confira os dados do cartão.',
  bad_filled_security_code: 'Confira o código de segurança (CVV).',
  bad_filled_date: 'Confira a validade do cartão.',
  card_disabled: 'O cartão está bloqueado. Fale com o seu banco.',
  call_for_authorize: 'O banco pediu para você autorizar a compra. Ligue para o banco ou use outro cartão.',
  high_risk: 'O pagamento foi recusado por segurança. Tente outro cartão ou o Pix.',
  max_attempts: 'Muitas tentativas. Tente outro cartão.',
};

async function handleCard(user: any, body: any) {
  const listingId = String(body.listing_id ?? '');
  const kind = body.modo === 'subir' ? 'subir' : 'destacar';
  const days = kind === 'subir' ? 0 : Number(body.dias);
  const amount = kind === 'subir' ? BUMP_PRICE : PLANS[days];
  if (!amount) return json({ error: 'Plano inválido.' }, 400);
  if (!body.token || !body.payment_method_id) return json({ error: 'Dados do cartão incompletos.' }, 400);

  const { data: listing } = await admin.from('listings').select('id,user_id').eq('id', listingId).maybeSingle();
  if (!listing || listing.user_id !== user.id) return json({ error: 'Anúncio não encontrado.' }, 404);

  const email = String(body.email || user.email || '');
  if (!email) return json({ error: 'Informe um e-mail para pagar.' }, 400);

  const { data: pay, error } = await admin
    .from('payments')
    .insert({ user_id: user.id, listing_id: listingId, kind, days, amount, method: 'card' })
    .select('*')
    .single();
  if (error || !pay) return json({ error: 'Não foi possível começar o pagamento.' }, 500);

  const value = amount.toFixed(2);
  const payer: Record<string, unknown> = { email };
  const ident = body.identification;
  if (ident?.type && ident?.number) payer.identification = { type: String(ident.type), number: String(ident.number) };

  const { ok, status, data: order } = await mp('/v1/orders', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': pay.id },
    body: JSON.stringify({
      type: 'online',
      total_amount: value,
      external_reference: pay.id,
      processing_mode: 'automatic',
      description: kind === 'subir' ? 'Ta Fechado - Subir anuncio' : `Ta Fechado - Destaque ${days} dias`,
      transactions: {
        payments: [
          {
            amount: value,
            payment_method: {
              id: String(body.payment_method_id),
              type: body.payment_type === 'debit_card' ? 'debit_card' : 'credit_card',
              token: String(body.token),
              installments: 1,
              statement_descriptor: 'TAFECHADO',
            },
          },
        ],
      },
      payer,
    }),
  });

  if (order?.id) await admin.from('payments').update({ mp_order_id: order.id }).eq('id', pay.id);
  if (ok && statusFromOrder(order) === 'paid') {
    await admin.rpc('apply_payment', { p_payment_id: pay.id });
  } else if (ok && order?.id && statusFromOrder(order) === 'pending') {
    // Em análise: o aviso do Mercado Pago (ou o "verificar") termina o serviço
  } else {
    console.error('Cartão recusado', status, JSON.stringify(order));
    await admin.from('payments').update({ status: 'failed' }).eq('id', pay.id);
    const detail = String(order?.transactions?.payments?.[0]?.status_detail ?? order?.errors?.[0]?.code ?? '');
    return json({ error: CARD_ERRORS[detail] ?? 'O cartão foi recusado. Tente outro cartão ou pague com Pix.' }, 402);
  }
  const { data: fresh } = await admin.from('payments').select('*').eq('id', pay.id).single();
  return json({ payment: publicPayment(fresh) });
}

async function handleCheck(user: any, body: any) {
  const { data: pay } = await admin
    .from('payments')
    .select('*')
    .eq('id', String(body.payment_id ?? ''))
    .eq('user_id', user.id)
    .maybeSingle();
  if (!pay) return json({ error: 'Pagamento não encontrado.' }, 404);
  if (pay.status === 'pending' && pay.mp_order_id) {
    const fresh = await syncOrder(pay.mp_order_id);
    if (fresh) return json({ payment: publicPayment(fresh) });
  }
  return json({ payment: publicPayment(pay) });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: true });

  const url = new URL(req.url);
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  try {
    if (url.searchParams.get('type') === 'order' || body?.type === 'order') return await handleWebhook(req, url, body);

    const user = await currentUser(req);
    if (!user) return json({ error: 'Entre na sua conta para pagar.' }, 401);
    if (body.acao === 'criar') return await handleCreate(user, body);
    if (body.acao === 'cartao') return await handleCard(user, body);
    if (body.acao === 'verificar') return await handleCheck(user, body);
    return json({ error: 'Pedido inválido.' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : 'Erro no pagamento.' }, 500);
  }
});
