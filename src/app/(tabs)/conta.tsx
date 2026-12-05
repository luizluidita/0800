import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { ListingCard } from '@/components/listing-card';
import { Button, colors, Empty, Field } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { LISTING_SUMMARY_FIELDS, type ListingSummary } from '@/lib/types';

export default function Conta() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [mine, setMine] = useState<ListingSummary[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      supabase
        .from('profiles')
        .select('name,city,phone')
        .eq('id', userId)
        .single()
        .then(({ data }) => {
          setName(data?.name ?? '');
          setCity(data?.city ?? '');
          setPhone(data?.phone ?? '');
        });
      supabase
        .from('listings')
        .select(LISTING_SUMMARY_FIELDS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .then(({ data }) => setMine((data as ListingSummary[]) ?? []));
    }, [userId]),
  );

  async function save() {
    if (!userId) return;
    setSaving(true);
    await supabase
      .from('profiles')
      .update({ name: name.trim(), city: city.trim() || null, phone: phone.trim() || null })
      .eq('id', userId);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <FlatList
      data={mine}
      keyExtractor={(i) => i.id}
      renderItem={({ item }) => <ListingCard item={item} />}
      ListEmptyComponent={<Empty>Você ainda não publicou anúncios.</Empty>}
      ListHeaderComponent={
        <View style={styles.box}>
          <Text style={styles.email}>{session?.user.email}</Text>
          <Field label="Nome" value={name} onChangeText={setName} />
          <Field label="Cidade" value={city} onChangeText={setCity} />
          <Field label="Telefone (opcional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Button title={saved ? 'Salvo ✓' : 'Salvar perfil'} onPress={save} loading={saving} />
          <Button title="Sair da conta" variant="outline" onPress={() => supabase.auth.signOut()} />
          <Text style={styles.section}>Meus anúncios</Text>
        </View>
      }
      contentContainerStyle={{ paddingBottom: 24 }}
    />
  );
}

const styles = StyleSheet.create({
  box: { padding: 16, gap: 12 },
  email: { color: colors.muted },
  section: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 12 },
});
