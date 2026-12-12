import { TextPage } from '@/components/text-page';

export default function Termos() {
  return (
    <TextPage
      intro="Versão de testes. Ao usar o Tá Fechado você concorda com estas regras, que serão revisadas antes do lançamento."
      blocks={[
        {
          title: 'O que é o Tá Fechado',
          text: 'Um espaço para anunciar e encontrar produtos, comida e serviços. A negociação, o pagamento e a entrega são combinados direto entre comprador e vendedor. O Tá Fechado não participa da venda e não garante o negócio.',
        },
        {
          title: 'Sua conta',
          items: [
            'Use dados verdadeiros e cuide do acesso à sua conta.',
            'Você é responsável pelo que anuncia e pelo que escreve no chat.',
          ],
        },
        {
          title: 'Anúncios proibidos',
          items: [
            'Armas, munição e explosivos.',
            'Drogas, remédios controlados e produtos ilegais.',
            'Produtos roubados, falsificados ou piratas.',
            'Animais silvestres ou ameaçados.',
            'Documentos, dados pessoais, contas ou senhas.',
            'Conteúdo adulto, ofensivo ou que incentive violência ou discriminação.',
            'Esquemas de dinheiro fácil, pirâmides e golpes.',
          ],
        },
        {
          title: 'Regras dos anúncios',
          items: [
            'Publicar é grátis; o anúncio fica 30 dias no ar.',
            'Fotos e descrição precisam ser do produto ou serviço real, com preço verdadeiro.',
            'Destaque e subida são pagos e não têm reembolso depois de ativados.',
          ],
        },
        {
          title: 'Denúncias',
          text: 'Anúncios denunciados são analisados e podem ser retirados sem aviso. Contas que quebrarem as regras podem ser bloqueadas.',
        },
      ]}
    />
  );
}
