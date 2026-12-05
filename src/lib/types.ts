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
};

export const LISTING_SUMMARY_FIELDS = 'id,title,price,city,neighborhood,photos,status,created_at';
