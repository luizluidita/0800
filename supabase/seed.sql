-- Categorias iniciais (roda em "npx supabase db reset")
insert into public.categories (name, slug, icon, sort) values
  ('Celulares e telefonia', 'celulares', '📱', 1),
  ('Eletrônicos e informática', 'eletronicos', '💻', 2),
  ('Casa, móveis e decoração', 'casa', '🛋️', 3),
  ('Eletrodomésticos', 'eletrodomesticos', '🧺', 4),
  ('Moda e beleza', 'moda', '👕', 5),
  ('Esportes e lazer', 'esportes', '⚽', 6),
  ('Infantil', 'infantil', '🧸', 7),
  ('Autos e peças', 'autos', '🚗', 8),
  ('Ferramentas e construção', 'ferramentas', '🔧', 9),
  ('Animais de estimação', 'animais', '🐶', 10),
  ('Música e hobbies', 'hobbies', '🎸', 11),
  ('Outros', 'outros', '📦', 99)
on conflict (slug) do nothing;
