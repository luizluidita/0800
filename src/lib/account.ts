import { supabase } from './supabase';
import { isExpired, isFeatured, type ListingSummary } from './types';

export type ProfileSummary = { rating: number | null; reviews: number; sold: number; active: number };

export async function getProfileSummary(userId: string): Promise<ProfileSummary> {
  const { data } = await supabase.rpc('profile_summary', { p_user_id: userId }).maybeSingle();
  const d = (data ?? {}) as Partial<Record<keyof ProfileSummary, number | string | null>>;
  return {
    rating: d.rating == null ? null : Number(d.rating),
    reviews: Number(d.reviews ?? 0),
    sold: Number(d.sold ?? 0),
    active: Number(d.active ?? 0),
  };
}

export type ListingStats = { views: number; favorites: number; contacts: number };

export async function getMyStats(): Promise<Record<string, ListingStats>> {
  const { data } = await supabase.rpc('my_listing_stats');
  const out: Record<string, ListingStats> = {};
  for (const r of (data ?? []) as { listing_id: string; views: number; favorites: number; contacts: number }[]) {
    out[r.listing_id] = { views: Number(r.views), favorites: Number(r.favorites), contacts: Number(r.contacts) };
  }
  return out;
}

export type Bucket = 'publicados' | 'expirados' | 'vendidos';

/** Em qual aba de "Meus anúncios" o anúncio aparece. */
export function bucketOf(l: ListingSummary): Bucket {
  if (l.status === 'sold' || l.status === 'paused') return 'vendidos';
  return isExpired(l) ? 'expirados' : 'publicados';
}

export function countFeatured(list: ListingSummary[]): number {
  return list.filter((l) => l.status === 'active' && !isExpired(l) && isFeatured(l)).length;
}

export function ratingText(s: ProfileSummary): string {
  const sold = `${s.sold} ${s.sold === 1 ? 'negócio concluído' : 'negócios concluídos'}`;
  if (!s.reviews || s.rating == null) return `Ainda sem avaliações · ${sold}`;
  return `★ ${s.rating.toFixed(1).replace('.', ',')} (${s.reviews}) · ${sold}`;
}
