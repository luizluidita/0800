// Pedido de compra (botão "Comprar"). O pagamento é na entrega, em mãos: o app só organiza o combinado.
import { supabase } from './supabase';

export type OrderStatus = 'pending' | 'accepted' | 'declined' | 'canceled' | 'done';

export type Order = {
  id: string;
  listing_id: string;
  conversation_id: string;
  buyer_id: string;
  seller_id: string;
  price: number;
  status: OrderStatus;
  meet_place: string | null;
  meet_day: string | null;
  meet_time: string | null;
  buyer_done_at: string | null;
  seller_done_at: string | null;
  last_actor: string | null;
  proposed_by?: string | null;
  offer_revision?: number;
  created_at: string;
  updated_at: string;
};

export const ORDER_FIELDS =
  'id,listing_id,conversation_id,buyer_id,seller_id,price,status,meet_place,meet_day,meet_time,buyer_done_at,seller_done_at,last_actor,created_at,updated_at';

export const OFFER_ORDER_FIELDS = `${ORDER_FIELDS},proposed_by,offer_revision`;

export function proposer(o: Pick<Order, 'proposed_by' | 'buyer_id'>): string {
  return o.proposed_by ?? o.buyer_id;
}

/** Aceita reais positivos com no máximo duas casas decimais, sem sinais ou agrupamento. */
export function parseOfferPrice(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d{1,9}(?:[,.]\d{1,2})?$/.test(value)) return null;
  const amount = Number(value.replace(',', '.'));
  return amount >= 0.01 && amount <= 999999999.99 ? amount : null;
}

export async function createOffer(conversationId: string, price: number) {
  const { error } = await supabase.rpc('create_offer', { p_conversation_id: conversationId, p_price: price });
  return error?.message ?? '';
}

export async function counterOffer(orderId: string, revision: number, price: number) {
  const { error } = await supabase.rpc('counter_offer', { p_order_id: orderId, p_revision: revision, p_price: price });
  return error?.message ?? '';
}

export async function answerOffer(orderId: string, revision: number, accept: boolean) {
  const { error } = await supabase.rpc('answer_offer', { p_order_id: orderId, p_revision: revision, p_accept: accept });
  return error?.message ?? '';
}

export async function withdrawOffer(orderId: string, revision: number) {
  const { error } = await supabase.rpc('withdraw_offer', { p_order_id: orderId, p_revision: revision });
  return error?.message ?? '';
}

export const OPEN_STATUSES: OrderStatus[] = ['pending', 'accepted'];

export const ORDER_LABEL: Record<OrderStatus, string> = {
  pending: 'Esperando o vendedor',
  accepted: 'Reservado',
  declined: 'Recusado',
  canceled: 'Cancelado',
  done: 'Concluído',
};

/** Texto do botão: produto se compra; comida e serviços se pedem/contratam. */
export function buyVerb(categorySlug?: string | null): string {
  if (categorySlug === 'comida') return 'Pedir';
  const services = ['reformas', 'beleza', 'limpeza', 'fretes', 'conserto', 'aulas', 'festas'];
  if (categorySlug && services.includes(categorySlug)) return 'Contratar';
  return 'Comprar';
}

/** "Hoje", "Amanhã" ou "sex., 12/12" */
export function meetDayLabel(isoDay: string): string {
  const [y, m, d] = isoDay.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  return day.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

export function meetingText(o: Pick<Order, 'meet_place' | 'meet_day' | 'meet_time'>): string {
  if (!o.meet_place || !o.meet_day || !o.meet_time) return '';
  return `${o.meet_place} · ${meetDayLabel(o.meet_day)} às ${o.meet_time}`;
}

/** Dia local no formato AAAA-MM-DD, daqui a `plus` dias. */
export function isoDay(plus = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + plus);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Erro do banco em texto para a pessoa (tira o "P0001:" e afins). */
export function orderError(message: string): string {
  if (/orders|create_order|function .* does not exist|schema cache/i.test(message))
    return 'O botão Comprar ainda está sendo ligado. Tente de novo daqui a pouco.';
  return message;
}

export async function createOrder(listingId: string) {
  const { data, error } = await supabase.rpc('create_order', { p_listing_id: listingId });
  if (error) return { error: orderError(error.message) };
  return { data: data as { order_id: string; conversation_id: string; existing: boolean } };
}

export async function answerOrder(orderId: string, accept: boolean) {
  const { error } = await supabase.rpc('answer_order', { p_order_id: orderId, p_accept: accept });
  return error ? orderError(error.message) : '';
}

export async function setMeeting(orderId: string, place: string, day: string, time: string) {
  const { error } = await supabase.rpc('set_order_meeting', {
    p_order_id: orderId,
    p_place: place,
    p_day: day,
    p_time: time,
  });
  return error ? orderError(error.message) : '';
}

export async function cancelOrder(orderId: string, reason?: string) {
  const { error } = await supabase.rpc('cancel_order', { p_order_id: orderId, p_reason: reason ?? null });
  return error ? orderError(error.message) : '';
}

export async function confirmDone(orderId: string) {
  const { data, error } = await supabase.rpc('confirm_order_done', { p_order_id: orderId });
  return error ? { error: orderError(error.message) } : { result: data as 'waiting' | 'done' };
}
