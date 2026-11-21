import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';

type Props = { cliente?: string; perguntas?: number; link?: string };
function SatisfacaoLembrete({ cliente, perguntas, link }: Props) {
  return <Html lang="pt-BR"><Head /><Preview>Como está o serviço de locação Norauto? Sua avaliação leva poucos minutos.</Preview>
    <Body style={{ backgroundColor: '#ffffff', fontFamily: 'Nunito, Arial, sans-serif' }}>
      <Container style={{ padding: '28px', maxWidth: '600px' }}>
        <Heading>Norauto — avalie nosso serviço</Heading>
        <Text>{cliente ? `Olá, equipe ${cliente}.` : 'Olá.'} Sua avaliação do serviço de locação ainda está disponível.</Text>
        <Text>São {perguntas ?? 12} perguntas rápidas sobre entrega, veículos, manutenção, atendimento e gestão do contrato. Suas respostas nos ajudam a melhorar.</Text>
        {link ? <Button href={link} style={{ backgroundColor: '#1f2a6b', color: '#ffffff', padding: '12px 20px', borderRadius: '6px', fontWeight: 700 }}>Avaliar agora</Button> : null}
        <Text>Ao abrir, confirme seu e-mail e vá até "Avalie a Norauto". Se já respondeu, desconsidere esta mensagem.</Text>
      </Container>
    </Body></Html>;
}
export const template = {
  component: SatisfacaoLembrete,
  subject: 'Sua avaliação da Norauto está pendente',
  displayName: 'Lembrete de avaliação de satisfação (cliente)',
  previewData: { cliente: 'Hydro', perguntas: 12, link: 'https://norauto-app.lovable.app' },
} satisfies TemplateEntry;
