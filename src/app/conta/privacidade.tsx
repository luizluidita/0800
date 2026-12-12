import { TextPage } from '@/components/text-page';

export default function Privacidade() {
  return (
    <TextPage
      intro="Versão de testes. Este texto resume como o Tá Fechado trata seus dados e será revisado antes do lançamento."
      blocks={[
        {
          title: 'O que guardamos',
          items: [
            'Seu e-mail e o nome que vem da conta Google ou que você escreve.',
            'Cidade e telefone, só se você preencher.',
            'Seus anúncios, fotos, favoritos, buscas salvas, conversas e avaliações.',
            'Números de uso, como visitas aos anúncios.',
          ],
        },
        {
          title: 'O que fica público',
          text: 'Nome, cidade, data de entrada, avaliações e anúncios no ar. Seu e-mail e telefone não aparecem para os outros, a não ser que você escreva no anúncio ou no chat.',
        },
        {
          title: 'Para que usamos',
          text: 'Para o app funcionar: mostrar anúncios, levar mensagens, calcular desempenho e evitar golpes. Não vendemos seus dados.',
        },
        {
          title: 'Onde ficam',
          text: 'Em servidores do Supabase, com acesso protegido. As preferências de tema e idioma ficam só no seu aparelho.',
        },
        {
          title: 'Seus direitos',
          text: 'Você pode corrigir seus dados em Conta › Minha conta e apagar tudo em "Excluir conta".',
        },
      ]}
    />
  );
}
