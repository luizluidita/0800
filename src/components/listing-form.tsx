import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Chip, colors, Field, Loading } from '@/components/ui';
import { useUserId } from '@/lib/auth';
import { parsePrice } from '@/lib/format';
import { photoUrl, PHOTO_BUCKET, supabase } from '@/lib/supabase';
import { LISTING_TYPES, type Category, type ListingType } from '@/lib/types';

const MAX_PHOTOS = 6;

/** Foto já enviada (path) ou nova, ainda só no aparelho (uri). */
type Photo = { uri: string; path?: string };

/** Diminui a foto no próprio celular antes de enviar (economiza internet e espaço). */
async function compress(uri: string) {
  const out = await manipulateAsync(uri, [{ resize: { width: 1280 } }], {
    compress: 0.7,
    format: SaveFormat.JPEG,
  });
  return out.uri;
}

/** Formulário de anúncio: cria um novo ou edita um existente (editId). */
export function ListingForm({ editId }: { editId?: string }) {
  const userId = useUserId();
  const [ready, setReady] = useState(!editId);
  const [categories, setCategories] = useState<Category[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [listingType, setListingType] = useState<ListingType>('sale');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [condition, setCondition] = useState<'new' | 'used'>('used');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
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
    if (editId) {
      supabase
        .from('listings')
        .select('title,description,price,listing_type,category_id,condition,city,neighborhood,photos')
        .eq('id', editId)
        .single()
        .then(({ data, error }) => {
          if (error || !data) {
            setMessage('Não deu para abrir este anúncio.');
          } else {
            setTitle(data.title);
            setDescription(data.description ?? '');
            setListingType(data.listing_type as ListingType);
            setPrice(data.listing_type === 'sale' ? String(data.price).replace('.', ',') : '');
            setCategoryId(data.category_id);
            setCondition(data.condition);
            setCity(data.city);
            setNeighborhood(data.neighborhood ?? '');
            setPhotos((data.photos as string[]).map((p) => ({ uri: photoUrl(p) ?? '', path: p })));
          }
          setReady(true);
        });
    } else if (userId) {
      supabase
        .from('profiles')
        .select('city')
        .eq('id', userId)
        .single()
        .then(({ data }) => data?.city && setCity((c) => c || data.city));
    }
  }, [userId, editId]);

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
    setPhotos((p) => [...p, ...compressed.map((uri) => ({ uri }))].slice(0, MAX_PHOTOS));
  }

  function removePhoto(i: number) {
    const p = photos[i];
    if (p?.path) setRemoved((r) => [...r, p.path!]);
    setPhotos((list) => list.filter((_, j) => j !== i));
  }

  async function save() {
    setMessage('');
    const value = listingType === 'sale' ? parsePrice(price) : 0;
    if (!userId) return;
    if (title.trim().length < 3) return setMessage('Escreva um título com pelo menos 3 letras.');
    if (value === null || (listingType === 'sale' && (price.includes('-') || value < 0 || value > 9999999999.99)))
      return setMessage('Informe um preço válido em reais.');
    if (listingType === 'trade' && !description.trim()) return setMessage('Descreva o produto e o que aceita em troca.');
    if (description.trim().length > 4000) return setMessage('A descrição deve ter até 4.000 caracteres.');
    if (!categoryId) return setMessage('Escolha uma categoria.');
    if (!city.trim()) return setMessage('Informe a cidade.');

    setSaving(true);
    try {
      const paths: string[] = [];
      for (const [i, photo] of photos.entries()) {
        if (photo.path) {
          paths.push(photo.path);
          continue;
        }
        const body = await (await fetch(photo.uri)).arrayBuffer();
        const path = `${userId}/${Date.now()}-${i}.jpg`;
        const { error } = await supabase.storage
          .from(PHOTO_BUCKET)
          .upload(path, body, { contentType: 'image/jpeg' });
        if (error) throw error;
        paths.push(path);
      }

      const fields = {
        title: title.trim(),
        description: description.trim(),
        price: value,
        listing_type: listingType,
        category_id: categoryId,
        condition,
        city: city.trim(),
        neighborhood: neighborhood.trim() || null,
        photos: paths,
      };

      if (editId) {
        const { error } = await supabase.from('listings').update(fields).eq('id', editId);
        if (error) throw error;
        if (removed.length) await supabase.storage.from(PHOTO_BUCKET).remove(removed);
        // Mostra que salvou antes de voltar
        setSaved(true);
        setTimeout(() => (router.canGoBack() ? router.back() : router.replace(`/anuncio/${editId}` as never)), 900);
        return;
      }

      const { data, error } = await supabase
        .from('listings')
        .insert({ user_id: userId, ...fields })
        .select('id')
        .single();
      if (error) throw error;

      setPhotos([]);
      setTitle('');
      setDescription('');
      setPrice('');
      setListingType('sale');
      setNeighborhood('');
      setCategoryId(null);
      router.push(`/anuncio/${data.id}?novo=1` as never);
    } catch (e) {
      setMessage(`Não deu para salvar: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  if (!ready) return <Loading />;

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.section}>Fotos ({photos.length}/{MAX_PHOTOS})</Text>
      <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
        {photos.map((p, i) => (
          <Pressable key={p.uri} onLongPress={() => removePhoto(i)}>
            <Image source={{ uri: p.uri }} style={styles.thumb} />
            <Pressable
              onPress={() => removePhoto(i)}
              accessibilityLabel="Remover foto"
              style={styles.removeBtn}
              hitSlop={8}>
              <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 14 }}>✕</Text>
            </Pressable>
          </Pressable>
        ))}
      </ScrollView>
      {photos.length < MAX_PHOTOS && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="📷 Câmera" variant="outline" onPress={() => addPhotos(true)} style={{ flex: 1 }} />
          <Button title="🖼️ Galeria" variant="outline" onPress={() => addPhotos(false)} style={{ flex: 1 }} />
        </View>
      )}

      <Text style={styles.section}>Tipo de anúncio</Text>
      <View style={styles.wrap}>
        {LISTING_TYPES.map((t) => (
          <Chip key={t.value} label={t.label} selected={listingType === t.value} onPress={() => { setListingType(t.value); setMessage(''); }} />
        ))}
      </View>
      <Field label="Título" value={title} onChangeText={setTitle} maxLength={90} placeholder="Ex.: Bicicleta aro 29" />
      <Field
        label={listingType === 'trade' ? 'Descrição e o que aceita em troca' : 'Descrição'}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={4000}
        style={[styles.multiline]}
        placeholder={listingType === 'trade' ? 'Descreva o item e o que procura em troca.' : 'Estado, tempo de uso, defeitos, o que acompanha...'}
      />
      {listingType === 'sale' ? (
        <Field label="Preço (R$)" value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="0,00" />
      ) : (
        <Text style={styles.hint}>{listingType === 'donation' ? 'Doação gratuita, sem cobrança ao interessado.' : 'Combine os itens da troca pelo chat, sem informar preço.'}</Text>
      )}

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
      {saved && <Text style={{ color: colors.ok, fontWeight: '700' }}>✅ Alterações salvas!</Text>}
      <Button title={editId ? 'Salvar alterações' : 'Publicar anúncio'} onPress={save} loading={saving} />
      {!editId && (
        <Text style={styles.hint}>Publicar é grátis. O anúncio fica no ar por 30 dias.</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  section: { fontSize: 14, fontWeight: '600', color: colors.text },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  thumb: { width: 90, height: 90, borderRadius: 8, backgroundColor: colors.border },
  removeBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(11,27,51,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
