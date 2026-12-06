import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Chip, colors, Field } from '@/components/ui';
import { useUserId } from '@/lib/auth';
import { parsePrice } from '@/lib/format';
import { PHOTO_BUCKET, supabase } from '@/lib/supabase';
import type { Category } from '@/lib/types';

const MAX_PHOTOS = 6;

/** Diminui a foto no próprio celular antes de enviar (economiza internet e espaço). */
async function compress(uri: string) {
  const out = await manipulateAsync(uri, [{ resize: { width: 1280 } }], {
    compress: 0.7,
    format: SaveFormat.JPEG,
  });
  return out.uri;
}

export default function Anunciar() {
  const userId = useUserId();
  const [categories, setCategories] = useState<Category[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [condition, setCondition] = useState<'new' | 'used'>('used');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [categoriesError, setCategoriesError] = useState('');

  useEffect(() => {
    supabase
      .from('categories')
      .select('id,name,slug,icon')
      .order('sort')
      .then(({ data, error }) => {
        setCategories(data ?? []);
        if (error) setCategoriesError(`Não deu para carregar as categorias: ${error.message}`);
        else if (!data?.length) setCategoriesError('Nenhuma categoria cadastrada ainda.');
      });
    if (userId) {
      supabase
        .from('profiles')
        .select('city')
        .eq('id', userId)
        .single()
        .then(({ data }) => data?.city && setCity((c) => c || data.city));
    }
  }, [userId]);

  async function addPhotos(fromCamera: boolean) {
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 1,
      allowsMultipleSelection: !fromCamera,
      selectionLimit: MAX_PHOTOS - photos.length,
    };
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setMessage('Sem permissão para usar a câmera.');
        return;
      }
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled) return;
    const compressed = await Promise.all(result.assets.map((a) => compress(a.uri)));
    setPhotos((p) => [...p, ...compressed].slice(0, MAX_PHOTOS));
  }

  async function publish() {
    setMessage('');
    const value = parsePrice(price);
    if (!userId) return;
    if (title.trim().length < 3) return setMessage('Escreva um título com pelo menos 3 letras.');
    if (value === null) return setMessage('Informe o preço.');
    if (!categoryId) return setMessage('Escolha uma categoria.');
    if (!city.trim()) return setMessage('Informe a cidade.');

    setSaving(true);
    try {
      const paths: string[] = [];
      for (const [i, uri] of photos.entries()) {
        const body = await (await fetch(uri)).arrayBuffer();
        const path = `${userId}/${Date.now()}-${i}.jpg`;
        const { error } = await supabase.storage
          .from(PHOTO_BUCKET)
          .upload(path, body, { contentType: 'image/jpeg' });
        if (error) throw error;
        paths.push(path);
      }

      const { data, error } = await supabase
        .from('listings')
        .insert({
          user_id: userId,
          title: title.trim(),
          description: description.trim(),
          price: value,
          category_id: categoryId,
          condition,
          city: city.trim(),
          neighborhood: neighborhood.trim() || null,
          photos: paths,
        })
        .select('id')
        .single();
      if (error) throw error;

      setPhotos([]);
      setTitle('');
      setDescription('');
      setPrice('');
      setNeighborhood('');
      router.push(`/anuncio/${data.id}`);
    } catch (e) {
      setMessage(`Não deu para publicar: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.section}>Fotos ({photos.length}/{MAX_PHOTOS})</Text>
      <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
        {photos.map((uri, i) => (
          <Pressable key={uri} onLongPress={() => setPhotos((p) => p.filter((_, j) => j !== i))}>
            <Image source={{ uri }} style={styles.thumb} />
          </Pressable>
        ))}
      </ScrollView>
      {photos.length > 0 && <Text style={styles.hint}>Segure uma foto para remover.</Text>}
      {photos.length < MAX_PHOTOS && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="📷 Câmera" variant="outline" onPress={() => addPhotos(true)} style={{ flex: 1 }} />
          <Button title="🖼️ Galeria" variant="outline" onPress={() => addPhotos(false)} style={{ flex: 1 }} />
        </View>
      )}

      <Field label="Título" value={title} onChangeText={setTitle} maxLength={90} placeholder="Ex.: Bicicleta aro 29" />
      <Field
        label="Descrição"
        value={description}
        onChangeText={setDescription}
        multiline
        style={[styles.multiline]}
        placeholder="Estado, tempo de uso, defeitos, o que acompanha..."
      />
      <Field label="Preço (R$)" value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="0,00" />

      <Text style={styles.section}>Categoria</Text>
      {!!categoriesError && <Text style={{ color: colors.danger }}>{categoriesError}</Text>}
      <View style={styles.wrap}>
        {categories.map((c) => (
          <Chip
            key={c.id}
            label={`${c.icon} ${c.name}`}
            selected={categoryId === c.id}
            onPress={() => setCategoryId(c.id)}
          />
        ))}
      </View>

      <Text style={styles.section}>Condição</Text>
      <View style={styles.wrap}>
        <Chip label="Usado" selected={condition === 'used'} onPress={() => setCondition('used')} />
        <Chip label="Novo" selected={condition === 'new'} onPress={() => setCondition('new')} />
      </View>

      <Field label="Cidade" value={city} onChangeText={setCity} />
      <Field label="Bairro (opcional)" value={neighborhood} onChangeText={setNeighborhood} />

      {!!message && <Text style={{ color: colors.danger }}>{message}</Text>}
      <Button title="Publicar anúncio" onPress={publish} loading={saving} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  section: { fontSize: 14, fontWeight: '600', color: colors.text },
  hint: { fontSize: 12, color: colors.muted },
  thumb: { width: 90, height: 90, borderRadius: 8, backgroundColor: colors.border },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  multiline: {
    minHeight: 110,
    textAlignVertical: 'top',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
  },
});
