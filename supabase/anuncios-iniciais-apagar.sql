-- Tá Fechado: esconder ou apagar os anúncios iniciais (contas inventadas).
-- Rode SÓ a parte que quiser, selecionando as linhas no SQL Editor antes de clicar em Run.

-- 1) ESCONDER todos (dá para voltar com a parte 2). As conversas continuam guardadas.
update public.listings set status = 'paused' where is_seed and status = 'active';

-- 2) MOSTRAR de novo
-- update public.listings set status = 'active' where is_seed and status = 'paused';

-- 3) APAGAR DE VEZ contas, anúncios e conversas iniciais (não tem volta)
-- delete from auth.users where id in (select id from public.profiles where is_seed);

-- Para números do app sem as contas iniciais, filtre assim:
--   select count(*) from public.listings where not is_seed;
--   select count(*) from public.profiles where not is_seed;
