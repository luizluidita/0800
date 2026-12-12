# Tá Fechado

App de anúncios de compra e venda, feito com Expo (React Native + web) e Supabase.

## Rodar no PC

```bash
npm install
cp .env.example .env   # preencha a chave do Supabase
npx expo start --web
```

Supabase local: `npx supabase start` aplica `supabase/migrations` e `supabase/seed.sql`.

## Link de teste

Cada envio para a branch `main` gera a versão web e publica no GitHub Pages
(`.github/workflows/pages.yml`, branch `gh-pages`) em https://tafechado.app (arquivo CNAME; o link antigo luizluidita.github.io/0800 leva ao novo). O endereço e a chave pública do Supabase em nuvem ficam em `.env.production`.
A chave usada é a pública (publishable/anon); nunca coloque a chave secreta (service_role) aqui.

## Banco na nuvem

Num projeto Supabase novo, cole `supabase/instalar-tudo.sql` no SQL Editor e clique em Run.
