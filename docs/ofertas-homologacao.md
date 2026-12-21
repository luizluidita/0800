# Ofertas e contrapropostas — homologação

A oferta é iniciada pelo comprador no chat de um anúncio real, ativo, sem reserva,
e reutiliza o pedido de compra existente. Quem recebe pode aceitar, recusar ou
contrapropor. O valor negociado fica em orders.price e a aceitação reserva o
anúncio; não muda o preço anunciado nem cobra dinheiro pelo aplicativo. O chat
registra cada passo como uma mensagem de pedido.

Instale primeiro a migration `20261221193000_ofertas.sql` no Supabase de
homologação depois das anteriores (inclusive a migration de anúncios iniciais `20261213200000_anuncios_iniciais.sql`), ou use `supabase/instalar-tudo.sql` para um
banco novo. Só depois publique a interface atualizada. Clientes antigos continuam
respondendo pedidos comuns; propostas negociadas exigem a interface atualizada.
Contas iniciais fictícias são excluídas da negociação.

## Checklist de verificação (não executar em produção)
- Comprador A abre chat de anúncio de vendedor B e envia R$ 150,00. B vê no chat,
  no alerta e em Recebidos. Comprador A não pode aceitar sua própria oferta.
- B contrapropõe R$ 170,00. A vê no chat e em Minhas compras. A aceita; confira
  orders.price=170, status accepted e listings.reserved_at preenchido.
- Confira que o preço público do anúncio não mudou. Fluxo de entrega,
  desistência/reserva e conclusão continua funcionando.
- Repetir em outro anúncio recusando a proposta, fazendo nova oferta e respondendo
  após uma contraproposta. Retire a proposta pelo autor; a retirada de uma revisão antiga não pode cancelar uma reserva. Uma revisão antiga não pode ser aceita ou recusada.
- Duas conversas concorrendo pelo mesmo anúncio: apenas um pedido aceito; outro
  recebe erro. Anúncio vendido, pausado, expirado ou reservado não permite
  iniciar/counter/aceitar oferta. Conta seed não permite iniciar/counter.
- Anônimo, usuário alheio e autor da proposta não conseguem aceitar nem
  modificar pedido. Nenhum usuário tem DML direto em orders.
- Valores 0, negativos, letras, NaN, Infinity, mais de 2 decimais ou acima de
  R$ 999.999.999,99 são recusados; vírgula ou ponto decimal é aceito.
- Executar `npx expo lint`, `npx tsc --noEmit` e validar web/Android/iOS
  antes do merge. Testar pedidos convencionais anteriores à migration.
