import { Body, Container, Head, Heading, Html, Preview, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';

type Props = { nome?: string; dia?: string };
function AniversarioLembrete({ nome, dia }: Props) {
  return <Html lang="pt-BR"><Head /><Preview>Aniversário de {nome ?? 'colaborador'} — {dia ?? ''}</Preview>
    <Body style={{ backgroundColor: '#ffffff', fontFamily: 'Nunito, Arial, sans-serif' }}>
      <Container style={{ padding: '28px', maxWidth: '600px' }}>
        <Heading>Norauto — aniversariante</Heading>
        <Text><b>{nome ?? 'Colaborador'}</b> — dia {dia ?? ''}.</Text>
        <Text>Publicar card de felicitação.</Text>
      </Container>
    </Body></Html>;
}
export const template = {
  component: AniversarioLembrete,
  subject: (d) => `Aniversário: ${d['nome'] ?? ''} (${d['dia'] ?? ''}) — Norauto`,
  displayName: 'Lembrete de aniversariante (RH)',
  previewData: { nome: 'Ana Souza', dia: '04/12' },
} satisfies TemplateEntry;
