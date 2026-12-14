"""Gera supabase/anuncios-iniciais-dados.sql a partir de dados.py e fotos.json."""
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
from dados import L, SELLERS  # noqa: E402

BASE = 'https://tafechado.app/iniciais/'
fotos = {}
if os.path.exists(os.path.join(os.path.dirname(__file__), 'fotos.json')):
    fotos = json.load(open(os.path.join(os.path.dirname(__file__), 'fotos.json')))

random.seed(42)


def q(s):
    return "'" + str(s).replace("'", "''") + "'"


def uid(kind, n):
    # 5eed0000-...: contas iniciais; 5eed1000-...: anúncios iniciais
    return f"5eed{kind}000-0000-4000-8000-{n:012d}"


out = []
out.append("""-- Tá Fechado: cria as contas e os anúncios iniciais (inventados).
-- Antes, rode a migração 20261213200000_anuncios_iniciais.sql (ou atualizar-anuncios-iniciais.sql).
-- Pode rodar mais de uma vez: o que já existe não é duplicado.
-- As contas não têm senha e ficam bloqueadas: ninguém entra nelas.
begin;
""")

# idade de cada conta: um pouco antes do anúncio mais antigo dela
age = {i + 1: s[3] for i, s in enumerate(SELLERS)}
for x in L:
    age[x[0]] = max(age[x[0]], x[7] + 1)

out.append("-- ========== CONTAS ==========")
for i, (name, hood, city, _) in enumerate(SELLERS, start=1):
    u = uid('0', i)
    meta = json.dumps({'name': name, 'city': city}, ensure_ascii=False)
    out.append(
        "insert into auth.users (instance_id, id, aud, role, email, encrypted_password, "
        "confirmation_token, recovery_token, email_change_token_new, email_change, "
        "raw_app_meta_data, raw_user_meta_data, banned_until, created_at, updated_at) values ("
        f"'00000000-0000-0000-0000-000000000000', '{u}', 'authenticated', 'authenticated', "
        f"'inicial{i:02d}@contas-iniciais.invalid', '', '', '', '', '', "
        "'{\"provider\":\"inicial\",\"providers\":[]}', "
        f"{q(meta)}, '2999-01-01', now() - interval '{age[i]} days', now()) on conflict (id) do nothing;"
    )
out.append("""
-- O perfil é criado sozinho ao criar a conta; aqui ele recebe a marca de inicial, a cidade e a data
""")
for i, (name, hood, city, _) in enumerate(SELLERS, start=1):
    out.append(
        f"insert into public.profiles (id, name, city) values ('{uid('0', i)}', {q(name)}, {q(city)}) on conflict (id) do nothing;"
    )
    out.append(
        f"update public.profiles set is_seed = true, name = {q(name)}, city = {q(city)}, "
        f"created_at = now() - interval '{age[i]} days' where id = '{uid('0', i)}';"
    )

out.append("\n-- ========== ANÚNCIOS ==========")
for n, (seller, cat, title, desc, price, cond, hood, days) in enumerate(L, start=1):
    s = SELLERS[seller - 1]
    city = s[2]
    hood = hood or s[1]
    hours = random.randint(1, 20)
    created = f"now() - interval '{days} days {hours} hours'"
    ph = fotos.get(str(n), [])
    photos = "array[" + ", ".join(q(BASE + p) for p in ph) + "]::text[]" if ph else "'{}'::text[]"
    views = random.randint(5, 40) + days * random.randint(2, 6)
    out.append(
        "insert into public.listings (id, user_id, category_id, title, description, price, condition, city, neighborhood, "
        "photos, status, created_at, bumped_at, expires_at, views, is_seed) "
        f"select '{uid('1', n)}', '{uid('0', seller)}', c.id, {q(title)}, {q(desc)}, {price}, '{cond}', {q(city)}, {q(hood)}, "
        f"{photos}, 'active', {created}, {created}, {created} + interval '90 days', {views}, true "
        f"from public.categories c where c.slug = '{cat}' on conflict (id) do nothing;"
    )

out.append("""
-- Garante a marca em tudo (se a coluna is_seed foi criada depois)
update public.listings set is_seed = true where user_id in (select id from public.profiles where is_seed);

commit;

-- Conferência: deve mostrar 25 contas e 101 anúncios
select (select count(*) from public.profiles where is_seed) as contas_iniciais,
       (select count(*) from public.listings where is_seed) as anuncios_iniciais;
""")

dest = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'supabase', 'anuncios-iniciais-dados.sql')
open(dest, 'w').write("\n".join(out) + "\n")
print('ok', dest, len(L))
