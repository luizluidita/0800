-- As 16 categorias do 0800 (produtos, comida e serviços)
insert into public.categories (name, slug, icon, sort) values
  ('Eletrônicos', 'eletronicos', '📱', 1),
  ('Móveis e casa', 'casa', '🛋️', 2),
  ('Moda', 'moda', '👕', 3),
  ('Veículos', 'veiculos', '🚗', 4),
  ('Imóveis', 'imoveis', '🏠', 5),
  ('Esportes', 'esportes', '⚽', 6),
  ('Bebês e crianças', 'infantil', '🧸', 7),
  ('Animais', 'animais', '🐶', 8),
  ('Comida', 'comida', '🍔', 9),
  ('Reformas e reparos', 'reformas', '🔨', 10),
  ('Beleza', 'beleza', '💇', 11),
  ('Limpeza e diarista', 'limpeza', '🧹', 12),
  ('Fretes', 'fretes', '🚚', 13),
  ('Conserto de celular e PC', 'conserto', '🛠️', 14),
  ('Aulas', 'aulas', '📚', 15),
  ('Festas e eventos', 'festas', '🎉', 16)
on conflict (slug) do nothing;
