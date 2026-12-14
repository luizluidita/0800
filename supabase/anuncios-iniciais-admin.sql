-- Tá Fechado: diz quem é o administrador (vê a caixa "Contas iniciais" no app).
-- Troque o e-mail abaixo pelo e-mail com que você entra no app e clique em Run.
insert into public.admins (user_id)
select id from auth.users where email = 'SEU-EMAIL-AQUI'
on conflict (user_id) do nothing;

-- Conferência: deve aparecer o seu e-mail
select u.email from public.admins a join auth.users u on u.id = a.user_id;
