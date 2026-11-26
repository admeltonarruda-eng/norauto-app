import type { ComponentType } from 'react'
import { template as medicaoFechamento } from './medicao-fechamento'
import { template as clienteVerificacao } from './cliente-verificacao'
import { template as lavagemAutorizacao } from './lavagem-autorizacao'
import { template as manutencaoAviso } from './manutencao-aviso'
import { template as satisfacaoLembrete } from './satisfacao-lembrete'
import { template as roboAlerta } from './robo-alerta'
import { template as aniversarioLembrete } from './aniversario-lembrete'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'cliente-verificacao': clienteVerificacao,
  'manutencao-aviso': manutencaoAviso,
  'satisfacao-lembrete': satisfacaoLembrete,
  'robo-alerta': roboAlerta,
  'aniversario-lembrete': aniversarioLembrete,
  'medicao-fechamento': medicaoFechamento,
  'lavagem-autorizacao': lavagemAutorizacao,
}
