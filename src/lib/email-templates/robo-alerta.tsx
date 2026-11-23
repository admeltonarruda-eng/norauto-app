import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components';
import type { TemplateEntry } from './registry';

type Props = { robo?: string; motivo?: string; link?: string };
function RoboAlerta({ robo, motivo, link }: Props) {
  return <Html lang="pt-BR"><Head /><Preview>Robô com problema: {robo ?? ''}</Preview>
    <Body style={{ backgroundColor: '#ffffff', fontFamily: 'Nunito, Arial, sans-serif' }}>
      <Container style={{ padding: '28px', maxWidth: '600px' }}>
        <Heading>Norauto — robô precisa de atenção</Heading>
        <Text><b>{robo ?? 'Robô'}</b>: {motivo ?? 'sem detalhes'}.</Text>
        {link ? <Button href={link} style={{ backgroundColor: '#1f2a6b', color: '#ffffff', padding: '12px 20px', borderRadius: '6px', fontWeight: 700 }}>Ver robôs</Button> : null}
        <Text>Aviso automático do vigia dos robôs (no máximo um por robô por dia).</Text>
      </Container>
    </Body></Html>;
}
export const template = {
  component: RoboAlerta,
  subject: (d) => `Robô com problema — ${d['robo'] ?? ''} — Norauto`,
  displayName: 'Alerta de robô parado (TI/gestores)',
  previewData: { robo: 'Planilha de abastecimento (SharePoint)', motivo: 'sem rodar com sucesso desde 19/11', link: 'https://norauto-app.lovable.app' },
} satisfies TemplateEntry;
