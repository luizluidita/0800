-- Cria perfil para quem entrou antes do banco existir (ex.: login Google feito antes do SQL)
insert into public.profiles (id, name)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- Deixa o próprio usuário criar o perfil dele, se faltar (o app faz isso sozinho ao entrar)
create policy "usuário cria o próprio perfil" on public.profiles for insert
  with check ((select auth.uid()) = id);
