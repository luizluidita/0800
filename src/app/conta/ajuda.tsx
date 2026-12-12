import { TextPage } from '@/components/text-page';

export default function Ajuda() {
  return (
    <TextPage
      blocks={[
        {
          title: 'Quanto custa anunciar?',
          text: 'Publicar é grátis e sem limite. Você só paga se quiser destacar (a partir de R$ 4,90 por 7 dias, ou R$ 3,92 com Pix, 20% de desconto) ou subir o anúncio para o topo (R$ 0,99).',
        },
        {
          title: 'Quanto tempo o anúncio fica no ar?',
          text: '30 dias. Depois ele vai para "Expirados" em Conta › Meus anúncios, e você pode tocar em "Renovar grátis" para mais 30 dias. Renovar não custa nada.',
        },
        {
          title: 'Como edito, pauso ou apago um anúncio?',
          text: 'Em Conta › Meus anúncios, toque nos três pontinhos do anúncio. Também dá para editar pela página do próprio anúncio.',
        },
        {
          title: 'Como recebo o pagamento?',
          text: 'Comprador e vendedor combinam entre si, pelo chat: entrega em mãos e pagamento na hora, em Pix ou dinheiro. O Tá Fechado não cobra nada sobre a venda. Veja o passo a passo em Conta › Como funciona a compra e venda.',
        },
        {
          title: 'Como funcionam as avaliações?',
          text: 'Quando o vendedor marca o anúncio como vendido, quem conversou pelo chat pode avaliar a outra pessoa, de 1 a 5 estrelas.',
        },
        {
          title: 'O que são buscas salvas?',
          text: 'No Início, faça uma busca e toque em "Salvar busca". Em Conta › Buscas salvas você vê quantos anúncios novos apareceram.',
        },
        {
          title: 'Como instalo o app no celular?',
          items: [
            'Android (Chrome): abra o site, toque nos 3 pontinhos e em "Instalar app".',
            'iPhone (Safari): toque em Compartilhar e em "Adicionar à Tela de Início".',
          ],
        },
        {
          title: 'Ainda precisa de ajuda?',
          text: 'Toque em Conta › Fale conosco, escolha o assunto (reclamação, sugestão, problema com pagamento...) e escreva. A resposta aparece na mesma tela.',
        },
      ]}
    />
  );
}
