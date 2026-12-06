import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useUserId } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

import { Button, colors } from './ui';

/** No chat de um anúncio vendido: deixa comprador e vendedor se avaliarem (uma vez cada). */
export function ReviewBox({ conversationId }: { conversationId: string }) {
  const userId = useUserId();
  const [info, setInfo] = useState<{ listingId: string; otherId: string; otherName: string } | null>(null);
  const [done, setDone] = useState(false);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userId) return;
    (async () => {
      const { data } = await supabase
        .from('conversations')
        .select(
          'listing_id,buyer_id,seller_id,listing:listings(status),' +
            'buyer:profiles!conversations_buyer_id_fkey(name),seller:profiles!conversations_seller_id_fkey(name)',
        )
        .eq('id', conversationId)
        .maybeSingle();
      const c = data as unknown as {
        listing_id: string;
        buyer_id: string;
        seller_id: string;
        listing: { status: string } | null;
        buyer: { name: string } | null;
        seller: { name: string } | null;
      } | null;
      if (!c || c.listing?.status !== 'sold') return;
      const iAmBuyer = c.buyer_id === userId;
      const { count } = await supabase
        .from('reviews')
        .select('id', { count: 'exact', head: true })
        .eq('listing_id', c.listing_id)
        .eq('reviewer_id', userId);
      setDone((count ?? 0) > 0);
      setInfo({
        listingId: c.listing_id,
        otherId: iAmBuyer ? c.seller_id : c.buyer_id,
        otherName: (iAmBuyer ? c.seller?.name : c.buyer?.name) || (iAmBuyer ? 'o vendedor' : 'o comprador'),
      });
    })();
  }, [conversationId, userId]);

  if (!info) return null;
  if (done)
    return (
      <View style={styles.box}>
        <Text style={styles.text}>Obrigado! Sua avaliação foi enviada. ⭐</Text>
      </View>
    );

  async function send() {
    if (!info || !stars) return;
    setSaving(true);
    const { error } = await supabase.from('reviews').insert({
      listing_id: info.listingId,
      reviewed_id: info.otherId,
      rating: stars,
      comment: comment.trim() || null,
    });
    setSaving(false);
    if (error) setError(error.message);
    else setDone(true);
  }

  return (
    <View style={styles.box}>
      <Text style={styles.text}>Negócio feito! Como foi com {info.otherName}?</Text>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => setStars(n)} accessibilityLabel={`${n} estrelas`} hitSlop={4}>
            <Text style={{ fontSize: 30, color: n <= stars ? '#F5A524' : colors.border }}>★</Text>
          </Pressable>
        ))}
      </View>
      {stars > 0 && (
        <>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Comentário (opcional)"
            placeholderTextColor={colors.muted}
            maxLength={500}
            style={styles.input}
          />
          <Button title="Enviar avaliação" onPress={send} loading={saving} />
        </>
      )}
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { margin: 12, padding: 14, gap: 10, borderRadius: 14, backgroundColor: colors.primarySoft },
  text: { color: colors.text, fontWeight: '700', fontSize: 15 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    color: colors.text,
  },
});
