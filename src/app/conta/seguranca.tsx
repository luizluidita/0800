import { TextPage } from '@/components/text-page';

export default function Seguranca() {
  return (
    <TextPage
      intro="No Tá Fechado a venda é combinada direto entre as pessoas. Algumas dicas para negociar com tranquilidade:"
      blocks={[
        {
          title: 'Antes de combinar',
          items: [
            'Converse pelo chat do Tá Fechado. Assim fica tudo registrado.',
            'Veja o perfil e as avaliações de quem vende ou compra.',
            'Desconfie de preço muito abaixo do normal e de pressa demais.',
          ],
        },
        {
          title: 'No encontro',
          items: [
            'Marque em lugar público e movimentado, de dia (shopping, posto, praça).',
            'Vá acompanhado se puder e avise alguém onde vai estar.',
            'Teste o produto antes de pagar. Confira número de série, documentos e nota.',
          ],
        },
        {
          title: 'Pagamento',
          items: [
            'Prefira pagar ou receber na hora da entrega.',
            'Nunca pague adiantado para alguém que você não conhece.',
            'Confira no app do banco se o Pix ou a transferência caiu de verdade. Comprovante por foto pode ser falso.',
            'O Tá Fechado nunca pede senha, código de verificação ou dados de cartão pelo chat.',
          ],
        },
        {
          title: 'Viu algo estranho?',
          text: 'Toque em "Denunciar este anúncio" na página do anúncio. Nossa equipe analisa e pode tirar o anúncio do ar.',
        },
      ]}
    />
  );
}
