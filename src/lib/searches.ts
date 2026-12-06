import { formatPrice } from './format';
import { supabase } from './supabase';

export type SavedSearch = {
  id: number;
  query: string;
  category_id: number | null;
  city: string | null;
  min_price: number | null;
  max_price: number | null;
  alert: boolean;
  last_seen_at: string;
  category?: { name: string; icon: string } | null;
};

/** Anúncios novos que combinam com a busca desde a última vez que a pessoa abriu. */
export async function countNew(s: SavedSearch): Promise<number> {
  let q = supabase
    .from('listings')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'active')
    .gt('bumped_at', s.last_seen_at);
  const term = s.query.replace(/[,()%*]/g, ' ').trim();
  if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
  if (s.category_id) q = q.eq('category_id', s.category_id);
  if (s.city) q = q.ilike('city', `%${s.city}%`);
  if (s.min_price != null) q = q.gte('price', s.min_price);
  if (s.max_price != null) q = q.lte('price', s.max_price);
  const { count } = await q;
  return count ?? 0;
}

export function describeSearch(s: SavedSearch): string {
  const parts = [
    s.query ? `"${s.query}"` : 'Tudo',
    s.category ? `${s.category.icon} ${s.category.name}` : null,
    s.city || null,
    s.min_price != null || s.max_price != null
      ? `${s.min_price != null ? formatPrice(s.min_price) : 'R$ 0'} a ${s.max_price != null ? formatPrice(s.max_price) : '...'}`
      : null,
  ];
  return parts.filter(Boolean).join(' · ');
}

