import { useLocalSearchParams } from 'expo-router';

import { ListingForm } from '@/components/listing-form';

export default function EditarAnuncio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ListingForm editId={id} />;
}
