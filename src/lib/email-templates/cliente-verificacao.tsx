import { Body, Container, Head, Heading, Html, Preview, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';

function ClienteVerificacao({ codigo }: { codigo?: string }) {
  return <Html lang="pt-BR"><Head /><Preview>Confirme seu acesso à área do cliente Norauto.</Preview>
    <Body style={{ backgroundColor: '#ffffff', fontFamily: 'Nunito, Arial, sans-serif' }}>
      <Container style={{ padding: '28px', maxWidth: '600px' }}>
        <Heading>Norauto — confirme seu acesso</Heading>
        <Text>Digite este código na página do QR para acessar os dados da sua empresa:</Text>
        <Text style={{ fontSize: '28px', fontWeight: 800, letterSpacing: '4px' }}>{codigo ?? '—'}</Text>
        <Text>O código vale por 10 minutos e pode ser usado uma única vez. Não compartilhe com outras pessoas.</Text>
        <Text>Se você não solicitou este acesso, ignore esta mensagem.</Text>
      </Container>
    </Body></Html>;
}
export const template = { component: ClienteVerificacao, subject: 'Confirme seu acesso — Norauto', displayName: 'Verificação da área do cliente' } satisfies TemplateEntry;