export type Category = { id: number; name: string; slug: string; icon: string };

export type ListingStatus = 'active' | 'paused' | 'sold';

export type ListingSummary = {
  id: string;
  title: string;
  price: number;
  city: string;
  neighborhood: string | null;
  photos: string[];
  status: ListingStatus;
  created_at: string;
  expires_at: string;
  featured_until: string | null;
  reserved_at?: string | null;
};

export const LISTING_SUMMARY_FIELDS =
  'id,title,price,city,neighborhood,photos,status,created_at,expires_at,featured_until,reserved_at';

/** Planos de destaque e subida (preços do plano do Tá Fechado). */
export const FEATURE_PLANS = [
  { days: 7, price: 4.9 },
  { days: 15, price: 8.9 },
  { days: 30, price: 14.9 },
] as const;
export const BUMP_PRICE = 0.99;

/** Destaque pago com Pix tem 20% de desconto (o servidor cobra este mesmo valor). */
export const PIX_FEATURE_DISCOUNT = 0.2;
export function pixFeaturePrice(price: number): number {
  return Math.round(price * (1 - PIX_FEATURE_DISCOUNT) * 100) / 100;
}

export function isExpired(l: Pick<ListingSummary, 'expires_at'>): boolean {
  return new Date(l.expires_at).getTime() <= Date.now();
}

export function isFeatured(l: Pick<ListingSummary, 'featured_until'>): boolean {
  return !!l.featured_until && new Date(l.featured_until).getTime() > Date.now();
}

export function daysLeft(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}
