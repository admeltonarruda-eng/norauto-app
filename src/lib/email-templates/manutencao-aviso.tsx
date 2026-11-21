import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';

type Props = { placa?: string; plano?: string; situacao?: 'proximo' | 'vencido'; kmPrevisto?: string; dataPrevista?: string; kmAtual?: string; link?: string };
function ManutencaoAviso({ placa, plano, situacao, kmPrevisto, dataPrevista, kmAtual, link }: Props) {
  const vencida = situacao === 'vencido';
  return <Html lang="pt-BR"><Head /><Preview>{vencida ? 'Manutenção vencida' : 'Manutenção próxima do vencimento'} — veículo {placa ?? ''}</Preview>
    <Body style={{ backgroundColor: '#ffffff', fontFamily: 'Nunito, Arial, sans-serif' }}>
      <Container style={{ padding: '28px', maxWidth: '600px' }}>
        <Heading>Norauto — {vencida ? 'manutenção vencida' : 'manutenção próxima do vencimento'}</Heading>
        <Text>A manutenção <b>{plano ?? 'preventiva'}</b> do veículo <b>{placa ?? '—'}</b> {vencida ? 'está vencida' : 'está próxima do vencimento'}.</Text>
        <Text>Previsto: {[kmPrevisto && `${kmPrevisto} km`, dataPrevista].filter(Boolean).join(' ou ') || '—'} (o que vier primeiro). Km atual registrado: {kmAtual ?? '—'}.</Text>
        {link ? <Button href={link} style={{ backgroundColor: '#1f2a6b', color: '#ffffff', padding: '12px 20px', borderRadius: '6px', fontWeight: 700 }}>Ver e agendar</Button> : null}
        <Text>Se a manutenção já foi feita, desconsidere este aviso; a equipe Norauto atualiza a agenda.</Text>
      </Container>
    </Body></Html>;
}
export const template = {
  component: ManutencaoAviso,
  subject: (d) => `${d['situacao'] === 'vencido' ? 'Manutenção vencida' : 'Manutenção próxima'} — veículo ${d['placa'] ?? ''} — Norauto`,
  displayName: 'Aviso de manutenção próxima/vencida (cliente)',
  previewData: { placa: 'ABC1D23', plano: 'M1', situacao: 'proximo', kmPrevisto: '50.000', dataPrevista: '10/12/2026', kmAtual: '48.600', link: 'https://norauto-app.lovable.app' },
} satisfies TemplateEntry;
