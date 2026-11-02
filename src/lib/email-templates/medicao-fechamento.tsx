import * as React from 'react'
import { Body, Column, Container, Head, Heading, Hr, Html, Preview, Row, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  cliente?: string
  contrato?: string
  frente?: string
  competencia?: string
  periodo?: string
  valorBruto?: number
  valorGlosa?: number
  valorSla?: number
  valorLiquido?: number
  documento?: string | null
  nfPrevista?: string | null
}

const brl = (n?: number) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const Linha = ({ label, valor, forte }: { label: string; valor: string; forte?: boolean }) => (
  <Row style={{ borderBottom: '1px solid #e6e7f0' }}>
    <Column style={{ ...cell, color: '#55566e' }}>{label}</Column>
    <Column style={{ ...cell, textAlign: 'right', fontWeight: forte ? 800 : 600, color: forte ? '#25267A' : '#1d1e3a' }}>{valor}</Column>
  </Row>
)

const MedicaoFechamento = ({ cliente, contrato, frente, competencia, periodo, valorBruto, valorGlosa, valorSla, valorLiquido, documento, nfPrevista }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>{`Fechamento da medição ${competencia ?? ''} — ${brl(valorLiquido)}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={header}>
          <Text style={brand}>NORAUTO <span style={{ color: '#FFD400' }}>RENT A CAR</span></Text>
        </Section>
        <Section style={content}>
          <Heading style={h1}>Boletim de medição — {competencia ?? 'competência'}</Heading>
          <Text style={text}>
            Prezados{cliente ? `, ${cliente}` : ''}. Segue o fechamento da medição aprovada referente ao contrato {contrato ?? '—'}
            {frente ? ` (${frente})` : ''}, período de {periodo ?? '—'}.
          </Text>
          <Section style={box}>
            <Linha label="Valor bruto" valor={brl(valorBruto)} />
            {Number(valorGlosa) > 0 && <Linha label="Glosa" valor={`− ${brl(valorGlosa)}`} />}
            {Number(valorSla) > 0 && <Linha label="Desconto de SLA" valor={`− ${brl(valorSla)}`} />}
            <Linha label="Valor líquido a faturar" valor={brl(valorLiquido)} forte />
          </Section>
          {(documento || nfPrevista) && (
            <Text style={text}>
              {documento ? `Documento fiscal: ${documento}. ` : ''}
              {nfPrevista ? `Emissão prevista: ${nfPrevista}.` : ''}
            </Text>
          )}
          <Text style={text}>Caso haja alguma divergência, responda a este e-mail ou fale com o responsável pelo faturamento antes da emissão do documento fiscal.</Text>
          <Hr style={{ borderColor: '#e6e7f0', margin: '24px 0' }} />
          <Text style={small}>Gestão de Medições — Norauto Rent a Car</Text>
        </Section>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: MedicaoFechamento,
  subject: (d: Record<string, any>) => `Fechamento da medição ${d.competencia ?? ''} — Contrato ${d.contrato ?? ''}`.trim(),
  displayName: 'Fechamento da medição (cliente)',
  previewData: {
    cliente: 'Companhia Refinadora da Amazônia',
    contrato: '306.2025',
    frente: 'Agropalma',
    competencia: 'OUT/2026',
    periodo: '16/09/2026 a 15/10/2026',
    valorBruto: 138458,
    valorGlosa: 0,
    valorSla: 1200,
    valorLiquido: 137258,
    documento: 'NF',
    nfPrevista: '20/10/2026',
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Nunito, Arial, sans-serif' }
const container = { maxWidth: '600px', margin: '0 auto' }
const header = { backgroundColor: '#25267A', padding: '20px 28px', borderRadius: '12px 12px 0 0' }
const brand = { color: '#ffffff', fontSize: '18px', fontWeight: 800, letterSpacing: '1px', margin: 0 }
const content = { padding: '28px', border: '1px solid #e6e7f0', borderTop: 'none', borderRadius: '0 0 12px 12px' }
const h1 = { color: '#25267A', fontSize: '22px', fontWeight: 800, margin: '0 0 16px' }
const text = { color: '#1d1e3a', fontSize: '15px', lineHeight: '24px', margin: '0 0 16px' }
const box = { backgroundColor: '#f6f6fb', borderLeft: '4px solid #FFD400', borderRadius: '8px', padding: '8px 16px', margin: '8px 0 20px' }
const cell = { padding: '10px 0', fontSize: '15px' }
const small = { color: '#8a8ba3', fontSize: '12px', margin: 0 }
