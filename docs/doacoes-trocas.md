# Doações e trocas

## Escopo desta versão

- Tipo de anúncio independente da categoria: Venda (padrão), Doação e Troca.
- A doação é gratuita e a troca não tem preço: o campo numérico interno fica em zero para compatibilidade, mas não aparece ao usuário como R$ 0,00. A descrição de troca informa o que o anunciante aceita.
- Os anúncios anteriores continuam como Venda, sem alteração de valor.
- Filtro e busca salva por tipo; a ordenação e os filtros de preço se aplicam somente às vendas.
- Doações e trocas usam o chat, sem pedido de compra, pagamento nem reserva automática.
- O estado interno `sold` significa anúncio encerrado e aparece como Vendido, Doado ou Trocado, conforme o tipo. O tipo pode ser editado quando não há pedidos de compra anteriores.
- Destaque opcional e demais recursos existentes continuam disponíveis.

## Atualização

Em homologação, aplique `supabase/migrations/20261221210000_listing_types.sql` **depois** das migrações atuais e antes de publicar o novo frontend. Se utilizar `supabase/instalar-tudo.sql` em banco novo, aplique também a migração adicional depois do instalador. Não remova a coluna antes de reverter o frontend. Não é necessário migrar manualmente anúncios antigos.

## Checklist de homologação

- Criar, visualizar e editar uma venda com preço; verificar anúncios anteriores e pedido de compra.
- Criar uma doação gratuita sem campo de preço; conferir feed, favoritos, perfil, chat, compartilhamento e filtro.
- Criar troca com descrição de itens aceitos; conferir que descrição vazia é rejeitada pela UI e banco.
- Confirmar que não há botão Comprar, pagamento ou pedido de compra para doação/troca e que a comunicação via chat funciona.
- Tentar criar pedido de compra para doação/troca diretamente pela RPC com a conta de teste: a transação deve falhar.
- Testar filtro, busca salva (incluindo contador de novidades), preço e ordenação; não misturar itens sem preço com vendas.
- Em duas contas de teste, validar RLS, autorização de alteração e a regra de histórico de pedido; anúncios com pedido não podem mudar de tipo.
- Marcar doação como doada, troca como trocada e venda como vendida; verificar retirada do feed.
- Executar `npx expo lint`, `npx tsc --noEmit` e realizar teste em celular e navegador.

## Integração de branches

A extensão de propostas/negociação de preços deve permitir ofertas somente em anúncios `listing_type = 'sale'`; ao combinar as branches, manter também a proteção de pedidos acima e o campo `listing_type` na consulta do chat.
