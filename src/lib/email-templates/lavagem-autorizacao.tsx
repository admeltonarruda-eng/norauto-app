import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';

function LavagemAutorizacao({ placa, data, periodo, protocolo, link }: { placa?: string; data?: string; periodo?: string; protocolo?: string; link?: string }) {
  return <Html lang="pt-BR"><Head /><Preview>Autorize a lavagem completa do veículo {placa ?? ''}.</Preview>
    <Body style={{ backgroundColor: '#ffffff', fontFamily: 'Nunito, Arial, sans-serif' }}>
      <Container style={{ padding: '28px', maxWidth: '600px' }}>
        <Heading>Norauto — autorização de lavagem</Heading>
        <Text>Foi pedida pela área do cliente a <b>lavagem completa</b> do veículo <b>{placa ?? '—'}</b> (protocolo {protocolo ?? '—'}), com data desejada {data ?? '—'} ({periodo ?? 'qualquer horário'}).</Text>
        <Text>Como responsável técnico, autorize ou recuse pelo botão abaixo. Ao autorizar, a Norauto abre a ordem de serviço com fotos de antes e depois (frente, laterais, traseira, chassi, painel e interior).</Text>
        <Button href={link} style={{ backgroundColor: '#1f2a6b', color: '#ffffff', padding: '12px 20px', borderRadius: '6px', fontWeight: 700 }}>Autorizar ou recusar</Button>
        <Text>O link vale por 7 dias e pode ser usado uma única vez. Se você não reconhece este pedido, recuse informando o motivo.</Text>
      </Container>
    </Body></Html>;
}
export const template = { component: LavagemAutorizacao, subject: (d) => `Autorizar lavagem do veículo ${d['placa'] ?? ''} — Norauto`, displayName: 'Autorização de lavagem (cliente)' } satisfies TemplateEntry;
