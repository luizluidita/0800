# 0800 (nome provisório)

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
(`.github/workflows/pages.yml`, branch `gh-pages`). O endereço e a chave do Supabase em nuvem vêm das
variáveis do repositório `SUPABASE_URL` e `SUPABASE_KEY` (Settings > Secrets and variables > Actions > Variables).
A chave usada é a pública (anon/publishable); nunca coloque a chave secreta (service_role) aqui.
