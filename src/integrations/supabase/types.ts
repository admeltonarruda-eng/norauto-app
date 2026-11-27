export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      abastecimento_alerta_historico: {
        Row: {
          acao: string
          alerta_id: string
          autor: string | null
          created_at: string
          de: string | null
          detalhe: Json | null
          id: string
          nota: string | null
          para: string | null
        }
        Insert: {
          acao: string
          alerta_id: string
          autor?: string | null
          created_at?: string
          de?: string | null
          detalhe?: Json | null
          id?: string
          nota?: string | null
          para?: string | null
        }
        Update: {
          acao?: string
          alerta_id?: string
          autor?: string | null
          created_at?: string
          de?: string | null
          detalhe?: Json | null
          id?: string
          nota?: string | null
          para?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "abastecimento_alerta_historico_alerta_id_fkey"
            columns: ["alerta_id"]
            isOneToOne: false
            referencedRelation: "abastecimento_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      abastecimento_alerta_notas: {
        Row: {
          alerta_id: string
          autor: string
          created_at: string
          id: string
          texto: string
        }
        Insert: {
          alerta_id: string
          autor?: string
          created_at?: string
          id?: string
          texto: string
        }
        Update: {
          alerta_id?: string
          autor?: string
          created_at?: string
          id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "abastecimento_alerta_notas_alerta_id_fkey"
            columns: ["alerta_id"]
            isOneToOne: false
            referencedRelation: "abastecimento_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      abastecimento_alertas: {
        Row: {
          abastecimento_id: string
          created_at: string
          criado_por: string | null
          cupom_conferencia: Json | null
          cupom_conferido_em: string | null
          filial_id: string | null
          fonte: string
          id: string
          motivo: string
          severidade: string
          status: string
          tipo: string
          updated_at: string
        }
        Insert: {
          abastecimento_id: string
          created_at?: string
          criado_por?: string | null
          cupom_conferencia?: Json | null
          cupom_conferido_em?: string | null
          filial_id?: string | null
          fonte: string
          id?: string
          motivo: string
          severidade: string
          status?: string
          tipo: string
          updated_at?: string
        }
        Update: {
          abastecimento_id?: string
          created_at?: string
          criado_por?: string | null
          cupom_conferencia?: Json | null
          cupom_conferido_em?: string | null
          filial_id?: string | null
          fonte?: string
          id?: string
          motivo?: string
          severidade?: string
          status?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "abastecimento_alertas_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "frota_abastecimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abastecimento_alertas_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["abastecimento_id"]
          },
          {
            foreignKeyName: "abastecimento_alertas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      abastecimento_cupom_leituras: {
        Row: {
          abastecimento_id: string
          bomba: string | null
          chave_acesso: string | null
          chave_status: string | null
          comparacao: Json | null
          divergencias: number
          endereco_posto: string | null
          forma_pagamento: string | null
          fornecedor_cnpj: string | null
          fornecedor_nome: string | null
          foto_path: string
          frentista: string | null
          hora: string | null
          id: string
          lido: Json | null
          lido_em: string
          numero_cupom: string | null
          observacoes: string[] | null
          status: string
        }
        Insert: {
          abastecimento_id: string
          bomba?: string | null
          chave_acesso?: string | null
          chave_status?: string | null
          comparacao?: Json | null
          divergencias?: number
          endereco_posto?: string | null
          forma_pagamento?: string | null
          fornecedor_cnpj?: string | null
          fornecedor_nome?: string | null
          foto_path: string
          frentista?: string | null
          hora?: string | null
          id?: string
          lido?: Json | null
          lido_em?: string
          numero_cupom?: string | null
          observacoes?: string[] | null
          status: string
        }
        Update: {
          abastecimento_id?: string
          bomba?: string | null
          chave_acesso?: string | null
          chave_status?: string | null
          comparacao?: Json | null
          divergencias?: number
          endereco_posto?: string | null
          forma_pagamento?: string | null
          fornecedor_cnpj?: string | null
          fornecedor_nome?: string | null
          foto_path?: string
          frentista?: string | null
          hora?: string | null
          id?: string
          lido?: Json | null
          lido_em?: string
          numero_cupom?: string | null
          observacoes?: string[] | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "abastecimento_cupom_leituras_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: true
            referencedRelation: "frota_abastecimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abastecimento_cupom_leituras_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: true
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["abastecimento_id"]
          },
        ]
      }
      abastecimento_exclusao_pedidos: {
        Row: {
          abastecimento_id: string
          ajuste_id: string | null
          dados_originais: Json
          decidido_em: string | null
          decidido_nome: string | null
          decidido_por: string | null
          decisao_motivo: string | null
          fatura_id: string
          filial_id: string | null
          id: string
          motivo: string
          solicitado_em: string
          solicitado_nome: string
          solicitado_por: string
          status: string
        }
        Insert: {
          abastecimento_id: string
          ajuste_id?: string | null
          dados_originais: Json
          decidido_em?: string | null
          decidido_nome?: string | null
          decidido_por?: string | null
          decisao_motivo?: string | null
          fatura_id: string
          filial_id?: string | null
          id?: string
          motivo: string
          solicitado_em?: string
          solicitado_nome: string
          solicitado_por: string
          status?: string
        }
        Update: {
          abastecimento_id?: string
          ajuste_id?: string | null
          dados_originais?: Json
          decidido_em?: string | null
          decidido_nome?: string | null
          decidido_por?: string | null
          decisao_motivo?: string | null
          fatura_id?: string
          filial_id?: string | null
          id?: string
          motivo?: string
          solicitado_em?: string
          solicitado_nome?: string
          solicitado_por?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "abastecimento_exclusao_pedidos_fatura_id_fkey"
            columns: ["fatura_id"]
            isOneToOne: false
            referencedRelation: "frota_faturas_posto"
            referencedColumns: ["id"]
          },
        ]
      }
      abastecimento_revalidacoes: {
        Row: {
          conferido_em: string
          conferido_nome: string
          conferido_por: string
          fatura_id: string
          filial_id: string | null
          id: string
          linhas: Json
        }
        Insert: {
          conferido_em?: string
          conferido_nome: string
          conferido_por: string
          fatura_id: string
          filial_id?: string | null
          id?: string
          linhas: Json
        }
        Update: {
          conferido_em?: string
          conferido_nome?: string
          conferido_por?: string
          fatura_id?: string
          filial_id?: string | null
          id?: string
          linhas?: Json
        }
        Relationships: [
          {
            foreignKeyName: "abastecimento_revalidacoes_fatura_id_fkey"
            columns: ["fatura_id"]
            isOneToOne: false
            referencedRelation: "frota_faturas_posto"
            referencedColumns: ["id"]
          },
        ]
      }
      abastecimento_sync_execucoes: {
        Row: {
          aba_extra_ignoradas: number
          aba_extra_lidas: number
          amostra_ignorados: Json
          atualizados: number
          concluido_em: string | null
          erro: string | null
          etapa: string | null
          etapas: Json
          fonte: string
          fora_da_planilha: number
          gatilho: string
          id: string
          ignorados: number
          iniciado_em: string
          inseridos: number
          linhas_lidas: number
          origem_versao: string | null
          sem_mudanca: number
          sem_veiculo: number
          status: string
          usuario: string | null
        }
        Insert: {
          aba_extra_ignoradas?: number
          aba_extra_lidas?: number
          amostra_ignorados?: Json
          atualizados?: number
          concluido_em?: string | null
          erro?: string | null
          etapa?: string | null
          etapas?: Json
          fonte?: string
          fora_da_planilha?: number
          gatilho: string
          id?: string
          ignorados?: number
          iniciado_em?: string
          inseridos?: number
          linhas_lidas?: number
          origem_versao?: string | null
          sem_mudanca?: number
          sem_veiculo?: number
          status?: string
          usuario?: string | null
        }
        Update: {
          aba_extra_ignoradas?: number
          aba_extra_lidas?: number
          amostra_ignorados?: Json
          atualizados?: number
          concluido_em?: string | null
          erro?: string | null
          etapa?: string | null
          etapas?: Json
          fonte?: string
          fora_da_planilha?: number
          gatilho?: string
          id?: string
          ignorados?: number
          iniciado_em?: string
          inseridos?: number
          linhas_lidas?: number
          origem_versao?: string | null
          sem_mudanca?: number
          sem_veiculo?: number
          status?: string
          usuario?: string | null
        }
        Relationships: []
      }
      abastecimento_sync_snapshot: {
        Row: {
          atualizado_em: string
          hashes: Json
          id: string
          linhas: number
        }
        Insert: {
          atualizado_em?: string
          hashes?: Json
          id: string
          linhas?: number
        }
        Update: {
          atualizado_em?: string
          hashes?: Json
          id?: string
          linhas?: number
        }
        Relationships: []
      }
      allocations: {
        Row: {
          aprovado_fiscal_em: string | null
          aprovado_fiscal_por: string | null
          aprovado_gestor_em: string | null
          aprovado_gestor_por: string | null
          conta_contabil: string | null
          cost_center_codigo: string
          cost_center_descricao: string | null
          created_at: string
          id: string
          measurement_id: string
          observacoes: string | null
          preco_unitario: number
          qqp_item_id: string | null
          quantidade: number
          quantidade_pos_glosa: number
          subtotal: number
          validado: boolean
          validado_em: string | null
          validado_por: string | null
        }
        Insert: {
          aprovado_fiscal_em?: string | null
          aprovado_fiscal_por?: string | null
          aprovado_gestor_em?: string | null
          aprovado_gestor_por?: string | null
          conta_contabil?: string | null
          cost_center_codigo: string
          cost_center_descricao?: string | null
          created_at?: string
          id?: string
          measurement_id: string
          observacoes?: string | null
          preco_unitario?: number
          qqp_item_id?: string | null
          quantidade?: number
          quantidade_pos_glosa?: number
          subtotal?: number
          validado?: boolean
          validado_em?: string | null
          validado_por?: string | null
        }
        Update: {
          aprovado_fiscal_em?: string | null
          aprovado_fiscal_por?: string | null
          aprovado_gestor_em?: string | null
          aprovado_gestor_por?: string | null
          conta_contabil?: string | null
          cost_center_codigo?: string
          cost_center_descricao?: string | null
          created_at?: string
          id?: string
          measurement_id?: string
          observacoes?: string | null
          preco_unitario?: number
          qqp_item_id?: string | null
          quantidade?: number
          quantidade_pos_glosa?: number
          subtotal?: number
          validado?: boolean
          validado_em?: string | null
          validado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "allocations_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "allocations_qqp_item_id_fkey"
            columns: ["qqp_item_id"]
            isOneToOne: false
            referencedRelation: "qqp_balances"
            referencedColumns: ["qqp_item_id"]
          },
          {
            foreignKeyName: "allocations_qqp_item_id_fkey"
            columns: ["qqp_item_id"]
            isOneToOne: false
            referencedRelation: "qqp_items"
            referencedColumns: ["id"]
          },
        ]
      }
      aniversariantes_consultas: {
        Row: {
          ano: number
          consultado_em: string
          id: string
          mes: number
          user_id: string
        }
        Insert: {
          ano: number
          consultado_em?: string
          id?: string
          mes: number
          user_id: string
        }
        Update: {
          ano?: number
          consultado_em?: string
          id?: string
          mes?: number
          user_id?: string
        }
        Relationships: []
      }
      anomalies: {
        Row: {
          ai_diagnosis: Json | null
          created_at: string
          description: string
          id: string
          process_name: string
          related_logs: string[] | null
          resolved: boolean
          resolved_at: string | null
          resolved_by: string | null
          root_cause: string | null
          severity: string
          suggested_action: string | null
        }
        Insert: {
          ai_diagnosis?: Json | null
          created_at?: string
          description: string
          id?: string
          process_name: string
          related_logs?: string[] | null
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          root_cause?: string | null
          severity: string
          suggested_action?: string | null
        }
        Update: {
          ai_diagnosis?: Json | null
          created_at?: string
          description?: string
          id?: string
          process_name?: string
          related_logs?: string[] | null
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          root_cause?: string | null
          severity?: string
          suggested_action?: string | null
        }
        Relationships: []
      }
      app_erros: {
        Row: {
          area: string | null
          caminho: string | null
          created_at: string
          detalhe: string | null
          id: string
          mensagem: string | null
          navegador: string | null
          user_id: string | null
        }
        Insert: {
          area?: string | null
          caminho?: string | null
          created_at?: string
          detalhe?: string | null
          id?: string
          mensagem?: string | null
          navegador?: string | null
          user_id?: string | null
        }
        Update: {
          area?: string | null
          caminho?: string | null
          created_at?: string
          detalhe?: string | null
          id?: string
          mensagem?: string | null
          navegador?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      automation_locks: {
        Row: {
          intervalo_min: number | null
          last_error: string | null
          last_ok_at: string | null
          last_result: Json | null
          last_run_at: string | null
          last_status: string | null
          locked_until: string
          name: string
        }
        Insert: {
          intervalo_min?: number | null
          last_error?: string | null
          last_ok_at?: string | null
          last_result?: Json | null
          last_run_at?: string | null
          last_status?: string | null
          locked_until: string
          name: string
        }
        Update: {
          intervalo_min?: number | null
          last_error?: string | null
          last_ok_at?: string | null
          last_result?: Json | null
          last_run_at?: string | null
          last_status?: string | null
          locked_until?: string
          name?: string
        }
        Relationships: []
      }
      billing_cycles: {
        Row: {
          atraso_cliente: boolean
          bmm_enviado_em: string | null
          bmm_previsto: string | null
          competencia: string
          contract_id: string
          created_at: string
          documento_numero: string | null
          documento_tipo: string | null
          enviado_cliente_em: string | null
          front_id: string
          id: string
          measurement_id: string | null
          nf_emitida_em: string | null
          nf_prevista: string | null
          observacoes: string | null
          pago_em: string | null
          periodo_fim: string | null
          periodo_inicio: string | null
          updated_at: string
          updated_by: string | null
          valor_faturado: number | null
          valor_pago: number | null
          vencimento: string | null
        }
        Insert: {
          atraso_cliente?: boolean
          bmm_enviado_em?: string | null
          bmm_previsto?: string | null
          competencia: string
          contract_id: string
          created_at?: string
          documento_numero?: string | null
          documento_tipo?: string | null
          enviado_cliente_em?: string | null
          front_id: string
          id?: string
          measurement_id?: string | null
          nf_emitida_em?: string | null
          nf_prevista?: string | null
          observacoes?: string | null
          pago_em?: string | null
          periodo_fim?: string | null
          periodo_inicio?: string | null
          updated_at?: string
          updated_by?: string | null
          valor_faturado?: number | null
          valor_pago?: number | null
          vencimento?: string | null
        }
        Update: {
          atraso_cliente?: boolean
          bmm_enviado_em?: string | null
          bmm_previsto?: string | null
          competencia?: string
          contract_id?: string
          created_at?: string
          documento_numero?: string | null
          documento_tipo?: string | null
          enviado_cliente_em?: string | null
          front_id?: string
          id?: string
          measurement_id?: string | null
          nf_emitida_em?: string | null
          nf_prevista?: string | null
          observacoes?: string | null
          pago_em?: string | null
          periodo_fim?: string | null
          periodo_inicio?: string | null
          updated_at?: string
          updated_by?: string | null
          valor_faturado?: number | null
          valor_pago?: number | null
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_cycles_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_cycles_front_id_fkey"
            columns: ["front_id"]
            isOneToOne: false
            referencedRelation: "billing_fronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_cycles_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_fronts: {
        Row: {
          aditivo_vigente: string | null
          aplicacao_reajuste: string | null
          ativo: boolean
          cnpj: string | null
          codigo_sistema: string | null
          contract_id: string
          created_at: string
          data_inicio: string | null
          data_termino: string | null
          dia_corte: number
          dia_emissao_nf: number | null
          dias_nf_apos_bmm: number
          email_cliente: string | null
          email_copia_interna: string | null
          empresa_norauto: string | null
          envio_automatico: boolean
          envio_automatico_desde: string | null
          envio_bmm_responsavel: string | null
          forma_pagamento: string | null
          id: string
          impostos: string | null
          indice_reajuste: string | null
          janela_pagamento: string | null
          nome: string
          numero_contrato_ref: string | null
          observacoes: string | null
          observacoes_reajuste: string | null
          periodo_corte: string | null
          placa: string | null
          prazo_vencimento_dias: number
          prazo_vencimento_texto: string | null
          precisa_pedido: string | null
          proximo_reajuste: string | null
          qtd_notas: string | null
          repactuacao_combustivel: string | null
          responsavel: string | null
          termino_aditivo_vigente: string | null
          tipo_documento: string | null
          tipo_locacao: string | null
          updated_at: string
          valor_contratual: number | null
          valor_mensal_medio: number | null
        }
        Insert: {
          aditivo_vigente?: string | null
          aplicacao_reajuste?: string | null
          ativo?: boolean
          cnpj?: string | null
          codigo_sistema?: string | null
          contract_id: string
          created_at?: string
          data_inicio?: string | null
          data_termino?: string | null
          dia_corte?: number
          dia_emissao_nf?: number | null
          dias_nf_apos_bmm?: number
          email_cliente?: string | null
          email_copia_interna?: string | null
          empresa_norauto?: string | null
          envio_automatico?: boolean
          envio_automatico_desde?: string | null
          envio_bmm_responsavel?: string | null
          forma_pagamento?: string | null
          id?: string
          impostos?: string | null
          indice_reajuste?: string | null
          janela_pagamento?: string | null
          nome: string
          numero_contrato_ref?: string | null
          observacoes?: string | null
          observacoes_reajuste?: string | null
          periodo_corte?: string | null
          placa?: string | null
          prazo_vencimento_dias?: number
          prazo_vencimento_texto?: string | null
          precisa_pedido?: string | null
          proximo_reajuste?: string | null
          qtd_notas?: string | null
          repactuacao_combustivel?: string | null
          responsavel?: string | null
          termino_aditivo_vigente?: string | null
          tipo_documento?: string | null
          tipo_locacao?: string | null
          updated_at?: string
          valor_contratual?: number | null
          valor_mensal_medio?: number | null
        }
        Update: {
          aditivo_vigente?: string | null
          aplicacao_reajuste?: string | null
          ativo?: boolean
          cnpj?: string | null
          codigo_sistema?: string | null
          contract_id?: string
          created_at?: string
          data_inicio?: string | null
          data_termino?: string | null
          dia_corte?: number
          dia_emissao_nf?: number | null
          dias_nf_apos_bmm?: number
          email_cliente?: string | null
          email_copia_interna?: string | null
          empresa_norauto?: string | null
          envio_automatico?: boolean
          envio_automatico_desde?: string | null
          envio_bmm_responsavel?: string | null
          forma_pagamento?: string | null
          id?: string
          impostos?: string | null
          indice_reajuste?: string | null
          janela_pagamento?: string | null
          nome?: string
          numero_contrato_ref?: string | null
          observacoes?: string | null
          observacoes_reajuste?: string | null
          periodo_corte?: string | null
          placa?: string | null
          prazo_vencimento_dias?: number
          prazo_vencimento_texto?: string | null
          precisa_pedido?: string | null
          proximo_reajuste?: string | null
          qtd_notas?: string | null
          repactuacao_combustivel?: string | null
          responsavel?: string | null
          termino_aditivo_vigente?: string | null
          tipo_documento?: string | null
          tipo_locacao?: string | null
          updated_at?: string
          valor_contratual?: number | null
          valor_mensal_medio?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_fronts_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      bluefleet_registros: {
        Row: {
          atualizado_em: string
          dados: Json
          data_ref: string | null
          descricao: string | null
          entidade: string | null
          externo_id: string
          id: string
          placa: string | null
          primeira_vez_em: string
          realizado: boolean | null
          situacao: string | null
          tipo: string
          valor: number | null
        }
        Insert: {
          atualizado_em?: string
          dados?: Json
          data_ref?: string | null
          descricao?: string | null
          entidade?: string | null
          externo_id: string
          id?: string
          placa?: string | null
          primeira_vez_em?: string
          realizado?: boolean | null
          situacao?: string | null
          tipo: string
          valor?: number | null
        }
        Update: {
          atualizado_em?: string
          dados?: Json
          data_ref?: string | null
          descricao?: string | null
          entidade?: string | null
          externo_id?: string
          id?: string
          placa?: string | null
          primeira_vez_em?: string
          realizado?: boolean | null
          situacao?: string | null
          tipo?: string
          valor?: number | null
        }
        Relationships: []
      }
      bm_ai_reviews: {
        Row: {
          ai_model: string | null
          competencia: string | null
          contract_id: string
          created_at: string
          created_by: string
          extracted: Json
          file_name: string
          id: string
          issues: Json
          measurement_id: string | null
          status: string
          summary: string
          updated_at: string
        }
        Insert: {
          ai_model?: string | null
          competencia?: string | null
          contract_id: string
          created_at?: string
          created_by: string
          extracted?: Json
          file_name: string
          id?: string
          issues?: Json
          measurement_id?: string | null
          status?: string
          summary?: string
          updated_at?: string
        }
        Update: {
          ai_model?: string | null
          competencia?: string | null
          contract_id?: string
          created_at?: string
          created_by?: string
          extracted?: Json
          file_name?: string
          id?: string
          issues?: Json
          measurement_id?: string | null
          status?: string
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bm_ai_reviews_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bm_ai_reviews_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      bm_emitidos: {
        Row: {
          conteudo: Json
          contract_id: string
          created_at: string
          emitido_por: string | null
          hash: string
          id: string
          measurement_id: string
          origem: string
          padrao_id: string
        }
        Insert: {
          conteudo: Json
          contract_id: string
          created_at?: string
          emitido_por?: string | null
          hash: string
          id?: string
          measurement_id: string
          origem?: string
          padrao_id: string
        }
        Update: {
          conteudo?: Json
          contract_id?: string
          created_at?: string
          emitido_por?: string | null
          hash?: string
          id?: string
          measurement_id?: string
          origem?: string
          padrao_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bm_emitidos_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bm_emitidos_padrao_id_fkey"
            columns: ["padrao_id"]
            isOneToOne: false
            referencedRelation: "bm_padroes"
            referencedColumns: ["id"]
          },
        ]
      }
      bm_lote_eventos: {
        Row: {
          acao: string
          arquivo_nome: string
          arquivo_sha256: string
          competencia: string | null
          contract_id: string | null
          created_at: string
          detalhe: string | null
          divergencias: Json
          id: string
          lote_id: string
          measurement_id: string | null
          tipo_documento: string
          user_id: string
          valor: number | null
        }
        Insert: {
          acao: string
          arquivo_nome: string
          arquivo_sha256: string
          competencia?: string | null
          contract_id?: string | null
          created_at?: string
          detalhe?: string | null
          divergencias?: Json
          id?: string
          lote_id: string
          measurement_id?: string | null
          tipo_documento: string
          user_id?: string
          valor?: number | null
        }
        Update: {
          acao?: string
          arquivo_nome?: string
          arquivo_sha256?: string
          competencia?: string | null
          contract_id?: string | null
          created_at?: string
          detalhe?: string | null
          divergencias?: Json
          id?: string
          lote_id?: string
          measurement_id?: string | null
          tipo_documento?: string
          user_id?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "bm_lote_eventos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bm_lote_eventos_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      bm_lote_tratativas: {
        Row: {
          created_at: string
          evento_id: string
          id: string
          justificativa: string
          tratativa: string
          user_id: string
        }
        Insert: {
          created_at?: string
          evento_id: string
          id?: string
          justificativa: string
          tratativa: string
          user_id?: string
        }
        Update: {
          created_at?: string
          evento_id?: string
          id?: string
          justificativa?: string
          tratativa?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bm_lote_tratativas_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "bm_lote_eventos"
            referencedColumns: ["id"]
          },
        ]
      }
      bm_padroes: {
        Row: {
          created_at: string
          criado_por: string | null
          descricao: string
          id: string
          layout: Json
          status: string
          validado_em: string | null
          validado_por: string | null
          versao: string
        }
        Insert: {
          created_at?: string
          criado_por?: string | null
          descricao?: string
          id?: string
          layout?: Json
          status?: string
          validado_em?: string | null
          validado_por?: string | null
          versao: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          descricao?: string
          id?: string
          layout?: Json
          status?: string
          validado_em?: string | null
          validado_por?: string | null
          versao?: string
        }
        Relationships: []
      }
      bm_send_approvals: {
        Row: {
          contract_id: string
          decidido_em: string
          decidido_por: string
          decisao: string
          id: string
          measurement_id: string
          motivo: string | null
          valor_liquido_aprovado: number
        }
        Insert: {
          contract_id: string
          decidido_em?: string
          decidido_por: string
          decisao: string
          id?: string
          measurement_id: string
          motivo?: string | null
          valor_liquido_aprovado: number
        }
        Update: {
          contract_id?: string
          decidido_em?: string
          decidido_por?: string
          decisao?: string
          id?: string
          measurement_id?: string
          motivo?: string | null
          valor_liquido_aprovado?: number
        }
        Relationships: [
          {
            foreignKeyName: "bm_send_approvals_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bm_send_approvals_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: true
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_access: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_access_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          ativo: boolean
          code: string | null
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          ativo?: boolean
          code?: string | null
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          ativo?: boolean
          code?: string | null
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_actuals: {
        Row: {
          budget_id: string
          classe_custo_codigo: string | null
          contract_id: string
          cost_center_code: string | null
          cost_center_id: string | null
          created_at: string
          created_by: string | null
          id: string
          measurement_id: string | null
          month: number
          notes: string | null
          origem: string
          updated_at: string
          valor_realizado: number
          year: number
        }
        Insert: {
          budget_id: string
          classe_custo_codigo?: string | null
          contract_id: string
          cost_center_code?: string | null
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          measurement_id?: string | null
          month: number
          notes?: string | null
          origem: string
          updated_at?: string
          valor_realizado?: number
          year: number
        }
        Update: {
          budget_id?: string
          classe_custo_codigo?: string | null
          contract_id?: string
          cost_center_code?: string | null
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          measurement_id?: string | null
          month?: number
          notes?: string | null
          origem?: string
          updated_at?: string
          valor_realizado?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "budget_actuals_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_actuals_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_actuals_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_actuals_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_lines: {
        Row: {
          budget_id: string
          classe_custo_codigo: string | null
          classe_custo_descricao: string | null
          contrato_sap: string | null
          cost_center_code: string | null
          cost_center_desc: string | null
          cost_center_id: string | null
          created_at: string
          descricao_complementar: string | null
          descricao_equipamento: string | null
          descricao_linha: string | null
          equipamento: string | null
          fornecedor: string | null
          ga_codigo: string | null
          ga_descricao: string | null
          gg_codigo: string | null
          gg_descricao: string | null
          grupo_gerencial: string | null
          id: string
          linha_contrato: string | null
          material_codigo: string | null
          material_descricao: string | null
          mes_reajuste: string | null
          moeda: string | null
          natureza: string | null
          objeto_contrato: string | null
          ordem_interna: string | null
          origem: string
          paradao_pig: string | null
          prioridade: string | null
          qqp_item_id: string | null
          qtd_abr: number | null
          qtd_ago: number | null
          qtd_dez: number | null
          qtd_fev: number | null
          qtd_fy: number | null
          qtd_jan: number | null
          qtd_jul: number | null
          qtd_jun: number | null
          qtd_mai: number | null
          qtd_mar: number | null
          qtd_nov: number | null
          qtd_out: number | null
          qtd_set: number | null
          raw_row: Json | null
          reajuste_pct: number | null
          row_index: number | null
          slo: string | null
          supervisao: string | null
          unidade: string | null
          updated_at: string
          valor_abr: number | null
          valor_ago: number | null
          valor_dez: number | null
          valor_fev: number | null
          valor_fy: number | null
          valor_jan: number | null
          valor_jul: number | null
          valor_jun: number | null
          valor_mai: number | null
          valor_mar: number | null
          valor_nov: number | null
          valor_out: number | null
          valor_set: number | null
          valor_unitario: number | null
          valor_unitario_brl: number | null
        }
        Insert: {
          budget_id: string
          classe_custo_codigo?: string | null
          classe_custo_descricao?: string | null
          contrato_sap?: string | null
          cost_center_code?: string | null
          cost_center_desc?: string | null
          cost_center_id?: string | null
          created_at?: string
          descricao_complementar?: string | null
          descricao_equipamento?: string | null
          descricao_linha?: string | null
          equipamento?: string | null
          fornecedor?: string | null
          ga_codigo?: string | null
          ga_descricao?: string | null
          gg_codigo?: string | null
          gg_descricao?: string | null
          grupo_gerencial?: string | null
          id?: string
          linha_contrato?: string | null
          material_codigo?: string | null
          material_descricao?: string | null
          mes_reajuste?: string | null
          moeda?: string | null
          natureza?: string | null
          objeto_contrato?: string | null
          ordem_interna?: string | null
          origem?: string
          paradao_pig?: string | null
          prioridade?: string | null
          qqp_item_id?: string | null
          qtd_abr?: number | null
          qtd_ago?: number | null
          qtd_dez?: number | null
          qtd_fev?: number | null
          qtd_fy?: number | null
          qtd_jan?: number | null
          qtd_jul?: number | null
          qtd_jun?: number | null
          qtd_mai?: number | null
          qtd_mar?: number | null
          qtd_nov?: number | null
          qtd_out?: number | null
          qtd_set?: number | null
          raw_row?: Json | null
          reajuste_pct?: number | null
          row_index?: number | null
          slo?: string | null
          supervisao?: string | null
          unidade?: string | null
          updated_at?: string
          valor_abr?: number | null
          valor_ago?: number | null
          valor_dez?: number | null
          valor_fev?: number | null
          valor_fy?: number | null
          valor_jan?: number | null
          valor_jul?: number | null
          valor_jun?: number | null
          valor_mai?: number | null
          valor_mar?: number | null
          valor_nov?: number | null
          valor_out?: number | null
          valor_set?: number | null
          valor_unitario?: number | null
          valor_unitario_brl?: number | null
        }
        Update: {
          budget_id?: string
          classe_custo_codigo?: string | null
          classe_custo_descricao?: string | null
          contrato_sap?: string | null
          cost_center_code?: string | null
          cost_center_desc?: string | null
          cost_center_id?: string | null
          created_at?: string
          descricao_complementar?: string | null
          descricao_equipamento?: string | null
          descricao_linha?: string | null
          equipamento?: string | null
          fornecedor?: string | null
          ga_codigo?: string | null
          ga_descricao?: string | null
          gg_codigo?: string | null
          gg_descricao?: string | null
          grupo_gerencial?: string | null
          id?: string
          linha_contrato?: string | null
          material_codigo?: string | null
          material_descricao?: string | null
          mes_reajuste?: string | null
          moeda?: string | null
          natureza?: string | null
          objeto_contrato?: string | null
          ordem_interna?: string | null
          origem?: string
          paradao_pig?: string | null
          prioridade?: string | null
          qqp_item_id?: string | null
          qtd_abr?: number | null
          qtd_ago?: number | null
          qtd_dez?: number | null
          qtd_fev?: number | null
          qtd_fy?: number | null
          qtd_jan?: number | null
          qtd_jul?: number | null
          qtd_jun?: number | null
          qtd_mai?: number | null
          qtd_mar?: number | null
          qtd_nov?: number | null
          qtd_out?: number | null
          qtd_set?: number | null
          raw_row?: Json | null
          reajuste_pct?: number | null
          row_index?: number | null
          slo?: string | null
          supervisao?: string | null
          unidade?: string | null
          updated_at?: string
          valor_abr?: number | null
          valor_ago?: number | null
          valor_dez?: number | null
          valor_fev?: number | null
          valor_fy?: number | null
          valor_jan?: number | null
          valor_jul?: number | null
          valor_jun?: number | null
          valor_mai?: number | null
          valor_mar?: number | null
          valor_nov?: number | null
          valor_out?: number | null
          valor_set?: number | null
          valor_unitario?: number | null
          valor_unitario_brl?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "budget_lines_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_lines_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_lines_qqp_item_id_fkey"
            columns: ["qqp_item_id"]
            isOneToOne: false
            referencedRelation: "qqp_balances"
            referencedColumns: ["qqp_item_id"]
          },
          {
            foreignKeyName: "budget_lines_qqp_item_id_fkey"
            columns: ["qqp_item_id"]
            isOneToOne: false
            referencedRelation: "qqp_items"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_period_closures: {
        Row: {
          aderencia_pct: number | null
          budget_id: string
          closed_at: string | null
          closed_by: string | null
          comentario: string | null
          created_at: string
          desvio_total: number | null
          id: string
          month: number
          status: string
          updated_at: string
          year: number
        }
        Insert: {
          aderencia_pct?: number | null
          budget_id: string
          closed_at?: string | null
          closed_by?: string | null
          comentario?: string | null
          created_at?: string
          desvio_total?: number | null
          id?: string
          month: number
          status?: string
          updated_at?: string
          year: number
        }
        Update: {
          aderencia_pct?: number | null
          budget_id?: string
          closed_at?: string | null
          closed_by?: string | null
          comentario?: string | null
          created_at?: string
          desvio_total?: number | null
          id?: string
          month?: number
          status?: string
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "budget_period_closures_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_projections: {
        Row: {
          ai_model: string | null
          ai_rationale: Json | null
          approved_at: string | null
          approved_budget_id: string | null
          contract_id: string
          created_at: string
          generated_at: string
          generated_by: string | null
          id: string
          lines: Json | null
          parameters: Json | null
          source_budget_id: string
          status: string
          target_year: number
          updated_at: string
        }
        Insert: {
          ai_model?: string | null
          ai_rationale?: Json | null
          approved_at?: string | null
          approved_budget_id?: string | null
          contract_id: string
          created_at?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          lines?: Json | null
          parameters?: Json | null
          source_budget_id: string
          status?: string
          target_year: number
          updated_at?: string
        }
        Update: {
          ai_model?: string | null
          ai_rationale?: Json | null
          approved_at?: string | null
          approved_budget_id?: string | null
          contract_id?: string
          created_at?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          lines?: Json | null
          parameters?: Json | null
          source_budget_id?: string
          status?: string
          target_year?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_projections_approved_budget_id_fkey"
            columns: ["approved_budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_projections_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_projections_source_budget_id_fkey"
            columns: ["source_budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      budgets: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          exchange_eur_brl: number | null
          exchange_eur_usd: number | null
          id: string
          name: string
          notes: string | null
          source_file_name: string | null
          status: string
          total_anual: number
          updated_at: string
          year: number
        }
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          exchange_eur_brl?: number | null
          exchange_eur_usd?: number | null
          id?: string
          name: string
          notes?: string | null
          source_file_name?: string | null
          status?: string
          total_anual?: number
          updated_at?: string
          year: number
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          exchange_eur_brl?: number | null
          exchange_eur_usd?: number | null
          id?: string
          name?: string
          notes?: string | null
          source_file_name?: string | null
          status?: string
          total_anual?: number
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "budgets_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_historico: {
        Row: {
          chamado_id: string
          created_at: string
          de: string | null
          id: string
          motivo: string | null
          para: string
          usuario_id: string | null
        }
        Insert: {
          chamado_id: string
          created_at?: string
          de?: string | null
          id?: string
          motivo?: string | null
          para: string
          usuario_id?: string | null
        }
        Update: {
          chamado_id?: string
          created_at?: string
          de?: string | null
          id?: string
          motivo?: string | null
          para?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chamado_historico_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_interacoes: {
        Row: {
          autor_id: string
          autor_nome: string | null
          chamado_id: string
          created_at: string
          id: string
          interna: boolean
          texto: string
        }
        Insert: {
          autor_id?: string
          autor_nome?: string | null
          chamado_id: string
          created_at?: string
          id?: string
          interna?: boolean
          texto: string
        }
        Update: {
          autor_id?: string
          autor_nome?: string | null
          chamado_id?: string
          created_at?: string
          id?: string
          interna?: boolean
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_interacoes_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_itens: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          servico_id: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          servico_id: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          servico_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_itens_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "chamado_servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_membros: {
        Row: {
          created_at: string
          id: string
          papel: string
          setor_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          papel?: string
          setor_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          papel?: string
          setor_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_membros_setor_id_fkey"
            columns: ["setor_id"]
            isOneToOne: false
            referencedRelation: "chamado_setores"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_servicos: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          setor_id: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          setor_id: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          setor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_servicos_setor_id_fkey"
            columns: ["setor_id"]
            isOneToOne: false
            referencedRelation: "chamado_setores"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_setores: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          ordem: number
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          ordem?: number
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          ordem?: number
        }
        Relationships: []
      }
      chamado_sla: {
        Row: {
          id: string
          prioridade: string
          setor_id: string
          tmr_horas: number
          tpr_horas: number
        }
        Insert: {
          id?: string
          prioridade: string
          setor_id: string
          tmr_horas: number
          tpr_horas: number
        }
        Update: {
          id?: string
          prioridade?: string
          setor_id?: string
          tmr_horas?: number
          tpr_horas?: number
        }
        Relationships: [
          {
            foreignKeyName: "chamado_sla_setor_id_fkey"
            columns: ["setor_id"]
            isOneToOne: false
            referencedRelation: "chamado_setores"
            referencedColumns: ["id"]
          },
        ]
      }
      chamados: {
        Row: {
          atendente_id: string | null
          created_at: string
          descricao: string
          encerrado_em: string | null
          filial_id: string | null
          id: string
          impacto: string
          item_id: string | null
          numero: number
          pausado_desde: string | null
          pausado_min: number
          prazo_resposta: string
          prazo_solucao: string
          prioridade: string
          reaberturas: number
          resolvido_em: string | null
          respondido_em: string | null
          servico_id: string
          setor_id: string
          solicitante_id: string
          solicitante_nome: string | null
          status: string
          titulo: string
          updated_at: string
          urgencia: string
        }
        Insert: {
          atendente_id?: string | null
          created_at?: string
          descricao: string
          encerrado_em?: string | null
          filial_id?: string | null
          id?: string
          impacto: string
          item_id?: string | null
          numero?: never
          pausado_desde?: string | null
          pausado_min?: number
          prazo_resposta: string
          prazo_solucao: string
          prioridade: string
          reaberturas?: number
          resolvido_em?: string | null
          respondido_em?: string | null
          servico_id: string
          setor_id: string
          solicitante_id?: string
          solicitante_nome?: string | null
          status?: string
          titulo: string
          updated_at?: string
          urgencia: string
        }
        Update: {
          atendente_id?: string | null
          created_at?: string
          descricao?: string
          encerrado_em?: string | null
          filial_id?: string | null
          id?: string
          impacto?: string
          item_id?: string | null
          numero?: never
          pausado_desde?: string | null
          pausado_min?: number
          prazo_resposta?: string
          prazo_solucao?: string
          prioridade?: string
          reaberturas?: number
          resolvido_em?: string | null
          respondido_em?: string | null
          servico_id?: string
          setor_id?: string
          solicitante_id?: string
          solicitante_nome?: string | null
          status?: string
          titulo?: string
          updated_at?: string
          urgencia?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamados_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "chamado_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "chamado_servicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_setor_id_fkey"
            columns: ["setor_id"]
            isOneToOne: false
            referencedRelation: "chamado_setores"
            referencedColumns: ["id"]
          },
        ]
      }
      cliente_logos: {
        Row: {
          atualizado_por: string | null
          cliente_nome: string
          cnpj_raiz: string
          fonte: string | null
          logo_url: string
          updated_at: string
        }
        Insert: {
          atualizado_por?: string | null
          cliente_nome: string
          cnpj_raiz: string
          fonte?: string | null
          logo_url: string
          updated_at?: string
        }
        Update: {
          atualizado_por?: string | null
          cliente_nome?: string
          cnpj_raiz?: string
          fonte?: string | null
          logo_url?: string
          updated_at?: string
        }
        Relationships: []
      }
      colaborador_apelidos: {
        Row: {
          colaborador_id: string
          confianca: number | null
          created_at: string
          created_by: string | null
          id: string
          motivo: string | null
          nome_exemplo: string | null
          nome_norm: string
          origem: string
          status: string
          updated_at: string
        }
        Insert: {
          colaborador_id: string
          confianca?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          motivo?: string | null
          nome_exemplo?: string | null
          nome_norm: string
          origem?: string
          status?: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string
          confianca?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          motivo?: string | null
          nome_exemplo?: string | null
          nome_norm?: string
          origem?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "colaborador_apelidos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      combustivel_nfe: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          chave: string
          created_at: string
          destinatario_cnpj: string | null
          destinatario_nome: string | null
          emissao: string
          emitente_cnpj: string
          emitente_nome: string | null
          estorno: boolean
          filial_id: string | null
          id: string
          importado_por: string | null
          itens: Json
          natureza: string | null
          nf_referenciada_chave: string | null
          numero: number
          observacoes: string | null
          serie: number | null
          valor_total: number
          vencimento: string | null
        }
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          chave: string
          created_at?: string
          destinatario_cnpj?: string | null
          destinatario_nome?: string | null
          emissao: string
          emitente_cnpj: string
          emitente_nome?: string | null
          estorno?: boolean
          filial_id?: string | null
          id?: string
          importado_por?: string | null
          itens?: Json
          natureza?: string | null
          nf_referenciada_chave?: string | null
          numero: number
          observacoes?: string | null
          serie?: number | null
          valor_total: number
          vencimento?: string | null
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          chave?: string
          created_at?: string
          destinatario_cnpj?: string | null
          destinatario_nome?: string | null
          emissao?: string
          emitente_cnpj?: string
          emitente_nome?: string | null
          estorno?: boolean
          filial_id?: string | null
          id?: string
          importado_por?: string | null
          itens?: Json
          natureza?: string | null
          nf_referenciada_chave?: string | null
          numero?: number
          observacoes?: string | null
          serie?: number | null
          valor_total?: number
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "combustivel_nfe_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      config_lembretes_aniversario: {
        Row: {
          ativo: boolean
          atualizado_em: string
          atualizado_por: string | null
          canal: string
          criado_em: string
          criado_por: string | null
          destinatarios: Json
          dias_antecedencia: number
          hora_envio: string
          id: string
          timezone: string
        }
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          canal?: string
          criado_em?: string
          criado_por?: string | null
          destinatarios?: Json
          dias_antecedencia?: number
          hora_envio?: string
          id?: string
          timezone?: string
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          canal?: string
          criado_em?: string
          criado_por?: string | null
          destinatarios?: Json
          dias_antecedencia?: number
          hora_envio?: string
          id?: string
          timezone?: string
        }
        Relationships: []
      }
      consistencia_pendencias: {
        Row: {
          aberta: boolean
          chave: string
          descricao: string
          detectada_em: string
          filial_id: string | null
          id: string
          ref_id: string | null
          resolvida_em: string | null
          tipo: string
          visto_em: string
        }
        Insert: {
          aberta?: boolean
          chave: string
          descricao: string
          detectada_em?: string
          filial_id?: string | null
          id?: string
          ref_id?: string | null
          resolvida_em?: string | null
          tipo: string
          visto_em?: string
        }
        Update: {
          aberta?: boolean
          chave?: string
          descricao?: string
          detectada_em?: string
          filial_id?: string | null
          id?: string
          ref_id?: string | null
          resolvida_em?: string | null
          tipo?: string
          visto_em?: string
        }
        Relationships: []
      }
      contract_amendments: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          data_assinatura: string
          descricao: string | null
          id: string
          novo_vencimento: string | null
          numero: string
          tipo: string
          valor_acrescimo: number
        }
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          data_assinatura: string
          descricao?: string | null
          id?: string
          novo_vencimento?: string | null
          numero: string
          tipo: string
          valor_acrescimo?: number
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          data_assinatura?: string
          descricao?: string | null
          id?: string
          novo_vencimento?: string | null
          numero?: string
          tipo?: string
          valor_acrescimo?: number
        }
        Relationships: [
          {
            foreignKeyName: "contract_amendments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_audit_log: {
        Row: {
          acao: string
          campos: Json
          contract_id: string
          created_at: string
          id: string
          registro_id: string | null
          tabela: string
          user_email: string | null
          user_id: string | null
          user_nome: string | null
        }
        Insert: {
          acao: string
          campos?: Json
          contract_id: string
          created_at?: string
          id?: string
          registro_id?: string | null
          tabela: string
          user_email?: string | null
          user_id?: string | null
          user_nome?: string | null
        }
        Update: {
          acao?: string
          campos?: Json
          contract_id?: string
          created_at?: string
          id?: string
          registro_id?: string | null
          tabela?: string
          user_email?: string | null
          user_id?: string | null
          user_nome?: string | null
        }
        Relationships: []
      }
      contract_filiais: {
        Row: {
          contract_id: string
          created_at: string
          filial_id: string
        }
        Insert: {
          contract_id: string
          created_at?: string
          filial_id: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          filial_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_filiais_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_filiais_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_readjustments: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          data_aplicacao: string
          id: string
          indice: string
          observacoes: string | null
          percentual: number
          valor_mensal_anterior: number
          valor_mensal_novo: number
        }
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          data_aplicacao: string
          id?: string
          indice: string
          observacoes?: string | null
          percentual: number
          valor_mensal_anterior: number
          valor_mensal_novo: number
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          data_aplicacao?: string
          id?: string
          indice?: string
          observacoes?: string | null
          percentual?: number
          valor_mensal_anterior?: number
          valor_mensal_novo?: number
        }
        Relationships: [
          {
            foreignKeyName: "contract_readjustments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          analista_id: string | null
          aplicacao_reajuste: string | null
          area_cliente_qr: boolean
          branch_id: string | null
          cliente_emails: string[]
          cliente_emails_autorizadores: string[]
          cliente_telefones: string[]
          cnpj: string | null
          cod_sap: string
          contratada: string
          created_at: string
          criterio_reajuste: string | null
          data_inicio: string
          data_vencimento: string
          empresa_norauto: string | null
          filial_id: string | null
          fiscal_id: string | null
          fornecedor_id: string | null
          gestor_id: string | null
          id: string
          indice_reajuste: string | null
          manut_alcada: string | null
          manut_clausula: string | null
          manut_limite_valor: number | null
          manut_matriz: Json | null
          mes_reajuste: string | null
          numero_contrato: string
          objeto: string | null
          organization_id: string | null
          prazo_dias: number | null
          prazo_indeterminado: boolean
          preposto_contato: string | null
          preposto_nome: string | null
          proximo_reajuste: string | null
          repactuacao_combustivel: string | null
          responsavel_faturamento: string | null
          rule_profile_id: string | null
          rules_override: Json
          situacao_reajuste: string | null
          status: string
          termino_aditivo_importado: string | null
          termino_aditivo_vigente: string | null
          termos_aditivos: number | null
          termos_aditivos_importados: number | null
          tipo_locacao: string | null
          uf: string | null
          unidade_negocio: string | null
          updated_at: string
          valor_contratual: number | null
          vigencia_meses: number | null
        }
        Insert: {
          analista_id?: string | null
          aplicacao_reajuste?: string | null
          area_cliente_qr?: boolean
          branch_id?: string | null
          cliente_emails?: string[]
          cliente_emails_autorizadores?: string[]
          cliente_telefones?: string[]
          cnpj?: string | null
          cod_sap: string
          contratada: string
          created_at?: string
          criterio_reajuste?: string | null
          data_inicio: string
          data_vencimento: string
          empresa_norauto?: string | null
          filial_id?: string | null
          fiscal_id?: string | null
          fornecedor_id?: string | null
          gestor_id?: string | null
          id?: string
          indice_reajuste?: string | null
          manut_alcada?: string | null
          manut_clausula?: string | null
          manut_limite_valor?: number | null
          manut_matriz?: Json | null
          mes_reajuste?: string | null
          numero_contrato: string
          objeto?: string | null
          organization_id?: string | null
          prazo_dias?: number | null
          prazo_indeterminado?: boolean
          preposto_contato?: string | null
          preposto_nome?: string | null
          proximo_reajuste?: string | null
          repactuacao_combustivel?: string | null
          responsavel_faturamento?: string | null
          rule_profile_id?: string | null
          rules_override?: Json
          situacao_reajuste?: string | null
          status?: string
          termino_aditivo_importado?: string | null
          termino_aditivo_vigente?: string | null
          termos_aditivos?: number | null
          termos_aditivos_importados?: number | null
          tipo_locacao?: string | null
          uf?: string | null
          unidade_negocio?: string | null
          updated_at?: string
          valor_contratual?: number | null
          vigencia_meses?: number | null
        }
        Update: {
          analista_id?: string | null
          aplicacao_reajuste?: string | null
          area_cliente_qr?: boolean
          branch_id?: string | null
          cliente_emails?: string[]
          cliente_emails_autorizadores?: string[]
          cliente_telefones?: string[]
          cnpj?: string | null
          cod_sap?: string
          contratada?: string
          created_at?: string
          criterio_reajuste?: string | null
          data_inicio?: string
          data_vencimento?: string
          empresa_norauto?: string | null
          filial_id?: string | null
          fiscal_id?: string | null
          fornecedor_id?: string | null
          gestor_id?: string | null
          id?: string
          indice_reajuste?: string | null
          manut_alcada?: string | null
          manut_clausula?: string | null
          manut_limite_valor?: number | null
          manut_matriz?: Json | null
          mes_reajuste?: string | null
          numero_contrato?: string
          objeto?: string | null
          organization_id?: string | null
          prazo_dias?: number | null
          prazo_indeterminado?: boolean
          preposto_contato?: string | null
          preposto_nome?: string | null
          proximo_reajuste?: string | null
          repactuacao_combustivel?: string | null
          responsavel_faturamento?: string | null
          rule_profile_id?: string | null
          rules_override?: Json
          situacao_reajuste?: string | null
          status?: string
          termino_aditivo_importado?: string | null
          termino_aditivo_vigente?: string | null
          termos_aditivos?: number | null
          termos_aditivos_importados?: number | null
          tipo_locacao?: string | null
          uf?: string | null
          unidade_negocio?: string | null
          updated_at?: string
          valor_contratual?: number | null
          vigencia_meses?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contracts_analista_id_fkey"
            columns: ["analista_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_fiscal_id_fkey"
            columns: ["fiscal_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_gestor_id_fkey"
            columns: ["gestor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_rule_profile_id_fkey"
            columns: ["rule_profile_id"]
            isOneToOne: false
            referencedRelation: "measurement_rule_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_documento_acessos: {
        Row: {
          acao: string
          contract_id: string
          created_at: string
          documento_id: string
          id: string
          usuario_id: string
        }
        Insert: {
          acao: string
          contract_id: string
          created_at?: string
          documento_id: string
          id?: string
          usuario_id?: string
        }
        Update: {
          acao?: string
          contract_id?: string
          created_at?: string
          documento_id?: string
          id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contrato_documento_acessos_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "contrato_documentos"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_documento_decisoes: {
        Row: {
          contract_id: string
          decidido_em: string
          documento_id: string
          id: string
          observacao: string | null
          responsavel_id: string
          status: string
          vigencia_inicio: string | null
        }
        Insert: {
          contract_id: string
          decidido_em?: string
          documento_id: string
          id?: string
          observacao?: string | null
          responsavel_id?: string
          status: string
          vigencia_inicio?: string | null
        }
        Update: {
          contract_id?: string
          decidido_em?: string
          documento_id?: string
          id?: string
          observacao?: string | null
          responsavel_id?: string
          status?: string
          vigencia_inicio?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contrato_documento_decisoes_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "contrato_documentos"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_documentos: {
        Row: {
          aditivo_numero: number | null
          arquivo_nome: string
          arquivo_path: string
          arquivo_sha256: string | null
          contract_id: string
          created_at: string
          data_documento: string | null
          enviado_por: string | null
          id: string
          observacao: string | null
          tipo: string
          titulo: string
          versao: number
        }
        Insert: {
          aditivo_numero?: number | null
          arquivo_nome: string
          arquivo_path: string
          arquivo_sha256?: string | null
          contract_id: string
          created_at?: string
          data_documento?: string | null
          enviado_por?: string | null
          id?: string
          observacao?: string | null
          tipo: string
          titulo: string
          versao?: number
        }
        Update: {
          aditivo_numero?: number | null
          arquivo_nome?: string
          arquivo_path?: string
          arquivo_sha256?: string | null
          contract_id?: string
          created_at?: string
          data_documento?: string | null
          enviado_por?: string | null
          id?: string
          observacao?: string | null
          tipo?: string
          titulo?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "contrato_documentos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_frota: {
        Row: {
          condicao: string
          contract_id: string
          created_at: string
          created_by: string | null
          descricao: string
          id: string
          item: number
          km_mes_estimado: number | null
          modelo_id: string
          observacoes: string | null
          quantidade: number
          requisitos: string[]
          updated_at: string
        }
        Insert: {
          condicao?: string
          contract_id: string
          created_at?: string
          created_by?: string | null
          descricao: string
          id?: string
          item?: number
          km_mes_estimado?: number | null
          modelo_id: string
          observacoes?: string | null
          quantidade?: number
          requisitos?: string[]
          updated_at?: string
        }
        Update: {
          condicao?: string
          contract_id?: string
          created_at?: string
          created_by?: string | null
          descricao?: string
          id?: string
          item?: number
          km_mes_estimado?: number | null
          modelo_id?: string
          observacoes?: string | null
          quantidade?: number
          requisitos?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contrato_frota_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_frota_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "frota_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_frota_documentos: {
        Row: {
          assinado_em: string | null
          assinado_por: string | null
          assinatura_imagem: string | null
          assinatura_ip: string | null
          assinatura_user_agent: string | null
          codigo_verificacao: string | null
          conteudo: Json
          contract_id: string
          emitido_em: string
          emitido_por: string | null
          hash_sha256: string | null
          id: string
          local_emissao: string | null
          minuta: boolean
          modelo_id: string | null
          numero: string
          oficial: boolean
          signatario_cargo: string | null
          signatario_nome: string | null
          versao: number
        }
        Insert: {
          assinado_em?: string | null
          assinado_por?: string | null
          assinatura_imagem?: string | null
          assinatura_ip?: string | null
          assinatura_user_agent?: string | null
          codigo_verificacao?: string | null
          conteudo: Json
          contract_id: string
          emitido_em?: string
          emitido_por?: string | null
          hash_sha256?: string | null
          id?: string
          local_emissao?: string | null
          minuta?: boolean
          modelo_id?: string | null
          numero: string
          oficial?: boolean
          signatario_cargo?: string | null
          signatario_nome?: string | null
          versao: number
        }
        Update: {
          assinado_em?: string | null
          assinado_por?: string | null
          assinatura_imagem?: string | null
          assinatura_ip?: string | null
          assinatura_user_agent?: string | null
          codigo_verificacao?: string | null
          conteudo?: Json
          contract_id?: string
          emitido_em?: string
          emitido_por?: string | null
          hash_sha256?: string | null
          id?: string
          local_emissao?: string | null
          minuta?: boolean
          modelo_id?: string | null
          numero?: string
          oficial?: boolean
          signatario_cargo?: string | null
          signatario_nome?: string | null
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "contrato_frota_documentos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_frota_documentos_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "frota_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_frota_vida_util: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          id: string
          km: number | null
          meses: number | null
          modelo_id: string
          observacao: string | null
          ordem: number
          peca: string
          sistema: string
          updated_at: string
        }
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          km?: number | null
          meses?: number | null
          modelo_id: string
          observacao?: string | null
          ordem?: number
          peca: string
          sistema: string
          updated_at?: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          km?: number | null
          meses?: number | null
          modelo_id?: string
          observacao?: string | null
          ordem?: number
          peca?: string
          sistema?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contrato_frota_vida_util_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_frota_vida_util_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "frota_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_centers: {
        Row: {
          ativo: boolean
          categoria: string | null
          codigo: string
          descricao: string
          ga: string | null
          gg: string | null
          id: string
        }
        Insert: {
          ativo?: boolean
          categoria?: string | null
          codigo: string
          descricao: string
          ga?: string | null
          gg?: string | null
          id?: string
        }
        Update: {
          ativo?: boolean
          categoria?: string | null
          codigo?: string
          descricao?: string
          ga?: string | null
          gg?: string | null
          id?: string
        }
        Relationships: []
      }
      ctrl_auditoria: {
        Row: {
          acao: string
          alerta_id: string | null
          antes: Json | null
          autor_id: string | null
          autor_nome: string | null
          contract_id: string
          depois: Json | null
          entidade: string
          filial_id: string
          historico_recuperado: boolean
          id: string
          importacao_id: string
          modulo: string
          nome_arquivo: string
          ocorreu_em: string
          registrado_em: string
          registro_id: string
        }
        Insert: {
          acao: string
          alerta_id?: string | null
          antes?: Json | null
          autor_id?: string | null
          autor_nome?: string | null
          contract_id: string
          depois?: Json | null
          entidade: string
          filial_id: string
          historico_recuperado?: boolean
          id?: string
          importacao_id: string
          modulo: string
          nome_arquivo: string
          ocorreu_em: string
          registrado_em?: string
          registro_id: string
        }
        Update: {
          acao?: string
          alerta_id?: string | null
          antes?: Json | null
          autor_id?: string | null
          autor_nome?: string | null
          contract_id?: string
          depois?: Json | null
          entidade?: string
          filial_id?: string
          historico_recuperado?: boolean
          id?: string
          importacao_id?: string
          modulo?: string
          nome_arquivo?: string
          ocorreu_em?: string
          registrado_em?: string
          registro_id?: string
        }
        Relationships: []
      }
      ctrl_auditoria_selos: {
        Row: {
          auditoria_id: string
          base_anterior: boolean
          conteudo_hash: string
          contract_id: string
          filial_id: string
          importacao_id: string
          modulo: string
          selado_em: string
        }
        Insert: {
          auditoria_id: string
          base_anterior?: boolean
          conteudo_hash: string
          contract_id: string
          filial_id: string
          importacao_id: string
          modulo: string
          selado_em?: string
        }
        Update: {
          auditoria_id?: string
          base_anterior?: boolean
          conteudo_hash?: string
          contract_id?: string
          filial_id?: string
          importacao_id?: string
          modulo?: string
          selado_em?: string
        }
        Relationships: []
      }
      ctrl_importacoes: {
        Row: {
          ano: number
          arquivo_base64: string
          arquivo_hash: string
          contract_id: string
          filial_id: string
          id: string
          importado_em: string
          importado_por: string | null
          mapeamento: Json
          modulo: string
          nome_arquivo: string
          observacoes: string
          workbook: Json
        }
        Insert: {
          ano: number
          arquivo_base64: string
          arquivo_hash: string
          contract_id: string
          filial_id: string
          id?: string
          importado_em?: string
          importado_por?: string | null
          mapeamento: Json
          modulo: string
          nome_arquivo: string
          observacoes?: string
          workbook: Json
        }
        Update: {
          ano?: number
          arquivo_base64?: string
          arquivo_hash?: string
          contract_id?: string
          filial_id?: string
          id?: string
          importado_em?: string
          importado_por?: string | null
          mapeamento?: Json
          modulo?: string
          nome_arquivo?: string
          observacoes?: string
          workbook?: Json
        }
        Relationships: [
          {
            foreignKeyName: "ctrl_importacoes_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ctrl_importacoes_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      ctrl_notificacao_leituras: {
        Row: {
          lida_em: string
          notificacao_id: string
          user_id: string
        }
        Insert: {
          lida_em?: string
          notificacao_id: string
          user_id: string
        }
        Update: {
          lida_em?: string
          notificacao_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ctrl_notificacao_leituras_notificacao_id_fkey"
            columns: ["notificacao_id"]
            isOneToOne: false
            referencedRelation: "ctrl_notificacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      ctrl_notificacoes: {
        Row: {
          auditoria_id: string
          id: string
        }
        Insert: {
          auditoria_id: string
          id?: string
        }
        Update: {
          auditoria_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ctrl_notificacoes_auditoria_id_fkey"
            columns: ["auditoria_id"]
            isOneToOne: true
            referencedRelation: "ctrl_auditoria"
            referencedColumns: ["id"]
          },
        ]
      }
      ctrl_revisoes: {
        Row: {
          alerta_id: string
          autor_id: string
          autor_nome: string
          id: string
          importacao_id: string
          justificativa: string
          registrado_em: string
          responsavel: string
          status: string
          versao: number
        }
        Insert: {
          alerta_id: string
          autor_id: string
          autor_nome: string
          id?: string
          importacao_id: string
          justificativa: string
          registrado_em?: string
          responsavel: string
          status: string
          versao: number
        }
        Update: {
          alerta_id?: string
          autor_id?: string
          autor_nome?: string
          id?: string
          importacao_id?: string
          justificativa?: string
          registrado_em?: string
          responsavel?: string
          status?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "ctrl_revisoes_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "ctrl_importacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_assinaturas: {
        Row: {
          assinado_documento: string | null
          assinado_em: string | null
          assinado_nome: string | null
          assinatura_png: string | null
          colaborador_id: string
          contato: string | null
          conteudo_hash: string | null
          criado_em: string
          criado_por: string | null
          entregas: string[]
          expira_em: string
          id: string
          ip: string | null
          nome: string
          revogado_em: string | null
          revogado_por: string | null
          token: string
          user_agent: string | null
        }
        Insert: {
          assinado_documento?: string | null
          assinado_em?: string | null
          assinado_nome?: string | null
          assinatura_png?: string | null
          colaborador_id: string
          contato?: string | null
          conteudo_hash?: string | null
          criado_em?: string
          criado_por?: string | null
          entregas: string[]
          expira_em: string
          id?: string
          ip?: string | null
          nome: string
          revogado_em?: string | null
          revogado_por?: string | null
          token: string
          user_agent?: string | null
        }
        Update: {
          assinado_documento?: string | null
          assinado_em?: string | null
          assinado_nome?: string | null
          assinatura_png?: string | null
          colaborador_id?: string
          contato?: string | null
          conteudo_hash?: string | null
          criado_em?: string
          criado_por?: string | null
          entregas?: string[]
          expira_em?: string
          id?: string
          ip?: string | null
          nome?: string
          revogado_em?: string | null
          revogado_por?: string | null
          token?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "epi_assinaturas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_auditoria: {
        Row: {
          acao: string
          colaborador_id: string
          criado_em: string
          detalhe: string | null
          entrega_id: string | null
          ficha_importada_id: string | null
          id: string
          usuario: string | null
        }
        Insert: {
          acao: string
          colaborador_id: string
          criado_em?: string
          detalhe?: string | null
          entrega_id?: string | null
          ficha_importada_id?: string | null
          id?: string
          usuario?: string | null
        }
        Update: {
          acao?: string
          colaborador_id?: string
          criado_em?: string
          detalhe?: string | null
          entrega_id?: string | null
          ficha_importada_id?: string | null
          id?: string
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "epi_auditoria_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_auditoria_ficha_importada_id_fkey"
            columns: ["ficha_importada_id"]
            isOneToOne: false
            referencedRelation: "epi_fichas_importadas"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_ca_base: {
        Row: {
          aprovado_para: string | null
          atualizado_em: string
          ca: string
          cnpj: string | null
          cor: string | null
          descricao: string | null
          equipamento: string | null
          fabricante: string | null
          marca: string | null
          referencia: string | null
          situacao: string | null
          validade: string | null
        }
        Insert: {
          aprovado_para?: string | null
          atualizado_em?: string
          ca: string
          cnpj?: string | null
          cor?: string | null
          descricao?: string | null
          equipamento?: string | null
          fabricante?: string | null
          marca?: string | null
          referencia?: string | null
          situacao?: string | null
          validade?: string | null
        }
        Update: {
          aprovado_para?: string | null
          atualizado_em?: string
          ca?: string
          cnpj?: string | null
          cor?: string | null
          descricao?: string | null
          equipamento?: string | null
          fabricante?: string | null
          marca?: string | null
          referencia?: string | null
          situacao?: string | null
          validade?: string | null
        }
        Relationships: []
      }
      epi_entregas: {
        Row: {
          anulada_em: string | null
          anulada_motivo: string | null
          anulada_por: string | null
          ca_numero: string | null
          categoria: string
          colaborador_id: string
          created_at: string
          criado_por: string | null
          custo_unitario: number | null
          devolucao_motivo: string | null
          devolvido_em: string | null
          entregue_em: string
          ficha_importada_id: string | null
          filial_id: string | null
          id: string
          item_id: string
          item_nome: string
          motivo: string
          observacoes: string | null
          origem: string
          quantidade: number
          responsavel_entrega: string | null
          tamanho: string
          troca_prevista: string | null
        }
        Insert: {
          anulada_em?: string | null
          anulada_motivo?: string | null
          anulada_por?: string | null
          ca_numero?: string | null
          categoria?: string
          colaborador_id: string
          created_at?: string
          criado_por?: string | null
          custo_unitario?: number | null
          devolucao_motivo?: string | null
          devolvido_em?: string | null
          entregue_em?: string
          ficha_importada_id?: string | null
          filial_id?: string | null
          id?: string
          item_id: string
          item_nome?: string
          motivo?: string
          observacoes?: string | null
          origem?: string
          quantidade?: number
          responsavel_entrega?: string | null
          tamanho?: string
          troca_prevista?: string | null
        }
        Update: {
          anulada_em?: string | null
          anulada_motivo?: string | null
          anulada_por?: string | null
          ca_numero?: string | null
          categoria?: string
          colaborador_id?: string
          created_at?: string
          criado_por?: string | null
          custo_unitario?: number | null
          devolucao_motivo?: string | null
          devolvido_em?: string | null
          entregue_em?: string
          ficha_importada_id?: string | null
          filial_id?: string | null
          id?: string
          item_id?: string
          item_nome?: string
          motivo?: string
          observacoes?: string | null
          origem?: string
          quantidade?: number
          responsavel_entrega?: string | null
          tamanho?: string
          troca_prevista?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "epi_entregas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_entregas_ficha_importada_id_fkey"
            columns: ["ficha_importada_id"]
            isOneToOne: false
            referencedRelation: "epi_fichas_importadas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_entregas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_entregas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "epi_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_estoque_movimentos: {
        Row: {
          created_at: string
          criado_por: string | null
          documento: string | null
          entrega_id: string | null
          filial_id: string
          id: string
          item_id: string
          motivo: string | null
          quantidade: number
          tamanho: string
          tipo: string
        }
        Insert: {
          created_at?: string
          criado_por?: string | null
          documento?: string | null
          entrega_id?: string | null
          filial_id: string
          id?: string
          item_id: string
          motivo?: string | null
          quantidade: number
          tamanho?: string
          tipo: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          documento?: string | null
          entrega_id?: string | null
          filial_id?: string
          id?: string
          item_id?: string
          motivo?: string | null
          quantidade?: number
          tamanho?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "epi_estoque_movimentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_estoque_movimentos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "epi_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_exigencias: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          funcao: string
          id: string
          item_id: string
          risco: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          funcao: string
          id?: string
          item_id: string
          risco?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          funcao?: string
          id?: string
          item_id?: string
          risco?: string
        }
        Relationships: [
          {
            foreignKeyName: "epi_exigencias_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "epi_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_fichas_importadas: {
        Row: {
          arquivo_nome: string
          arquivo_path: string
          arquivo_sha256: string
          colaborador_id: string
          cpf_documento: string | null
          created_at: string
          criado_por: string | null
          data_ficha: string | null
          empresa_documento: string | null
          id: string
          itens_importados: number
          leitura: Json
          nome_documento: string | null
          observacoes: string | null
        }
        Insert: {
          arquivo_nome: string
          arquivo_path: string
          arquivo_sha256: string
          colaborador_id: string
          cpf_documento?: string | null
          created_at?: string
          criado_por?: string | null
          data_ficha?: string | null
          empresa_documento?: string | null
          id?: string
          itens_importados?: number
          leitura?: Json
          nome_documento?: string | null
          observacoes?: string | null
        }
        Update: {
          arquivo_nome?: string
          arquivo_path?: string
          arquivo_sha256?: string
          colaborador_id?: string
          cpf_documento?: string | null
          created_at?: string
          criado_por?: string | null
          data_ficha?: string | null
          empresa_documento?: string | null
          id?: string
          itens_importados?: number
          leitura?: Json
          nome_documento?: string | null
          observacoes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "epi_fichas_importadas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_item_apelidos: {
        Row: {
          atualizado_por: string | null
          item_id: string
          texto_norm: string
          updated_at: string
          usos: number
        }
        Insert: {
          atualizado_por?: string | null
          item_id: string
          texto_norm: string
          updated_at?: string
          usos?: number
        }
        Update: {
          atualizado_por?: string | null
          item_id?: string
          texto_norm?: string
          updated_at?: string
          usos?: number
        }
        Relationships: [
          {
            foreignKeyName: "epi_item_apelidos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "epi_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_itens: {
        Row: {
          ativo: boolean
          ca_aprovado_para: string | null
          ca_conferido_em: string | null
          ca_fabricante: string | null
          ca_numero: string | null
          ca_situacao: string | null
          ca_validade: string | null
          categoria: string
          created_at: string
          custo_unitario: number | null
          estoque_minimo: number
          fabricante: string | null
          foto_path: string | null
          id: string
          liberacao_obs: string | null
          liberado: boolean
          liberado_em: string | null
          liberado_por: string | null
          liberado_por_nome: string | null
          nome: string
          observacoes: string | null
          qtd_padrao: number
          tamanho_tipo: string
          troca_dias: number | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          ca_aprovado_para?: string | null
          ca_conferido_em?: string | null
          ca_fabricante?: string | null
          ca_numero?: string | null
          ca_situacao?: string | null
          ca_validade?: string | null
          categoria: string
          created_at?: string
          custo_unitario?: number | null
          estoque_minimo?: number
          fabricante?: string | null
          foto_path?: string | null
          id?: string
          liberacao_obs?: string | null
          liberado?: boolean
          liberado_em?: string | null
          liberado_por?: string | null
          liberado_por_nome?: string | null
          nome: string
          observacoes?: string | null
          qtd_padrao?: number
          tamanho_tipo?: string
          troca_dias?: number | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          ca_aprovado_para?: string | null
          ca_conferido_em?: string | null
          ca_fabricante?: string | null
          ca_numero?: string | null
          ca_situacao?: string | null
          ca_validade?: string | null
          categoria?: string
          created_at?: string
          custo_unitario?: number | null
          estoque_minimo?: number
          fabricante?: string | null
          foto_path?: string | null
          id?: string
          liberacao_obs?: string | null
          liberado?: boolean
          liberado_em?: string | null
          liberado_por?: string | null
          liberado_por_nome?: string | null
          nome?: string
          observacoes?: string | null
          qtd_padrao?: number
          tamanho_tipo?: string
          troca_dias?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      epi_liberacao_historico: {
        Row: {
          acao: string
          ca_numero: string | null
          ca_validade: string | null
          criado_em: string
          id: string
          item_id: string
          item_nome: string | null
          motivo: string | null
          usuario_id: string | null
          usuario_nome: string | null
        }
        Insert: {
          acao: string
          ca_numero?: string | null
          ca_validade?: string | null
          criado_em?: string
          id?: string
          item_id: string
          item_nome?: string | null
          motivo?: string | null
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Update: {
          acao?: string
          ca_numero?: string | null
          ca_validade?: string | null
          criado_em?: string
          id?: string
          item_id?: string
          item_nome?: string | null
          motivo?: string | null
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Relationships: []
      }
      epi_pedido_links: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          filial_id: string
          token: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          filial_id: string
          token?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          filial_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "epi_pedido_links_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: true
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_prazo_historico: {
        Row: {
          criado_em: string
          detalhes: Json
          id: string
          item_id: string | null
          item_nome: string | null
          origem: string
          qtd_entregas: number
          troca_dias_antes: number | null
          troca_dias_depois: number | null
          usuario_id: string | null
          usuario_nome: string | null
        }
        Insert: {
          criado_em?: string
          detalhes?: Json
          id?: string
          item_id?: string | null
          item_nome?: string | null
          origem: string
          qtd_entregas?: number
          troca_dias_antes?: number | null
          troca_dias_depois?: number | null
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Update: {
          criado_em?: string
          detalhes?: Json
          id?: string
          item_id?: string | null
          item_nome?: string | null
          origem?: string
          qtd_entregas?: number
          troca_dias_antes?: number | null
          troca_dias_depois?: number | null
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Relationships: []
      }
      epi_solicitacoes: {
        Row: {
          colaborador_id: string
          created_at: string
          criado_por: string | null
          decidido_em: string | null
          decidido_por: string | null
          decisao_motivo: string | null
          entregas: string[]
          filial_id: string | null
          id: string
          itens: Json
          justificativa: string
          motivo: string
          origem: string
          status: string
        }
        Insert: {
          colaborador_id: string
          created_at?: string
          criado_por?: string | null
          decidido_em?: string | null
          decidido_por?: string | null
          decisao_motivo?: string | null
          entregas?: string[]
          filial_id?: string | null
          id?: string
          itens: Json
          justificativa?: string
          motivo: string
          origem?: string
          status?: string
        }
        Update: {
          colaborador_id?: string
          created_at?: string
          criado_por?: string | null
          decidido_em?: string | null
          decidido_por?: string | null
          decisao_motivo?: string | null
          entregas?: string[]
          filial_id?: string | null
          id?: string
          itens?: Json
          justificativa?: string
          motivo?: string
          origem?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "epi_solicitacoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epi_solicitacoes_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      epi_tamanhos: {
        Row: {
          calca: string | null
          calcado: string | null
          camisa: string | null
          colaborador_id: string
          luva: string | null
          observacoes: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          calca?: string | null
          calcado?: string | null
          camisa?: string | null
          colaborador_id: string
          luva?: string | null
          observacoes?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calca?: string | null
          calcado?: string | null
          camisa?: string | null
          colaborador_id?: string
          luva?: string | null
          observacoes?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "epi_tamanhos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: true
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_ajustes: {
        Row: {
          created_at: string
          created_by: string | null
          data: string
          escala_id: string
          horarios: Json | null
          id: string
          observacao: string | null
          tipo: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          data: string
          escala_id: string
          horarios?: Json | null
          id?: string
          observacao?: string | null
          tipo: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: string
          escala_id?: string
          horarios?: Json | null
          id?: string
          observacao?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala_ajustes_escala_id_fkey"
            columns: ["escala_id"]
            isOneToOne: false
            referencedRelation: "escalas"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_modelos: {
        Row: {
          contract_id: string
          convencao_coletiva: boolean
          created_at: string
          folgas_semana: number[]
          horarios: Json
          id: string
          nome: string
          padrao: string
          tipo: string
        }
        Insert: {
          contract_id: string
          convencao_coletiva?: boolean
          created_at?: string
          folgas_semana?: number[]
          horarios?: Json
          id?: string
          nome: string
          padrao: string
          tipo?: string
        }
        Update: {
          contract_id?: string
          convencao_coletiva?: boolean
          created_at?: string
          folgas_semana?: number[]
          horarios?: Json
          id?: string
          nome?: string
          padrao?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala_modelos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      escalas: {
        Row: {
          ativo: boolean
          colaborador_id: string | null
          contract_id: string
          convencao_coletiva: boolean
          created_at: string
          created_by: string | null
          data_base: string
          fim: string | null
          folgas_semana: number[]
          funcao: string
          horarios: Json
          id: string
          inicio: string | null
          modelo_nome: string | null
          motorista: string
          observacoes: string | null
          padrao: string
          placa: string | null
          rota: string | null
          tipo: string
          updated_at: string
          veiculo: string | null
        }
        Insert: {
          ativo?: boolean
          colaborador_id?: string | null
          contract_id: string
          convencao_coletiva?: boolean
          created_at?: string
          created_by?: string | null
          data_base: string
          fim?: string | null
          folgas_semana?: number[]
          funcao?: string
          horarios?: Json
          id?: string
          inicio?: string | null
          modelo_nome?: string | null
          motorista: string
          observacoes?: string | null
          padrao: string
          placa?: string | null
          rota?: string | null
          tipo?: string
          updated_at?: string
          veiculo?: string | null
        }
        Update: {
          ativo?: boolean
          colaborador_id?: string | null
          contract_id?: string
          convencao_coletiva?: boolean
          created_at?: string
          created_by?: string | null
          data_base?: string
          fim?: string | null
          folgas_semana?: number[]
          funcao?: string
          horarios?: Json
          id?: string
          inicio?: string | null
          modelo_nome?: string | null
          motorista?: string
          observacoes?: string | null
          padrao?: string
          placa?: string | null
          rota?: string | null
          tipo?: string
          updated_at?: string
          veiculo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "escalas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escalas_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_records: {
        Row: {
          aprovacao_status: string | null
          competencia: string | null
          comprovante_url: string | null
          contract_id: string | null
          cost_center_codigo: string | null
          created_at: string
          data_evento: string | null
          descricao: string | null
          funcionario_nome: string | null
          id: string
          infracao_numero: string | null
          item_qqp: string | null
          measurement_id: string
          motivo: string | null
          observacoes: string | null
          origem: string
          os_numero: string | null
          passageiro: string | null
          passagem_numero: string | null
          placa: string | null
          raw: Json | null
          tipo_cobranca: string | null
          valor: number | null
        }
        Insert: {
          aprovacao_status?: string | null
          competencia?: string | null
          comprovante_url?: string | null
          contract_id?: string | null
          cost_center_codigo?: string | null
          created_at?: string
          data_evento?: string | null
          descricao?: string | null
          funcionario_nome?: string | null
          id?: string
          infracao_numero?: string | null
          item_qqp?: string | null
          measurement_id: string
          motivo?: string | null
          observacoes?: string | null
          origem?: string
          os_numero?: string | null
          passageiro?: string | null
          passagem_numero?: string | null
          placa?: string | null
          raw?: Json | null
          tipo_cobranca?: string | null
          valor?: number | null
        }
        Update: {
          aprovacao_status?: string | null
          competencia?: string | null
          comprovante_url?: string | null
          contract_id?: string | null
          cost_center_codigo?: string | null
          created_at?: string
          data_evento?: string | null
          descricao?: string | null
          funcionario_nome?: string | null
          id?: string
          infracao_numero?: string | null
          item_qqp?: string | null
          measurement_id?: string
          motivo?: string | null
          observacoes?: string | null
          origem?: string
          os_numero?: string | null
          passageiro?: string | null
          passagem_numero?: string | null
          placa?: string | null
          raw?: Json | null
          tipo_cobranca?: string | null
          valor?: number | null
        }
        Relationships: []
      }
      feature_flags: {
        Row: {
          chave: string
          created_at: string
          desligada: boolean
          liberar_todos_em: string
          solicitante_id: string
          ticket_id: string | null
        }
        Insert: {
          chave: string
          created_at?: string
          desligada?: boolean
          liberar_todos_em?: string
          solicitante_id: string
          ticket_id?: string | null
        }
        Update: {
          chave?: string
          created_at?: string
          desligada?: boolean
          liberar_todos_em?: string
          solicitante_id?: string
          ticket_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feature_flags_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          anomaly_id: string | null
          comment: string | null
          corrected_value: Json | null
          created_at: string
          id: string
          process_log_id: string | null
          rating: string
          user_id: string
        }
        Insert: {
          anomaly_id?: string | null
          comment?: string | null
          corrected_value?: Json | null
          created_at?: string
          id?: string
          process_log_id?: string | null
          rating: string
          user_id?: string
        }
        Update: {
          anomaly_id?: string | null
          comment?: string | null
          corrected_value?: Json | null
          created_at?: string
          id?: string
          process_log_id?: string | null
          rating?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_process_log_id_fkey"
            columns: ["process_log_id"]
            isOneToOne: false
            referencedRelation: "process_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_loop: {
        Row: {
          anomaly_id: string | null
          context: Json | null
          correction: string
          created_at: string
          created_by: string | null
          error_pattern: string
          feedback_id: string | null
          id: string
          process_name: string | null
          times_applied: number
        }
        Insert: {
          anomaly_id?: string | null
          context?: Json | null
          correction: string
          created_at?: string
          created_by?: string | null
          error_pattern: string
          feedback_id?: string | null
          id?: string
          process_name?: string | null
          times_applied?: number
        }
        Update: {
          anomaly_id?: string | null
          context?: Json | null
          correction?: string
          created_at?: string
          created_by?: string | null
          error_pattern?: string
          feedback_id?: string | null
          id?: string
          process_name?: string | null
          times_applied?: number
        }
        Relationships: [
          {
            foreignKeyName: "feedback_loop_anomaly_id_fkey"
            columns: ["anomaly_id"]
            isOneToOne: false
            referencedRelation: "anomalies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_loop_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback"
            referencedColumns: ["id"]
          },
        ]
      }
      filiais: {
        Row: {
          ativo: boolean
          cidade: string | null
          cnpj: string | null
          codigo: string | null
          created_at: string
          id: string
          is_matriz: boolean
          nome: string
          pneu_codigo: number | null
          pneu_seq: number
          razao_social: string | null
          uf: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          cidade?: string | null
          cnpj?: string | null
          codigo?: string | null
          created_at?: string
          id?: string
          is_matriz?: boolean
          nome: string
          pneu_codigo?: number | null
          pneu_seq?: number
          razao_social?: string | null
          uf?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cidade?: string | null
          cnpj?: string | null
          codigo?: string | null
          created_at?: string
          id?: string
          is_matriz?: boolean
          nome?: string
          pneu_codigo?: number | null
          pneu_seq?: number
          razao_social?: string | null
          uf?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      filial_acessos: {
        Row: {
          created_at: string
          filial_id: string
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          filial_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          filial_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "filial_acessos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_alerta_limites: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          indicador: string
          limite: number
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          indicador: string
          limite?: number
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          indicador?: string
          limite?: number
        }
        Relationships: []
      }
      fin_classificacao_historico: {
        Row: {
          alvo: string
          chave: string
          conta_anterior: string | null
          conta_nova: string | null
          criado_em: string
          id: string
          situacao: string | null
          usuario: string | null
        }
        Insert: {
          alvo: string
          chave: string
          conta_anterior?: string | null
          conta_nova?: string | null
          criado_em?: string
          id?: string
          situacao?: string | null
          usuario?: string | null
        }
        Update: {
          alvo?: string
          chave?: string
          conta_anterior?: string | null
          conta_nova?: string | null
          criado_em?: string
          id?: string
          situacao?: string | null
          usuario?: string | null
        }
        Relationships: []
      }
      fin_credores: {
        Row: {
          agente_financeiro: string | null
          ativo: boolean
          codigo: string
          conta_debito: string | null
          created_at: string
          id: string
          layout: Json
          nome: string
          programa_repasse: string | null
        }
        Insert: {
          agente_financeiro?: string | null
          ativo?: boolean
          codigo: string
          conta_debito?: string | null
          created_at?: string
          id?: string
          layout?: Json
          nome: string
          programa_repasse?: string | null
        }
        Update: {
          agente_financeiro?: string | null
          ativo?: boolean
          codigo?: string
          conta_debito?: string | null
          created_at?: string
          id?: string
          layout?: Json
          nome?: string
          programa_repasse?: string | null
        }
        Relationships: []
      }
      fin_dividas_saldo: {
        Row: {
          created_at: string
          credor: string
          data_ref: string
          empresa: string
          id: string
          informado_por: string | null
          observacao: string | null
          parcelas_restantes: number | null
          saldo_devedor: number
        }
        Insert: {
          created_at?: string
          credor: string
          data_ref: string
          empresa: string
          id?: string
          informado_por?: string | null
          observacao?: string | null
          parcelas_restantes?: number | null
          saldo_devedor: number
        }
        Update: {
          created_at?: string
          credor?: string
          data_ref?: string
          empresa?: string
          id?: string
          informado_por?: string | null
          observacao?: string | null
          parcelas_restantes?: number | null
          saldo_devedor?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_dividas_saldo_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      fin_empresas: {
        Row: {
          aba: string
          arquivo: string
          ativo: boolean
          codigo: string
          drive_id: string
          item_id: string
          nome: string
          ordem: number
          saldo_inicial: number | null
          saldo_inicial_ref: string | null
        }
        Insert: {
          aba?: string
          arquivo: string
          ativo?: boolean
          codigo: string
          drive_id: string
          item_id: string
          nome: string
          ordem?: number
          saldo_inicial?: number | null
          saldo_inicial_ref?: string | null
        }
        Update: {
          aba?: string
          arquivo?: string
          ativo?: boolean
          codigo?: string
          drive_id?: string
          item_id?: string
          nome?: string
          ordem?: number
          saldo_inicial?: number | null
          saldo_inicial_ref?: string | null
        }
        Relationships: []
      }
      fin_export_confirmacoes: {
        Row: {
          confirmado_em: string
          empresa: string | null
          id: string
          indicadores: string[]
          notas: Json
          notas_sem_valor: number
          relatorio: string
          user_id: string
          usuario_email: string | null
          usuario_nome: string | null
        }
        Insert: {
          confirmado_em?: string
          empresa?: string | null
          id?: string
          indicadores?: string[]
          notas?: Json
          notas_sem_valor?: number
          relatorio: string
          user_id?: string
          usuario_email?: string | null
          usuario_nome?: string | null
        }
        Update: {
          confirmado_em?: string
          empresa?: string | null
          id?: string
          indicadores?: string[]
          notas?: Json
          notas_sem_valor?: number
          relatorio?: string
          user_id?: string
          usuario_email?: string | null
          usuario_nome?: string | null
        }
        Relationships: []
      }
      fin_finalidade_mapa: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          conta_codigo: string
          finalidade_norm: string
          situacao: string
          tipo: string
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          conta_codigo: string
          finalidade_norm: string
          situacao?: string
          tipo: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          conta_codigo?: string
          finalidade_norm?: string
          situacao?: string
          tipo?: string
        }
        Relationships: []
      }
      fin_financ_alertas: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          chave: string
          contrato_id: string | null
          nota: string | null
          prazo: string | null
          regra: string
          responsavel: string | null
          status: string
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          chave: string
          contrato_id?: string | null
          nota?: string | null
          prazo?: string | null
          regra: string
          responsavel?: string | null
          status?: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          chave?: string
          contrato_id?: string | null
          nota?: string | null
          prazo?: string | null
          regra?: string
          responsavel?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_alertas_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financ_ativos: {
        Row: {
          alienacao_fiduciaria: boolean
          ano_fabricacao: string | null
          ano_modelo: string | null
          carroceria: string | null
          chassi: string | null
          contrato_id: string
          created_at: string
          crv_status: string | null
          descricao: string | null
          gravame: boolean
          id: string
          marca: string | null
          modelo: string | null
          nota_fiscal: string | null
          placa: string | null
          placa_norm: string | null
          renavam: string | null
          tipo: string | null
          updated_at: string
          valor_unitario: number | null
          veiculo_id: string | null
        }
        Insert: {
          alienacao_fiduciaria?: boolean
          ano_fabricacao?: string | null
          ano_modelo?: string | null
          carroceria?: string | null
          chassi?: string | null
          contrato_id: string
          created_at?: string
          crv_status?: string | null
          descricao?: string | null
          gravame?: boolean
          id?: string
          marca?: string | null
          modelo?: string | null
          nota_fiscal?: string | null
          placa?: string | null
          placa_norm?: string | null
          renavam?: string | null
          tipo?: string | null
          updated_at?: string
          valor_unitario?: number | null
          veiculo_id?: string | null
        }
        Update: {
          alienacao_fiduciaria?: boolean
          ano_fabricacao?: string | null
          ano_modelo?: string | null
          carroceria?: string | null
          chassi?: string | null
          contrato_id?: string
          created_at?: string
          crv_status?: string | null
          descricao?: string | null
          gravame?: boolean
          id?: string
          marca?: string | null
          modelo?: string | null
          nota_fiscal?: string | null
          placa?: string | null
          placa_norm?: string | null
          renavam?: string | null
          tipo?: string | null
          updated_at?: string
          valor_unitario?: number | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_ativos_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_financ_ativos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financ_config: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          dias_aviso: number
          id: number
          taxa_oportunidade_aa: number | null
          tol_arredondamento: number
          tol_dias: number
          tol_pct_ajuste: number
          tol_valor: number
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          dias_aviso?: number
          id?: number
          taxa_oportunidade_aa?: number | null
          tol_arredondamento?: number
          tol_dias?: number
          tol_pct_ajuste?: number
          tol_valor?: number
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          dias_aviso?: number
          id?: number
          taxa_oportunidade_aa?: number | null
          tol_arredondamento?: number
          tol_dias?: number
          tol_pct_ajuste?: number
          tol_valor?: number
        }
        Relationships: []
      }
      fin_financ_correcoes: {
        Row: {
          campo: string
          contrato_id: string | null
          criado_em: string
          id: string
          importacao_id: string | null
          usuario: string | null
          valor_corrigido: string | null
          valor_lido: string | null
        }
        Insert: {
          campo: string
          contrato_id?: string | null
          criado_em?: string
          id?: string
          importacao_id?: string | null
          usuario?: string | null
          valor_corrigido?: string | null
          valor_lido?: string | null
        }
        Update: {
          campo?: string
          contrato_id?: string | null
          criado_em?: string
          id?: string
          importacao_id?: string | null
          usuario?: string | null
          valor_corrigido?: string | null
          valor_lido?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_correcoes_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_financ_correcoes_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "fin_financ_importacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financ_divergencias: {
        Row: {
          acao: string | null
          acao_sugerida: string | null
          contrato_id: string
          created_at: string
          encontrado: number | null
          esperado: number | null
          id: string
          justificativa: string | null
          motivo: string | null
          parcela_ref: number
          prazo: string | null
          resolvido_em: string | null
          resolvido_por: string | null
          responsavel: string | null
          status: string
          tipo: string
          tolerancia: number | null
          updated_at: string
        }
        Insert: {
          acao?: string | null
          acao_sugerida?: string | null
          contrato_id: string
          created_at?: string
          encontrado?: number | null
          esperado?: number | null
          id?: string
          justificativa?: string | null
          motivo?: string | null
          parcela_ref?: number
          prazo?: string | null
          resolvido_em?: string | null
          resolvido_por?: string | null
          responsavel?: string | null
          status?: string
          tipo: string
          tolerancia?: number | null
          updated_at?: string
        }
        Update: {
          acao?: string | null
          acao_sugerida?: string | null
          contrato_id?: string
          created_at?: string
          encontrado?: number | null
          esperado?: number | null
          id?: string
          justificativa?: string | null
          motivo?: string | null
          parcela_ref?: number
          prazo?: string | null
          resolvido_em?: string | null
          resolvido_por?: string | null
          responsavel?: string | null
          status?: string
          tipo?: string
          tolerancia?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_divergencias_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financ_documentos: {
        Row: {
          arquivo_path: string
          contrato_id: string
          created_at: string
          enviado_por: string | null
          id: string
          importacao_id: string | null
          nome: string
          tipo: string
          versao: number
        }
        Insert: {
          arquivo_path: string
          contrato_id: string
          created_at?: string
          enviado_por?: string | null
          id?: string
          importacao_id?: string | null
          nome: string
          tipo: string
          versao?: number
        }
        Update: {
          arquivo_path?: string
          contrato_id?: string
          created_at?: string
          enviado_por?: string | null
          id?: string
          importacao_id?: string | null
          nome?: string
          tipo?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_documentos_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_financ_documentos_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "fin_financ_importacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financ_eventos: {
        Row: {
          contrato_id: string
          criado_em: string
          dados: Json | null
          descricao: string
          id: string
          tipo: string
          usuario: string | null
        }
        Insert: {
          contrato_id: string
          criado_em?: string
          dados?: Json | null
          descricao: string
          id?: string
          tipo: string
          usuario?: string | null
        }
        Update: {
          contrato_id?: string
          criado_em?: string
          dados?: Json | null
          descricao?: string
          id?: string
          tipo?: string
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_eventos_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financ_garantias: {
        Row: {
          contrato_id: string
          created_at: string
          descricao: string | null
          documento: string | null
          id: string
          nome: string | null
          tipo: string
        }
        Insert: {
          contrato_id: string
          created_at?: string
          descricao?: string | null
          documento?: string | null
          id?: string
          nome?: string | null
          tipo: string
        }
        Update: {
          contrato_id?: string
          created_at?: string
          descricao?: string | null
          documento?: string | null
          id?: string
          nome?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_garantias_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financ_importacoes: {
        Row: {
          arquivo_nome: string
          arquivo_path: string | null
          confirmado_em: string | null
          confirmado_por: string | null
          contrato_id: string | null
          contrato_numero: string | null
          created_at: string
          created_by: string | null
          credor_id: string | null
          empresa: string | null
          erro: string | null
          hash: string
          id: string
          leitor: string | null
          leitura: Json | null
          log: Json
          periodo_ref: string | null
          status: string
          tipo: string | null
        }
        Insert: {
          arquivo_nome: string
          arquivo_path?: string | null
          confirmado_em?: string | null
          confirmado_por?: string | null
          contrato_id?: string | null
          contrato_numero?: string | null
          created_at?: string
          created_by?: string | null
          credor_id?: string | null
          empresa?: string | null
          erro?: string | null
          hash: string
          id?: string
          leitor?: string | null
          leitura?: Json | null
          log?: Json
          periodo_ref?: string | null
          status?: string
          tipo?: string | null
        }
        Update: {
          arquivo_nome?: string
          arquivo_path?: string | null
          confirmado_em?: string | null
          confirmado_por?: string | null
          contrato_id?: string | null
          contrato_numero?: string | null
          created_at?: string
          created_by?: string | null
          credor_id?: string | null
          empresa?: string | null
          erro?: string | null
          hash?: string
          id?: string
          leitor?: string | null
          leitura?: Json | null
          log?: Json
          periodo_ref?: string | null
          status?: string
          tipo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_importacoes_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_financ_importacoes_credor_id_fkey"
            columns: ["credor_id"]
            isOneToOne: false
            referencedRelation: "fin_credores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_financ_importacoes_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      fin_financ_pagamentos: {
        Row: {
          conta: string | null
          contrato_id: string
          created_at: string
          created_by: string | null
          data: string
          id: string
          importacao_id: string | null
          observacao: string | null
          origem: string
          parcela_id: string | null
          tipo: string
          valor: number
        }
        Insert: {
          conta?: string | null
          contrato_id: string
          created_at?: string
          created_by?: string | null
          data: string
          id?: string
          importacao_id?: string | null
          observacao?: string | null
          origem?: string
          parcela_id?: string | null
          tipo?: string
          valor: number
        }
        Update: {
          conta?: string | null
          contrato_id?: string
          created_at?: string
          created_by?: string | null
          data?: string
          id?: string
          importacao_id?: string | null
          observacao?: string | null
          origem?: string
          parcela_id?: string | null
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_pagamentos_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_financ_pagamentos_parcela_id_fkey"
            columns: ["parcela_id"]
            isOneToOne: false
            referencedRelation: "fin_financ_parcelas"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financ_parcelas: {
        Row: {
          conciliacao: string
          contrato_id: string
          data_efetiva: string | null
          data_pagamento: string | null
          dias: number | null
          encargos: number
          fonte: string
          id: string
          importacao_id: string | null
          juros: number
          juros_agente: number
          juros_repasse: number
          multiplas_amortizacoes: boolean
          numero: number
          principal: number
          saldo_apos: number | null
          status: string
          total: number
          updated_at: string
          valor_liquidado: number | null
          vencimento: string
        }
        Insert: {
          conciliacao?: string
          contrato_id: string
          data_efetiva?: string | null
          data_pagamento?: string | null
          dias?: number | null
          encargos?: number
          fonte?: string
          id?: string
          importacao_id?: string | null
          juros?: number
          juros_agente?: number
          juros_repasse?: number
          multiplas_amortizacoes?: boolean
          numero: number
          principal?: number
          saldo_apos?: number | null
          status?: string
          total?: number
          updated_at?: string
          valor_liquidado?: number | null
          vencimento: string
        }
        Update: {
          conciliacao?: string
          contrato_id?: string
          data_efetiva?: string | null
          data_pagamento?: string | null
          dias?: number | null
          encargos?: number
          fonte?: string
          id?: string
          importacao_id?: string | null
          juros?: number
          juros_agente?: number
          juros_repasse?: number
          multiplas_amortizacoes?: boolean
          numero?: number
          principal?: number
          saldo_apos?: number | null
          status?: string
          total?: number
          updated_at?: string
          valor_liquidado?: number | null
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_financ_parcelas_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "fin_financiamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_financiamentos: {
        Row: {
          amortizacao_meses: number | null
          base_dias: string
          carencia_meses: number | null
          conta_debito: string | null
          created_at: string
          created_by: string | null
          credor_id: string
          custo_financeiro: string | null
          data_emissao: string | null
          data_liberacao: string | null
          empresa: string | null
          entrada: number | null
          filial_id: string | null
          forma_pagamento: string | null
          id: string
          indexador: string | null
          iof: number | null
          linha: string | null
          mora_am_pct: number | null
          multa_pct: number | null
          numero: string
          observacoes: string | null
          periodicidade_encargo_meses: number | null
          periodicidade_indexador: string | null
          primeira_amortizacao: string | null
          primeira_importacao_em: string | null
          primeiro_encargo: string | null
          produto: string | null
          programa: string | null
          qtd_parcelas: number | null
          saldo_banco: number | null
          saldo_banco_em: string | null
          seguros: number | null
          sistema: string
          situacao_manual: string | null
          tac: number | null
          tarifas: number | null
          tarifas_extrato: number | null
          taxa_agente_aa: number | null
          taxa_extrato_aa: number | null
          taxa_repasse_aa: number | null
          taxa_total_aa: number | null
          updated_at: string
          valor_bem: number | null
          valor_financiado: number
          vencimento_final: string | null
        }
        Insert: {
          amortizacao_meses?: number | null
          base_dias?: string
          carencia_meses?: number | null
          conta_debito?: string | null
          created_at?: string
          created_by?: string | null
          credor_id: string
          custo_financeiro?: string | null
          data_emissao?: string | null
          data_liberacao?: string | null
          empresa?: string | null
          entrada?: number | null
          filial_id?: string | null
          forma_pagamento?: string | null
          id?: string
          indexador?: string | null
          iof?: number | null
          linha?: string | null
          mora_am_pct?: number | null
          multa_pct?: number | null
          numero: string
          observacoes?: string | null
          periodicidade_encargo_meses?: number | null
          periodicidade_indexador?: string | null
          primeira_amortizacao?: string | null
          primeira_importacao_em?: string | null
          primeiro_encargo?: string | null
          produto?: string | null
          programa?: string | null
          qtd_parcelas?: number | null
          saldo_banco?: number | null
          saldo_banco_em?: string | null
          seguros?: number | null
          sistema?: string
          situacao_manual?: string | null
          tac?: number | null
          tarifas?: number | null
          tarifas_extrato?: number | null
          taxa_agente_aa?: number | null
          taxa_extrato_aa?: number | null
          taxa_repasse_aa?: number | null
          taxa_total_aa?: number | null
          updated_at?: string
          valor_bem?: number | null
          valor_financiado: number
          vencimento_final?: string | null
        }
        Update: {
          amortizacao_meses?: number | null
          base_dias?: string
          carencia_meses?: number | null
          conta_debito?: string | null
          created_at?: string
          created_by?: string | null
          credor_id?: string
          custo_financeiro?: string | null
          data_emissao?: string | null
          data_liberacao?: string | null
          empresa?: string | null
          entrada?: number | null
          filial_id?: string | null
          forma_pagamento?: string | null
          id?: string
          indexador?: string | null
          iof?: number | null
          linha?: string | null
          mora_am_pct?: number | null
          multa_pct?: number | null
          numero?: string
          observacoes?: string | null
          periodicidade_encargo_meses?: number | null
          periodicidade_indexador?: string | null
          primeira_amortizacao?: string | null
          primeira_importacao_em?: string | null
          primeiro_encargo?: string | null
          produto?: string | null
          programa?: string | null
          qtd_parcelas?: number | null
          saldo_banco?: number | null
          saldo_banco_em?: string | null
          seguros?: number | null
          sistema?: string
          situacao_manual?: string | null
          tac?: number | null
          tarifas?: number | null
          tarifas_extrato?: number | null
          taxa_agente_aa?: number | null
          taxa_extrato_aa?: number | null
          taxa_repasse_aa?: number | null
          taxa_total_aa?: number | null
          updated_at?: string
          valor_bem?: number | null
          valor_financiado?: number
          vencimento_final?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_financiamentos_credor_id_fkey"
            columns: ["credor_id"]
            isOneToOne: false
            referencedRelation: "fin_credores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_financiamentos_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "fin_financiamentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_lancamento_classificacao: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          conta_codigo: string
          empresa: string
          motivo: string | null
          origem_id: string
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          conta_codigo: string
          empresa: string
          motivo?: string | null
          origem_id: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          conta_codigo?: string
          empresa?: string
          motivo?: string | null
          origem_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_lancamento_classificacao_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      fin_lancamento_duplicidades: {
        Row: {
          decidido_em: string
          decidido_por: string | null
          decisao: string
          desfeito_em: string | null
          desfeito_por: string | null
          id: string
          lancamento_id: string
          mantido_id: string | null
          motivo: string
        }
        Insert: {
          decidido_em?: string
          decidido_por?: string | null
          decisao: string
          desfeito_em?: string | null
          desfeito_por?: string | null
          id?: string
          lancamento_id: string
          mantido_id?: string | null
          motivo: string
        }
        Update: {
          decidido_em?: string
          decidido_por?: string | null
          decisao?: string
          desfeito_em?: string | null
          desfeito_por?: string | null
          id?: string
          lancamento_id?: string
          mantido_id?: string | null
          motivo?: string
        }
        Relationships: []
      }
      fin_lancamentos: {
        Row: {
          competencia: string
          created_at: string
          data: string
          data_lida: string | null
          descricao: string | null
          empresa: string
          finalidade: string | null
          finalidade_norm: string
          id: string
          linha: number | null
          origem: string
          origem_id: string
          tipo: string
          updated_at: string
          valor: number
        }
        Insert: {
          competencia: string
          created_at?: string
          data: string
          data_lida?: string | null
          descricao?: string | null
          empresa: string
          finalidade?: string | null
          finalidade_norm?: string
          id?: string
          linha?: number | null
          origem?: string
          origem_id: string
          tipo: string
          updated_at?: string
          valor: number
        }
        Update: {
          competencia?: string
          created_at?: string
          data?: string
          data_lida?: string | null
          descricao?: string | null
          empresa?: string
          finalidade?: string | null
          finalidade_norm?: string
          id?: string
          linha?: number | null
          origem?: string
          origem_id?: string
          tipo?: string
          updated_at?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_lancamentos_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      fin_meses: {
        Row: {
          competencia: string
          empresa: string
          total_pagar_planilha: number | null
          total_receber_planilha: number | null
        }
        Insert: {
          competencia: string
          empresa: string
          total_pagar_planilha?: number | null
          total_receber_planilha?: number | null
        }
        Update: {
          competencia?: string
          empresa?: string
          total_pagar_planilha?: number | null
          total_receber_planilha?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_meses_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      fin_saldos_banco: {
        Row: {
          banco: string
          created_at: string
          data: string
          empresa: string
          id: string
          informado_por: string | null
          observacao: string | null
          saldo_extrato: number
        }
        Insert: {
          banco: string
          created_at?: string
          data: string
          empresa: string
          id?: string
          informado_por?: string | null
          observacao?: string | null
          saldo_extrato: number
        }
        Update: {
          banco?: string
          created_at?: string
          data?: string
          empresa?: string
          id?: string
          informado_por?: string | null
          observacao?: string | null
          saldo_extrato?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_saldos_banco_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      fin_saldos_iniciais: {
        Row: {
          banco: string
          data: string | null
          empresa: string
          saldo: number
        }
        Insert: {
          banco: string
          data?: string | null
          empresa: string
          saldo: number
        }
        Update: {
          banco?: string
          data?: string | null
          empresa?: string
          saldo?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_saldos_iniciais_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      fin_sync_execucoes: {
        Row: {
          amostra: Json
          atualizados: number
          concluido_em: string | null
          datas_corrigidas: number
          empresa: string
          erro: string | null
          etapa: string | null
          etapas: Json
          gatilho: string
          id: string
          iniciado_em: string
          inseridos: number
          lancamentos: number
          linhas_lidas: number
          origem_versao: string | null
          removidos: number
          saldo_final_planilha: number | null
          sem_mudanca: number
          sem_valor: number
          status: string
          usuario: string | null
        }
        Insert: {
          amostra?: Json
          atualizados?: number
          concluido_em?: string | null
          datas_corrigidas?: number
          empresa: string
          erro?: string | null
          etapa?: string | null
          etapas?: Json
          gatilho: string
          id?: string
          iniciado_em?: string
          inseridos?: number
          lancamentos?: number
          linhas_lidas?: number
          origem_versao?: string | null
          removidos?: number
          saldo_final_planilha?: number | null
          sem_mudanca?: number
          sem_valor?: number
          status?: string
          usuario?: string | null
        }
        Update: {
          amostra?: Json
          atualizados?: number
          concluido_em?: string | null
          datas_corrigidas?: number
          empresa?: string
          erro?: string | null
          etapa?: string | null
          etapas?: Json
          gatilho?: string
          id?: string
          iniciado_em?: string
          inseridos?: number
          lancamentos?: number
          linhas_lidas?: number
          origem_versao?: string | null
          removidos?: number
          saldo_final_planilha?: number | null
          sem_mudanca?: number
          sem_valor?: number
          status?: string
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_sync_execucoes_empresa_fkey"
            columns: ["empresa"]
            isOneToOne: false
            referencedRelation: "fin_empresas"
            referencedColumns: ["codigo"]
          },
        ]
      }
      folha_auditoria: {
        Row: {
          acao: string
          antes: Json | null
          criado_em: string
          depois: Json | null
          id: number
          registro_id: string | null
          tabela: string
          usuario: string | null
        }
        Insert: {
          acao: string
          antes?: Json | null
          criado_em?: string
          depois?: Json | null
          id?: never
          registro_id?: string | null
          tabela: string
          usuario?: string | null
        }
        Update: {
          acao?: string
          antes?: Json | null
          criado_em?: string
          depois?: Json | null
          id?: never
          registro_id?: string | null
          tabela?: string
          usuario?: string | null
        }
        Relationships: []
      }
      folha_competencias: {
        Row: {
          competencia: string
          created_at: string
          data_fechamento: string | null
          empresa: string
          encerrada_em: string | null
          etapa: string
          fechada_em: string | null
          fechada_por: string | null
          id: string
          observacoes: string | null
        }
        Insert: {
          competencia: string
          created_at?: string
          data_fechamento?: string | null
          empresa: string
          encerrada_em?: string | null
          etapa?: string
          fechada_em?: string | null
          fechada_por?: string | null
          id?: string
          observacoes?: string | null
        }
        Update: {
          competencia?: string
          created_at?: string
          data_fechamento?: string | null
          empresa?: string
          encerrada_em?: string | null
          etapa?: string
          fechada_em?: string | null
          fechada_por?: string | null
          id?: string
          observacoes?: string | null
        }
        Relationships: []
      }
      folha_comprovantes: {
        Row: {
          agencia: string | null
          arquivo_path: string | null
          autenticacao: string | null
          competencia_id: string
          conta: string | null
          created_at: string
          ctrl: string | null
          empresa_pagadora: string | null
          favorecido: string
          funcionario_id: string | null
          funcionarios_extra: string[]
          id: string
          importacao_id: string | null
          info: string | null
          observacao: string | null
          pagina: number
          pago_em: string | null
          status: string
          valor: number
        }
        Insert: {
          agencia?: string | null
          arquivo_path?: string | null
          autenticacao?: string | null
          competencia_id: string
          conta?: string | null
          created_at?: string
          ctrl?: string | null
          empresa_pagadora?: string | null
          favorecido: string
          funcionario_id?: string | null
          funcionarios_extra?: string[]
          id?: string
          importacao_id?: string | null
          info?: string | null
          observacao?: string | null
          pagina: number
          pago_em?: string | null
          status?: string
          valor: number
        }
        Update: {
          agencia?: string | null
          arquivo_path?: string | null
          autenticacao?: string | null
          competencia_id?: string
          conta?: string | null
          created_at?: string
          ctrl?: string | null
          empresa_pagadora?: string | null
          favorecido?: string
          funcionario_id?: string | null
          funcionarios_extra?: string[]
          id?: string
          importacao_id?: string | null
          info?: string | null
          observacao?: string | null
          pagina?: number
          pago_em?: string | null
          status?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "folha_comprovantes_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "folha_competencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_comprovantes_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "rh_folha_competencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_comprovantes_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "folha_funcionarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_comprovantes_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "folha_importacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      folha_empresa_correcoes: {
        Row: {
          atualizado_em: string
          chave: string
          corrigido_por: string
          empresa: string
          origem: string
          usos: number
        }
        Insert: {
          atualizado_em?: string
          chave: string
          corrigido_por?: string
          empresa: string
          origem: string
          usos?: number
        }
        Update: {
          atualizado_em?: string
          chave?: string
          corrigido_por?: string
          empresa?: string
          origem?: string
          usos?: number
        }
        Relationships: []
      }
      folha_funcionarios: {
        Row: {
          admissao: string | null
          base_fgts: number
          base_inss: number
          base_inss_patronal: number
          base_irrf: number
          cargo: string | null
          colaborador_id: string | null
          competencia_id: string
          descontos: number
          fgts: number
          id: string
          importacao_id: string | null
          liquido: number
          lotacao_nome: string | null
          matricula: string
          nome: string
          rendimentos: number
          salario_contratual: number | null
          situacao: string | null
          tomador_id: string | null
        }
        Insert: {
          admissao?: string | null
          base_fgts?: number
          base_inss?: number
          base_inss_patronal?: number
          base_irrf?: number
          cargo?: string | null
          colaborador_id?: string | null
          competencia_id: string
          descontos?: number
          fgts?: number
          id?: string
          importacao_id?: string | null
          liquido?: number
          lotacao_nome?: string | null
          matricula: string
          nome: string
          rendimentos?: number
          salario_contratual?: number | null
          situacao?: string | null
          tomador_id?: string | null
        }
        Update: {
          admissao?: string | null
          base_fgts?: number
          base_inss?: number
          base_inss_patronal?: number
          base_irrf?: number
          cargo?: string | null
          colaborador_id?: string | null
          competencia_id?: string
          descontos?: number
          fgts?: number
          id?: string
          importacao_id?: string | null
          liquido?: number
          lotacao_nome?: string | null
          matricula?: string
          nome?: string
          rendimentos?: number
          salario_contratual?: number | null
          situacao?: string | null
          tomador_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "folha_funcionarios_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_funcionarios_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "folha_competencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_funcionarios_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "rh_folha_competencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_funcionarios_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "folha_importacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_funcionarios_tomador_id_fkey"
            columns: ["tomador_id"]
            isOneToOne: false
            referencedRelation: "folha_tomadores"
            referencedColumns: ["id"]
          },
        ]
      }
      folha_importacoes: {
        Row: {
          arquivo_nome: string
          arquivo_path: string | null
          competencia_id: string
          created_at: string
          criado_por: string | null
          id: string
          registros: number | null
          sha256: string
          tipo: string
          total_esperado: number | null
          total_lido: number | null
        }
        Insert: {
          arquivo_nome: string
          arquivo_path?: string | null
          competencia_id: string
          created_at?: string
          criado_por?: string | null
          id?: string
          registros?: number | null
          sha256: string
          tipo: string
          total_esperado?: number | null
          total_lido?: number | null
        }
        Update: {
          arquivo_nome?: string
          arquivo_path?: string | null
          competencia_id?: string
          created_at?: string
          criado_por?: string | null
          id?: string
          registros?: number | null
          sha256?: string
          tipo?: string
          total_esperado?: number | null
          total_lido?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "folha_importacoes_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "folha_competencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_importacoes_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "rh_folha_competencias"
            referencedColumns: ["id"]
          },
        ]
      }
      folha_lancamentos: {
        Row: {
          competencia_id: string
          funcionario_id: string
          id: string
          referencia: number | null
          rubrica: string
          tipo: string
          valor: number
        }
        Insert: {
          competencia_id: string
          funcionario_id: string
          id?: string
          referencia?: number | null
          rubrica: string
          tipo: string
          valor: number
        }
        Update: {
          competencia_id?: string
          funcionario_id?: string
          id?: string
          referencia?: number | null
          rubrica?: string
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "folha_lancamentos_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "folha_competencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_lancamentos_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "rh_folha_competencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_lancamentos_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "folha_funcionarios"
            referencedColumns: ["id"]
          },
        ]
      }
      folha_ocorrencias: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          chave: string
          competencia_id: string
          descricao: string | null
          gravidade: string
          id: string
          justificativa: string | null
          prazo: string | null
          responsavel: string | null
          status: string
          tipo: string
          valor_apurado: number | null
          valor_esperado: number | null
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          chave: string
          competencia_id: string
          descricao?: string | null
          gravidade: string
          id?: string
          justificativa?: string | null
          prazo?: string | null
          responsavel?: string | null
          status?: string
          tipo: string
          valor_apurado?: number | null
          valor_esperado?: number | null
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          chave?: string
          competencia_id?: string
          descricao?: string | null
          gravidade?: string
          id?: string
          justificativa?: string | null
          prazo?: string | null
          responsavel?: string | null
          status?: string
          tipo?: string
          valor_apurado?: number | null
          valor_esperado?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "folha_ocorrencias_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "folha_competencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_ocorrencias_competencia_id_fkey"
            columns: ["competencia_id"]
            isOneToOne: false
            referencedRelation: "rh_folha_competencias"
            referencedColumns: ["id"]
          },
        ]
      }
      folha_rateios: {
        Row: {
          funcionario_id: string
          id: string
          motivo: string | null
          percentual: number
          tomador_id: string
        }
        Insert: {
          funcionario_id: string
          id?: string
          motivo?: string | null
          percentual: number
          tomador_id: string
        }
        Update: {
          funcionario_id?: string
          id?: string
          motivo?: string | null
          percentual?: number
          tomador_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "folha_rateios_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "folha_funcionarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folha_rateios_tomador_id_fkey"
            columns: ["tomador_id"]
            isOneToOne: false
            referencedRelation: "folha_tomadores"
            referencedColumns: ["id"]
          },
        ]
      }
      folha_rubricas: {
        Row: {
          classe: string | null
          codigo: string | null
          descricao: string
          empresa: string
          id: string
          tipo: string
        }
        Insert: {
          classe?: string | null
          codigo?: string | null
          descricao: string
          empresa: string
          id?: string
          tipo: string
        }
        Update: {
          classe?: string | null
          codigo?: string | null
          descricao?: string
          empresa?: string
          id?: string
          tipo?: string
        }
        Relationships: []
      }
      folha_tomadores: {
        Row: {
          ativo: boolean
          centro_custo: string | null
          cnpj: string | null
          contract_id: string | null
          created_at: string
          email: string | null
          empresa: string
          id: string
          interno: boolean
          lotacao_codigo: string
          lotacao_nome: string
          nome: string
          responsavel: string | null
        }
        Insert: {
          ativo?: boolean
          centro_custo?: string | null
          cnpj?: string | null
          contract_id?: string | null
          created_at?: string
          email?: string | null
          empresa: string
          id?: string
          interno?: boolean
          lotacao_codigo: string
          lotacao_nome: string
          nome: string
          responsavel?: string | null
        }
        Update: {
          ativo?: boolean
          centro_custo?: string | null
          cnpj?: string | null
          contract_id?: string | null
          created_at?: string
          email?: string | null
          empresa?: string
          id?: string
          interno?: boolean
          lotacao_codigo?: string
          lotacao_nome?: string
          nome?: string
          responsavel?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "folha_tomadores_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_abastecimento_ajustes: {
        Row: {
          abastecimento_id: string | null
          automatica: boolean
          combustivel_novo: string | null
          combustivel_orig: string | null
          confianca: string | null
          criado_em: string
          criado_por: string | null
          dados_originais: Json | null
          data: string | null
          decidido_em: string | null
          decidido_por: string | null
          excluido: boolean
          filial_id: string | null
          id: string
          km_novo: number | null
          km_orig: number | null
          litros_novo: number | null
          litros_orig: number | null
          motivo: string
          origem: string | null
          origem_id: string | null
          placa: string | null
          regra: string
          status: string
          valor_novo: number | null
          valor_orig: number | null
        }
        Insert: {
          abastecimento_id?: string | null
          automatica?: boolean
          combustivel_novo?: string | null
          combustivel_orig?: string | null
          confianca?: string | null
          criado_em?: string
          criado_por?: string | null
          dados_originais?: Json | null
          data?: string | null
          decidido_em?: string | null
          decidido_por?: string | null
          excluido?: boolean
          filial_id?: string | null
          id?: string
          km_novo?: number | null
          km_orig?: number | null
          litros_novo?: number | null
          litros_orig?: number | null
          motivo: string
          origem?: string | null
          origem_id?: string | null
          placa?: string | null
          regra: string
          status?: string
          valor_novo?: number | null
          valor_orig?: number | null
        }
        Update: {
          abastecimento_id?: string | null
          automatica?: boolean
          combustivel_novo?: string | null
          combustivel_orig?: string | null
          confianca?: string | null
          criado_em?: string
          criado_por?: string | null
          dados_originais?: Json | null
          data?: string | null
          decidido_em?: string | null
          decidido_por?: string | null
          excluido?: boolean
          filial_id?: string | null
          id?: string
          km_novo?: number | null
          km_orig?: number | null
          litros_novo?: number | null
          litros_orig?: number | null
          motivo?: string
          origem?: string | null
          origem_id?: string | null
          placa?: string | null
          regra?: string
          status?: string
          valor_novo?: number | null
          valor_orig?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_abastecimento_ajustes_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "frota_abastecimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimento_ajustes_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["abastecimento_id"]
          },
        ]
      }
      frota_abastecimentos: {
        Row: {
          colaborador_id: string | null
          combustivel: string | null
          contrato_ref: string | null
          created_at: string
          data: string
          fatura_id: string | null
          filial_id: string | null
          foto_bomba: string | null
          foto_cupom: string | null
          foto_hodometro: string | null
          id: string
          km: number | null
          km_alerta: string | null
          km_sugerido: number | null
          km_suspeito: boolean
          lancado_por: string | null
          litros: number
          local_ref: string | null
          motorista: string | null
          nf_numero: string | null
          origem: string
          origem_id: string | null
          placa: string
          placa_lida: string | null
          posto: string | null
          posto_id: string | null
          turno_id: string | null
          validado_fornecedor_em: string | null
          validado_fornecedor_motivo: string | null
          validado_fornecedor_por: string | null
          valor_total: number
          veiculo_id: string | null
        }
        Insert: {
          colaborador_id?: string | null
          combustivel?: string | null
          contrato_ref?: string | null
          created_at?: string
          data: string
          fatura_id?: string | null
          filial_id?: string | null
          foto_bomba?: string | null
          foto_cupom?: string | null
          foto_hodometro?: string | null
          id?: string
          km?: number | null
          km_alerta?: string | null
          km_sugerido?: number | null
          km_suspeito?: boolean
          lancado_por?: string | null
          litros: number
          local_ref?: string | null
          motorista?: string | null
          nf_numero?: string | null
          origem?: string
          origem_id?: string | null
          placa: string
          placa_lida?: string | null
          posto?: string | null
          posto_id?: string | null
          turno_id?: string | null
          validado_fornecedor_em?: string | null
          validado_fornecedor_motivo?: string | null
          validado_fornecedor_por?: string | null
          valor_total?: number
          veiculo_id?: string | null
        }
        Update: {
          colaborador_id?: string | null
          combustivel?: string | null
          contrato_ref?: string | null
          created_at?: string
          data?: string
          fatura_id?: string | null
          filial_id?: string | null
          foto_bomba?: string | null
          foto_cupom?: string | null
          foto_hodometro?: string | null
          id?: string
          km?: number | null
          km_alerta?: string | null
          km_sugerido?: number | null
          km_suspeito?: boolean
          lancado_por?: string | null
          litros?: number
          local_ref?: string | null
          motorista?: string | null
          nf_numero?: string | null
          origem?: string
          origem_id?: string | null
          placa?: string
          placa_lida?: string | null
          posto?: string | null
          posto_id?: string | null
          turno_id?: string | null
          validado_fornecedor_em?: string | null
          validado_fornecedor_motivo?: string | null
          validado_fornecedor_por?: string | null
          valor_total?: number
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_abastecimentos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimentos_fatura_id_fkey"
            columns: ["fatura_id"]
            isOneToOne: false
            referencedRelation: "frota_faturas_posto"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimentos_posto_id_fkey"
            columns: ["posto_id"]
            isOneToOne: false
            referencedRelation: "frota_postos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimentos_turno_id_fkey"
            columns: ["turno_id"]
            isOneToOne: false
            referencedRelation: "frota_posto_turnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_alinhamentos: {
        Row: {
          created_at: string
          custo: number
          data: string
          filial_id: string | null
          fornecedor: string | null
          id: string
          km_veiculo: number | null
          nf_numero: string | null
          observacao: string | null
          oc_numero: string | null
          usuario_id: string | null
          veiculo_id: string
        }
        Insert: {
          created_at?: string
          custo?: number
          data?: string
          filial_id?: string | null
          fornecedor?: string | null
          id?: string
          km_veiculo?: number | null
          nf_numero?: string | null
          observacao?: string | null
          oc_numero?: string | null
          usuario_id?: string | null
          veiculo_id: string
        }
        Update: {
          created_at?: string
          custo?: number
          data?: string
          filial_id?: string | null
          fornecedor?: string | null
          id?: string
          km_veiculo?: number | null
          nf_numero?: string | null
          observacao?: string | null
          oc_numero?: string | null
          usuario_id?: string | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_alinhamentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_alinhamentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_doc_tipos: {
        Row: {
          aplica_tipos: string[] | null
          ativo: boolean
          aviso_dias: number
          created_at: string
          id: string
          nome: string
          obrigatorio: boolean
          referencia: string | null
          validade_meses: number | null
        }
        Insert: {
          aplica_tipos?: string[] | null
          ativo?: boolean
          aviso_dias?: number
          created_at?: string
          id?: string
          nome: string
          obrigatorio?: boolean
          referencia?: string | null
          validade_meses?: number | null
        }
        Update: {
          aplica_tipos?: string[] | null
          ativo?: boolean
          aviso_dias?: number
          created_at?: string
          id?: string
          nome?: string
          obrigatorio?: boolean
          referencia?: string | null
          validade_meses?: number | null
        }
        Relationships: []
      }
      frota_fatura_aprovacoes: {
        Row: {
          assinado_em: string
          assinado_por: string
          assinante_cargo: string
          assinante_email: string | null
          assinante_nome: string
          assinatura_imagem: string
          assinatura_ip: string | null
          assinatura_user_agent: string | null
          codigo_verificacao: string
          conteudo: Json
          created_at: string
          decisao: string
          fatura_id: string
          filial_id: string | null
          hash_sha256: string
          id: string
          justificativa: string | null
          valor_aprovado: number
          valor_fatura: number
          valor_glosa: number
          valor_sugerido: number
        }
        Insert: {
          assinado_em?: string
          assinado_por: string
          assinante_cargo: string
          assinante_email?: string | null
          assinante_nome: string
          assinatura_imagem: string
          assinatura_ip?: string | null
          assinatura_user_agent?: string | null
          codigo_verificacao: string
          conteudo: Json
          created_at?: string
          decisao: string
          fatura_id: string
          filial_id?: string | null
          hash_sha256: string
          id?: string
          justificativa?: string | null
          valor_aprovado: number
          valor_fatura: number
          valor_glosa?: number
          valor_sugerido: number
        }
        Update: {
          assinado_em?: string
          assinado_por?: string
          assinante_cargo?: string
          assinante_email?: string | null
          assinante_nome?: string
          assinatura_imagem?: string
          assinatura_ip?: string | null
          assinatura_user_agent?: string | null
          codigo_verificacao?: string
          conteudo?: Json
          created_at?: string
          decisao?: string
          fatura_id?: string
          filial_id?: string | null
          hash_sha256?: string
          id?: string
          justificativa?: string | null
          valor_aprovado?: number
          valor_fatura?: number
          valor_glosa?: number
          valor_sugerido?: number
        }
        Relationships: [
          {
            foreignKeyName: "frota_fatura_aprovacoes_fatura_id_fkey"
            columns: ["fatura_id"]
            isOneToOne: true
            referencedRelation: "frota_faturas_posto"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_fatura_aprovacoes_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_fatura_posto_itens: {
        Row: {
          abastecimento_id: string | null
          categoria: string | null
          created_at: string
          cupom: string | null
          data: string | null
          diferencas: Json
          fatura_id: string
          filial_id: string | null
          id: string
          km: number | null
          linha: number
          litros: number | null
          motorista: string | null
          placa: string | null
          preco_unitario: number | null
          produto: string | null
          situacao: string
          valor: number | null
          veiculo_id: string | null
        }
        Insert: {
          abastecimento_id?: string | null
          categoria?: string | null
          created_at?: string
          cupom?: string | null
          data?: string | null
          diferencas?: Json
          fatura_id: string
          filial_id?: string | null
          id?: string
          km?: number | null
          linha: number
          litros?: number | null
          motorista?: string | null
          placa?: string | null
          preco_unitario?: number | null
          produto?: string | null
          situacao: string
          valor?: number | null
          veiculo_id?: string | null
        }
        Update: {
          abastecimento_id?: string | null
          categoria?: string | null
          created_at?: string
          cupom?: string | null
          data?: string | null
          diferencas?: Json
          fatura_id?: string
          filial_id?: string | null
          id?: string
          km?: number | null
          linha?: number
          litros?: number | null
          motorista?: string | null
          placa?: string | null
          preco_unitario?: number | null
          produto?: string | null
          situacao?: string
          valor?: number | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_fatura_posto_itens_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "frota_abastecimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_fatura_posto_itens_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["abastecimento_id"]
          },
          {
            foreignKeyName: "frota_fatura_posto_itens_fatura_id_fkey"
            columns: ["fatura_id"]
            isOneToOne: false
            referencedRelation: "frota_faturas_posto"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_fatura_posto_itens_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_fatura_posto_itens_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_faturas_posto: {
        Row: {
          arquivo_nome: string
          created_at: string
          emitente_cnpj: string | null
          emitente_nome: string | null
          filial_id: string | null
          id: string
          importado_por: string | null
          leitura: string
          litros_combustivel: number | null
          nf_arquivo: string | null
          nf_cnpj: string | null
          nf_motivos: string[] | null
          nf_numero_doc: string | null
          nf_registrada_em: string | null
          nf_registrada_por: string | null
          nf_situacao: string | null
          nf_valor: number | null
          nota_fiscal: string | null
          periodo_fim: string | null
          periodo_inicio: string | null
          posto_id: string | null
          qtd_confere: number
          qtd_divergente: number
          qtd_ignorados: number
          qtd_linhas: number
          qtd_novos: number
          soma_linhas: number | null
          total_valor: number | null
        }
        Insert: {
          arquivo_nome: string
          created_at?: string
          emitente_cnpj?: string | null
          emitente_nome?: string | null
          filial_id?: string | null
          id?: string
          importado_por?: string | null
          leitura?: string
          litros_combustivel?: number | null
          nf_arquivo?: string | null
          nf_cnpj?: string | null
          nf_motivos?: string[] | null
          nf_numero_doc?: string | null
          nf_registrada_em?: string | null
          nf_registrada_por?: string | null
          nf_situacao?: string | null
          nf_valor?: number | null
          nota_fiscal?: string | null
          periodo_fim?: string | null
          periodo_inicio?: string | null
          posto_id?: string | null
          qtd_confere?: number
          qtd_divergente?: number
          qtd_ignorados?: number
          qtd_linhas?: number
          qtd_novos?: number
          soma_linhas?: number | null
          total_valor?: number | null
        }
        Update: {
          arquivo_nome?: string
          created_at?: string
          emitente_cnpj?: string | null
          emitente_nome?: string | null
          filial_id?: string | null
          id?: string
          importado_por?: string | null
          leitura?: string
          litros_combustivel?: number | null
          nf_arquivo?: string | null
          nf_cnpj?: string | null
          nf_motivos?: string[] | null
          nf_numero_doc?: string | null
          nf_registrada_em?: string | null
          nf_registrada_por?: string | null
          nf_situacao?: string | null
          nf_valor?: number | null
          nota_fiscal?: string | null
          periodo_fim?: string | null
          periodo_inicio?: string | null
          posto_id?: string | null
          qtd_confere?: number
          qtd_divergente?: number
          qtd_ignorados?: number
          qtd_linhas?: number
          qtd_novos?: number
          soma_linhas?: number | null
          total_valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_faturas_posto_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_faturas_posto_posto_id_fkey"
            columns: ["posto_id"]
            isOneToOne: false
            referencedRelation: "frota_postos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_ficha_tecnica: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          combustivel: string | null
          consumo_cidade_km_l: number | null
          consumo_estrada_km_l: number | null
          created_at: string
          fonte: string | null
          id: string
          modelo_chave: string
          modelo_texto: string
          origem: string
          situacao: string
          tanque_l: number | null
          updated_at: string
        }
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          combustivel?: string | null
          consumo_cidade_km_l?: number | null
          consumo_estrada_km_l?: number | null
          created_at?: string
          fonte?: string | null
          id?: string
          modelo_chave: string
          modelo_texto: string
          origem?: string
          situacao?: string
          tanque_l?: number | null
          updated_at?: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          combustivel?: string | null
          consumo_cidade_km_l?: number | null
          consumo_estrada_km_l?: number | null
          created_at?: string
          fonte?: string | null
          id?: string
          modelo_chave?: string
          modelo_texto?: string
          origem?: string
          situacao?: string
          tanque_l?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      frota_import_valores: {
        Row: {
          data_compra: string | null
          placa: string
          valor_compra: number | null
          valor_fipe: number | null
        }
        Insert: {
          data_compra?: string | null
          placa: string
          valor_compra?: number | null
          valor_fipe?: number | null
        }
        Update: {
          data_compra?: string | null
          placa?: string
          valor_compra?: number | null
          valor_fipe?: number | null
        }
        Relationships: []
      }
      frota_km_correcoes: {
        Row: {
          abastecimento_id: string | null
          created_at: string
          id: string
          km_anterior: number | null
          km_novo: number
          motivo: string
          tipo: string
          usuario: string | null
          veiculo_id: string
        }
        Insert: {
          abastecimento_id?: string | null
          created_at?: string
          id?: string
          km_anterior?: number | null
          km_novo: number
          motivo: string
          tipo?: string
          usuario?: string | null
          veiculo_id: string
        }
        Update: {
          abastecimento_id?: string | null
          created_at?: string
          id?: string
          km_anterior?: number | null
          km_novo?: number
          motivo?: string
          tipo?: string
          usuario?: string | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_km_correcoes_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "frota_abastecimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_km_correcoes_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["abastecimento_id"]
          },
          {
            foreignKeyName: "frota_km_correcoes_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_km_parametros: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          id: boolean
          limite_salto: number
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          id?: boolean
          limite_salto?: number
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          id?: boolean
          limite_salto?: number
        }
        Relationships: []
      }
      frota_km_saltos_ignorados: {
        Row: {
          created_at: string
          decidido_em: string | null
          decidido_por: string | null
          decisao: string | null
          id: string
          km_mantido: number | null
          km_tentado: number
          motivo: string | null
          origem: string
          veiculo_id: string
        }
        Insert: {
          created_at?: string
          decidido_em?: string | null
          decidido_por?: string | null
          decisao?: string | null
          id?: string
          km_mantido?: number | null
          km_tentado: number
          motivo?: string | null
          origem: string
          veiculo_id: string
        }
        Update: {
          created_at?: string
          decidido_em?: string | null
          decidido_por?: string | null
          decisao?: string | null
          id?: string
          km_mantido?: number | null
          km_tentado?: number
          motivo?: string | null
          origem?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_km_saltos_ignorados_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_locacao_aliases: {
        Row: {
          cliente_cnpj: string
          contract_id: string
          contrato_comercial: string
          created_at: string
          created_by: string | null
          id: string
          updated_at: string
        }
        Insert: {
          cliente_cnpj: string
          contract_id: string
          contrato_comercial: string
          created_at?: string
          created_by?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          cliente_cnpj?: string
          contract_id?: string
          contrato_comercial?: string
          created_at?: string
          created_by?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_locacao_aliases_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_locacao_importacoes: {
        Row: {
          arquivo_nome: string
          created_at: string
          data_relatorio: string | null
          id: string
          importado_por: string | null
          pendencias: Json
          qtd_atualizados: number
          qtd_km: number
          qtd_liberados: number
          qtd_linhas: number
          qtd_novos: number
          qtd_sem_contrato: number
          qtd_trocas: number
          qtd_vinculados: number
        }
        Insert: {
          arquivo_nome: string
          created_at?: string
          data_relatorio?: string | null
          id?: string
          importado_por?: string | null
          pendencias?: Json
          qtd_atualizados?: number
          qtd_km?: number
          qtd_liberados?: number
          qtd_linhas?: number
          qtd_novos?: number
          qtd_sem_contrato?: number
          qtd_trocas?: number
          qtd_vinculados?: number
        }
        Update: {
          arquivo_nome?: string
          created_at?: string
          data_relatorio?: string | null
          id?: string
          importado_por?: string | null
          pendencias?: Json
          qtd_atualizados?: number
          qtd_km?: number
          qtd_liberados?: number
          qtd_linhas?: number
          qtd_novos?: number
          qtd_sem_contrato?: number
          qtd_trocas?: number
          qtd_vinculados?: number
        }
        Relationships: []
      }
      frota_locacao_km_leituras: {
        Row: {
          arquivo_nome: string
          competencia: string
          created_at: string
          data_leitura: string
          data_relatorio: string | null
          filial_id: string
          id: string
          km: number
          placa: string
          registrado_por: string | null
          veiculo_id: string | null
        }
        Insert: {
          arquivo_nome: string
          competencia: string
          created_at?: string
          data_leitura: string
          data_relatorio?: string | null
          filial_id: string
          id?: string
          km: number
          placa: string
          registrado_por?: string | null
          veiculo_id?: string | null
        }
        Update: {
          arquivo_nome?: string
          competencia?: string
          created_at?: string
          data_leitura?: string
          data_relatorio?: string | null
          filial_id?: string
          id?: string
          km?: number
          placa?: string
          registrado_por?: string | null
          veiculo_id?: string | null
        }
        Relationships: []
      }
      frota_locacao_periodos: {
        Row: {
          arquivo_nome: string | null
          arquivo_sha256: string | null
          confirmacoes: Json
          contract_id: string
          created_at: string
          descricao: string | null
          emissao: string | null
          estornado_em: string | null
          estornado_por: string | null
          estorno_motivo: string | null
          fatura_numero: string
          id: string
          os_numero: string | null
          periodo_fim: string
          periodo_inicio: string
          placa: string
          tipo: string
          user_id: string
          valor: number
          veiculo_id: string | null
          vencimento: string | null
        }
        Insert: {
          arquivo_nome?: string | null
          arquivo_sha256?: string | null
          confirmacoes?: Json
          contract_id: string
          created_at?: string
          descricao?: string | null
          emissao?: string | null
          estornado_em?: string | null
          estornado_por?: string | null
          estorno_motivo?: string | null
          fatura_numero: string
          id?: string
          os_numero?: string | null
          periodo_fim: string
          periodo_inicio: string
          placa: string
          tipo?: string
          user_id?: string
          valor: number
          veiculo_id?: string | null
          vencimento?: string | null
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_sha256?: string | null
          confirmacoes?: Json
          contract_id?: string
          created_at?: string
          descricao?: string | null
          emissao?: string | null
          estornado_em?: string | null
          estornado_por?: string | null
          estorno_motivo?: string | null
          fatura_numero?: string
          id?: string
          os_numero?: string | null
          periodo_fim?: string
          periodo_inicio?: string
          placa?: string
          tipo?: string
          user_id?: string
          valor?: number
          veiculo_id?: string | null
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_locacao_periodos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_locacao_periodos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_modelos: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          ativo: boolean
          cambio: string | null
          categoria: string
          combustivel: string | null
          created_at: string
          created_by: string | null
          especificacoes: string[]
          id: string
          lugares: number | null
          marca: string
          modelo: string
          motorizacao: string | null
          observacoes: string | null
          potencia_cv: number | null
          situacao: string
          tracao: string | null
          updated_at: string
          versao: string | null
        }
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          ativo?: boolean
          cambio?: string | null
          categoria: string
          combustivel?: string | null
          created_at?: string
          created_by?: string | null
          especificacoes?: string[]
          id?: string
          lugares?: number | null
          marca: string
          modelo: string
          motorizacao?: string | null
          observacoes?: string | null
          potencia_cv?: number | null
          situacao?: string
          tracao?: string | null
          updated_at?: string
          versao?: string | null
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          ativo?: boolean
          cambio?: string | null
          categoria?: string
          combustivel?: string | null
          created_at?: string
          created_by?: string | null
          especificacoes?: string[]
          id?: string
          lugares?: number | null
          marca?: string
          modelo?: string
          motorizacao?: string | null
          observacoes?: string | null
          potencia_cv?: number | null
          situacao?: string
          tracao?: string | null
          updated_at?: string
          versao?: string | null
        }
        Relationships: []
      }
      frota_multas: {
        Row: {
          auto_infracao: string | null
          condutor_nome: string | null
          condutor_origem: string | null
          contract_id: string | null
          created_at: string
          created_by: string | null
          data_infracao: string
          data_notificacao: string | null
          descricao: string | null
          id: string
          local: string | null
          observacoes: string | null
          pontos: number | null
          prazo_indicacao: string | null
          situacao: string
          updated_at: string
          valor: number | null
          veiculo_id: string
        }
        Insert: {
          auto_infracao?: string | null
          condutor_nome?: string | null
          condutor_origem?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          data_infracao: string
          data_notificacao?: string | null
          descricao?: string | null
          id?: string
          local?: string | null
          observacoes?: string | null
          pontos?: number | null
          prazo_indicacao?: string | null
          situacao?: string
          updated_at?: string
          valor?: number | null
          veiculo_id: string
        }
        Update: {
          auto_infracao?: string | null
          condutor_nome?: string | null
          condutor_origem?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          data_infracao?: string
          data_notificacao?: string | null
          descricao?: string | null
          id?: string
          local?: string | null
          observacoes?: string | null
          pontos?: number | null
          prazo_indicacao?: string | null
          situacao?: string
          updated_at?: string
          valor?: number | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_multas_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_placa_correcoes: {
        Row: {
          confianca: number | null
          created_at: string
          created_by: string | null
          evidencias: Json | null
          motivo: string | null
          origem: string
          placa_correta: string | null
          placa_origem: string
          rejeitada: boolean
          updated_at: string
        }
        Insert: {
          confianca?: number | null
          created_at?: string
          created_by?: string | null
          evidencias?: Json | null
          motivo?: string | null
          origem?: string
          placa_correta?: string | null
          placa_origem: string
          rejeitada?: boolean
          updated_at?: string
        }
        Update: {
          confianca?: number | null
          created_at?: string
          created_by?: string | null
          evidencias?: Json | null
          motivo?: string | null
          origem?: string
          placa_correta?: string | null
          placa_origem?: string
          rejeitada?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      frota_pneu_catalogo: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          tipo: string
          valor: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          tipo: string
          valor: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          tipo?: string
          valor?: string
        }
        Relationships: []
      }
      frota_pneu_movimentos: {
        Row: {
          calibragem: number | null
          created_at: string
          custo: number
          data: string
          filial_id: string | null
          fornecedor: string | null
          id: string
          km_veiculo: number | null
          motivo: string | null
          nf_numero: string | null
          oc_numero: string | null
          pneu_id: string
          posicao: string | null
          sulco: number | null
          tipo: string
          usuario_id: string | null
          veiculo_id: string | null
        }
        Insert: {
          calibragem?: number | null
          created_at?: string
          custo?: number
          data?: string
          filial_id?: string | null
          fornecedor?: string | null
          id?: string
          km_veiculo?: number | null
          motivo?: string | null
          nf_numero?: string | null
          oc_numero?: string | null
          pneu_id: string
          posicao?: string | null
          sulco?: number | null
          tipo: string
          usuario_id?: string | null
          veiculo_id?: string | null
        }
        Update: {
          calibragem?: number | null
          created_at?: string
          custo?: number
          data?: string
          filial_id?: string | null
          fornecedor?: string | null
          id?: string
          km_veiculo?: number | null
          motivo?: string | null
          nf_numero?: string | null
          oc_numero?: string | null
          pneu_id?: string
          posicao?: string | null
          sulco?: number | null
          tipo?: string
          usuario_id?: string | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_pneu_movimentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_pneu_movimentos_pneu_id_fkey"
            columns: ["pneu_id"]
            isOneToOne: false
            referencedRelation: "frota_pneus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_pneu_movimentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_pneus: {
        Row: {
          created_at: string
          custo_total: number
          data_compra: string | null
          dot: string | null
          filial_id: string | null
          fornecedor: string | null
          id: string
          km_acumulado: number
          km_montagem: number | null
          marca: string | null
          medida: string | null
          modelo: string | null
          nf_numero: string | null
          numero_fogo: string
          observacoes: string | null
          oc_numero: string | null
          posicao: string | null
          status: string
          sulco_atual: number
          sulco_inicial: number
          updated_at: string
          veiculo_id: string | null
          vida: number
        }
        Insert: {
          created_at?: string
          custo_total?: number
          data_compra?: string | null
          dot?: string | null
          filial_id?: string | null
          fornecedor?: string | null
          id?: string
          km_acumulado?: number
          km_montagem?: number | null
          marca?: string | null
          medida?: string | null
          modelo?: string | null
          nf_numero?: string | null
          numero_fogo: string
          observacoes?: string | null
          oc_numero?: string | null
          posicao?: string | null
          status?: string
          sulco_atual?: number
          sulco_inicial?: number
          updated_at?: string
          veiculo_id?: string | null
          vida?: number
        }
        Update: {
          created_at?: string
          custo_total?: number
          data_compra?: string | null
          dot?: string | null
          filial_id?: string | null
          fornecedor?: string | null
          id?: string
          km_acumulado?: number
          km_montagem?: number | null
          marca?: string | null
          medida?: string | null
          modelo?: string | null
          nf_numero?: string | null
          numero_fogo?: string
          observacoes?: string | null
          oc_numero?: string | null
          posicao?: string | null
          status?: string
          sulco_atual?: number
          sulco_inicial?: number
          updated_at?: string
          veiculo_id?: string | null
          vida?: number
        }
        Relationships: [
          {
            foreignKeyName: "frota_pneus_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_pneus_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_posto_medicoes: {
        Row: {
          competencia: string
          conferido_em: string | null
          conferido_por: string | null
          created_at: string
          filial_id: string | null
          id: string
          litros_fornecedor: number | null
          litros_sistema: number
          nota_fiscal: string | null
          observacoes: string | null
          periodo_fim: string | null
          posto_id: string
          status: string
          valor_fornecedor: number | null
          valor_sistema: number
        }
        Insert: {
          competencia: string
          conferido_em?: string | null
          conferido_por?: string | null
          created_at?: string
          filial_id?: string | null
          id?: string
          litros_fornecedor?: number | null
          litros_sistema?: number
          nota_fiscal?: string | null
          observacoes?: string | null
          periodo_fim?: string | null
          posto_id: string
          status?: string
          valor_fornecedor?: number | null
          valor_sistema?: number
        }
        Update: {
          competencia?: string
          conferido_em?: string | null
          conferido_por?: string | null
          created_at?: string
          filial_id?: string | null
          id?: string
          litros_fornecedor?: number | null
          litros_sistema?: number
          nota_fiscal?: string | null
          observacoes?: string | null
          periodo_fim?: string | null
          posto_id?: string
          status?: string
          valor_fornecedor?: number | null
          valor_sistema?: number
        }
        Relationships: [
          {
            foreignKeyName: "frota_posto_medicoes_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_posto_medicoes_posto_id_fkey"
            columns: ["posto_id"]
            isOneToOne: false
            referencedRelation: "frota_postos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_posto_turnos: {
        Row: {
          aberto_por: string | null
          created_at: string
          data: string
          encerrante_abertura: number | null
          encerrante_fechamento: number | null
          entradas_litros: number
          estoque_abertura: number
          estoque_fechamento: number | null
          fechado_em: string | null
          fechado_por: string | null
          filial_id: string | null
          id: string
          nota_entrada: string | null
          observacoes: string | null
          posto_id: string
          status: string
        }
        Insert: {
          aberto_por?: string | null
          created_at?: string
          data: string
          encerrante_abertura?: number | null
          encerrante_fechamento?: number | null
          entradas_litros?: number
          estoque_abertura: number
          estoque_fechamento?: number | null
          fechado_em?: string | null
          fechado_por?: string | null
          filial_id?: string | null
          id?: string
          nota_entrada?: string | null
          observacoes?: string | null
          posto_id: string
          status?: string
        }
        Update: {
          aberto_por?: string | null
          created_at?: string
          data?: string
          encerrante_abertura?: number | null
          encerrante_fechamento?: number | null
          entradas_litros?: number
          estoque_abertura?: number
          estoque_fechamento?: number | null
          fechado_em?: string | null
          fechado_por?: string | null
          filial_id?: string | null
          id?: string
          nota_entrada?: string | null
          observacoes?: string | null
          posto_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_posto_turnos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_posto_turnos_posto_id_fkey"
            columns: ["posto_id"]
            isOneToOne: false
            referencedRelation: "frota_postos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_postos: {
        Row: {
          ativo: boolean
          capacidade_litros: number | null
          cnpj: string | null
          combustivel: string
          contrato_numero: string | null
          created_at: string
          dia_fechamento: number | null
          filial_id: string | null
          fornecedor: string | null
          id: string
          nome: string
          periodicidade_fechamento: string
          preco_litro: number | null
          tipo: string
          vigencia_fim: string | null
          vigencia_inicio: string | null
        }
        Insert: {
          ativo?: boolean
          capacidade_litros?: number | null
          cnpj?: string | null
          combustivel?: string
          contrato_numero?: string | null
          created_at?: string
          dia_fechamento?: number | null
          filial_id?: string | null
          fornecedor?: string | null
          id?: string
          nome: string
          periodicidade_fechamento?: string
          preco_litro?: number | null
          tipo: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Update: {
          ativo?: boolean
          capacidade_litros?: number | null
          cnpj?: string | null
          combustivel?: string
          contrato_numero?: string | null
          created_at?: string
          dia_fechamento?: number | null
          filial_id?: string | null
          fornecedor?: string | null
          id?: string
          nome?: string
          periodicidade_fechamento?: string
          preco_litro?: number | null
          tipo?: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_postos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_veiculo_documentos: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          created_at: string
          created_by: string | null
          emissao: string | null
          emissor: string | null
          id: string
          numero: string | null
          observacoes: string | null
          tipo_id: string
          updated_at: string
          validade: string | null
          veiculo_id: string
        }
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          emissor?: string | null
          id?: string
          numero?: string | null
          observacoes?: string | null
          tipo_id: string
          updated_at?: string
          validade?: string | null
          veiculo_id: string
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          emissor?: string | null
          id?: string
          numero?: string | null
          observacoes?: string | null
          tipo_id?: string
          updated_at?: string
          validade?: string | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_veiculo_documentos_tipo_id_fkey"
            columns: ["tipo_id"]
            isOneToOne: false
            referencedRelation: "frota_doc_tipos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_veiculo_documentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_vida_util: {
        Row: {
          created_at: string
          id: string
          km: number | null
          meses: number | null
          modelo_id: string
          observacao: string | null
          ordem: number
          peca: string
          sistema: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          km?: number | null
          meses?: number | null
          modelo_id: string
          observacao?: string | null
          ordem?: number
          peca: string
          sistema: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          km?: number | null
          meses?: number | null
          modelo_id?: string
          observacao?: string | null
          ordem?: number
          peca?: string
          sistema?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_vida_util_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "frota_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_vistorias: {
        Row: {
          aceite_em: string | null
          aceite_nome: string | null
          avarias: Json
          contract_id: string | null
          created_at: string
          created_by: string | null
          fotos: Json
          id: string
          km: number | null
          observacoes: string | null
          realizada_em: string
          tipo: string
          veiculo_id: string
        }
        Insert: {
          aceite_em?: string | null
          aceite_nome?: string | null
          avarias?: Json
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          fotos?: Json
          id?: string
          km?: number | null
          observacoes?: string | null
          realizada_em?: string
          tipo: string
          veiculo_id: string
        }
        Update: {
          aceite_em?: string | null
          aceite_nome?: string | null
          avarias?: Json
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          fotos?: Json
          id?: string
          km?: number | null
          observacoes?: string | null
          realizada_em?: string
          tipo?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_vistorias_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      guia_treinamentos: {
        Row: {
          concluido_em: string
          guia: string
          id: string
          user_id: string
          versao: number
        }
        Insert: {
          concluido_em?: string
          guia: string
          id?: string
          user_id?: string
          versao?: number
        }
        Update: {
          concluido_em?: string
          guia?: string
          id?: string
          user_id?: string
          versao?: number
        }
        Relationships: []
      }
      inconsistencia_tratativas: {
        Row: {
          chave: string
          criado_em: string
          modulo: string
          nota: string | null
          status: string
          tipo: string
          usuario: string | null
        }
        Insert: {
          chave: string
          criado_em?: string
          modulo: string
          nota?: string | null
          status: string
          tipo: string
          usuario?: string | null
        }
        Update: {
          chave?: string
          criado_em?: string
          modulo?: string
          nota?: string | null
          status?: string
          tipo?: string
          usuario?: string | null
        }
        Relationships: []
      }
      log_lembretes_aniversario: {
        Row: {
          ano_referencia: number
          canal: string
          chave_idempotencia: string
          colaborador_id: string
          colaborador_nome: string | null
          criado_em: string
          data_envio: string | null
          dia_aniversario: string | null
          id: string
          mensagem_erro: string | null
          status: string
          tipo: string
        }
        Insert: {
          ano_referencia: number
          canal: string
          chave_idempotencia: string
          colaborador_id: string
          colaborador_nome?: string | null
          criado_em?: string
          data_envio?: string | null
          dia_aniversario?: string | null
          id?: string
          mensagem_erro?: string | null
          status?: string
          tipo: string
        }
        Update: {
          ano_referencia?: number
          canal?: string
          chave_idempotencia?: string
          colaborador_id?: string
          colaborador_nome?: string | null
          criado_em?: string
          data_envio?: string | null
          dia_aniversario?: string | null
          id?: string
          mensagem_erro?: string | null
          status?: string
          tipo?: string
        }
        Relationships: []
      }
      manut_cliente_avisos_emails: {
        Row: {
          ativo: boolean
          codigo_expira_em: string | null
          codigo_hash: string | null
          confirmado_em: string | null
          contract_id: string
          created_at: string
          dono_email: string
          email: string
          id: string
          tentativas: number
        }
        Insert: {
          ativo?: boolean
          codigo_expira_em?: string | null
          codigo_hash?: string | null
          confirmado_em?: string | null
          contract_id: string
          created_at?: string
          dono_email: string
          email: string
          id?: string
          tentativas?: number
        }
        Update: {
          ativo?: boolean
          codigo_expira_em?: string | null
          codigo_hash?: string | null
          confirmado_em?: string | null
          contract_id?: string
          created_at?: string
          dono_email?: string
          email?: string
          id?: string
          tentativas?: number
        }
        Relationships: []
      }
      manut_cliente_avisos_enviados: {
        Row: {
          agendamento_id: string | null
          contract_id: string
          data_prevista: string | null
          dono_email: string | null
          email_normalizado: string
          enviado_em: string
          erro: string | null
          id: string
          km_previsto: number | null
          placa: string
          plano: string | null
          situacao: string
          status: string
          veiculo_id: string
        }
        Insert: {
          agendamento_id?: string | null
          contract_id: string
          data_prevista?: string | null
          dono_email?: string | null
          email_normalizado: string
          enviado_em?: string
          erro?: string | null
          id?: string
          km_previsto?: number | null
          placa: string
          plano?: string | null
          situacao: string
          status?: string
          veiculo_id: string
        }
        Update: {
          agendamento_id?: string | null
          contract_id?: string
          data_prevista?: string | null
          dono_email?: string | null
          email_normalizado?: string
          enviado_em?: string
          erro?: string | null
          id?: string
          km_previsto?: number | null
          placa?: string
          plano?: string | null
          situacao?: string
          status?: string
          veiculo_id?: string
        }
        Relationships: []
      }
      manut_cliente_placas: {
        Row: {
          contract_id: string
          created_at: string
          email_normalizado: string
          id: string
          veiculo_id: string
        }
        Insert: {
          contract_id: string
          created_at?: string
          email_normalizado: string
          id?: string
          veiculo_id: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          email_normalizado?: string
          id?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_cliente_placas_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_cliente_satisfacao: {
        Row: {
          contract_id: string
          created_at: string
          email: string
          id: string
          media: number
          nps: number
          respostas: Json
          sessao_id: string | null
          sugestao: string | null
          sugestao_status: string
          tratado_em: string | null
          tratado_por: string | null
          tratativa: string | null
        }
        Insert: {
          contract_id: string
          created_at?: string
          email: string
          id?: string
          media: number
          nps: number
          respostas: Json
          sessao_id?: string | null
          sugestao?: string | null
          sugestao_status?: string
          tratado_em?: string | null
          tratado_por?: string | null
          tratativa?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          email?: string
          id?: string
          media?: number
          nps?: number
          respostas?: Json
          sessao_id?: string | null
          sugestao?: string | null
          sugestao_status?: string
          tratado_em?: string | null
          tratado_por?: string | null
          tratativa?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_cliente_satisfacao_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_etapas: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          ordem: number
          tipo: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          ordem?: number
          tipo?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          ordem?: number
          tipo?: string
        }
        Relationships: []
      }
      manut_glosas: {
        Row: {
          aprovador: string | null
          atraso_horas: number
          config_snapshot: Json | null
          consolidado_em: string | null
          consolidado_por: string | null
          corte_em: string | null
          created_at: string
          dias: number
          etapa: string
          historico: Json
          id: string
          limitado_teto: boolean
          motivo_isencao: string | null
          periodo: string
          reserva_id: string
          status: string
          updated_at: string
          valor_diaria: number
          valor_total: number
          versao_config: string | null
        }
        Insert: {
          aprovador?: string | null
          atraso_horas?: number
          config_snapshot?: Json | null
          consolidado_em?: string | null
          consolidado_por?: string | null
          corte_em?: string | null
          created_at?: string
          dias?: number
          etapa?: string
          historico?: Json
          id?: string
          limitado_teto?: boolean
          motivo_isencao?: string | null
          periodo: string
          reserva_id: string
          status?: string
          updated_at?: string
          valor_diaria?: number
          valor_total?: number
          versao_config?: string | null
        }
        Update: {
          aprovador?: string | null
          atraso_horas?: number
          config_snapshot?: Json | null
          consolidado_em?: string | null
          consolidado_por?: string | null
          corte_em?: string | null
          created_at?: string
          dias?: number
          etapa?: string
          historico?: Json
          id?: string
          limitado_teto?: boolean
          motivo_isencao?: string | null
          periodo?: string
          reserva_id?: string
          status?: string
          updated_at?: string
          valor_diaria?: number
          valor_total?: number
          versao_config?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_glosas_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "manut_reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_kpi_metas: {
        Row: {
          backlog_dias: number
          backlog_max: number
          disponibilidade: number
          id: number
          plano_preventivo: number
          pontualidade: number
          preventiva: number
          reincidencia_dias: number
          reincidencia_max: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          backlog_dias?: number
          backlog_max?: number
          disponibilidade?: number
          id?: number
          plano_preventivo?: number
          pontualidade?: number
          preventiva?: number
          reincidencia_dias?: number
          reincidencia_max?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          backlog_dias?: number
          backlog_max?: number
          disponibilidade?: number
          id?: number
          plano_preventivo?: number
          pontualidade?: number
          preventiva?: number
          reincidencia_dias?: number
          reincidencia_max?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      manut_kpi_metas_historico: {
        Row: {
          alterado_em: string
          alterado_por: string | null
          antes: Json | null
          depois: Json
          id: number
        }
        Insert: {
          alterado_em?: string
          alterado_por?: string | null
          antes?: Json | null
          depois: Json
          id?: number
        }
        Update: {
          alterado_em?: string
          alterado_por?: string | null
          antes?: Json | null
          depois?: Json
          id?: number
        }
        Relationships: []
      }
      manut_lancamentos: {
        Row: {
          created_at: string
          criado_por: string | null
          data: string
          descricao: string
          filial_id: string | null
          id: string
          origem: string
          robo_id: string | null
          tipo: string
          valor: number | null
          veiculo_id: string | null
        }
        Insert: {
          created_at?: string
          criado_por?: string | null
          data?: string
          descricao: string
          filial_id?: string | null
          id?: string
          origem?: string
          robo_id?: string | null
          tipo: string
          valor?: number | null
          veiculo_id?: string | null
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          data?: string
          descricao?: string
          filial_id?: string | null
          id?: string
          origem?: string
          robo_id?: string | null
          tipo?: string
          valor?: number | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_lancamentos_robo_id_fkey"
            columns: ["robo_id"]
            isOneToOne: false
            referencedRelation: "manut_robos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_lavagem_autorizacoes: {
        Row: {
          created_at: string
          data_aprovada: string | null
          data_desejada: string | null
          decidido_em: string | null
          decisao: string | null
          email: string
          enviado_em: string | null
          expira_em: string
          id: string
          ip: string | null
          motivo: string | null
          os_id: string | null
          solicitacao_id: string
          token_hash: string
        }
        Insert: {
          created_at?: string
          data_aprovada?: string | null
          data_desejada?: string | null
          decidido_em?: string | null
          decisao?: string | null
          email: string
          enviado_em?: string | null
          expira_em: string
          id?: string
          ip?: string | null
          motivo?: string | null
          os_id?: string | null
          solicitacao_id: string
          token_hash: string
        }
        Update: {
          created_at?: string
          data_aprovada?: string | null
          data_desejada?: string | null
          decidido_em?: string | null
          decisao?: string | null
          email?: string
          enviado_em?: string | null
          expira_em?: string
          id?: string
          ip?: string | null
          motivo?: string | null
          os_id?: string | null
          solicitacao_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_lavagem_autorizacoes_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_lavagem_autorizacoes_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "manut_solicitacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_manuais: {
        Row: {
          anos: string | null
          aprovado_em: string | null
          aprovado_por: string | null
          aprovado_por_nome: string | null
          arquivo_nome: string | null
          arquivo_path: string | null
          codigo: string
          confianca: string
          created_at: string
          fonte: string | null
          id: string
          link_url: string | null
          modelos: string[]
          montadora: string | null
          nome: string
          observacoes: string | null
          pendencias: string | null
          regime: string
          status: string
          substitui_gerais: boolean
          updated_at: string
        }
        Insert: {
          anos?: string | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          aprovado_por_nome?: string | null
          arquivo_nome?: string | null
          arquivo_path?: string | null
          codigo: string
          confianca?: string
          created_at?: string
          fonte?: string | null
          id?: string
          link_url?: string | null
          modelos?: string[]
          montadora?: string | null
          nome: string
          observacoes?: string | null
          pendencias?: string | null
          regime?: string
          status?: string
          substitui_gerais?: boolean
          updated_at?: string
        }
        Update: {
          anos?: string | null
          aprovado_em?: string | null
          aprovado_por?: string | null
          aprovado_por_nome?: string | null
          arquivo_nome?: string | null
          arquivo_path?: string | null
          codigo?: string
          confianca?: string
          created_at?: string
          fonte?: string | null
          id?: string
          link_url?: string | null
          modelos?: string[]
          montadora?: string | null
          nome?: string
          observacoes?: string | null
          pendencias?: string | null
          regime?: string
          status?: string
          substitui_gerais?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      manut_manuais_historico: {
        Row: {
          acao: string
          created_at: string
          detalhe: string | null
          id: string
          manual_id: string
          usuario_id: string | null
          usuario_nome: string | null
        }
        Insert: {
          acao: string
          created_at?: string
          detalhe?: string | null
          id?: string
          manual_id: string
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Update: {
          acao?: string
          created_at?: string
          detalhe?: string | null
          id?: string
          manual_id?: string
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_manuais_historico_manual_id_fkey"
            columns: ["manual_id"]
            isOneToOne: false
            referencedRelation: "manut_manuais"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_oficina_evidencias: {
        Row: {
          arquivo_nome: string
          autor_id: string
          bytes: number
          created_at: string
          foto_id: string
          id: string
          mime: string
          revisao: number
          servico_id: string
          sha256: string
        }
        Insert: {
          arquivo_nome: string
          autor_id: string
          bytes: number
          created_at?: string
          foto_id: string
          id?: string
          mime: string
          revisao: number
          servico_id: string
          sha256: string
        }
        Update: {
          arquivo_nome?: string
          autor_id?: string
          bytes?: number
          created_at?: string
          foto_id?: string
          id?: string
          mime?: string
          revisao?: number
          servico_id?: string
          sha256?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_oficina_evidencias_foto_id_fkey"
            columns: ["foto_id"]
            isOneToOne: false
            referencedRelation: "manut_os_fotos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_oficina_evidencias_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "manut_oficina_servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_oficina_historico: {
        Row: {
          acao: string
          autor_id: string
          created_at: string
          detalhes: Json
          id: string
          revisao: number
          servico_id: string
        }
        Insert: {
          acao: string
          autor_id: string
          created_at?: string
          detalhes?: Json
          id?: string
          revisao: number
          servico_id: string
        }
        Update: {
          acao?: string
          autor_id?: string
          created_at?: string
          detalhes?: Json
          id?: string
          revisao?: number
          servico_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_oficina_historico_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "manut_oficina_servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_oficina_servicos: {
        Row: {
          assinatura_id: string | null
          checklist_item_id: string | null
          compra_item_id: string | null
          created_at: string
          criado_por: string
          descricao: string
          entregue_em: string | null
          execucao: string
          executor_id: string
          executor_nome: string
          fornecedor: string | null
          id: string
          medicao: string
          os_id: string
          perfil_executor: string
          prazo: string | null
          resultado: string
          revisao: number
          status: string
          updated_at: string
          validado_em: string | null
          validado_por: string | null
        }
        Insert: {
          assinatura_id?: string | null
          checklist_item_id?: string | null
          compra_item_id?: string | null
          created_at?: string
          criado_por: string
          descricao: string
          entregue_em?: string | null
          execucao?: string
          executor_id: string
          executor_nome: string
          fornecedor?: string | null
          id?: string
          medicao?: string
          os_id: string
          perfil_executor: string
          prazo?: string | null
          resultado?: string
          revisao?: number
          status?: string
          updated_at?: string
          validado_em?: string | null
          validado_por?: string | null
        }
        Update: {
          assinatura_id?: string | null
          checklist_item_id?: string | null
          compra_item_id?: string | null
          created_at?: string
          criado_por?: string
          descricao?: string
          entregue_em?: string | null
          execucao?: string
          executor_id?: string
          executor_nome?: string
          fornecedor?: string | null
          id?: string
          medicao?: string
          os_id?: string
          perfil_executor?: string
          prazo?: string | null
          resultado?: string
          revisao?: number
          status?: string
          updated_at?: string
          validado_em?: string | null
          validado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_oficina_servicos_assinatura_id_fkey"
            columns: ["assinatura_id"]
            isOneToOne: false
            referencedRelation: "manut_os_assinaturas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_oficina_servicos_checklist_item_id_fkey"
            columns: ["checklist_item_id"]
            isOneToOne: false
            referencedRelation: "manut_os_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_oficina_servicos_compra_item_id_fkey"
            columns: ["compra_item_id"]
            isOneToOne: false
            referencedRelation: "manut_os_compra_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_oficina_servicos_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os: {
        Row: {
          aberta_em: string
          aceite_em: string | null
          aceite_obs: string | null
          aceite_parecer: string | null
          aceite_por: string | null
          alcada_aprovado_em: string | null
          alcada_aprovado_por: string | null
          autorizacao_em: string | null
          autorizacao_por: string | null
          base_contratual: string | null
          categoria: string | null
          causa: string | null
          centro_custo: string | null
          concluida_em: string | null
          contract_id: string | null
          created_at: string
          created_by: string | null
          custo_final: number | null
          custo_final_oc: number | null
          custo_final_validado_em: string | null
          data_agendada: string | null
          descricao: string | null
          fornecedor: string | null
          fornecedor_telefone: string | null
          id: string
          km_abertura: number | null
          km_fechamento: number | null
          lider: string | null
          lider_id: string | null
          limite_alcada: number | null
          locacao_contrato: string | null
          local_execucao: string | null
          mecanico: string | null
          mecanico_id: string | null
          natureza_despesa: string | null
          numero: number
          observacoes: string | null
          oc_desconto: number
          oc_emitida_em: string | null
          oc_frete: number
          oc_numero: string | null
          orcamento_justificativa: string | null
          planos: string[]
          prioridade: string
          proximas: Json | null
          responsavel_locacao: string | null
          responsavel_pagamento: string | null
          sinistro: boolean
          sinistro_bo: string | null
          sinistro_condutor: string | null
          sinistro_data: string | null
          sinistro_local: string | null
          sinistro_numero: string | null
          sinistro_relato: string | null
          sinistro_seguradora: string | null
          sinistro_terceiros: boolean
          status: string
          tag_cliente: string | null
          tipo: string
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          aberta_em?: string
          aceite_em?: string | null
          aceite_obs?: string | null
          aceite_parecer?: string | null
          aceite_por?: string | null
          alcada_aprovado_em?: string | null
          alcada_aprovado_por?: string | null
          autorizacao_em?: string | null
          autorizacao_por?: string | null
          base_contratual?: string | null
          categoria?: string | null
          causa?: string | null
          centro_custo?: string | null
          concluida_em?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          custo_final?: number | null
          custo_final_oc?: number | null
          custo_final_validado_em?: string | null
          data_agendada?: string | null
          descricao?: string | null
          fornecedor?: string | null
          fornecedor_telefone?: string | null
          id?: string
          km_abertura?: number | null
          km_fechamento?: number | null
          lider?: string | null
          lider_id?: string | null
          limite_alcada?: number | null
          locacao_contrato?: string | null
          local_execucao?: string | null
          mecanico?: string | null
          mecanico_id?: string | null
          natureza_despesa?: string | null
          numero?: never
          observacoes?: string | null
          oc_desconto?: number
          oc_emitida_em?: string | null
          oc_frete?: number
          oc_numero?: string | null
          orcamento_justificativa?: string | null
          planos?: string[]
          prioridade?: string
          proximas?: Json | null
          responsavel_locacao?: string | null
          responsavel_pagamento?: string | null
          sinistro?: boolean
          sinistro_bo?: string | null
          sinistro_condutor?: string | null
          sinistro_data?: string | null
          sinistro_local?: string | null
          sinistro_numero?: string | null
          sinistro_relato?: string | null
          sinistro_seguradora?: string | null
          sinistro_terceiros?: boolean
          status?: string
          tag_cliente?: string | null
          tipo?: string
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          aberta_em?: string
          aceite_em?: string | null
          aceite_obs?: string | null
          aceite_parecer?: string | null
          aceite_por?: string | null
          alcada_aprovado_em?: string | null
          alcada_aprovado_por?: string | null
          autorizacao_em?: string | null
          autorizacao_por?: string | null
          base_contratual?: string | null
          categoria?: string | null
          causa?: string | null
          centro_custo?: string | null
          concluida_em?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          custo_final?: number | null
          custo_final_oc?: number | null
          custo_final_validado_em?: string | null
          data_agendada?: string | null
          descricao?: string | null
          fornecedor?: string | null
          fornecedor_telefone?: string | null
          id?: string
          km_abertura?: number | null
          km_fechamento?: number | null
          lider?: string | null
          lider_id?: string | null
          limite_alcada?: number | null
          locacao_contrato?: string | null
          local_execucao?: string | null
          mecanico?: string | null
          mecanico_id?: string | null
          natureza_despesa?: string | null
          numero?: never
          observacoes?: string | null
          oc_desconto?: number
          oc_emitida_em?: string | null
          oc_frete?: number
          oc_numero?: string | null
          orcamento_justificativa?: string | null
          planos?: string[]
          prioridade?: string
          proximas?: Json | null
          responsavel_locacao?: string | null
          responsavel_pagamento?: string | null
          sinistro?: boolean
          sinistro_bo?: string | null
          sinistro_condutor?: string | null
          sinistro_data?: string | null
          sinistro_local?: string | null
          sinistro_numero?: string | null
          sinistro_relato?: string | null
          sinistro_seguradora?: string | null
          sinistro_terceiros?: boolean
          status?: string
          tag_cliente?: string | null
          tipo?: string
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_lider_id_fkey"
            columns: ["lider_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_mecanico_id_fkey"
            columns: ["mecanico_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_assinaturas: {
        Row: {
          assinado_documento: string | null
          assinado_em: string | null
          assinado_nome: string | null
          assinatura_png: string | null
          contato: string | null
          conteudo_hash: string | null
          criado_em: string
          criado_por: string | null
          expira_em: string
          id: string
          ip: string | null
          nome: string
          os_id: string
          papel: string
          revogado_em: string | null
          revogado_por: string | null
          token: string
          user_agent: string | null
        }
        Insert: {
          assinado_documento?: string | null
          assinado_em?: string | null
          assinado_nome?: string | null
          assinatura_png?: string | null
          contato?: string | null
          conteudo_hash?: string | null
          criado_em?: string
          criado_por?: string | null
          expira_em: string
          id?: string
          ip?: string | null
          nome: string
          os_id: string
          papel: string
          revogado_em?: string | null
          revogado_por?: string | null
          token: string
          user_agent?: string | null
        }
        Update: {
          assinado_documento?: string | null
          assinado_em?: string | null
          assinado_nome?: string | null
          assinatura_png?: string | null
          contato?: string | null
          conteudo_hash?: string | null
          criado_em?: string
          criado_por?: string | null
          expira_em?: string
          id?: string
          ip?: string | null
          nome?: string
          os_id?: string
          papel?: string
          revogado_em?: string | null
          revogado_por?: string | null
          token?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_assinaturas_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_atestados: {
        Row: {
          created_at: string
          created_by: string | null
          funcao: string | null
          id: string
          inspecao_em: string
          itens: Json
          km: number | null
          observacoes: string | null
          os_id: string
          responsavel: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          funcao?: string | null
          id?: string
          inspecao_em?: string
          itens?: Json
          km?: number | null
          observacoes?: string | null
          os_id: string
          responsavel?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          funcao?: string | null
          id?: string
          inspecao_em?: string
          itens?: Json
          km?: number | null
          observacoes?: string | null
          os_id?: string
          responsavel?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_atestados_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: true
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_autorizacoes_cliente: {
        Row: {
          contract_id: string | null
          created_at: string
          decisao: string
          email: string
          id: string
          ip: string | null
          motivo: string | null
          os_id: string
          sessao_id: string | null
          valor_exibido: number | null
        }
        Insert: {
          contract_id?: string | null
          created_at?: string
          decisao: string
          email: string
          id?: string
          ip?: string | null
          motivo?: string | null
          os_id: string
          sessao_id?: string | null
          valor_exibido?: number | null
        }
        Update: {
          contract_id?: string | null
          created_at?: string
          decisao?: string
          email?: string
          id?: string
          ip?: string | null
          motivo?: string | null
          os_id?: string
          sessao_id?: string | null
          valor_exibido?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_autorizacoes_cliente_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_avaliacoes_cliente: {
        Row: {
          comentario: string | null
          contract_id: string | null
          created_at: string
          email: string | null
          id: string
          ip: string | null
          nota: number
          os_id: string
          sessao_id: string | null
        }
        Insert: {
          comentario?: string | null
          contract_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          ip?: string | null
          nota: number
          os_id: string
          sessao_id?: string | null
        }
        Update: {
          comentario?: string | null
          contract_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          ip?: string | null
          nota?: number
          os_id?: string
          sessao_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_avaliacoes_cliente_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: true
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_cadastros: {
        Row: {
          ativo: boolean
          cnpj: string | null
          contato: string | null
          created_at: string
          criado_por: string | null
          garantia_km: number | null
          garantia_pecas_dias: number | null
          garantia_servicos_dias: number | null
          id: string
          nf_conferidas: number
          nf_lidas: number
          nf_padrao: string | null
          nome: string
          nome_chave: string | null
          pagamento_condicao: string | null
          tipo: string
          ultimo_uso: string | null
          usos: number
        }
        Insert: {
          ativo?: boolean
          cnpj?: string | null
          contato?: string | null
          created_at?: string
          criado_por?: string | null
          garantia_km?: number | null
          garantia_pecas_dias?: number | null
          garantia_servicos_dias?: number | null
          id?: string
          nf_conferidas?: number
          nf_lidas?: number
          nf_padrao?: string | null
          nome: string
          nome_chave?: string | null
          pagamento_condicao?: string | null
          tipo: string
          ultimo_uso?: string | null
          usos?: number
        }
        Update: {
          ativo?: boolean
          cnpj?: string | null
          contato?: string | null
          created_at?: string
          criado_por?: string | null
          garantia_km?: number | null
          garantia_pecas_dias?: number | null
          garantia_servicos_dias?: number | null
          id?: string
          nf_conferidas?: number
          nf_lidas?: number
          nf_padrao?: string | null
          nome?: string
          nome_chave?: string | null
          pagamento_condicao?: string | null
          tipo?: string
          ultimo_uso?: string | null
          usos?: number
        }
        Relationships: []
      }
      manut_os_checklists: {
        Row: {
          combustivel: string | null
          created_by: string | null
          id: string
          itens: Json
          km: number | null
          momento: string
          observacoes: string | null
          os_id: string
          realizado_em: string
          responsavel: string | null
          updated_at: string
        }
        Insert: {
          combustivel?: string | null
          created_by?: string | null
          id?: string
          itens?: Json
          km?: number | null
          momento: string
          observacoes?: string | null
          os_id: string
          realizado_em?: string
          responsavel?: string | null
          updated_at?: string
        }
        Update: {
          combustivel?: string | null
          created_by?: string | null
          id?: string
          itens?: Json
          km?: number | null
          momento?: string
          observacoes?: string | null
          os_id?: string
          realizado_em?: string
          responsavel?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_checklists_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_compra_historico: {
        Row: {
          acao: string
          aprovacao: string | null
          arquivo_nome: string | null
          created_at: string
          desconto: number | null
          fornecedor: string
          frete: number | null
          id: string
          itens: Json
          justificativa: string | null
          lote: string | null
          oc_numero: string | null
          orcamento_id: string | null
          os_id: string
          qtd_itens: number | null
          qtd_itens_orcamento: number | null
          total: number | null
          usuario_id: string | null
          usuario_nome: string | null
          valor_itens: number | null
        }
        Insert: {
          acao: string
          aprovacao?: string | null
          arquivo_nome?: string | null
          created_at?: string
          desconto?: number | null
          fornecedor: string
          frete?: number | null
          id?: string
          itens?: Json
          justificativa?: string | null
          lote?: string | null
          oc_numero?: string | null
          orcamento_id?: string | null
          os_id: string
          qtd_itens?: number | null
          qtd_itens_orcamento?: number | null
          total?: number | null
          usuario_id?: string | null
          usuario_nome?: string | null
          valor_itens?: number | null
        }
        Update: {
          acao?: string
          aprovacao?: string | null
          arquivo_nome?: string | null
          created_at?: string
          desconto?: number | null
          fornecedor?: string
          frete?: number | null
          id?: string
          itens?: Json
          justificativa?: string | null
          lote?: string | null
          oc_numero?: string | null
          orcamento_id?: string | null
          os_id?: string
          qtd_itens?: number | null
          qtd_itens_orcamento?: number | null
          total?: number | null
          usuario_id?: string | null
          usuario_nome?: string | null
          valor_itens?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_compra_historico_orcamento_id_fkey"
            columns: ["orcamento_id"]
            isOneToOne: false
            referencedRelation: "manut_os_orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_compra_historico_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_compra_itens: {
        Row: {
          codigo: string | null
          created_at: string
          descricao: string
          id: string
          lote: string | null
          numero_serie: string | null
          orcamento_id: string | null
          orcamento_item: number | null
          ordem: number
          os_id: string
          quantidade: number
          tipo: string
          unidade: string
          valor_unitario: number
        }
        Insert: {
          codigo?: string | null
          created_at?: string
          descricao: string
          id?: string
          lote?: string | null
          numero_serie?: string | null
          orcamento_id?: string | null
          orcamento_item?: number | null
          ordem?: number
          os_id: string
          quantidade?: number
          tipo: string
          unidade?: string
          valor_unitario?: number
        }
        Update: {
          codigo?: string | null
          created_at?: string
          descricao?: string
          id?: string
          lote?: string | null
          numero_serie?: string | null
          orcamento_id?: string | null
          orcamento_item?: number | null
          ordem?: number
          os_id?: string
          quantidade?: number
          tipo?: string
          unidade?: string
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_compra_itens_orcamento_id_fkey"
            columns: ["orcamento_id"]
            isOneToOne: false
            referencedRelation: "manut_os_orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_compra_itens_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_documentos: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string
          created_at: string
          created_by: string | null
          id: string
          observacao: string | null
          os_id: string
          tipo: string
        }
        Insert: {
          arquivo_nome?: string | null
          arquivo_path: string
          created_at?: string
          created_by?: string | null
          id?: string
          observacao?: string | null
          os_id: string
          tipo: string
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string
          created_at?: string
          created_by?: string | null
          id?: string
          observacao?: string | null
          os_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_documentos_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_duplicidades: {
        Row: {
          decidido_em: string
          decidido_por: string | null
          decisao: string
          desfeito_em: string | null
          desfeito_por: string | null
          id: string
          mantida_id: string | null
          motivo: string
          os_id: string
          status_anterior: string | null
        }
        Insert: {
          decidido_em?: string
          decidido_por?: string | null
          decisao: string
          desfeito_em?: string | null
          desfeito_por?: string | null
          id?: string
          mantida_id?: string | null
          motivo: string
          os_id: string
          status_anterior?: string | null
        }
        Update: {
          decidido_em?: string
          decidido_por?: string | null
          decisao?: string
          desfeito_em?: string | null
          desfeito_por?: string | null
          id?: string
          mantida_id?: string | null
          motivo?: string
          os_id?: string
          status_anterior?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_duplicidades_mantida_id_fkey"
            columns: ["mantida_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_duplicidades_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_fiscal: {
        Row: {
          cnpj: string | null
          comprovante_nome: string | null
          comprovante_path: string | null
          created_at: string
          created_by: string | null
          custo_justificativa: string | null
          fornecedor: string
          id: string
          nf_arquivo_nome: string | null
          nf_arquivo_path: string | null
          nf_chave: string | null
          nf_emissao: string | null
          nf_lida_ia: boolean
          nf_numero: string | null
          nf_serie: string | null
          nf_tipo: string | null
          nf_valor: number | null
          nf2_arquivo_nome: string | null
          nf2_arquivo_path: string | null
          nf2_chave: string | null
          nf2_emissao: string | null
          nf2_numero: string | null
          nf2_serie: string | null
          nf2_tipo: string | null
          nf2_valor: number | null
          oc_numero: string | null
          orcamento_id: string | null
          os_id: string
          pagamento_condicao: string | null
          pagamento_data: string | null
          pagamento_forma: string | null
          pagamento_valor: number | null
          pagamento_vencimento: string | null
          updated_at: string
        }
        Insert: {
          cnpj?: string | null
          comprovante_nome?: string | null
          comprovante_path?: string | null
          created_at?: string
          created_by?: string | null
          custo_justificativa?: string | null
          fornecedor: string
          id?: string
          nf_arquivo_nome?: string | null
          nf_arquivo_path?: string | null
          nf_chave?: string | null
          nf_emissao?: string | null
          nf_lida_ia?: boolean
          nf_numero?: string | null
          nf_serie?: string | null
          nf_tipo?: string | null
          nf_valor?: number | null
          nf2_arquivo_nome?: string | null
          nf2_arquivo_path?: string | null
          nf2_chave?: string | null
          nf2_emissao?: string | null
          nf2_numero?: string | null
          nf2_serie?: string | null
          nf2_tipo?: string | null
          nf2_valor?: number | null
          oc_numero?: string | null
          orcamento_id?: string | null
          os_id: string
          pagamento_condicao?: string | null
          pagamento_data?: string | null
          pagamento_forma?: string | null
          pagamento_valor?: number | null
          pagamento_vencimento?: string | null
          updated_at?: string
        }
        Update: {
          cnpj?: string | null
          comprovante_nome?: string | null
          comprovante_path?: string | null
          created_at?: string
          created_by?: string | null
          custo_justificativa?: string | null
          fornecedor?: string
          id?: string
          nf_arquivo_nome?: string | null
          nf_arquivo_path?: string | null
          nf_chave?: string | null
          nf_emissao?: string | null
          nf_lida_ia?: boolean
          nf_numero?: string | null
          nf_serie?: string | null
          nf_tipo?: string | null
          nf_valor?: number | null
          nf2_arquivo_nome?: string | null
          nf2_arquivo_path?: string | null
          nf2_chave?: string | null
          nf2_emissao?: string | null
          nf2_numero?: string | null
          nf2_serie?: string | null
          nf2_tipo?: string | null
          nf2_valor?: number | null
          oc_numero?: string | null
          orcamento_id?: string | null
          os_id?: string
          pagamento_condicao?: string | null
          pagamento_data?: string | null
          pagamento_forma?: string | null
          pagamento_valor?: number | null
          pagamento_vencimento?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_fiscal_orcamento_id_fkey"
            columns: ["orcamento_id"]
            isOneToOne: true
            referencedRelation: "manut_os_orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_fiscal_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_fotos: {
        Row: {
          arquivo_path: string
          compra_item_id: string | null
          created_at: string
          created_by: string | null
          id: string
          legenda: string | null
          momento: string
          os_id: string
          posicao: string | null
          reuso_origem_foto: string | null
        }
        Insert: {
          arquivo_path: string
          compra_item_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          legenda?: string | null
          momento: string
          os_id: string
          posicao?: string | null
          reuso_origem_foto?: string | null
        }
        Update: {
          arquivo_path?: string
          compra_item_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          legenda?: string | null
          momento?: string
          os_id?: string
          posicao?: string | null
          reuso_origem_foto?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_fotos_compra_item_id_fkey"
            columns: ["compra_item_id"]
            isOneToOne: false
            referencedRelation: "manut_os_compra_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_fotos_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_fotos_reuso_origem_foto_fkey"
            columns: ["reuso_origem_foto"]
            isOneToOne: false
            referencedRelation: "manut_os_fotos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_itens: {
        Row: {
          acao: string
          codigo: string | null
          descricao: string
          feito: boolean
          id: string
          medicao: string | null
          observacao: string | null
          ordem: number
          os_id: string
          plano_codigo: string | null
          resultado: string | null
        }
        Insert: {
          acao?: string
          codigo?: string | null
          descricao: string
          feito?: boolean
          id?: string
          medicao?: string | null
          observacao?: string | null
          ordem?: number
          os_id: string
          plano_codigo?: string | null
          resultado?: string | null
        }
        Update: {
          acao?: string
          codigo?: string | null
          descricao?: string
          feito?: boolean
          id?: string
          medicao?: string | null
          observacao?: string | null
          ordem?: number
          os_id?: string
          plano_codigo?: string | null
          resultado?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_itens_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_laudo_itens: {
        Row: {
          avaria: string
          causa: string | null
          compra_item_id: string | null
          created_at: string
          created_by: string | null
          decisao: string
          id: string
          justificativa: string
          os_id: string
          peca: string
          updated_at: string
        }
        Insert: {
          avaria: string
          causa?: string | null
          compra_item_id?: string | null
          created_at?: string
          created_by?: string | null
          decisao?: string
          id?: string
          justificativa: string
          os_id: string
          peca: string
          updated_at?: string
        }
        Update: {
          avaria?: string
          causa?: string | null
          compra_item_id?: string | null
          created_at?: string
          created_by?: string | null
          decisao?: string
          id?: string
          justificativa?: string
          os_id?: string
          peca?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_laudo_itens_compra_item_id_fkey"
            columns: ["compra_item_id"]
            isOneToOne: false
            referencedRelation: "manut_os_compra_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_laudo_itens_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_orcamentos: {
        Row: {
          aprovado_em: string | null
          arquivo_nome: string | null
          arquivo_path: string | null
          cnpj: string | null
          condicao_pagamento: string | null
          created_at: string
          created_by: string | null
          data_orcamento: string | null
          desconto_origem: string | null
          escolhido: boolean
          fornecedor: string
          garantia_km: number | null
          garantia_obs: string | null
          garantia_pecas_dias: number | null
          garantia_servicos_dias: number | null
          id: string
          itens: Json
          itens_aprovados: number[] | null
          numero: string | null
          observacao: string | null
          oc_desconto: number
          oc_frete: number
          oc_numero: string | null
          os_id: string
          prazo_dias: number | null
          reuso_base_em: string | null
          reuso_origem_numero: number | null
          reuso_origem_orcamento: string | null
          reuso_origem_os: string | null
          telefone: string | null
          validade: string | null
          valor_desconto: number
          valor_frete: number
          valor_pecas: number
          valor_servicos: number
          valor_total: number
        }
        Insert: {
          aprovado_em?: string | null
          arquivo_nome?: string | null
          arquivo_path?: string | null
          cnpj?: string | null
          condicao_pagamento?: string | null
          created_at?: string
          created_by?: string | null
          data_orcamento?: string | null
          desconto_origem?: string | null
          escolhido?: boolean
          fornecedor: string
          garantia_km?: number | null
          garantia_obs?: string | null
          garantia_pecas_dias?: number | null
          garantia_servicos_dias?: number | null
          id?: string
          itens?: Json
          itens_aprovados?: number[] | null
          numero?: string | null
          observacao?: string | null
          oc_desconto?: number
          oc_frete?: number
          oc_numero?: string | null
          os_id: string
          prazo_dias?: number | null
          reuso_base_em?: string | null
          reuso_origem_numero?: number | null
          reuso_origem_orcamento?: string | null
          reuso_origem_os?: string | null
          telefone?: string | null
          validade?: string | null
          valor_desconto?: number
          valor_frete?: number
          valor_pecas?: number
          valor_servicos?: number
          valor_total?: number
        }
        Update: {
          aprovado_em?: string | null
          arquivo_nome?: string | null
          arquivo_path?: string | null
          cnpj?: string | null
          condicao_pagamento?: string | null
          created_at?: string
          created_by?: string | null
          data_orcamento?: string | null
          desconto_origem?: string | null
          escolhido?: boolean
          fornecedor?: string
          garantia_km?: number | null
          garantia_obs?: string | null
          garantia_pecas_dias?: number | null
          garantia_servicos_dias?: number | null
          id?: string
          itens?: Json
          itens_aprovados?: number[] | null
          numero?: string | null
          observacao?: string | null
          oc_desconto?: number
          oc_frete?: number
          oc_numero?: string | null
          os_id?: string
          prazo_dias?: number | null
          reuso_base_em?: string | null
          reuso_origem_numero?: number | null
          reuso_origem_orcamento?: string | null
          reuso_origem_os?: string | null
          telefone?: string | null
          validade?: string | null
          valor_desconto?: number
          valor_frete?: number
          valor_pecas?: number
          valor_servicos?: number
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_orcamentos_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_orcamentos_reuso_origem_orcamento_fkey"
            columns: ["reuso_origem_orcamento"]
            isOneToOne: false
            referencedRelation: "manut_os_orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_orcamentos_reuso_origem_os_fkey"
            columns: ["reuso_origem_os"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_pedidos_copia: {
        Row: {
          atendido_em: string | null
          atendido_por: string | null
          contract_id: string | null
          created_at: string
          email: string | null
          id: string
          ip: string | null
          os_id: string
          sessao_id: string | null
        }
        Insert: {
          atendido_em?: string | null
          atendido_por?: string | null
          contract_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          ip?: string | null
          os_id: string
          sessao_id?: string | null
        }
        Update: {
          atendido_em?: string | null
          atendido_por?: string | null
          contract_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          ip?: string | null
          os_id?: string
          sessao_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_pedidos_copia_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_os_reuso_decisoes: {
        Row: {
          acao: string
          chave: string
          created_at: string
          decisao: string
          fornecedor: string | null
          id: string
          justificativa: string | null
          motivos: Json
          origem_numero: number | null
          origem_orcamento_id: string | null
          origem_os_id: string | null
          os_id: string
          usuario_id: string | null
          usuario_nome: string | null
          valor: number | null
        }
        Insert: {
          acao: string
          chave: string
          created_at?: string
          decisao: string
          fornecedor?: string | null
          id?: string
          justificativa?: string | null
          motivos?: Json
          origem_numero?: number | null
          origem_orcamento_id?: string | null
          origem_os_id?: string | null
          os_id: string
          usuario_id?: string | null
          usuario_nome?: string | null
          valor?: number | null
        }
        Update: {
          acao?: string
          chave?: string
          created_at?: string
          decisao?: string
          fornecedor?: string | null
          id?: string
          justificativa?: string | null
          motivos?: Json
          origem_numero?: number | null
          origem_orcamento_id?: string | null
          origem_os_id?: string | null
          os_id?: string
          usuario_id?: string | null
          usuario_nome?: string | null
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_os_reuso_decisoes_origem_os_id_fkey"
            columns: ["origem_os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_os_reuso_decisoes_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_plano_itens: {
        Row: {
          acao: string
          codigo: string | null
          descricao: string
          exige_hodometro: boolean
          id: string
          ordem: number
          plano_id: string
        }
        Insert: {
          acao?: string
          codigo?: string | null
          descricao: string
          exige_hodometro?: boolean
          id?: string
          ordem?: number
          plano_id: string
        }
        Update: {
          acao?: string
          codigo?: string | null
          descricao?: string
          exige_hodometro?: boolean
          id?: string
          ordem?: number
          plano_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_plano_itens_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "manut_planos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_planos: {
        Row: {
          abre_junto_com: string | null
          ativo: boolean
          codigo: string
          condicao: string
          created_at: string
          fonte: string | null
          grupos: string[] | null
          id: string
          intervalo_dias: number | null
          intervalo_km: number | null
          intervalo_meses: number | null
          manual_id: string | null
          modelos: string[] | null
          nome: string
          numero_plano: number | null
          observacoes: string | null
          ordem: number
          substituido_por_manual: boolean
          unica_vez: boolean
          updated_at: string
        }
        Insert: {
          abre_junto_com?: string | null
          ativo?: boolean
          codigo: string
          condicao?: string
          created_at?: string
          fonte?: string | null
          grupos?: string[] | null
          id?: string
          intervalo_dias?: number | null
          intervalo_km?: number | null
          intervalo_meses?: number | null
          manual_id?: string | null
          modelos?: string[] | null
          nome: string
          numero_plano?: number | null
          observacoes?: string | null
          ordem?: number
          substituido_por_manual?: boolean
          unica_vez?: boolean
          updated_at?: string
        }
        Update: {
          abre_junto_com?: string | null
          ativo?: boolean
          codigo?: string
          condicao?: string
          created_at?: string
          fonte?: string | null
          grupos?: string[] | null
          id?: string
          intervalo_dias?: number | null
          intervalo_km?: number | null
          intervalo_meses?: number | null
          manual_id?: string | null
          modelos?: string[] | null
          nome?: string
          numero_plano?: number | null
          observacoes?: string | null
          ordem?: number
          substituido_por_manual?: boolean
          unica_vez?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_planos_manual_id_fkey"
            columns: ["manual_id"]
            isOneToOne: false
            referencedRelation: "manut_manuais"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_preventivas_agendadas: {
        Row: {
          aviso_cliente_em: string | null
          aviso_cliente_situacao: string | null
          created_at: string
          fornecedor: string | null
          fornecedor_telefone: string | null
          id: string
          itens: Json
          os_gerada_id: string | null
          os_origem_id: string
          planos: string[]
          proxima_data: string | null
          proximas: Json
          proximo_km: number | null
          status: string
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          aviso_cliente_em?: string | null
          aviso_cliente_situacao?: string | null
          created_at?: string
          fornecedor?: string | null
          fornecedor_telefone?: string | null
          id?: string
          itens?: Json
          os_gerada_id?: string | null
          os_origem_id: string
          planos: string[]
          proxima_data?: string | null
          proximas: Json
          proximo_km?: number | null
          status?: string
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          aviso_cliente_em?: string | null
          aviso_cliente_situacao?: string | null
          created_at?: string
          fornecedor?: string | null
          fornecedor_telefone?: string | null
          id?: string
          itens?: Json
          os_gerada_id?: string | null
          os_origem_id?: string
          planos?: string[]
          proxima_data?: string | null
          proximas?: Json
          proximo_km?: number | null
          status?: string
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_preventivas_agendadas_os_gerada_id_fkey"
            columns: ["os_gerada_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_preventivas_agendadas_os_origem_id_fkey"
            columns: ["os_origem_id"]
            isOneToOne: true
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_preventivas_agendadas_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_qr_sessoes: {
        Row: {
          contract_id: string
          created_at: string
          email_normalizado: string | null
          expira_em: string
          id: string
          qr_token_id: string
          telefone_normalizado: string | null
          token: string
          verificacao_id: string | null
          verificado_em: string | null
        }
        Insert: {
          contract_id: string
          created_at?: string
          email_normalizado?: string | null
          expira_em?: string
          id?: string
          qr_token_id: string
          telefone_normalizado?: string | null
          token?: string
          verificacao_id?: string | null
          verificado_em?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          email_normalizado?: string | null
          expira_em?: string
          id?: string
          qr_token_id?: string
          telefone_normalizado?: string | null
          token?: string
          verificacao_id?: string | null
          verificado_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_qr_sessoes_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_qr_sessoes_qr_token_id_fkey"
            columns: ["qr_token_id"]
            isOneToOne: false
            referencedRelation: "manut_qr_tokens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_qr_sessoes_verificacao_id_fkey"
            columns: ["verificacao_id"]
            isOneToOne: false
            referencedRelation: "manut_qr_verificacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_qr_tentativas: {
        Row: {
          em: string
          id: number
          ip: string | null
          ok: boolean
          qr_token_id: string | null
          tipo: string
        }
        Insert: {
          em?: string
          id?: never
          ip?: string | null
          ok: boolean
          qr_token_id?: string | null
          tipo: string
        }
        Update: {
          em?: string
          id?: never
          ip?: string | null
          ok?: boolean
          qr_token_id?: string | null
          tipo?: string
        }
        Relationships: []
      }
      manut_qr_tokens: {
        Row: {
          ativo: boolean
          created_at: string
          expira_em: string | null
          id: string
          revogado_em: string | null
          revogado_por: string | null
          token: string
          veiculo_id: string
          versao: number
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          expira_em?: string | null
          id?: string
          revogado_em?: string | null
          revogado_por?: string | null
          token?: string
          veiculo_id: string
          versao?: number
        }
        Update: {
          ativo?: boolean
          created_at?: string
          expira_em?: string | null
          id?: string
          revogado_em?: string | null
          revogado_por?: string | null
          token?: string
          veiculo_id?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "manut_qr_tokens_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_qr_verificacoes: {
        Row: {
          codigo_hash: string
          consumido_em: string | null
          contract_id: string
          created_at: string
          email_normalizado: string
          enviado_em: string | null
          expira_em: string
          id: string
          qr_token_id: string
          telefone_normalizado: string | null
        }
        Insert: {
          codigo_hash: string
          consumido_em?: string | null
          contract_id: string
          created_at?: string
          email_normalizado: string
          enviado_em?: string | null
          expira_em: string
          id?: string
          qr_token_id: string
          telefone_normalizado?: string | null
        }
        Update: {
          codigo_hash?: string
          consumido_em?: string | null
          contract_id?: string
          created_at?: string
          email_normalizado?: string
          enviado_em?: string | null
          expira_em?: string
          id?: string
          qr_token_id?: string
          telefone_normalizado?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_qr_verificacoes_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_qr_verificacoes_qr_token_id_fkey"
            columns: ["qr_token_id"]
            isOneToOne: false
            referencedRelation: "manut_qr_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_reserva_config: {
        Row: {
          cliente_cnpj: string | null
          cliente_nome: string | null
          contract_id: string | null
          created_at: string
          created_by: string | null
          escopo: string
          feriados: string[]
          filial_id: string | null
          id: string
          inicio_contagem: string
          janela_dias: number[]
          janela_fim: string
          janela_inicio: string
          janela_preventiva_horas: number
          observacao: string | null
          sla_horas: number
          suspensoes_permitidas: string[]
          teto_diarias_evento: number | null
          teto_diarias_mes: number | null
          tolerancia_minutos: number
          unidade_contagem: string
          valor_diaria: number
          vigencia_fim: string | null
          vigencia_inicio: string
        }
        Insert: {
          cliente_cnpj?: string | null
          cliente_nome?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          escopo: string
          feriados?: string[]
          filial_id?: string | null
          id?: string
          inicio_contagem?: string
          janela_dias?: number[]
          janela_fim?: string
          janela_inicio?: string
          janela_preventiva_horas?: number
          observacao?: string | null
          sla_horas?: number
          suspensoes_permitidas?: string[]
          teto_diarias_evento?: number | null
          teto_diarias_mes?: number | null
          tolerancia_minutos?: number
          unidade_contagem?: string
          valor_diaria?: number
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Update: {
          cliente_cnpj?: string | null
          cliente_nome?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          escopo?: string
          feriados?: string[]
          filial_id?: string | null
          id?: string
          inicio_contagem?: string
          janela_dias?: number[]
          janela_fim?: string
          janela_inicio?: string
          janela_preventiva_horas?: number
          observacao?: string | null
          sla_horas?: number
          suspensoes_permitidas?: string[]
          teto_diarias_evento?: number | null
          teto_diarias_mes?: number | null
          tolerancia_minutos?: number
          unidade_contagem?: string
          valor_diaria?: number
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_reserva_config_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_reserva_config_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_reserva_suspensoes: {
        Row: {
          created_at: string
          created_by: string | null
          evidencia: string
          fim: string | null
          id: string
          inicio: string
          motivo: string
          observacao: string | null
          reserva_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          evidencia: string
          fim?: string | null
          id?: string
          inicio: string
          motivo: string
          observacao?: string | null
          reserva_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          evidencia?: string
          fim?: string | null
          id?: string
          inicio?: string
          motivo?: string
          observacao?: string | null
          reserva_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_reserva_suspensoes_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "manut_reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_reservas: {
        Row: {
          config_alerta: string | null
          config_id: string | null
          config_snapshot: Json
          contract_id: string | null
          created_at: string
          created_by: string | null
          criticidade: string
          entrega_evidencia: Json | null
          filial_id: string | null
          id: string
          isencao_anexo: string | null
          isencao_aprovada_em: string | null
          isencao_aprovada_por: string | null
          isencao_justificativa: string | null
          isencao_motivo: string | null
          motivo_cancelamento: string | null
          motivo_necessidade: string | null
          os_id: string | null
          placa_em_manutencao: string
          placa_reserva: string | null
          prazo_em: string | null
          solicitacao_id: string | null
          status: string
          t_entrega_efetiva: string | null
          t_inicio_contagem: string
          t_promessa_entrega: string | null
          t_solicitacao: string
          updated_at: string
          valor_diaria_referencia: number
          veiculo_id: string
          veiculo_reserva_id: string | null
        }
        Insert: {
          config_alerta?: string | null
          config_id?: string | null
          config_snapshot: Json
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          criticidade?: string
          entrega_evidencia?: Json | null
          filial_id?: string | null
          id?: string
          isencao_anexo?: string | null
          isencao_aprovada_em?: string | null
          isencao_aprovada_por?: string | null
          isencao_justificativa?: string | null
          isencao_motivo?: string | null
          motivo_cancelamento?: string | null
          motivo_necessidade?: string | null
          os_id?: string | null
          placa_em_manutencao: string
          placa_reserva?: string | null
          prazo_em?: string | null
          solicitacao_id?: string | null
          status?: string
          t_entrega_efetiva?: string | null
          t_inicio_contagem?: string
          t_promessa_entrega?: string | null
          t_solicitacao?: string
          updated_at?: string
          valor_diaria_referencia?: number
          veiculo_id: string
          veiculo_reserva_id?: string | null
        }
        Update: {
          config_alerta?: string | null
          config_id?: string | null
          config_snapshot?: Json
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          criticidade?: string
          entrega_evidencia?: Json | null
          filial_id?: string | null
          id?: string
          isencao_anexo?: string | null
          isencao_aprovada_em?: string | null
          isencao_aprovada_por?: string | null
          isencao_justificativa?: string | null
          isencao_motivo?: string | null
          motivo_cancelamento?: string | null
          motivo_necessidade?: string | null
          os_id?: string | null
          placa_em_manutencao?: string
          placa_reserva?: string | null
          prazo_em?: string | null
          solicitacao_id?: string | null
          status?: string
          t_entrega_efetiva?: string | null
          t_inicio_contagem?: string
          t_promessa_entrega?: string | null
          t_solicitacao?: string
          updated_at?: string
          valor_diaria_referencia?: number
          veiculo_id?: string
          veiculo_reserva_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_reservas_config_id_fkey"
            columns: ["config_id"]
            isOneToOne: false
            referencedRelation: "manut_reserva_config"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_reservas_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_reservas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_reservas_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_reservas_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "manut_solicitacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_reservas_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_reservas_veiculo_reserva_id_fkey"
            columns: ["veiculo_reserva_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_robos: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          filial_id: string | null
          id: string
          local: string | null
          nome: string
          observacao: string | null
          status: string
          ultima_leitura_em: string | null
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          codigo: string
          created_at?: string
          filial_id?: string | null
          id?: string
          local?: string | null
          nome: string
          observacao?: string | null
          status?: string
          ultima_leitura_em?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          filial_id?: string | null
          id?: string
          local?: string | null
          nome?: string
          observacao?: string | null
          status?: string
          ultima_leitura_em?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      manut_satisfacao_config: {
        Row: {
          contract_id: string | null
          id: string
          intervalo_dias: number
          lembrete_ativo: boolean
          lembrete_intervalo_dias: number
          lembrete_max: number
          nota_critica: number
          nps_critico: number
          perguntas: Json | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          contract_id?: string | null
          id?: string
          intervalo_dias?: number
          lembrete_ativo?: boolean
          lembrete_intervalo_dias?: number
          lembrete_max?: number
          nota_critica?: number
          nps_critico?: number
          perguntas?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          contract_id?: string | null
          id?: string
          intervalo_dias?: number
          lembrete_ativo?: boolean
          lembrete_intervalo_dias?: number
          lembrete_max?: number
          nota_critica?: number
          nps_critico?: number
          perguntas?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_satisfacao_config_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: true
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_satisfacao_lembretes: {
        Row: {
          contract_id: string
          email: string
          enviado_em: string
          erro: string | null
          id: string
          status: string
        }
        Insert: {
          contract_id: string
          email: string
          enviado_em?: string
          erro?: string | null
          id?: string
          status: string
        }
        Update: {
          contract_id?: string
          email?: string
          enviado_em?: string
          erro?: string | null
          id?: string
          status?: string
        }
        Relationships: []
      }
      manut_solicitacao_historico: {
        Row: {
          acao: string
          autor: string | null
          created_at: string
          de_etapa: string | null
          id: string
          nota: string | null
          para_etapa: string | null
          solicitacao_id: string
        }
        Insert: {
          acao: string
          autor?: string | null
          created_at?: string
          de_etapa?: string | null
          id?: string
          nota?: string | null
          para_etapa?: string | null
          solicitacao_id: string
        }
        Update: {
          acao?: string
          autor?: string | null
          created_at?: string
          de_etapa?: string | null
          id?: string
          nota?: string | null
          para_etapa?: string | null
          solicitacao_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_solicitacao_historico_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "manut_solicitacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_solicitacoes: {
        Row: {
          categoria: string
          cliente_contract_id: string | null
          concluida_em: string | null
          contato_email: string | null
          contato_nome: string | null
          contato_telefone_original: string | null
          created_at: string
          data_agendada: string | null
          descricao: string
          etapa_id: string
          excecao_contrato: string | null
          filial_id: string | null
          foto: string | null
          id: string
          km: number | null
          km_fechamento: number | null
          numero: number
          oficina: string | null
          origem: string
          os_id: string | null
          placa: string
          prioridade: string
          protocolo: string | null
          qr_token_id: string | null
          responsavel: string | null
          responsavel_id: string | null
          solicitante: string | null
          solicitante_colaborador_id: string | null
          solicitante_nome: string | null
          tag_cliente: string | null
          telefone_normalizado: string | null
          updated_at: string
          veiculo_id: string
          vinculo_em: string | null
          vinculo_por: string | null
        }
        Insert: {
          categoria?: string
          cliente_contract_id?: string | null
          concluida_em?: string | null
          contato_email?: string | null
          contato_nome?: string | null
          contato_telefone_original?: string | null
          created_at?: string
          data_agendada?: string | null
          descricao: string
          etapa_id: string
          excecao_contrato?: string | null
          filial_id?: string | null
          foto?: string | null
          id?: string
          km?: number | null
          km_fechamento?: number | null
          numero?: never
          oficina?: string | null
          origem?: string
          os_id?: string | null
          placa: string
          prioridade?: string
          protocolo?: string | null
          qr_token_id?: string | null
          responsavel?: string | null
          responsavel_id?: string | null
          solicitante?: string | null
          solicitante_colaborador_id?: string | null
          solicitante_nome?: string | null
          tag_cliente?: string | null
          telefone_normalizado?: string | null
          updated_at?: string
          veiculo_id: string
          vinculo_em?: string | null
          vinculo_por?: string | null
        }
        Update: {
          categoria?: string
          cliente_contract_id?: string | null
          concluida_em?: string | null
          contato_email?: string | null
          contato_nome?: string | null
          contato_telefone_original?: string | null
          created_at?: string
          data_agendada?: string | null
          descricao?: string
          etapa_id?: string
          excecao_contrato?: string | null
          filial_id?: string | null
          foto?: string | null
          id?: string
          km?: number | null
          km_fechamento?: number | null
          numero?: never
          oficina?: string | null
          origem?: string
          os_id?: string | null
          placa?: string
          prioridade?: string
          protocolo?: string | null
          qr_token_id?: string | null
          responsavel?: string | null
          responsavel_id?: string | null
          solicitante?: string | null
          solicitante_colaborador_id?: string | null
          solicitante_nome?: string | null
          tag_cliente?: string | null
          telefone_normalizado?: string | null
          updated_at?: string
          veiculo_id?: string
          vinculo_em?: string | null
          vinculo_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manut_solicitacoes_cliente_contract_id_fkey"
            columns: ["cliente_contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_solicitacoes_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "manut_etapas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_solicitacoes_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_solicitacoes_os_id_fkey"
            columns: ["os_id"]
            isOneToOne: false
            referencedRelation: "manut_os"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_solicitacoes_qr_token_id_fkey"
            columns: ["qr_token_id"]
            isOneToOne: false
            referencedRelation: "manut_qr_tokens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_solicitacoes_responsavel_id_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_solicitacoes_solicitante_colaborador_id_fkey"
            columns: ["solicitante_colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_solicitacoes_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_transferencias: {
        Row: {
          contrato_anterior: string | null
          created_at: string
          data_transferencia: string
          filial_destino: string
          filial_origem: string | null
          id: string
          km: number
          motivo: string
          usuario_id: string | null
          veiculo_id: string
        }
        Insert: {
          contrato_anterior?: string | null
          created_at?: string
          data_transferencia?: string
          filial_destino: string
          filial_origem?: string | null
          id?: string
          km?: number
          motivo: string
          usuario_id?: string | null
          veiculo_id: string
        }
        Update: {
          contrato_anterior?: string | null
          created_at?: string
          data_transferencia?: string
          filial_destino?: string
          filial_origem?: string | null
          id?: string
          km?: number
          motivo?: string
          usuario_id?: string | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_transferencias_contrato_anterior_fkey"
            columns: ["contrato_anterior"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_transferencias_filial_destino_fkey"
            columns: ["filial_destino"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_transferencias_filial_origem_fkey"
            columns: ["filial_origem"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_transferencias_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_veiculo_planos: {
        Row: {
          acao: string
          created_at: string
          id: string
          intervalo_km: number | null
          intervalo_meses: number | null
          motivo: string
          plano_codigo: string
          removido_em: string | null
          removido_por_nome: string | null
          usuario_id: string | null
          usuario_nome: string | null
          veiculo_id: string
        }
        Insert: {
          acao: string
          created_at?: string
          id?: string
          intervalo_km?: number | null
          intervalo_meses?: number | null
          motivo: string
          plano_codigo: string
          removido_em?: string | null
          removido_por_nome?: string | null
          usuario_id?: string | null
          usuario_nome?: string | null
          veiculo_id: string
        }
        Update: {
          acao?: string
          created_at?: string
          id?: string
          intervalo_km?: number | null
          intervalo_meses?: number | null
          motivo?: string
          plano_codigo?: string
          removido_em?: string | null
          removido_por_nome?: string | null
          usuario_id?: string | null
          usuario_nome?: string | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manut_veiculo_planos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      manut_veiculos: {
        Row: {
          acessibilidade: boolean
          ano_modelo: string | null
          ativo: boolean
          cambio: string
          chassi: string | null
          contract_id: string | null
          cor: string | null
          created_at: string
          data_compra: string | null
          data_entrada: string | null
          disponivel_venda: boolean
          filial_id: string | null
          id: string
          intervalo_meses: number | null
          km_atual: number
          km_atual_atualizado_em: string | null
          km_atual_origem: string | null
          km_atualizado_em: string | null
          km_inicial: number
          locacao_atualizado_em: string | null
          locacao_cliente_cnpj: string | null
          locacao_cliente_nome: string | null
          locacao_contrato: string | null
          locacao_contrato_comercial: string | null
          locacao_inicio: string | null
          locacao_termino: string | null
          locacao_tipo_contrato: string | null
          manual_id: string | null
          modelo: string | null
          montadora: string | null
          observacoes: string | null
          padrao_cattani: boolean
          placa: string
          proprietario: string | null
          renavam: string | null
          seguradora: string | null
          tag_cliente: string | null
          tipo: string | null
          updated_at: string
          valor_compra: number | null
          valor_fipe: number | null
          zero_km: boolean
        }
        Insert: {
          acessibilidade?: boolean
          ano_modelo?: string | null
          ativo?: boolean
          cambio?: string
          chassi?: string | null
          contract_id?: string | null
          cor?: string | null
          created_at?: string
          data_compra?: string | null
          data_entrada?: string | null
          disponivel_venda?: boolean
          filial_id?: string | null
          id?: string
          intervalo_meses?: number | null
          km_atual?: number
          km_atual_atualizado_em?: string | null
          km_atual_origem?: string | null
          km_atualizado_em?: string | null
          km_inicial?: number
          locacao_atualizado_em?: string | null
          locacao_cliente_cnpj?: string | null
          locacao_cliente_nome?: string | null
          locacao_contrato?: string | null
          locacao_contrato_comercial?: string | null
          locacao_inicio?: string | null
          locacao_termino?: string | null
          locacao_tipo_contrato?: string | null
          manual_id?: string | null
          modelo?: string | null
          montadora?: string | null
          observacoes?: string | null
          padrao_cattani?: boolean
          placa: string
          proprietario?: string | null
          renavam?: string | null
          seguradora?: string | null
          tag_cliente?: string | null
          tipo?: string | null
          updated_at?: string
          valor_compra?: number | null
          valor_fipe?: number | null
          zero_km?: boolean
        }
        Update: {
          acessibilidade?: boolean
          ano_modelo?: string | null
          ativo?: boolean
          cambio?: string
          chassi?: string | null
          contract_id?: string | null
          cor?: string | null
          created_at?: string
          data_compra?: string | null
          data_entrada?: string | null
          disponivel_venda?: boolean
          filial_id?: string | null
          id?: string
          intervalo_meses?: number | null
          km_atual?: number
          km_atual_atualizado_em?: string | null
          km_atual_origem?: string | null
          km_atualizado_em?: string | null
          km_inicial?: number
          locacao_atualizado_em?: string | null
          locacao_cliente_cnpj?: string | null
          locacao_cliente_nome?: string | null
          locacao_contrato?: string | null
          locacao_contrato_comercial?: string | null
          locacao_inicio?: string | null
          locacao_termino?: string | null
          locacao_tipo_contrato?: string | null
          manual_id?: string | null
          modelo?: string | null
          montadora?: string | null
          observacoes?: string | null
          padrao_cattani?: boolean
          placa?: string
          proprietario?: string | null
          renavam?: string | null
          seguradora?: string | null
          tag_cliente?: string | null
          tipo?: string | null
          updated_at?: string
          valor_compra?: number | null
          valor_fipe?: number | null
          zero_km?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "manut_veiculos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_veiculos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manut_veiculos_manual_id_fkey"
            columns: ["manual_id"]
            isOneToOne: false
            referencedRelation: "manut_manuais"
            referencedColumns: ["id"]
          },
        ]
      }
      measurement_dispatches: {
        Row: {
          billing_cycle_id: string
          contract_id: string
          created_at: string
          destinatarios: string[]
          enviado_em: string | null
          id: string
          measurement_id: string | null
          motivo: string | null
          status: string
          tentativas: number
          updated_at: string
        }
        Insert: {
          billing_cycle_id: string
          contract_id: string
          created_at?: string
          destinatarios?: string[]
          enviado_em?: string | null
          id?: string
          measurement_id?: string | null
          motivo?: string | null
          status: string
          tentativas?: number
          updated_at?: string
        }
        Update: {
          billing_cycle_id?: string
          contract_id?: string
          created_at?: string
          destinatarios?: string[]
          enviado_em?: string | null
          id?: string
          measurement_id?: string | null
          motivo?: string | null
          status?: string
          tentativas?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "measurement_dispatches_billing_cycle_id_fkey"
            columns: ["billing_cycle_id"]
            isOneToOne: true
            referencedRelation: "billing_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "measurement_dispatches_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "measurement_dispatches_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      measurement_import_reviews: {
        Row: {
          ai_issues: Json
          ai_summary: string
          confirmed_at: string | null
          created_at: string
          created_by: string
          deterministic_issues: Json
          file_name: string
          id: string
          measurement_id: string
          parsed_allocations: Json
          parsed_items: Json
          sheet_name: string
          source_totals: Json
          status: string
        }
        Insert: {
          ai_issues?: Json
          ai_summary: string
          confirmed_at?: string | null
          created_at?: string
          created_by: string
          deterministic_issues?: Json
          file_name: string
          id?: string
          measurement_id: string
          parsed_allocations: Json
          parsed_items: Json
          sheet_name: string
          source_totals?: Json
          status?: string
        }
        Update: {
          ai_issues?: Json
          ai_summary?: string
          confirmed_at?: string | null
          created_at?: string
          created_by?: string
          deterministic_issues?: Json
          file_name?: string
          id?: string
          measurement_id?: string
          parsed_allocations?: Json
          parsed_items?: Json
          sheet_name?: string
          source_totals?: Json
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "measurement_import_reviews_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      measurement_items: {
        Row: {
          created_at: string
          id: string
          measurement_id: string
          observacao: string | null
          qqp_item_id: string
          quantidade: number
          quantidade_glosa: number
          validado: boolean
          validado_em: string | null
          valor: number
          valor_glosa: number
        }
        Insert: {
          created_at?: string
          id?: string
          measurement_id: string
          observacao?: string | null
          qqp_item_id: string
          quantidade?: number
          quantidade_glosa?: number
          validado?: boolean
          validado_em?: string | null
          valor?: number
          valor_glosa?: number
        }
        Update: {
          created_at?: string
          id?: string
          measurement_id?: string
          observacao?: string | null
          qqp_item_id?: string
          quantidade?: number
          quantidade_glosa?: number
          validado?: boolean
          validado_em?: string | null
          valor?: number
          valor_glosa?: number
        }
        Relationships: [
          {
            foreignKeyName: "measurement_items_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "measurement_items_qqp_item_id_fkey"
            columns: ["qqp_item_id"]
            isOneToOne: false
            referencedRelation: "qqp_balances"
            referencedColumns: ["qqp_item_id"]
          },
          {
            foreignKeyName: "measurement_items_qqp_item_id_fkey"
            columns: ["qqp_item_id"]
            isOneToOne: false
            referencedRelation: "qqp_items"
            referencedColumns: ["id"]
          },
        ]
      }
      measurement_km_leituras: {
        Row: {
          competencia: string | null
          contract_id: string
          created_at: string
          fonte_maior: string | null
          id: string
          km_abastecimento: number | null
          km_anterior: number | null
          km_locacao: number | null
          km_maior: number | null
          km_os: number | null
          km_rodado: number | null
          measurement_id: string
          modo: string
          periodo_fim: string
          periodo_inicio: string
          placa: string
          qqp_item_id: string
          veiculo_id: string | null
        }
        Insert: {
          competencia?: string | null
          contract_id: string
          created_at?: string
          fonte_maior?: string | null
          id?: string
          km_abastecimento?: number | null
          km_anterior?: number | null
          km_locacao?: number | null
          km_maior?: number | null
          km_os?: number | null
          km_rodado?: number | null
          measurement_id: string
          modo: string
          periodo_fim: string
          periodo_inicio: string
          placa: string
          qqp_item_id: string
          veiculo_id?: string | null
        }
        Update: {
          competencia?: string | null
          contract_id?: string
          created_at?: string
          fonte_maior?: string | null
          id?: string
          km_abastecimento?: number | null
          km_anterior?: number | null
          km_locacao?: number | null
          km_maior?: number | null
          km_os?: number | null
          km_rodado?: number | null
          measurement_id?: string
          modo?: string
          periodo_fim?: string
          periodo_inicio?: string
          placa?: string
          qqp_item_id?: string
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "measurement_km_leituras_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "measurement_km_leituras_qqp_item_id_fkey"
            columns: ["qqp_item_id"]
            isOneToOne: false
            referencedRelation: "qqp_balances"
            referencedColumns: ["qqp_item_id"]
          },
          {
            foreignKeyName: "measurement_km_leituras_qqp_item_id_fkey"
            columns: ["qqp_item_id"]
            isOneToOne: false
            referencedRelation: "qqp_items"
            referencedColumns: ["id"]
          },
        ]
      }
      measurement_rule_profiles: {
        Row: {
          created_at: string
          descricao: string | null
          id: string
          is_default: boolean
          nome: string
          rules: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          descricao?: string | null
          id?: string
          is_default?: boolean
          nome: string
          rules?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          descricao?: string | null
          id?: string
          is_default?: boolean
          nome?: string
          rules?: Json
          updated_at?: string
        }
        Relationships: []
      }
      measurement_status_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_status: string | null
          id: string
          measurement_id: string
          motivo: string | null
          to_status: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_status?: string | null
          id?: string
          measurement_id: string
          motivo?: string | null
          to_status: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_status?: string | null
          id?: string
          measurement_id?: string
          motivo?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "measurement_status_history_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      measurements: {
        Row: {
          aprovado_gestor_em: string | null
          competencia: string
          contract_id: string
          created_at: string
          created_by: string | null
          enviado_em: string | null
          id: string
          observacoes: string | null
          origem: string
          origem_detalhe: string | null
          periodo_fim: string
          periodo_inicio: string
          ratificado_analista_em: string | null
          status: Database["public"]["Enums"]["measurement_status"]
          updated_at: string
          validado_fiscal_em: string | null
          valor_bruto: number
          valor_glosa: number
          valor_glosa_sla: number
          valor_liquido: number
        }
        Insert: {
          aprovado_gestor_em?: string | null
          competencia: string
          contract_id: string
          created_at?: string
          created_by?: string | null
          enviado_em?: string | null
          id?: string
          observacoes?: string | null
          origem?: string
          origem_detalhe?: string | null
          periodo_fim: string
          periodo_inicio: string
          ratificado_analista_em?: string | null
          status?: Database["public"]["Enums"]["measurement_status"]
          updated_at?: string
          validado_fiscal_em?: string | null
          valor_bruto?: number
          valor_glosa?: number
          valor_glosa_sla?: number
          valor_liquido?: number
        }
        Update: {
          aprovado_gestor_em?: string | null
          competencia?: string
          contract_id?: string
          created_at?: string
          created_by?: string | null
          enviado_em?: string | null
          id?: string
          observacoes?: string | null
          origem?: string
          origem_detalhe?: string | null
          periodo_fim?: string
          periodo_inicio?: string
          ratificado_analista_em?: string | null
          status?: Database["public"]["Enums"]["measurement_status"]
          updated_at?: string
          validado_fiscal_em?: string | null
          valor_bruto?: number
          valor_glosa?: number
          valor_glosa_sla?: number
          valor_liquido?: number
        }
        Relationships: [
          {
            foreignKeyName: "measurements_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      medicao_documentos: {
        Row: {
          arquivo_nome: string
          contract_id: string
          created_at: string
          created_by: string | null
          data_documento: string | null
          front_id: string | null
          id: string
          measurement_id: string
          numero: string | null
          observacao: string | null
          sha256: string
          storage_path: string
          tipo: string
          valor: number | null
        }
        Insert: {
          arquivo_nome: string
          contract_id: string
          created_at?: string
          created_by?: string | null
          data_documento?: string | null
          front_id?: string | null
          id?: string
          measurement_id: string
          numero?: string | null
          observacao?: string | null
          sha256: string
          storage_path: string
          tipo: string
          valor?: number | null
        }
        Update: {
          arquivo_nome?: string
          contract_id?: string
          created_at?: string
          created_by?: string | null
          data_documento?: string | null
          front_id?: string | null
          id?: string
          measurement_id?: string
          numero?: string | null
          observacao?: string | null
          sha256?: string
          storage_path?: string
          tipo?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "medicao_documentos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medicao_documentos_front_id_fkey"
            columns: ["front_id"]
            isOneToOne: false
            referencedRelation: "billing_fronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medicao_documentos_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      monday_manutencao: {
        Row: {
          atualizado_monday: string | null
          data_proxima: string | null
          data_ultima: string | null
          descricao: string | null
          filial_id: string | null
          id: string
          importado_em: string
          intervalo_km: number | null
          item_id: string
          km_ultima: number | null
          placa: string | null
          quadro: string
          veiculo_id: string | null
        }
        Insert: {
          atualizado_monday?: string | null
          data_proxima?: string | null
          data_ultima?: string | null
          descricao?: string | null
          filial_id?: string | null
          id?: string
          importado_em?: string
          intervalo_km?: number | null
          item_id: string
          km_ultima?: number | null
          placa?: string | null
          quadro: string
          veiculo_id?: string | null
        }
        Update: {
          atualizado_monday?: string | null
          data_proxima?: string | null
          data_ultima?: string | null
          descricao?: string | null
          filial_id?: string | null
          id?: string
          importado_em?: string
          intervalo_km?: number | null
          item_id?: string
          km_ultima?: number | null
          placa?: string | null
          quadro?: string
          veiculo_id?: string | null
        }
        Relationships: []
      }
      nada_consta_bloqueios: {
        Row: {
          competencia: string
          contract_id: string
          created_at: string
          etapa: string
          id: string
          motivo: string
          pendencias: Json
          resolvido_em: string | null
        }
        Insert: {
          competencia: string
          contract_id: string
          created_at?: string
          etapa: string
          id?: string
          motivo: string
          pendencias?: Json
          resolvido_em?: string | null
        }
        Update: {
          competencia?: string
          contract_id?: string
          created_at?: string
          etapa?: string
          id?: string
          motivo?: string
          pendencias?: Json
          resolvido_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nada_consta_bloqueios_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      nada_consta_config: {
        Row: {
          ativo: boolean
          cidade: string
          contract_id: string
          endereco_cliente: string | null
          objeto: string
          oc: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          ativo?: boolean
          cidade: string
          contract_id: string
          endereco_cliente?: string | null
          objeto: string
          oc: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ativo?: boolean
          cidade?: string
          contract_id?: string
          endereco_cliente?: string | null
          objeto?: string
          oc?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nada_consta_config_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: true
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      nada_consta_declaracoes: {
        Row: {
          competencia: string
          contract_id: string
          created_at: string
          dados: Json
          data_emissao: string
          emitido_por: string | null
          id: string
          measurement_id: string | null
          motivo_reemissao: string | null
          origem: string
          quitacao_id: string | null
          sha256: string
          texto: string
          versao: number
        }
        Insert: {
          competencia: string
          contract_id: string
          created_at?: string
          dados: Json
          data_emissao: string
          emitido_por?: string | null
          id?: string
          measurement_id?: string | null
          motivo_reemissao?: string | null
          origem?: string
          quitacao_id?: string | null
          sha256: string
          texto: string
          versao?: number
        }
        Update: {
          competencia?: string
          contract_id?: string
          created_at?: string
          dados?: Json
          data_emissao?: string
          emitido_por?: string | null
          id?: string
          measurement_id?: string | null
          motivo_reemissao?: string | null
          origem?: string
          quitacao_id?: string | null
          sha256?: string
          texto?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "nada_consta_declaracoes_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nada_consta_declaracoes_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      nada_consta_quitacoes: {
        Row: {
          assinado_por: string
          assinante_nome: string | null
          competencia: string
          contract_id: string
          created_at: string
          id: string
          mes_referencia: string
          notas: Json
          sha256: string
        }
        Insert: {
          assinado_por?: string
          assinante_nome?: string | null
          competencia: string
          contract_id: string
          created_at?: string
          id?: string
          mes_referencia: string
          notas: Json
          sha256: string
        }
        Update: {
          assinado_por?: string
          assinante_nome?: string | null
          competencia?: string
          contract_id?: string
          created_at?: string
          id?: string
          mes_referencia?: string
          notas?: Json
          sha256?: string
        }
        Relationships: [
          {
            foreignKeyName: "nada_consta_quitacoes_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      nora_acoes: {
        Row: {
          antes: Json | null
          conversa_id: string | null
          created_at: string
          decidido_em: string | null
          depois: Json | null
          erro: string | null
          expira_em: string
          ferramenta: string
          id: string
          parametros: Json
          resumo: string
          status: string
          user_id: string
          usuario_email: string | null
          usuario_nome: string | null
        }
        Insert: {
          antes?: Json | null
          conversa_id?: string | null
          created_at?: string
          decidido_em?: string | null
          depois?: Json | null
          erro?: string | null
          expira_em?: string
          ferramenta: string
          id?: string
          parametros?: Json
          resumo: string
          status?: string
          user_id?: string
          usuario_email?: string | null
          usuario_nome?: string | null
        }
        Update: {
          antes?: Json | null
          conversa_id?: string | null
          created_at?: string
          decidido_em?: string | null
          depois?: Json | null
          erro?: string | null
          expira_em?: string
          ferramenta?: string
          id?: string
          parametros?: Json
          resumo?: string
          status?: string
          user_id?: string
          usuario_email?: string | null
          usuario_nome?: string | null
        }
        Relationships: []
      }
      nora_avaliacoes: {
        Row: {
          comentario: string | null
          conversa_id: string | null
          created_at: string
          id: string
          msg_id: string
          nota: number
          orientacao: string | null
          orientacao_ativa: boolean
          pergunta: string | null
          resposta: string | null
          revisado_em: string | null
          revisado_por: string | null
          user_id: string
        }
        Insert: {
          comentario?: string | null
          conversa_id?: string | null
          created_at?: string
          id?: string
          msg_id: string
          nota: number
          orientacao?: string | null
          orientacao_ativa?: boolean
          pergunta?: string | null
          resposta?: string | null
          revisado_em?: string | null
          revisado_por?: string | null
          user_id?: string
        }
        Update: {
          comentario?: string | null
          conversa_id?: string | null
          created_at?: string
          id?: string
          msg_id?: string
          nota?: number
          orientacao?: string | null
          orientacao_ativa?: boolean
          pergunta?: string | null
          resposta?: string | null
          revisado_em?: string | null
          revisado_por?: string | null
          user_id?: string
        }
        Relationships: []
      }
      nora_conversas: {
        Row: {
          created_at: string
          id: string
          titulo: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          titulo?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          titulo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      nora_instrucoes: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          id: string
          texto: string
          titulo: string
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          id?: string
          texto: string
          titulo: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          id?: string
          texto?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      nora_mensagens: {
        Row: {
          conversa_id: string
          created_at: string
          id: string
          msg_id: string
          parts: Json
          role: string
          user_id: string
        }
        Insert: {
          conversa_id: string
          created_at?: string
          id?: string
          msg_id: string
          parts?: Json
          role: string
          user_id?: string
        }
        Update: {
          conversa_id?: string
          created_at?: string
          id?: string
          msg_id?: string
          parts?: Json
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "nora_mensagens_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "nora_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      nora_preferencias: {
        Row: {
          aprovada: boolean
          aprovada_em: string | null
          aprovada_por: string | null
          filial: string | null
          formato: string | null
          outras: string | null
          placas: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          aprovada?: boolean
          aprovada_em?: string | null
          aprovada_por?: string | null
          filial?: string | null
          formato?: string | null
          outras?: string | null
          placas?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          aprovada?: boolean
          aprovada_em?: string | null
          aprovada_por?: string | null
          filial?: string | null
          formato?: string | null
          outras?: string | null
          placas?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      organization_invites: {
        Row: {
          accepted_at: string | null
          app_role: Database["public"]["Enums"]["app_role"]
          branch_ids: string[]
          created_at: string
          email: string
          id: string
          invited_by: string | null
          org_role: Database["public"]["Enums"]["org_role"]
          organization_id: string
          status: string
        }
        Insert: {
          accepted_at?: string | null
          app_role?: Database["public"]["Enums"]["app_role"]
          branch_ids?: string[]
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          org_role?: Database["public"]["Enums"]["org_role"]
          organization_id: string
          status?: string
        }
        Update: {
          accepted_at?: string | null
          app_role?: Database["public"]["Enums"]["app_role"]
          branch_ids?: string[]
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          org_role?: Database["public"]["Enums"]["org_role"]
          organization_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_roles: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["org_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role?: Database["public"]["Enums"]["org_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["org_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          ativo: boolean
          created_at: string
          created_by: string | null
          document: string | null
          id: string
          name: string
          plan_id: string
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          document?: string | null
          id?: string
          name: string
          plan_id?: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          document?: string | null
          id?: string
          name?: string
          plan_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      passagens: {
        Row: {
          contract_id: string | null
          created_at: string
          data_venda: string | null
          data_viagem: string | null
          destino: string | null
          documento: string | null
          forma_pagamento: string | null
          historico: string | null
          id: string
          linha: string | null
          measurement_id: string
          numero_bilhete: string | null
          origem: string | null
          passageiro: string | null
          raw: Json | null
          serie: string | null
          tipo_servico: string | null
          valor: number | null
        }
        Insert: {
          contract_id?: string | null
          created_at?: string
          data_venda?: string | null
          data_viagem?: string | null
          destino?: string | null
          documento?: string | null
          forma_pagamento?: string | null
          historico?: string | null
          id?: string
          linha?: string | null
          measurement_id: string
          numero_bilhete?: string | null
          origem?: string | null
          passageiro?: string | null
          raw?: Json | null
          serie?: string | null
          tipo_servico?: string | null
          valor?: number | null
        }
        Update: {
          contract_id?: string | null
          created_at?: string
          data_venda?: string | null
          data_viagem?: string | null
          destino?: string | null
          documento?: string | null
          forma_pagamento?: string | null
          historico?: string | null
          id?: string
          linha?: string | null
          measurement_id?: string
          numero_bilhete?: string | null
          origem?: string | null
          passageiro?: string | null
          raw?: Json | null
          serie?: string | null
          tipo_servico?: string | null
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "passagens_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "passagens_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      permissoes_log: {
        Row: {
          alterado_por: string | null
          alvo: string
          antes: Json | null
          created_at: string
          depois: Json | null
          id: string
          modulo: string
        }
        Insert: {
          alterado_por?: string | null
          alvo: string
          antes?: Json | null
          created_at?: string
          depois?: Json | null
          id?: string
          modulo: string
        }
        Update: {
          alterado_por?: string | null
          alvo?: string
          antes?: Json | null
          created_at?: string
          depois?: Json | null
          id?: string
          modulo?: string
        }
        Relationships: []
      }
      permissoes_perfil: {
        Row: {
          aprovar: boolean
          editar: boolean
          excluir: boolean
          modulo: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          updated_by: string | null
          ver: boolean
        }
        Insert: {
          aprovar?: boolean
          editar?: boolean
          excluir?: boolean
          modulo: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          updated_by?: string | null
          ver?: boolean
        }
        Update: {
          aprovar?: boolean
          editar?: boolean
          excluir?: boolean
          modulo?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          updated_by?: string | null
          ver?: boolean
        }
        Relationships: []
      }
      permissoes_usuario: {
        Row: {
          aprovar: boolean | null
          editar: boolean | null
          excluir: boolean | null
          modulo: string
          updated_at: string
          updated_by: string | null
          user_id: string
          ver: boolean | null
        }
        Insert: {
          aprovar?: boolean | null
          editar?: boolean | null
          excluir?: boolean | null
          modulo: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
          ver?: boolean | null
        }
        Update: {
          aprovar?: boolean | null
          editar?: boolean | null
          excluir?: boolean | null
          modulo?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          ver?: boolean | null
        }
        Relationships: []
      }
      plans: {
        Row: {
          created_at: string
          id: string
          max_branches: number
          max_users: number
          name: string
          price_month: number
        }
        Insert: {
          created_at?: string
          id: string
          max_branches?: number
          max_users?: number
          name: string
          price_month?: number
        }
        Update: {
          created_at?: string
          id?: string
          max_branches?: number
          max_users?: number
          name?: string
          price_month?: number
        }
        Relationships: []
      }
      process_logs: {
        Row: {
          contract_id: string | null
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          measurement_id: string | null
          metadata: Json | null
          process_name: string
          status: string
          step_name: string
          user_id: string | null
        }
        Insert: {
          contract_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          measurement_id?: string | null
          metadata?: Json | null
          process_name: string
          status: string
          step_name: string
          user_id?: string | null
        }
        Update: {
          contract_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          measurement_id?: string | null
          metadata?: Json | null
          process_name?: string
          status?: string
          step_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      produto_classificacoes: {
        Row: {
          classificado_em: string
          classificado_por: string | null
          classificado_por_nome: string | null
          nome_norm: string
          nome_original: string
          padrao: string
        }
        Insert: {
          classificado_em?: string
          classificado_por?: string | null
          classificado_por_nome?: string | null
          nome_norm: string
          nome_original: string
          padrao: string
        }
        Update: {
          classificado_em?: string
          classificado_por?: string | null
          classificado_por_nome?: string | null
          nome_norm?: string
          nome_original?: string
          padrao?: string
        }
        Relationships: []
      }
      produto_classificacoes_log: {
        Row: {
          em: string
          id: string
          nome_norm: string
          padrao_anterior: string | null
          padrao_novo: string
          usuario: string | null
          usuario_nome: string | null
        }
        Insert: {
          em?: string
          id?: string
          nome_norm: string
          padrao_anterior?: string | null
          padrao_novo: string
          usuario?: string | null
          usuario_nome?: string | null
        }
        Update: {
          em?: string
          id?: string
          nome_norm?: string
          padrao_anterior?: string | null
          padrao_novo?: string
          usuario?: string | null
          usuario_nome?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          empresa: string | null
          filial_ativa: string | null
          full_name: string
          id: string
          kpis_principais: Json
          matricula: string | null
          organization_id: string | null
          phone: string | null
          tema: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          empresa?: string | null
          filial_ativa?: string | null
          full_name: string
          id: string
          kpis_principais?: Json
          matricula?: string | null
          organization_id?: string | null
          phone?: string | null
          tema?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          empresa?: string | null
          filial_ativa?: string | null
          full_name?: string
          id?: string
          kpis_principais?: Json
          matricula?: string | null
          organization_id?: string | null
          phone?: string | null
          tema?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_filial_ativa_fkey"
            columns: ["filial_ativa"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qqp_items: {
        Row: {
          conta_contabil: string | null
          contract_id: string
          created_at: string
          descricao: string
          id: string
          km_franquia_veiculo: number | null
          km_modo: string | null
          linha: string
          preco_unitario: number
          preco_unitario_aditivo: number | null
          quantidade_aditivo: number
          quantidade_contratada: number | null
          tipo: string
          unidade: string
          vigencia_competencia: string | null
        }
        Insert: {
          conta_contabil?: string | null
          contract_id: string
          created_at?: string
          descricao: string
          id?: string
          km_franquia_veiculo?: number | null
          km_modo?: string | null
          linha: string
          preco_unitario: number
          preco_unitario_aditivo?: number | null
          quantidade_aditivo?: number
          quantidade_contratada?: number | null
          tipo?: string
          unidade: string
          vigencia_competencia?: string | null
        }
        Update: {
          conta_contabil?: string | null
          contract_id?: string
          created_at?: string
          descricao?: string
          id?: string
          km_franquia_veiculo?: number | null
          km_modo?: string | null
          linha?: string
          preco_unitario?: number
          preco_unitario_aditivo?: number | null
          quantidade_aditivo?: number
          quantidade_contratada?: number | null
          tipo?: string
          unidade?: string
          vigencia_competencia?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qqp_items_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_academy_historico: {
        Row: {
          acao: string
          antes: Json | null
          created_at: string
          depois: Json | null
          filial_id: string | null
          id: number
          registro_id: string
          tabela: string
          user_id: string | null
        }
        Insert: {
          acao: string
          antes?: Json | null
          created_at?: string
          depois?: Json | null
          filial_id?: string | null
          id?: number
          registro_id: string
          tabela: string
          user_id?: string | null
        }
        Update: {
          acao?: string
          antes?: Json | null
          created_at?: string
          depois?: Json | null
          filial_id?: string | null
          id?: number
          registro_id?: string
          tabela?: string
          user_id?: string | null
        }
        Relationships: []
      }
      rh_avaliacoes: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_avaliacoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_avaliacoes_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_candidatos: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_candidatos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_candidatos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_cargos: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_cargos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_cargos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_desligamentos: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_desligamentos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_desligamentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_entrevistas: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_entrevistas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_entrevistas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_envio_documentos: {
        Row: {
          arquivo_origem: string | null
          assinado_documento: string | null
          assinado_em: string | null
          assinado_nome: string | null
          assinatura_png: string | null
          colaborador_id: string
          competencia: string
          conteudo_hash: string | null
          created_at: string
          created_by: string | null
          enviado_em: string | null
          enviado_por: string | null
          envio_canal: string | null
          expira_em: string | null
          id: string
          identificado_por: string
          ip: string | null
          lembretes_enviados: number
          lote_id: string
          paginas: number[]
          revogado_em: string | null
          sha256: string
          storage_path: string
          telefone: string | null
          tipo: string
          token: string | null
          ultimo_lembrete_em: string | null
          user_agent: string | null
          whatsapp_erro: string | null
          whatsapp_message_id: string | null
          whatsapp_status: string | null
          whatsapp_status_em: string | null
        }
        Insert: {
          arquivo_origem?: string | null
          assinado_documento?: string | null
          assinado_em?: string | null
          assinado_nome?: string | null
          assinatura_png?: string | null
          colaborador_id: string
          competencia: string
          conteudo_hash?: string | null
          created_at?: string
          created_by?: string | null
          enviado_em?: string | null
          enviado_por?: string | null
          envio_canal?: string | null
          expira_em?: string | null
          id?: string
          identificado_por: string
          ip?: string | null
          lembretes_enviados?: number
          lote_id: string
          paginas?: number[]
          revogado_em?: string | null
          sha256: string
          storage_path: string
          telefone?: string | null
          tipo: string
          token?: string | null
          ultimo_lembrete_em?: string | null
          user_agent?: string | null
          whatsapp_erro?: string | null
          whatsapp_message_id?: string | null
          whatsapp_status?: string | null
          whatsapp_status_em?: string | null
        }
        Update: {
          arquivo_origem?: string | null
          assinado_documento?: string | null
          assinado_em?: string | null
          assinado_nome?: string | null
          assinatura_png?: string | null
          colaborador_id?: string
          competencia?: string
          conteudo_hash?: string | null
          created_at?: string
          created_by?: string | null
          enviado_em?: string | null
          enviado_por?: string | null
          envio_canal?: string | null
          expira_em?: string | null
          id?: string
          identificado_por?: string
          ip?: string | null
          lembretes_enviados?: number
          lote_id?: string
          paginas?: number[]
          revogado_em?: string | null
          sha256?: string
          storage_path?: string
          telefone?: string | null
          tipo?: string
          token?: string | null
          ultimo_lembrete_em?: string | null
          user_agent?: string | null
          whatsapp_erro?: string | null
          whatsapp_message_id?: string | null
          whatsapp_status?: string | null
          whatsapp_status_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_envio_documentos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_envio_documentos_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "rh_envio_lotes"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_envio_identificacoes: {
        Row: {
          acao: string
          arquivo_origem: string | null
          colaborador_id: string
          created_at: string
          documento_id: string
          id: string
          lido_da_imagem: boolean
          paginas: number[]
          sugerido_colaborador_id: string | null
          sugerido_por: string | null
          usuario_id: string
          usuario_nome: string | null
        }
        Insert: {
          acao: string
          arquivo_origem?: string | null
          colaborador_id: string
          created_at?: string
          documento_id: string
          id?: string
          lido_da_imagem?: boolean
          paginas?: number[]
          sugerido_colaborador_id?: string | null
          sugerido_por?: string | null
          usuario_id?: string
          usuario_nome?: string | null
        }
        Update: {
          acao?: string
          arquivo_origem?: string | null
          colaborador_id?: string
          created_at?: string
          documento_id?: string
          id?: string
          lido_da_imagem?: boolean
          paginas?: number[]
          sugerido_colaborador_id?: string | null
          sugerido_por?: string | null
          usuario_id?: string
          usuario_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_envio_identificacoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_envio_identificacoes_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "rh_envio_documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_envio_identificacoes_sugerido_colaborador_id_fkey"
            columns: ["sugerido_colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_envio_lotes: {
        Row: {
          arquivos: string[]
          competencia: string
          created_at: string
          criado_por: string | null
          id: string
          tipo: string
        }
        Insert: {
          arquivos?: string[]
          competencia: string
          created_at?: string
          criado_por?: string | null
          id?: string
          tipo: string
        }
        Update: {
          arquivos?: string[]
          competencia?: string
          created_at?: string
          criado_por?: string | null
          id?: string
          tipo?: string
        }
        Relationships: []
      }
      rh_metas: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_metas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_metas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_nr1: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_nr1_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_nr1_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_pdi: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_pdi_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_pdi_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_pesquisas: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_pesquisas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_pesquisas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_ponto_historico: {
        Row: {
          colaborador_id: string
          detalhes: Json
          evento: string
          id: string
          ocorrido_em: string
          termo_id: string | null
          usuario_id: string | null
        }
        Insert: {
          colaborador_id: string
          detalhes?: Json
          evento: string
          id?: string
          ocorrido_em?: string
          termo_id?: string | null
          usuario_id?: string | null
        }
        Update: {
          colaborador_id?: string
          detalhes?: Json
          evento?: string
          id?: string
          ocorrido_em?: string
          termo_id?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_ponto_historico_termo_id_fkey"
            columns: ["termo_id"]
            isOneToOne: false
            referencedRelation: "rh_ponto_termos"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_ponto_importacoes: {
        Row: {
          arquivo_base64: string
          colaborador_id: string
          criado_em: string
          criado_por: string
          dias: Json
          fim: string
          hash: string
          id: string
          inicio: string
          mapeamento: Json
          nome: string
        }
        Insert: {
          arquivo_base64: string
          colaborador_id: string
          criado_em?: string
          criado_por: string
          dias: Json
          fim: string
          hash: string
          id?: string
          inicio: string
          mapeamento: Json
          nome: string
        }
        Update: {
          arquivo_base64?: string
          colaborador_id?: string
          criado_em?: string
          criado_por?: string
          dias?: Json
          fim?: string
          hash?: string
          id?: string
          inicio?: string
          mapeamento?: Json
          nome?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_ponto_importacoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_ponto_justificativa_historico: {
        Row: {
          etapa: string
          id: string
          justificativa_id: string
          motivo: string | null
          nome: string | null
          ocorrido_em: string
          usuario_id: string | null
        }
        Insert: {
          etapa: string
          id?: string
          justificativa_id: string
          motivo?: string | null
          nome?: string | null
          ocorrido_em?: string
          usuario_id?: string | null
        }
        Update: {
          etapa?: string
          id?: string
          justificativa_id?: string
          motivo?: string | null
          nome?: string | null
          ocorrido_em?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_ponto_justificativa_historico_justificativa_id_fkey"
            columns: ["justificativa_id"]
            isOneToOne: false
            referencedRelation: "rh_ponto_justificativas"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_ponto_justificativas: {
        Row: {
          anexo_nome: string | null
          anexo_path: string | null
          anexo_sha256: string | null
          anexo_tipo: string | null
          atestado_data: string | null
          atestado_dias: number | null
          cid_autorizado: boolean
          cid_codigo: string | null
          cid_descricao: string | null
          colab_assinado_em: string
          colab_assinatura: string
          colab_ip: string | null
          colab_nome: string
          colaborador_id: string
          conteudo_hash: string
          created_at: string
          data: string
          filial_id: string | null
          gestor_assinado_em: string | null
          gestor_assinatura: string | null
          gestor_id: string | null
          gestor_motivo: string | null
          gestor_nome: string | null
          horarios: Json
          id: string
          motivo: string
          rh_em: string | null
          rh_id: string | null
          rh_motivo: string | null
          rh_nome: string | null
          status: string
          tipo: string
          usuario_id: string
        }
        Insert: {
          anexo_nome?: string | null
          anexo_path?: string | null
          anexo_sha256?: string | null
          anexo_tipo?: string | null
          atestado_data?: string | null
          atestado_dias?: number | null
          cid_autorizado?: boolean
          cid_codigo?: string | null
          cid_descricao?: string | null
          colab_assinado_em?: string
          colab_assinatura: string
          colab_ip?: string | null
          colab_nome: string
          colaborador_id: string
          conteudo_hash: string
          created_at?: string
          data: string
          filial_id?: string | null
          gestor_assinado_em?: string | null
          gestor_assinatura?: string | null
          gestor_id?: string | null
          gestor_motivo?: string | null
          gestor_nome?: string | null
          horarios?: Json
          id?: string
          motivo: string
          rh_em?: string | null
          rh_id?: string | null
          rh_motivo?: string | null
          rh_nome?: string | null
          status?: string
          tipo: string
          usuario_id: string
        }
        Update: {
          anexo_nome?: string | null
          anexo_path?: string | null
          anexo_sha256?: string | null
          anexo_tipo?: string | null
          atestado_data?: string | null
          atestado_dias?: number | null
          cid_autorizado?: boolean
          cid_codigo?: string | null
          cid_descricao?: string | null
          colab_assinado_em?: string
          colab_assinatura?: string
          colab_ip?: string | null
          colab_nome?: string
          colaborador_id?: string
          conteudo_hash?: string
          created_at?: string
          data?: string
          filial_id?: string | null
          gestor_assinado_em?: string | null
          gestor_assinatura?: string | null
          gestor_id?: string | null
          gestor_motivo?: string | null
          gestor_nome?: string | null
          horarios?: Json
          id?: string
          motivo?: string
          rh_em?: string | null
          rh_id?: string | null
          rh_motivo?: string | null
          rh_nome?: string | null
          status?: string
          tipo?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_ponto_justificativas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_ponto_termos: {
        Row: {
          assinado_em: string | null
          assinante: string | null
          assinatura: string | null
          assinatura_hash: string | null
          assinatura_usuario: string | null
          cancelado_em: string | null
          colaborador_id: string
          criado_em: string
          criado_por: string
          data: string
          expira_em: string | null
          hash: string
          id: string
          importacao_id: string
          ip: string | null
          motivo: string
          nome: string
          original: Json
          proposta: Json
          token: string | null
          user_agent: string | null
        }
        Insert: {
          assinado_em?: string | null
          assinante?: string | null
          assinatura?: string | null
          assinatura_hash?: string | null
          assinatura_usuario?: string | null
          cancelado_em?: string | null
          colaborador_id: string
          criado_em?: string
          criado_por: string
          data: string
          expira_em?: string | null
          hash: string
          id?: string
          importacao_id: string
          ip?: string | null
          motivo: string
          nome: string
          original: Json
          proposta: Json
          token?: string | null
          user_agent?: string | null
        }
        Update: {
          assinado_em?: string | null
          assinante?: string | null
          assinatura?: string | null
          assinatura_hash?: string | null
          assinatura_usuario?: string | null
          cancelado_em?: string | null
          colaborador_id?: string
          criado_em?: string
          criado_por?: string
          data?: string
          expira_em?: string | null
          hash?: string
          id?: string
          importacao_id?: string
          ip?: string | null
          motivo?: string
          nome?: string
          original?: Json
          proposta?: Json
          token?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_ponto_termos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_ponto_termos_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "rh_ponto_importacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_ponto_vinculos: {
        Row: {
          colaborador_id: string
          criado_em: string
          criado_por: string
          usuario_id: string
        }
        Insert: {
          colaborador_id: string
          criado_em?: string
          criado_por: string
          usuario_id: string
        }
        Update: {
          colaborador_id?: string
          criado_em?: string
          criado_por?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_ponto_vinculos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: true
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_ponto_vinculos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_vagas: {
        Row: {
          colaborador_id: string | null
          created_at: string
          created_by: string | null
          dados: Json
          data: string | null
          filial_id: string | null
          id: string
          status: string
          titulo: string
          updated_at: string
        }
        Insert: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          colaborador_id?: string | null
          created_at?: string
          created_by?: string | null
          dados?: Json
          data?: string | null
          filial_id?: string | null
          id?: string
          status?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_vagas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_vagas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_records: {
        Row: {
          cod_centro_custo: string | null
          competencia: string | null
          created_at: string
          data_agenda: string | null
          descricao_qqp: string | null
          destino: string | null
          hr_final: string | null
          hr_inicio: string | null
          id: string
          item_qqp: string | null
          km: number | null
          measurement_id: string
          numero_corrida: string | null
          observacoes: string | null
          origem: string | null
          raw: Json | null
          solicitante: string | null
          usuario: string | null
          valor_item: number | null
        }
        Insert: {
          cod_centro_custo?: string | null
          competencia?: string | null
          created_at?: string
          data_agenda?: string | null
          descricao_qqp?: string | null
          destino?: string | null
          hr_final?: string | null
          hr_inicio?: string | null
          id?: string
          item_qqp?: string | null
          km?: number | null
          measurement_id: string
          numero_corrida?: string | null
          observacoes?: string | null
          origem?: string | null
          raw?: Json | null
          solicitante?: string | null
          usuario?: string | null
          valor_item?: number | null
        }
        Update: {
          cod_centro_custo?: string | null
          competencia?: string | null
          created_at?: string
          data_agenda?: string | null
          descricao_qqp?: string | null
          destino?: string | null
          hr_final?: string | null
          hr_inicio?: string | null
          id?: string
          item_qqp?: string | null
          km?: number | null
          measurement_id?: string
          numero_corrida?: string | null
          observacoes?: string | null
          origem?: string | null
          raw?: Json | null
          solicitante?: string | null
          usuario?: string | null
          valor_item?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ride_records_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      robo_cupom_rodadas: {
        Row: {
          confere: number
          corrigidos: number
          divergentes: number
          duracao_ms: number
          falhas: number
          id: string
          ilegiveis: number
          iniciado_em: string
          lidos: number
          motivo: string | null
          na_fila: number
          processados: number
          status: string
        }
        Insert: {
          confere?: number
          corrigidos?: number
          divergentes?: number
          duracao_ms?: number
          falhas?: number
          id?: string
          ilegiveis?: number
          iniciado_em?: string
          lidos?: number
          motivo?: string | null
          na_fila?: number
          processados?: number
          status: string
        }
        Update: {
          confere?: number
          corrigidos?: number
          divergentes?: number
          duracao_ms?: number
          falhas?: number
          id?: string
          ilegiveis?: number
          iniciado_em?: string
          lidos?: number
          motivo?: string | null
          na_fila?: number
          processados?: number
          status?: string
        }
        Relationships: []
      }
      robo_db_signals: {
        Row: {
          amostra: number | null
          baseline: number | null
          criado_em: string
          desvio: number | null
          evidencia: Json
          feature_id: string | null
          id: number
          metrica: string | null
          primeira_ocorrencia: string
          regra_id: string | null
          resolvido_em: string | null
          severidade: number
          status: string
          tabela: string
          tipo_sinal: string
          ultima_ocorrencia: string
          valor: number | null
        }
        Insert: {
          amostra?: number | null
          baseline?: number | null
          criado_em?: string
          desvio?: number | null
          evidencia?: Json
          feature_id?: string | null
          id?: number
          metrica?: string | null
          primeira_ocorrencia?: string
          regra_id?: string | null
          resolvido_em?: string | null
          severidade?: number
          status?: string
          tabela: string
          tipo_sinal: string
          ultima_ocorrencia?: string
          valor?: number | null
        }
        Update: {
          amostra?: number | null
          baseline?: number | null
          criado_em?: string
          desvio?: number | null
          evidencia?: Json
          feature_id?: string | null
          id?: number
          metrica?: string | null
          primeira_ocorrencia?: string
          regra_id?: string | null
          resolvido_em?: string | null
          severidade?: number
          status?: string
          tabela?: string
          tipo_sinal?: string
          ultima_ocorrencia?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "robo_db_signals_feature_id_fkey"
            columns: ["feature_id"]
            isOneToOne: false
            referencedRelation: "robo_feature_registry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "robo_db_signals_regra_id_fkey"
            columns: ["regra_id"]
            isOneToOne: false
            referencedRelation: "robo_integrity_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      robo_feature_health_daily: {
        Row: {
          criado_em: string
          dia: string
          eventos: number
          feature_id: string
          health_score: number | null
          id: number
          latencia_p50: number | null
          latencia_p95: number | null
          latencia_p99: number | null
          taxa_abandono: number | null
          taxa_erro: number | null
          usuarios_unicos: number | null
        }
        Insert: {
          criado_em?: string
          dia: string
          eventos?: number
          feature_id: string
          health_score?: number | null
          id?: number
          latencia_p50?: number | null
          latencia_p95?: number | null
          latencia_p99?: number | null
          taxa_abandono?: number | null
          taxa_erro?: number | null
          usuarios_unicos?: number | null
        }
        Update: {
          criado_em?: string
          dia?: string
          eventos?: number
          feature_id?: string
          health_score?: number | null
          id?: number
          latencia_p50?: number | null
          latencia_p95?: number | null
          latencia_p99?: number | null
          taxa_abandono?: number | null
          taxa_erro?: number | null
          usuarios_unicos?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "robo_feature_health_daily_feature_id_fkey"
            columns: ["feature_id"]
            isOneToOne: false
            referencedRelation: "robo_feature_registry"
            referencedColumns: ["id"]
          },
        ]
      }
      robo_feature_registry: {
        Row: {
          ativo: boolean
          chave: string
          criado_em: string
          criticidade: number
          dono: string | null
          endpoints: string[]
          id: string
          modulo: string
          nome: string
          rota: string | null
          tabelas_relacionadas: string[]
          tipo: string
          ultima_auditoria: string | null
        }
        Insert: {
          ativo?: boolean
          chave: string
          criado_em?: string
          criticidade?: number
          dono?: string | null
          endpoints?: string[]
          id?: string
          modulo: string
          nome: string
          rota?: string | null
          tabelas_relacionadas?: string[]
          tipo?: string
          ultima_auditoria?: string | null
        }
        Update: {
          ativo?: boolean
          chave?: string
          criado_em?: string
          criticidade?: number
          dono?: string | null
          endpoints?: string[]
          id?: string
          modulo?: string
          nome?: string
          rota?: string | null
          tabelas_relacionadas?: string[]
          tipo?: string
          ultima_auditoria?: string | null
        }
        Relationships: []
      }
      robo_feature_registry_log: {
        Row: {
          alterado_em: string
          alterado_por: string | null
          antes: Json | null
          depois: Json | null
          feature_id: string | null
          id: number
          operacao: string
        }
        Insert: {
          alterado_em?: string
          alterado_por?: string | null
          antes?: Json | null
          depois?: Json | null
          feature_id?: string | null
          id?: number
          operacao: string
        }
        Update: {
          alterado_em?: string
          alterado_por?: string | null
          antes?: Json | null
          depois?: Json | null
          feature_id?: string | null
          id?: number
          operacao?: string
        }
        Relationships: []
      }
      robo_integrity_rules: {
        Row: {
          ativa: boolean
          criado_em: string
          id: string
          limiar: number | null
          limite_amostra: number
          nome: string
          parametros: Json
          severidade: number
          sql_logico: string | null
          tabela: string
          tipo_sinal: string
          ultima_duracao_ms: number | null
          ultima_execucao: string | null
          ultimo_erro: string | null
        }
        Insert: {
          ativa?: boolean
          criado_em?: string
          id?: string
          limiar?: number | null
          limite_amostra?: number
          nome: string
          parametros?: Json
          severidade?: number
          sql_logico?: string | null
          tabela: string
          tipo_sinal: string
          ultima_duracao_ms?: number | null
          ultima_execucao?: string | null
          ultimo_erro?: string | null
        }
        Update: {
          ativa?: boolean
          criado_em?: string
          id?: string
          limiar?: number | null
          limite_amostra?: number
          nome?: string
          parametros?: Json
          severidade?: number
          sql_logico?: string | null
          tabela?: string
          tipo_sinal?: string
          ultima_duracao_ms?: number | null
          ultima_execucao?: string | null
          ultimo_erro?: string | null
        }
        Relationships: []
      }
      robo_nomes_config: {
        Row: {
          ativo: boolean
          folga_minima: number
          id: number
          intervalo_min: number
          nota_minima: number
          updated_at: string
          updated_by: string | null
          usar_placa: boolean
        }
        Insert: {
          ativo?: boolean
          folga_minima?: number
          id?: number
          intervalo_min?: number
          nota_minima?: number
          updated_at?: string
          updated_by?: string | null
          usar_placa?: boolean
        }
        Update: {
          ativo?: boolean
          folga_minima?: number
          id?: number
          intervalo_min?: number
          nota_minima?: number
          updated_at?: string
          updated_by?: string | null
          usar_placa?: boolean
        }
        Relationships: []
      }
      robo_pausas: {
        Row: {
          motivo: string
          nome: string
          pausado_em: string
        }
        Insert: {
          motivo: string
          nome: string
          pausado_em?: string
        }
        Update: {
          motivo?: string
          nome?: string
          pausado_em?: string
        }
        Relationships: []
      }
      robo_saude_alertas_enviados: {
        Row: {
          canal: string
          destinatarios: number
          dia: string
          enviado_em: string
          feature_id: string
          id: string
          media: number | null
          motivo: string
          score: number
        }
        Insert: {
          canal?: string
          destinatarios?: number
          dia: string
          enviado_em?: string
          feature_id: string
          id?: string
          media?: number | null
          motivo: string
          score: number
        }
        Update: {
          canal?: string
          destinatarios?: number
          dia?: string
          enviado_em?: string
          feature_id?: string
          id?: string
          media?: number | null
          motivo?: string
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "robo_saude_alertas_enviados_feature_id_fkey"
            columns: ["feature_id"]
            isOneToOne: false
            referencedRelation: "robo_feature_registry"
            referencedColumns: ["id"]
          },
        ]
      }
      robo_telemetry_events: {
        Row: {
          acao: string
          codigo_erro: string | null
          contexto: Json
          criado_em: string
          duracao_ms: number | null
          feature_id: string
          id: number
          sessao_id: string | null
          sucesso: boolean
          usuario_hash: string | null
        }
        Insert: {
          acao: string
          codigo_erro?: string | null
          contexto?: Json
          criado_em?: string
          duracao_ms?: number | null
          feature_id: string
          id?: number
          sessao_id?: string | null
          sucesso?: boolean
          usuario_hash?: string | null
        }
        Update: {
          acao?: string
          codigo_erro?: string | null
          contexto?: Json
          criado_em?: string
          duracao_ms?: number | null
          feature_id?: string
          id?: number
          sessao_id?: string | null
          sucesso?: boolean
          usuario_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "robo_telemetry_events_feature_id_fkey"
            columns: ["feature_id"]
            isOneToOne: false
            referencedRelation: "robo_feature_registry"
            referencedColumns: ["id"]
          },
        ]
      }
      rp_abastecimento_detalhes: {
        Row: {
          abastecimento_id: string
          chave_acesso: string | null
          created_at: string
          cupom_path: string | null
          cupom_sha256: string | null
          desconto: number
          filial_id: string | null
          forma_pagamento: string | null
          hora: string | null
          horimetro: number | null
          lancado_por: string
          nota_serie: string | null
          observacao: string | null
          preco_litro: number | null
          tipo: string | null
        }
        Insert: {
          abastecimento_id: string
          chave_acesso?: string | null
          created_at?: string
          cupom_path?: string | null
          cupom_sha256?: string | null
          desconto?: number
          filial_id?: string | null
          forma_pagamento?: string | null
          hora?: string | null
          horimetro?: number | null
          lancado_por?: string
          nota_serie?: string | null
          observacao?: string | null
          preco_litro?: number | null
          tipo?: string | null
        }
        Update: {
          abastecimento_id?: string
          chave_acesso?: string | null
          created_at?: string
          cupom_path?: string | null
          cupom_sha256?: string | null
          desconto?: number
          filial_id?: string | null
          forma_pagamento?: string | null
          hora?: string | null
          horimetro?: number | null
          lancado_por?: string
          nota_serie?: string | null
          observacao?: string | null
          preco_litro?: number | null
          tipo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rp_abastecimento_detalhes_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: true
            referencedRelation: "frota_abastecimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rp_abastecimento_detalhes_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: true
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["abastecimento_id"]
          },
        ]
      }
      rp_achados_catalogo: {
        Row: {
          bloqueio_duro: boolean
          camada: string
          codigo: string
          created_at: string
          descricao_template: string
          nome: string
          pontos: number
          severidade: string
          updated_at: string
        }
        Insert: {
          bloqueio_duro?: boolean
          camada: string
          codigo: string
          created_at?: string
          descricao_template: string
          nome: string
          pontos?: number
          severidade: string
          updated_at?: string
        }
        Update: {
          bloqueio_duro?: boolean
          camada?: string
          codigo?: string
          created_at?: string
          descricao_template?: string
          nome?: string
          pontos?: number
          severidade?: string
          updated_at?: string
        }
        Relationships: []
      }
      rp_auditoria: {
        Row: {
          acao: string
          created_at: string
          entidade: string
          entidade_id: string | null
          filial_id: string | null
          id: string
          usuario_id: string | null
          valor_anterior: Json | null
          valor_novo: Json | null
        }
        Insert: {
          acao: string
          created_at?: string
          entidade: string
          entidade_id?: string | null
          filial_id?: string | null
          id?: string
          usuario_id?: string | null
          valor_anterior?: Json | null
          valor_novo?: Json | null
        }
        Update: {
          acao?: string
          created_at?: string
          entidade?: string
          entidade_id?: string | null
          filial_id?: string | null
          id?: string
          usuario_id?: string | null
          valor_anterior?: Json | null
          valor_novo?: Json | null
        }
        Relationships: []
      }
      rp_avaliacoes: {
        Row: {
          abastecimento_id: string
          acao_requerida: string | null
          achados: Json
          alcada: string | null
          bloqueia_custo: boolean
          classe_risco: string | null
          confianca: number | null
          created_at: string
          decisao: string
          engine_version: string
          features_snapshot_id: string
          filial_id: string | null
          id: string
          prazo_sla_horas: number | null
          preco_referencia: Json
          score: number
        }
        Insert: {
          abastecimento_id: string
          acao_requerida?: string | null
          achados?: Json
          alcada?: string | null
          bloqueia_custo?: boolean
          classe_risco?: string | null
          confianca?: number | null
          created_at?: string
          decisao: string
          engine_version: string
          features_snapshot_id: string
          filial_id?: string | null
          id?: string
          prazo_sla_horas?: number | null
          preco_referencia: Json
          score: number
        }
        Update: {
          abastecimento_id?: string
          acao_requerida?: string | null
          achados?: Json
          alcada?: string | null
          bloqueia_custo?: boolean
          classe_risco?: string | null
          confianca?: number | null
          created_at?: string
          decisao?: string
          engine_version?: string
          features_snapshot_id?: string
          filial_id?: string | null
          id?: string
          prazo_sla_horas?: number | null
          preco_referencia?: Json
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "rp_avaliacoes_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "frota_abastecimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rp_avaliacoes_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["abastecimento_id"]
          },
          {
            foreignKeyName: "rp_avaliacoes_features_snapshot_id_fkey"
            columns: ["features_snapshot_id"]
            isOneToOne: false
            referencedRelation: "rp_features_snapshot"
            referencedColumns: ["id"]
          },
        ]
      }
      rp_calibracoes: {
        Row: {
          amostra_n: number
          codigo: string
          created_at: string
          desfeito_em: string | null
          desfeito_por: string | null
          engine_version: string
          id: string
          motivo: string
          pontos_antes: number
          pontos_depois: number
          taxa_aprovacao: number
        }
        Insert: {
          amostra_n: number
          codigo: string
          created_at?: string
          desfeito_em?: string | null
          desfeito_por?: string | null
          engine_version: string
          id?: string
          motivo: string
          pontos_antes: number
          pontos_depois: number
          taxa_aprovacao: number
        }
        Update: {
          amostra_n?: number
          codigo?: string
          created_at?: string
          desfeito_em?: string | null
          desfeito_por?: string | null
          engine_version?: string
          id?: string
          motivo?: string
          pontos_antes?: number
          pontos_depois?: number
          taxa_aprovacao?: number
        }
        Relationships: [
          {
            foreignKeyName: "rp_calibracoes_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "rp_achados_catalogo"
            referencedColumns: ["codigo"]
          },
        ]
      }
      rp_casos_regressao: {
        Row: {
          abastecimento_id: string
          ativo: boolean
          avaliacao_id: string
          created_at: string
          decisao_esperada: string
          decisao_humana_id: string
          features: Json
          filial_id: string | null
          id: string
          rotulo: string
        }
        Insert: {
          abastecimento_id: string
          ativo?: boolean
          avaliacao_id: string
          created_at?: string
          decisao_esperada: string
          decisao_humana_id: string
          features: Json
          filial_id?: string | null
          id?: string
          rotulo: string
        }
        Update: {
          abastecimento_id?: string
          ativo?: boolean
          avaliacao_id?: string
          created_at?: string
          decisao_esperada?: string
          decisao_humana_id?: string
          features?: Json
          filial_id?: string | null
          id?: string
          rotulo?: string
        }
        Relationships: []
      }
      rp_contratos_preco: {
        Row: {
          ativo: boolean
          created_at: string
          filial_id: string | null
          forma_pagamento: string | null
          id: string
          posto_id: string
          preco_litro: number
          produto: string
          updated_at: string
          vigencia_fim: string | null
          vigencia_inicio: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          filial_id?: string | null
          forma_pagamento?: string | null
          id?: string
          posto_id: string
          preco_litro: number
          produto: string
          updated_at?: string
          vigencia_fim?: string | null
          vigencia_inicio: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          filial_id?: string | null
          forma_pagamento?: string | null
          id?: string
          posto_id?: string
          preco_litro?: number
          produto?: string
          updated_at?: string
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Relationships: [
          {
            foreignKeyName: "rp_contratos_preco_posto_id_fkey"
            columns: ["posto_id"]
            isOneToOne: false
            referencedRelation: "frota_postos"
            referencedColumns: ["id"]
          },
        ]
      }
      rp_decisoes_humanas: {
        Row: {
          acao: string
          anexo_path: string | null
          avaliacao_id: string
          comentario: string | null
          created_at: string
          etapa: string
          filial_id: string | null
          id: string
          motivo_codigo: string
          rotulo: string | null
          usuario_id: string
        }
        Insert: {
          acao: string
          anexo_path?: string | null
          avaliacao_id: string
          comentario?: string | null
          created_at?: string
          etapa?: string
          filial_id?: string | null
          id?: string
          motivo_codigo: string
          rotulo?: string | null
          usuario_id?: string
        }
        Update: {
          acao?: string
          anexo_path?: string | null
          avaliacao_id?: string
          comentario?: string | null
          created_at?: string
          etapa?: string
          filial_id?: string | null
          id?: string
          motivo_codigo?: string
          rotulo?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rp_decisoes_humanas_avaliacao_id_fkey"
            columns: ["avaliacao_id"]
            isOneToOne: false
            referencedRelation: "rp_avaliacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rp_decisoes_humanas_avaliacao_id_fkey"
            columns: ["avaliacao_id"]
            isOneToOne: false
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["avaliacao_id"]
          },
          {
            foreignKeyName: "rp_decisoes_humanas_motivo_codigo_fkey"
            columns: ["motivo_codigo"]
            isOneToOne: false
            referencedRelation: "rp_motivos_taxonomia"
            referencedColumns: ["codigo"]
          },
        ]
      }
      rp_engine_versoes: {
        Row: {
          catalogo: Json
          created_at: string
          criado_por: string | null
          execucao_id: string | null
          id: string
          motivo: string
          numero: number
          proposta_id: string | null
          versao: string
        }
        Insert: {
          catalogo: Json
          created_at?: string
          criado_por?: string | null
          execucao_id?: string | null
          id?: string
          motivo: string
          numero: number
          proposta_id?: string | null
          versao: string
        }
        Update: {
          catalogo?: Json
          created_at?: string
          criado_por?: string | null
          execucao_id?: string | null
          id?: string
          motivo?: string
          numero?: number
          proposta_id?: string | null
          versao?: string
        }
        Relationships: []
      }
      rp_excecoes_aprendidas: {
        Row: {
          aprovado_por: string
          ativo: boolean
          avaliacao_id: string
          chave: string
          codigo: string
          comentario: string
          created_at: string
          desativado_em: string | null
          desativado_por: string | null
          filial_id: string | null
          id: string
          motivo_codigo: string
        }
        Insert: {
          aprovado_por?: string
          ativo?: boolean
          avaliacao_id: string
          chave: string
          codigo: string
          comentario: string
          created_at?: string
          desativado_em?: string | null
          desativado_por?: string | null
          filial_id?: string | null
          id?: string
          motivo_codigo: string
        }
        Update: {
          aprovado_por?: string
          ativo?: boolean
          avaliacao_id?: string
          chave?: string
          codigo?: string
          comentario?: string
          created_at?: string
          desativado_em?: string | null
          desativado_por?: string | null
          filial_id?: string | null
          id?: string
          motivo_codigo?: string
        }
        Relationships: [
          {
            foreignKeyName: "rp_excecoes_aprendidas_avaliacao_id_fkey"
            columns: ["avaliacao_id"]
            isOneToOne: false
            referencedRelation: "rp_avaliacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rp_excecoes_aprendidas_avaliacao_id_fkey"
            columns: ["avaliacao_id"]
            isOneToOne: false
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["avaliacao_id"]
          },
          {
            foreignKeyName: "rp_excecoes_aprendidas_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "rp_achados_catalogo"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "rp_excecoes_aprendidas_motivo_codigo_fkey"
            columns: ["motivo_codigo"]
            isOneToOne: false
            referencedRelation: "rp_motivos_taxonomia"
            referencedColumns: ["codigo"]
          },
        ]
      }
      rp_features_snapshot: {
        Row: {
          abastecimento_id: string
          created_at: string
          engine_version: string
          filial_id: string | null
          id: string
          payload: Json
        }
        Insert: {
          abastecimento_id: string
          created_at?: string
          engine_version: string
          filial_id?: string | null
          id?: string
          payload: Json
        }
        Update: {
          abastecimento_id?: string
          created_at?: string
          engine_version?: string
          filial_id?: string | null
          id?: string
          payload?: Json
        }
        Relationships: [
          {
            foreignKeyName: "rp_features_snapshot_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "frota_abastecimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rp_features_snapshot_abastecimento_id_fkey"
            columns: ["abastecimento_id"]
            isOneToOne: false
            referencedRelation: "vw_rp_abastecimento_avaliacao"
            referencedColumns: ["abastecimento_id"]
          },
        ]
      }
      rp_importacao_historico: {
        Row: {
          abastecimento_id: string
          acao: string
          antes: Json
          arquivo: string
          arquivo_hash: string
          criado_em: string
          criado_por: string
          depois: Json
          filial_id: string
          fonte: Json
          id: string
          linha: number
          motivo: string
        }
        Insert: {
          abastecimento_id: string
          acao: string
          antes: Json
          arquivo: string
          arquivo_hash: string
          criado_em?: string
          criado_por: string
          depois: Json
          filial_id: string
          fonte: Json
          id?: string
          linha: number
          motivo: string
        }
        Update: {
          abastecimento_id?: string
          acao?: string
          antes?: Json
          arquivo?: string
          arquivo_hash?: string
          criado_em?: string
          criado_por?: string
          depois?: Json
          filial_id?: string
          fonte?: Json
          id?: string
          linha?: number
          motivo?: string
        }
        Relationships: []
      }
      rp_limites_aprovacao: {
        Row: {
          created_at: string
          filial_id: string | null
          id: string
          perfil_aprovador: string
          updated_at: string
          valor_max: number | null
          valor_min: number
        }
        Insert: {
          created_at?: string
          filial_id?: string | null
          id?: string
          perfil_aprovador: string
          updated_at?: string
          valor_max?: number | null
          valor_min?: number
        }
        Update: {
          created_at?: string
          filial_id?: string | null
          id?: string
          perfil_aprovador?: string
          updated_at?: string
          valor_max?: number | null
          valor_min?: number
        }
        Relationships: []
      }
      rp_motivos_taxonomia: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          descricao: string
          exige_anexo: boolean
          exige_segundo_aprovador: boolean
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          codigo: string
          created_at?: string
          descricao: string
          exige_anexo?: boolean
          exige_segundo_aprovador?: boolean
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          descricao?: string
          exige_anexo?: boolean
          exige_segundo_aprovador?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      rp_motoristas: {
        Row: {
          cnh: string
          created_at: string
          filial_id: string
          id: string
          nome: string
          perfil_desvio_pct: number | null
          perfil_km_l_medio: number | null
          status: string
          updated_at: string
        }
        Insert: {
          cnh: string
          created_at?: string
          filial_id: string
          id?: string
          nome: string
          perfil_desvio_pct?: number | null
          perfil_km_l_medio?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          cnh?: string
          created_at?: string
          filial_id?: string
          id?: string
          nome?: string
          perfil_desvio_pct?: number | null
          perfil_km_l_medio?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      rp_posto_dados: {
        Row: {
          bandeira: string | null
          cidade: string | null
          created_at: string
          filial_id: string | null
          id: string
          lat: number | null
          lng: number | null
          nome_fantasia: string | null
          posto_id: string
          razao_social: string | null
          status: string
          uf: string | null
          updated_at: string
        }
        Insert: {
          bandeira?: string | null
          cidade?: string | null
          created_at?: string
          filial_id?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          nome_fantasia?: string | null
          posto_id: string
          razao_social?: string | null
          status?: string
          uf?: string | null
          updated_at?: string
        }
        Update: {
          bandeira?: string | null
          cidade?: string | null
          created_at?: string
          filial_id?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          nome_fantasia?: string | null
          posto_id?: string
          razao_social?: string | null
          status?: string
          uf?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rp_posto_dados_posto_id_fkey"
            columns: ["posto_id"]
            isOneToOne: true
            referencedRelation: "frota_postos"
            referencedColumns: ["id"]
          },
        ]
      }
      rp_precos_referencia: {
        Row: {
          amostra_n: number | null
          bandeira: string | null
          cidade: string | null
          created_at: string
          data_referencia: string
          escopo: string
          fonte: string
          id: string
          janela_dias: number | null
          posto_id: string | null
          preco_mad: number | null
          preco_mediana: number
          preco_p10: number | null
          preco_p90: number | null
          produto: string
          uf: string | null
          updated_at: string
        }
        Insert: {
          amostra_n?: number | null
          bandeira?: string | null
          cidade?: string | null
          created_at?: string
          data_referencia: string
          escopo: string
          fonte: string
          id?: string
          janela_dias?: number | null
          posto_id?: string | null
          preco_mad?: number | null
          preco_mediana: number
          preco_p10?: number | null
          preco_p90?: number | null
          produto: string
          uf?: string | null
          updated_at?: string
        }
        Update: {
          amostra_n?: number | null
          bandeira?: string | null
          cidade?: string | null
          created_at?: string
          data_referencia?: string
          escopo?: string
          fonte?: string
          id?: string
          janela_dias?: number | null
          posto_id?: string | null
          preco_mad?: number | null
          preco_mediana?: number
          preco_p10?: number | null
          preco_p90?: number | null
          produto?: string
          uf?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rp_precos_referencia_posto_id_fkey"
            columns: ["posto_id"]
            isOneToOne: false
            referencedRelation: "frota_postos"
            referencedColumns: ["id"]
          },
        ]
      }
      rp_regra_propostas: {
        Row: {
          ativada_em: string | null
          ativada_por: string | null
          codigo: string
          created_at: string
          criado_por: string | null
          engine_versao: string | null
          id: string
          motivo: string
          origem: string
          pontos_antes: number
          pontos_depois: number
          status: string
        }
        Insert: {
          ativada_em?: string | null
          ativada_por?: string | null
          codigo: string
          created_at?: string
          criado_por?: string | null
          engine_versao?: string | null
          id?: string
          motivo: string
          origem?: string
          pontos_antes: number
          pontos_depois: number
          status?: string
        }
        Update: {
          ativada_em?: string | null
          ativada_por?: string | null
          codigo?: string
          created_at?: string
          criado_por?: string | null
          engine_versao?: string | null
          id?: string
          motivo?: string
          origem?: string
          pontos_antes?: number
          pontos_depois?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "rp_regra_propostas_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "rp_achados_catalogo"
            referencedColumns: ["codigo"]
          },
        ]
      }
      rp_regras_config: {
        Row: {
          chave: string
          created_at: string
          filial_id: string | null
          id: string
          updated_at: string
          valor: Json
          vigencia_fim: string | null
          vigencia_inicio: string
        }
        Insert: {
          chave: string
          created_at?: string
          filial_id?: string | null
          id?: string
          updated_at?: string
          valor: Json
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Update: {
          chave?: string
          created_at?: string
          filial_id?: string | null
          id?: string
          updated_at?: string
          valor?: Json
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Relationships: []
      }
      rp_regressao_execucoes: {
        Row: {
          acertos_atual: number
          acertos_proposta: number | null
          created_at: string
          engine_versao: string
          executado_por: string | null
          id: string
          mudaram: number
          proposta_id: string | null
          resultados: Json
          total: number
        }
        Insert: {
          acertos_atual: number
          acertos_proposta?: number | null
          created_at?: string
          engine_versao: string
          executado_por?: string | null
          id?: string
          mudaram: number
          proposta_id?: string | null
          resultados: Json
          total: number
        }
        Update: {
          acertos_atual?: number
          acertos_proposta?: number | null
          created_at?: string
          engine_versao?: string
          executado_por?: string | null
          id?: string
          mudaram?: number
          proposta_id?: string | null
          resultados?: Json
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "rp_regressao_execucoes_proposta_id_fkey"
            columns: ["proposta_id"]
            isOneToOne: false
            referencedRelation: "rp_regra_propostas"
            referencedColumns: ["id"]
          },
        ]
      }
      rp_veiculo_parametros: {
        Row: {
          capacidade_tanque_l: number
          categoria: string | null
          combustivel_padrao: string | null
          consumo_homologado_km_l: number
          created_at: string
          filial_id: string | null
          id: string
          status: string
          updated_at: string
          veiculo_id: string
        }
        Insert: {
          capacidade_tanque_l: number
          categoria?: string | null
          combustivel_padrao?: string | null
          consumo_homologado_km_l: number
          created_at?: string
          filial_id?: string | null
          id?: string
          status?: string
          updated_at?: string
          veiculo_id: string
        }
        Update: {
          capacidade_tanque_l?: number
          categoria?: string | null
          combustivel_padrao?: string | null
          consumo_homologado_km_l?: number
          created_at?: string
          filial_id?: string | null
          id?: string
          status?: string
          updated_at?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rp_veiculo_parametros_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: true
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_acao_evidencias: {
        Row: {
          acao_id: string
          arquivo_nome: string
          arquivo_path: string
          created_at: string
          created_by: string | null
          descricao: string | null
          id: string
          mime: string | null
          tamanho: number | null
        }
        Insert: {
          acao_id: string
          arquivo_nome: string
          arquivo_path: string
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          mime?: string | null
          tamanho?: number | null
        }
        Update: {
          acao_id?: string
          arquivo_nome?: string
          arquivo_path?: string
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          mime?: string | null
          tamanho?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sgg_acao_evidencias_acao_id_fkey"
            columns: ["acao_id"]
            isOneToOne: false
            referencedRelation: "sgg_acoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_acao_tratativas: {
        Row: {
          acao_id: string
          created_at: string
          created_by: string | null
          id: string
          texto: string
          tipo: string
        }
        Insert: {
          acao_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          texto: string
          tipo?: string
        }
        Update: {
          acao_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          texto?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_acao_tratativas_acao_id_fkey"
            columns: ["acao_id"]
            isOneToOne: false
            referencedRelation: "sgg_acoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_acoes: {
        Row: {
          auditoria_id: string | null
          categoria: string | null
          concluida_em: string | null
          contract_id: string | null
          created_at: string
          created_by: string | null
          descricao: string
          evidencia: string | null
          filial_id: string | null
          id: string
          origem: string | null
          prazo: string | null
          prazo_sugerido: boolean
          prioridade: string | null
          referencia: string | null
          responsavel: string | null
          resposta_id: string | null
          status: string
          tratativa: string | null
          updated_at: string
        }
        Insert: {
          auditoria_id?: string | null
          categoria?: string | null
          concluida_em?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          descricao: string
          evidencia?: string | null
          filial_id?: string | null
          id?: string
          origem?: string | null
          prazo?: string | null
          prazo_sugerido?: boolean
          prioridade?: string | null
          referencia?: string | null
          responsavel?: string | null
          resposta_id?: string | null
          status?: string
          tratativa?: string | null
          updated_at?: string
        }
        Update: {
          auditoria_id?: string | null
          categoria?: string | null
          concluida_em?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          descricao?: string
          evidencia?: string | null
          filial_id?: string | null
          id?: string
          origem?: string | null
          prazo?: string | null
          prazo_sugerido?: boolean
          prioridade?: string | null
          referencia?: string | null
          responsavel?: string | null
          resposta_id?: string | null
          status?: string
          tratativa?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_acoes_auditoria_id_fkey"
            columns: ["auditoria_id"]
            isOneToOne: false
            referencedRelation: "sgg_auditorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_acoes_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_acoes_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_acoes_resposta_id_fkey"
            columns: ["resposta_id"]
            isOneToOne: true
            referencedRelation: "sgg_auditoria_respostas"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_auditoria_respostas: {
        Row: {
          auditoria_id: string
          categoria: string
          created_at: string
          evidencia: string | null
          id: string
          item_id: string | null
          obrigatorio: boolean
          ordem: number
          pergunta: string
          peso: number
          referencia: string | null
          resultado: string | null
          updated_at: string
        }
        Insert: {
          auditoria_id: string
          categoria?: string
          created_at?: string
          evidencia?: string | null
          id?: string
          item_id?: string | null
          obrigatorio?: boolean
          ordem?: number
          pergunta: string
          peso?: number
          referencia?: string | null
          resultado?: string | null
          updated_at?: string
        }
        Update: {
          auditoria_id?: string
          categoria?: string
          created_at?: string
          evidencia?: string | null
          id?: string
          item_id?: string | null
          obrigatorio?: boolean
          ordem?: number
          pergunta?: string
          peso?: number
          referencia?: string | null
          resultado?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_auditoria_respostas_auditoria_id_fkey"
            columns: ["auditoria_id"]
            isOneToOne: false
            referencedRelation: "sgg_auditorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_auditoria_respostas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "sgg_checklist_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_auditorias: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          auditor: string | null
          concluida_em: string | null
          contract_id: string
          created_at: string
          created_by: string | null
          data: string
          id: string
          metodo_nota: string
          modelo_id: string | null
          modelo_nome: string | null
          nota: number | null
          nota_recebida: number | null
          nota_recebida_texto: string | null
          observacoes: string | null
          origem: string
          resultado: string | null
          status: string
          tipo: string
          updated_at: string
        }
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          auditor?: string | null
          concluida_em?: string | null
          contract_id: string
          created_at?: string
          created_by?: string | null
          data?: string
          id?: string
          metodo_nota?: string
          modelo_id?: string | null
          modelo_nome?: string | null
          nota?: number | null
          nota_recebida?: number | null
          nota_recebida_texto?: string | null
          observacoes?: string | null
          origem?: string
          resultado?: string | null
          status?: string
          tipo?: string
          updated_at?: string
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          auditor?: string | null
          concluida_em?: string | null
          contract_id?: string
          created_at?: string
          created_by?: string | null
          data?: string
          id?: string
          metodo_nota?: string
          modelo_id?: string | null
          modelo_nome?: string | null
          nota?: number | null
          nota_recebida?: number | null
          nota_recebida_texto?: string | null
          observacoes?: string | null
          origem?: string
          resultado?: string | null
          status?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_auditorias_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_auditorias_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "sgg_checklist_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_checklist_itens: {
        Row: {
          categoria: string
          created_at: string
          id: string
          modelo_id: string
          obrigatorio: boolean
          ordem: number
          pergunta: string
          peso: number
          referencia: string | null
        }
        Insert: {
          categoria?: string
          created_at?: string
          id?: string
          modelo_id: string
          obrigatorio?: boolean
          ordem?: number
          pergunta: string
          peso?: number
          referencia?: string | null
        }
        Update: {
          categoria?: string
          created_at?: string
          id?: string
          modelo_id?: string
          obrigatorio?: boolean
          ordem?: number
          pergunta?: string
          peso?: number
          referencia?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgg_checklist_itens_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "sgg_checklist_modelos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_checklist_modelos: {
        Row: {
          ativo: boolean
          cliente: string | null
          created_at: string
          descricao: string | null
          id: string
          nome: string
          updated_at: string
        }
        Insert: {
          ativo?: boolean
          cliente?: string | null
          created_at?: string
          descricao?: string | null
          id?: string
          nome: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cliente?: string | null
          created_at?: string
          descricao?: string | null
          id?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      sgg_colaboradores: {
        Row: {
          admissao: string | null
          ativo: boolean
          cnh_categoria: string | null
          cnh_ear: boolean
          cnh_numero: string | null
          contract_id: string | null
          cpf: string | null
          created_at: string
          data_nascimento: string | null
          empresa: string | null
          filial_id: string | null
          fim_experiencia: string | null
          foto_path: string | null
          funcao: string | null
          id: string
          matricula: string | null
          nome: string
          nome_curto: string | null
          observacoes: string | null
          responsavel: string | null
          sexo: string | null
          situacao: string | null
          telefone: string | null
          tomador: string | null
          updated_at: string
        }
        Insert: {
          admissao?: string | null
          ativo?: boolean
          cnh_categoria?: string | null
          cnh_ear?: boolean
          cnh_numero?: string | null
          contract_id?: string | null
          cpf?: string | null
          created_at?: string
          data_nascimento?: string | null
          empresa?: string | null
          filial_id?: string | null
          fim_experiencia?: string | null
          foto_path?: string | null
          funcao?: string | null
          id?: string
          matricula?: string | null
          nome: string
          nome_curto?: string | null
          observacoes?: string | null
          responsavel?: string | null
          sexo?: string | null
          situacao?: string | null
          telefone?: string | null
          tomador?: string | null
          updated_at?: string
        }
        Update: {
          admissao?: string | null
          ativo?: boolean
          cnh_categoria?: string | null
          cnh_ear?: boolean
          cnh_numero?: string | null
          contract_id?: string | null
          cpf?: string | null
          created_at?: string
          data_nascimento?: string | null
          empresa?: string | null
          filial_id?: string | null
          fim_experiencia?: string | null
          foto_path?: string | null
          funcao?: string | null
          id?: string
          matricula?: string | null
          nome?: string
          nome_curto?: string | null
          observacoes?: string | null
          responsavel?: string | null
          sexo?: string | null
          situacao?: string | null
          telefone?: string | null
          tomador?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_colaboradores_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_colaboradores_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_cracha_consultas: {
        Row: {
          colaborador_id: string
          consultado_em: string
          id: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          colaborador_id: string
          consultado_em?: string
          id?: string
          user_agent?: string | null
          user_id?: string
        }
        Update: {
          colaborador_id?: string
          consultado_em?: string
          id?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_cracha_consultas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_documentos: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          aso_tipo: string | null
          colaborador_id: string | null
          contract_id: string | null
          created_at: string
          created_by: string | null
          emissao: string | null
          escopo: string
          filial_id: string | null
          id: string
          observacoes: string | null
          restricoes: string | null
          resultado: string | null
          tipo: string
          updated_at: string
          validade: string | null
          veiculo_id: string | null
        }
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          aso_tipo?: string | null
          colaborador_id?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          escopo: string
          filial_id?: string | null
          id?: string
          observacoes?: string | null
          restricoes?: string | null
          resultado?: string | null
          tipo: string
          updated_at?: string
          validade?: string | null
          veiculo_id?: string | null
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          aso_tipo?: string | null
          colaborador_id?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          escopo?: string
          filial_id?: string | null
          id?: string
          observacoes?: string | null
          restricoes?: string | null
          resultado?: string | null
          tipo?: string
          updated_at?: string
          validade?: string | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgg_documentos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_documentos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_documentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_documentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "sgg_veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_treinamento_dispensas: {
        Row: {
          aprovado_em: string
          aprovado_por: string
          aprovado_por_nome: string | null
          colaborador_id: string
          filial_id: string | null
          id: string
          motivo: string
          revogacao_motivo: string | null
          revogada_em: string | null
          revogada_por: string | null
          treinamento_id: string
          valida_ate: string | null
        }
        Insert: {
          aprovado_em?: string
          aprovado_por: string
          aprovado_por_nome?: string | null
          colaborador_id: string
          filial_id?: string | null
          id?: string
          motivo: string
          revogacao_motivo?: string | null
          revogada_em?: string | null
          revogada_por?: string | null
          treinamento_id: string
          valida_ate?: string | null
        }
        Update: {
          aprovado_em?: string
          aprovado_por?: string
          aprovado_por_nome?: string | null
          colaborador_id?: string
          filial_id?: string | null
          id?: string
          motivo?: string
          revogacao_motivo?: string | null
          revogada_em?: string | null
          revogada_por?: string | null
          treinamento_id?: string
          valida_ate?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgg_treinamento_dispensas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_treinamento_dispensas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_treinamento_dispensas_treinamento_id_fkey"
            columns: ["treinamento_id"]
            isOneToOne: false
            referencedRelation: "sgg_treinamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_treinamento_exigencias: {
        Row: {
          created_at: string
          created_by: string | null
          funcao: string
          id: string
          obrigatorio: boolean
          treinamento_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          funcao: string
          id?: string
          obrigatorio?: boolean
          treinamento_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          funcao?: string
          id?: string
          obrigatorio?: boolean
          treinamento_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_treinamento_exigencias_treinamento_id_fkey"
            columns: ["treinamento_id"]
            isOneToOne: false
            referencedRelation: "sgg_treinamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_treinamento_participacoes: {
        Row: {
          carga_horaria_h: number | null
          certificado_nome: string | null
          certificado_path: string | null
          colaborador_id: string
          created_at: string
          created_by: string | null
          data_conclusao: string
          filial_id: string | null
          fonte: string | null
          id: string
          justificativa: string | null
          observacoes: string | null
          origem: string
          presenca: string
          treinamento_id: string
          turma_id: string | null
          updated_at: string
          validade_manual: string | null
        }
        Insert: {
          carga_horaria_h?: number | null
          certificado_nome?: string | null
          certificado_path?: string | null
          colaborador_id: string
          created_at?: string
          created_by?: string | null
          data_conclusao: string
          filial_id?: string | null
          fonte?: string | null
          id?: string
          justificativa?: string | null
          observacoes?: string | null
          origem?: string
          presenca?: string
          treinamento_id: string
          turma_id?: string | null
          updated_at?: string
          validade_manual?: string | null
        }
        Update: {
          carga_horaria_h?: number | null
          certificado_nome?: string | null
          certificado_path?: string | null
          colaborador_id?: string
          created_at?: string
          created_by?: string | null
          data_conclusao?: string
          filial_id?: string | null
          fonte?: string | null
          id?: string
          justificativa?: string | null
          observacoes?: string | null
          origem?: string
          presenca?: string
          treinamento_id?: string
          turma_id?: string | null
          updated_at?: string
          validade_manual?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgg_treinamento_participacoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_treinamento_participacoes_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_treinamento_participacoes_treinamento_id_fkey"
            columns: ["treinamento_id"]
            isOneToOne: false
            referencedRelation: "sgg_treinamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_treinamento_participacoes_turma_id_fkey"
            columns: ["turma_id"]
            isOneToOne: false
            referencedRelation: "sgg_treinamento_turmas"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_treinamento_turmas: {
        Row: {
          carga_horaria_h: number | null
          codigo: string | null
          created_at: string
          created_by: string | null
          custo: number | null
          data_fim: string | null
          data_inicio: string
          entidade: string | null
          filial_id: string | null
          horario: string | null
          id: string
          instrutor: string | null
          local: string | null
          nf_numero: string | null
          observacoes: string | null
          status: string
          treinamento_id: string
          updated_at: string
        }
        Insert: {
          carga_horaria_h?: number | null
          codigo?: string | null
          created_at?: string
          created_by?: string | null
          custo?: number | null
          data_fim?: string | null
          data_inicio: string
          entidade?: string | null
          filial_id?: string | null
          horario?: string | null
          id?: string
          instrutor?: string | null
          local?: string | null
          nf_numero?: string | null
          observacoes?: string | null
          status?: string
          treinamento_id: string
          updated_at?: string
        }
        Update: {
          carga_horaria_h?: number | null
          codigo?: string | null
          created_at?: string
          created_by?: string | null
          custo?: number | null
          data_fim?: string | null
          data_inicio?: string
          entidade?: string | null
          filial_id?: string | null
          horario?: string | null
          id?: string
          instrutor?: string | null
          local?: string | null
          nf_numero?: string | null
          observacoes?: string | null
          status?: string
          treinamento_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_treinamento_turmas_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_treinamento_turmas_treinamento_id_fkey"
            columns: ["treinamento_id"]
            isOneToOne: false
            referencedRelation: "sgg_treinamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgg_treinamentos: {
        Row: {
          ativo: boolean
          aviso_dias: number
          carga_horaria_h: number | null
          created_at: string
          created_by: string | null
          id: string
          modalidade: string
          nome: string
          norma: string | null
          observacoes: string | null
          updated_at: string
          validade_meses: number | null
        }
        Insert: {
          ativo?: boolean
          aviso_dias?: number
          carga_horaria_h?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          modalidade?: string
          nome: string
          norma?: string | null
          observacoes?: string | null
          updated_at?: string
          validade_meses?: number | null
        }
        Update: {
          ativo?: boolean
          aviso_dias?: number
          carga_horaria_h?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          modalidade?: string
          nome?: string
          norma?: string | null
          observacoes?: string | null
          updated_at?: string
          validade_meses?: number | null
        }
        Relationships: []
      }
      sgg_veiculos: {
        Row: {
          ano: number | null
          ativo: boolean
          capacidade: number | null
          contract_id: string | null
          created_at: string
          filial_id: string | null
          id: string
          modelo: string | null
          observacoes: string | null
          placa: string
          renavam: string | null
          tipo: string
          updated_at: string
        }
        Insert: {
          ano?: number | null
          ativo?: boolean
          capacidade?: number | null
          contract_id?: string | null
          created_at?: string
          filial_id?: string | null
          id?: string
          modelo?: string | null
          observacoes?: string | null
          placa: string
          renavam?: string | null
          tipo?: string
          updated_at?: string
        }
        Update: {
          ano?: number | null
          ativo?: boolean
          capacidade?: number | null
          contract_id?: string | null
          created_at?: string
          filial_id?: string | null
          id?: string
          modelo?: string | null
          observacoes?: string | null
          placa?: string
          renavam?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgg_veiculos_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgg_veiculos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_analises: {
        Row: {
          criado_em: string
          documento_id: string
          id: string
          modelo: string
          resultado: Json
          solicitado_por: string
          versoes: string[]
        }
        Insert: {
          criado_em?: string
          documento_id: string
          id?: string
          modelo: string
          resultado: Json
          solicitado_por: string
          versoes: string[]
        }
        Update: {
          criado_em?: string
          documento_id?: string
          id?: string
          modelo?: string
          resultado?: Json
          solicitado_por?: string
          versoes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "sgq_analises_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_aprendizados: {
        Row: {
          arquivo_nome: string
          chave: string
          criado_em: string
          criado_por: string
          desfeito_em: string | null
          desfeito_por: string | null
          documento_id: string
          id: string
          sha256: string | null
        }
        Insert: {
          arquivo_nome: string
          chave: string
          criado_em?: string
          criado_por?: string
          desfeito_em?: string | null
          desfeito_por?: string | null
          documento_id: string
          id?: string
          sha256?: string | null
        }
        Update: {
          arquivo_nome?: string
          chave?: string
          criado_em?: string
          criado_por?: string
          desfeito_em?: string | null
          desfeito_por?: string | null
          documento_id?: string
          id?: string
          sha256?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgq_aprendizados_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_auditoria: {
        Row: {
          detalhes: Json
          documento_id: string | null
          evento: string
          id: string
          ocorrido_em: string
          usuario_id: string | null
          versao_id: string | null
        }
        Insert: {
          detalhes?: Json
          documento_id?: string | null
          evento: string
          id?: string
          ocorrido_em?: string
          usuario_id?: string | null
          versao_id?: string | null
        }
        Update: {
          detalhes?: Json
          documento_id?: string | null
          evento?: string
          id?: string
          ocorrido_em?: string
          usuario_id?: string | null
          versao_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgq_auditoria_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgq_auditoria_versao_id_fkey"
            columns: ["versao_id"]
            isOneToOne: false
            referencedRelation: "sgq_versoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_controle_historico: {
        Row: {
          documento_id: string
          id: string
          obsoleto: boolean
          origem: string
          responsavel_id: string | null
          responsavel_nome: string | null
          usuario_id: string | null
          vigente_desde: string
        }
        Insert: {
          documento_id: string
          id?: string
          obsoleto?: boolean
          origem?: string
          responsavel_id?: string | null
          responsavel_nome?: string | null
          usuario_id?: string | null
          vigente_desde?: string
        }
        Update: {
          documento_id?: string
          id?: string
          obsoleto?: boolean
          origem?: string
          responsavel_id?: string | null
          responsavel_nome?: string | null
          usuario_id?: string | null
          vigente_desde?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgq_controle_historico_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_controles: {
        Row: {
          atualizado_em: string
          atualizado_por: string
          documento_id: string
          obsoleto: boolean
          obsoleto_em: string | null
          obsoleto_motivo: string | null
          periodicidade_meses: number
          responsavel_id: string | null
          responsavel_nome: string | null
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string
          documento_id: string
          obsoleto?: boolean
          obsoleto_em?: string | null
          obsoleto_motivo?: string | null
          periodicidade_meses?: number
          responsavel_id?: string | null
          responsavel_nome?: string | null
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string
          documento_id?: string
          obsoleto?: boolean
          obsoleto_em?: string | null
          obsoleto_motivo?: string | null
          periodicidade_meses?: number
          responsavel_id?: string | null
          responsavel_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgq_controles_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: true
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_decisoes: {
        Row: {
          decidido_em: string
          decisao: string
          id: string
          observacao: string
          responsavel_id: string
          versao_id: string
          vigencia: string | null
        }
        Insert: {
          decidido_em?: string
          decisao: string
          id?: string
          observacao: string
          responsavel_id: string
          versao_id: string
          vigencia?: string | null
        }
        Update: {
          decidido_em?: string
          decisao?: string
          id?: string
          observacao?: string
          responsavel_id?: string
          versao_id?: string
          vigencia?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgq_decisoes_versao_id_fkey"
            columns: ["versao_id"]
            isOneToOne: false
            referencedRelation: "sgq_versoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_documentos: {
        Row: {
          categoria: string
          codigo: string | null
          criado_em: string
          criado_por: string | null
          filial_id: string | null
          id: string
          importacao_id: string | null
          linha_fonte: number | null
          metadados: Json
          titulo: string
          versao_fonte: string | null
        }
        Insert: {
          categoria: string
          codigo?: string | null
          criado_em?: string
          criado_por?: string | null
          filial_id?: string | null
          id?: string
          importacao_id?: string | null
          linha_fonte?: number | null
          metadados?: Json
          titulo: string
          versao_fonte?: string | null
        }
        Update: {
          categoria?: string
          codigo?: string | null
          criado_em?: string
          criado_por?: string | null
          filial_id?: string | null
          id?: string
          importacao_id?: string | null
          linha_fonte?: number | null
          metadados?: Json
          titulo?: string
          versao_fonte?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgq_documentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgq_documentos_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "sgq_importacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_evidencias: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          data: string
          descricao: string
          documento_id: string
          enviado_em: string
          enviado_por: string
          id: string
          tipo: string
          versao_id: string | null
        }
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          data: string
          descricao: string
          documento_id: string
          enviado_em?: string
          enviado_por?: string
          id?: string
          tipo: string
          versao_id?: string | null
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          data?: string
          descricao?: string
          documento_id?: string
          enviado_em?: string
          enviado_por?: string
          id?: string
          tipo?: string
          versao_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sgq_evidencias_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgq_evidencias_versao_id_fkey"
            columns: ["versao_id"]
            isOneToOne: false
            referencedRelation: "sgq_versoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_importacoes: {
        Row: {
          arquivo_base64: string
          criado_em: string
          id: string
          importado_por: string | null
          linhas: Json
          nome_arquivo: string
          sha256: string
        }
        Insert: {
          arquivo_base64: string
          criado_em?: string
          id?: string
          importado_por?: string | null
          linhas: Json
          nome_arquivo: string
          sha256: string
        }
        Update: {
          arquivo_base64?: string
          criado_em?: string
          id?: string
          importado_por?: string | null
          linhas?: Json
          nome_arquivo?: string
          sha256?: string
        }
        Relationships: []
      }
      sgq_leituras: {
        Row: {
          id: string
          lido_em: string
          usuario_id: string
          versao_id: string
        }
        Insert: {
          id?: string
          lido_em?: string
          usuario_id?: string
          versao_id: string
        }
        Update: {
          id?: string
          lido_em?: string
          usuario_id?: string
          versao_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgq_leituras_versao_id_fkey"
            columns: ["versao_id"]
            isOneToOne: false
            referencedRelation: "sgq_versoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_relacoes: {
        Row: {
          criado_em: string
          criado_por: string
          descricao: string
          destino_id: string
          id: string
          origem_id: string
        }
        Insert: {
          criado_em?: string
          criado_por: string
          descricao: string
          destino_id: string
          id?: string
          origem_id: string
        }
        Update: {
          criado_em?: string
          criado_por?: string
          descricao?: string
          destino_id?: string
          id?: string
          origem_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgq_relacoes_destino_id_fkey"
            columns: ["destino_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgq_relacoes_origem_id_fkey"
            columns: ["origem_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_revisao_correcoes: {
        Row: {
          criado_em: string
          documento_id: string
          id: string
          motivo: string
          revisao_anterior: string
          revisao_nova: string
          usuario_id: string | null
          versao_id: string
        }
        Insert: {
          criado_em?: string
          documento_id: string
          id?: string
          motivo: string
          revisao_anterior: string
          revisao_nova: string
          usuario_id?: string | null
          versao_id: string
        }
        Update: {
          criado_em?: string
          documento_id?: string
          id?: string
          motivo?: string
          revisao_anterior?: string
          revisao_nova?: string
          usuario_id?: string | null
          versao_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgq_revisao_correcoes_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sgq_revisao_correcoes_versao_id_fkey"
            columns: ["versao_id"]
            isOneToOne: true
            referencedRelation: "sgq_versoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sgq_versoes: {
        Row: {
          arquivo_nome: string
          arquivo_path: string
          documento_id: string
          enviado_em: string
          enviado_por: string
          id: string
          numero: number
          observacao: string
          revisao: string
          sha256: string
          texto: string
        }
        Insert: {
          arquivo_nome: string
          arquivo_path: string
          documento_id: string
          enviado_em?: string
          enviado_por: string
          id?: string
          numero: number
          observacao?: string
          revisao: string
          sha256: string
          texto?: string
        }
        Update: {
          arquivo_nome?: string
          arquivo_path?: string
          documento_id?: string
          enviado_em?: string
          enviado_por?: string
          id?: string
          numero?: number
          observacao?: string
          revisao?: string
          sha256?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "sgq_versoes_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "sgq_documentos"
            referencedColumns: ["id"]
          },
        ]
      }
      sla_evaluations: {
        Row: {
          avaliado_por: string | null
          classificacao: string | null
          competencia: string
          contract_id: string
          created_at: string
          id: string
          measurement_id: string
          observacoes: string | null
          percentual_glosa: number
          score_total: number
        }
        Insert: {
          avaliado_por?: string | null
          classificacao?: string | null
          competencia: string
          contract_id: string
          created_at?: string
          id?: string
          measurement_id: string
          observacoes?: string | null
          percentual_glosa?: number
          score_total?: number
        }
        Update: {
          avaliado_por?: string | null
          classificacao?: string | null
          competencia?: string
          contract_id?: string
          created_at?: string
          id?: string
          measurement_id?: string
          observacoes?: string | null
          percentual_glosa?: number
          score_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "sla_evaluations_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sla_evaluations_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: true
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      sla_indicators: {
        Row: {
          codigo: string
          descricao: string
          evaluation_id: string
          id: string
          meta: number | null
          nota: number
          observacao: string | null
          peso: number
          realizado: number | null
        }
        Insert: {
          codigo: string
          descricao: string
          evaluation_id: string
          id?: string
          meta?: number | null
          nota?: number
          observacao?: string | null
          peso?: number
          realizado?: number | null
        }
        Update: {
          codigo?: string
          descricao?: string
          evaluation_id?: string
          id?: string
          meta?: number | null
          nota?: number
          observacao?: string | null
          peso?: number
          realizado?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sla_indicators_evaluation_id_fkey"
            columns: ["evaluation_id"]
            isOneToOne: false
            referencedRelation: "sla_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      sst_cipa_mandatos: {
        Row: {
          created_at: string
          criado_por: string | null
          filial_id: string
          fim: string
          id: string
          inicio: string
          observacoes: string
        }
        Insert: {
          created_at?: string
          criado_por?: string | null
          filial_id: string
          fim: string
          id?: string
          inicio: string
          observacoes?: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          filial_id?: string
          fim?: string
          id?: string
          inicio?: string
          observacoes?: string
        }
        Relationships: [
          {
            foreignKeyName: "sst_cipa_mandatos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      sst_cipa_membros: {
        Row: {
          ativo: boolean
          colaborador_id: string
          created_at: string
          id: string
          mandato_id: string
          papel: string
          representacao: string
        }
        Insert: {
          ativo?: boolean
          colaborador_id: string
          created_at?: string
          id?: string
          mandato_id: string
          papel: string
          representacao: string
        }
        Update: {
          ativo?: boolean
          colaborador_id?: string
          created_at?: string
          id?: string
          mandato_id?: string
          papel?: string
          representacao?: string
        }
        Relationships: [
          {
            foreignKeyName: "sst_cipa_membros_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sst_cipa_membros_mandato_id_fkey"
            columns: ["mandato_id"]
            isOneToOne: false
            referencedRelation: "sst_cipa_mandatos"
            referencedColumns: ["id"]
          },
        ]
      }
      sst_cipa_reunioes: {
        Row: {
          ata: string
          created_at: string
          data: string
          id: string
          mandato_id: string
          pauta: string
          realizada: boolean
          tipo: string
        }
        Insert: {
          ata?: string
          created_at?: string
          data: string
          id?: string
          mandato_id: string
          pauta?: string
          realizada?: boolean
          tipo?: string
        }
        Update: {
          ata?: string
          created_at?: string
          data?: string
          id?: string
          mandato_id?: string
          pauta?: string
          realizada?: boolean
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "sst_cipa_reunioes_mandato_id_fkey"
            columns: ["mandato_id"]
            isOneToOne: false
            referencedRelation: "sst_cipa_mandatos"
            referencedColumns: ["id"]
          },
        ]
      }
      sst_dds: {
        Row: {
          conduzido_por: string
          conteudo: string
          created_at: string
          criado_por: string | null
          data: string
          encerrado: boolean
          filial_id: string
          id: string
          tema: string
          token: string
        }
        Insert: {
          conduzido_por?: string
          conteudo?: string
          created_at?: string
          criado_por?: string | null
          data?: string
          encerrado?: boolean
          filial_id: string
          id?: string
          tema: string
          token?: string
        }
        Update: {
          conduzido_por?: string
          conteudo?: string
          created_at?: string
          criado_por?: string | null
          data?: string
          encerrado?: boolean
          filial_id?: string
          id?: string
          tema?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "sst_dds_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      sst_dds_evidencias: {
        Row: {
          arquivo_path: string
          created_at: string
          dds_id: string
          enviado_por: string | null
          id: string
          legenda: string
          nome: string
          tipo: string
        }
        Insert: {
          arquivo_path: string
          created_at?: string
          dds_id: string
          enviado_por?: string | null
          id?: string
          legenda?: string
          nome?: string
          tipo?: string
        }
        Update: {
          arquivo_path?: string
          created_at?: string
          dds_id?: string
          enviado_por?: string | null
          id?: string
          legenda?: string
          nome?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "sst_dds_evidencias_dds_id_fkey"
            columns: ["dds_id"]
            isOneToOne: false
            referencedRelation: "sst_dds"
            referencedColumns: ["id"]
          },
        ]
      }
      sst_dds_presencas: {
        Row: {
          assinatura_ip: string | null
          assinatura_png: string | null
          assinatura_sha256: string | null
          colaborador_id: string
          dds_id: string
          id: string
          origem: string
          registrado_em: string
        }
        Insert: {
          assinatura_ip?: string | null
          assinatura_png?: string | null
          assinatura_sha256?: string | null
          colaborador_id: string
          dds_id: string
          id?: string
          origem?: string
          registrado_em?: string
        }
        Update: {
          assinatura_ip?: string | null
          assinatura_png?: string | null
          assinatura_sha256?: string | null
          colaborador_id?: string
          dds_id?: string
          id?: string
          origem?: string
          registrado_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "sst_dds_presencas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sst_dds_presencas_dds_id_fkey"
            columns: ["dds_id"]
            isOneToOne: false
            referencedRelation: "sst_dds"
            referencedColumns: ["id"]
          },
        ]
      }
      sst_ocorrencias: {
        Row: {
          acao_id: string | null
          agente_causador: string | null
          cat_numero: string | null
          causa: string
          colaborador_id: string | null
          created_at: string
          criado_por: string | null
          descricao: string
          dias_afastado: number
          dias_debitados: number
          filial_id: string
          hora: string | null
          id: string
          local: string
          ocorrido_em: string
          parte_corpo: string | null
          status: string
          tipo: string
          updated_at: string
        }
        Insert: {
          acao_id?: string | null
          agente_causador?: string | null
          cat_numero?: string | null
          causa?: string
          colaborador_id?: string | null
          created_at?: string
          criado_por?: string | null
          descricao: string
          dias_afastado?: number
          dias_debitados?: number
          filial_id: string
          hora?: string | null
          id?: string
          local?: string
          ocorrido_em: string
          parte_corpo?: string | null
          status?: string
          tipo: string
          updated_at?: string
        }
        Update: {
          acao_id?: string | null
          agente_causador?: string | null
          cat_numero?: string | null
          causa?: string
          colaborador_id?: string | null
          created_at?: string
          criado_por?: string | null
          descricao?: string
          dias_afastado?: number
          dias_debitados?: number
          filial_id?: string
          hora?: string | null
          id?: string
          local?: string
          ocorrido_em?: string
          parte_corpo?: string | null
          status?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sst_ocorrencias_acao_id_fkey"
            columns: ["acao_id"]
            isOneToOne: false
            referencedRelation: "sgg_acoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sst_ocorrencias_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sst_ocorrencias_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      sst_ocorrencias_historico: {
        Row: {
          acao: string
          antes: Json | null
          depois: Json | null
          em: string
          id: number
          ocorrencia_id: string
          usuario: string | null
        }
        Insert: {
          acao: string
          antes?: Json | null
          depois?: Json | null
          em?: string
          id?: number
          ocorrencia_id: string
          usuario?: string | null
        }
        Update: {
          acao?: string
          antes?: Json | null
          depois?: Json | null
          em?: string
          id?: number
          ocorrencia_id?: string
          usuario?: string | null
        }
        Relationships: []
      }
      supplier_bm_comparisons: {
        Row: {
          created_at: string
          created_by: string
          file_name: string
          id: string
          measurement_id: string
          report: Json
          sheet_name: string
        }
        Insert: {
          created_at?: string
          created_by: string
          file_name: string
          id?: string
          measurement_id: string
          report: Json
          sheet_name: string
        }
        Update: {
          created_at?: string
          created_by?: string
          file_name?: string
          id?: string
          measurement_id?: string
          report?: Json
          sheet_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_bm_comparisons_measurement_id_fkey"
            columns: ["measurement_id"]
            isOneToOne: false
            referencedRelation: "measurements"
            referencedColumns: ["id"]
          },
        ]
      }
      tabela_visoes: {
        Row: {
          autor_nome: string | null
          compartilhada: boolean
          created_at: string
          estado: Json
          id: string
          nome: string
          tabela: string
          user_id: string
        }
        Insert: {
          autor_nome?: string | null
          compartilhada?: boolean
          created_at?: string
          estado?: Json
          id?: string
          nome: string
          tabela: string
          user_id?: string
        }
        Update: {
          autor_nome?: string | null
          compartilhada?: boolean
          created_at?: string
          estado?: Json
          id?: string
          nome?: string
          tabela?: string
          user_id?: string
        }
        Relationships: []
      }
      telemetria_alertas: {
        Row: {
          ativo: boolean
          categoria: string
          codigo: string
          created_at: string
          descricao: string | null
          gravidade: string
          id: string
          nome: string
          ordem: number
          parametro: string | null
          pontos: number
        }
        Insert: {
          ativo?: boolean
          categoria: string
          codigo: string
          created_at?: string
          descricao?: string | null
          gravidade: string
          id?: string
          nome: string
          ordem?: number
          parametro?: string | null
          pontos?: number
        }
        Update: {
          ativo?: boolean
          categoria?: string
          codigo?: string
          created_at?: string
          descricao?: string | null
          gravidade?: string
          id?: string
          nome?: string
          ordem?: number
          parametro?: string | null
          pontos?: number
        }
        Relationships: []
      }
      telemetria_config: {
        Row: {
          id: boolean
          janela_dias: number
          powerfleet_classificacoes: Json
        }
        Insert: {
          id?: boolean
          janela_dias?: number
          powerfleet_classificacoes?: Json
        }
        Update: {
          id?: boolean
          janela_dias?: number
          powerfleet_classificacoes?: Json
        }
        Relationships: []
      }
      telemetria_consequencias: {
        Row: {
          ativo: boolean
          descricao: string | null
          gravidade: string
          id: string
          medida: string
          prazo_dias: number
          reincidencia: number
          responsavel: string
        }
        Insert: {
          ativo?: boolean
          descricao?: string | null
          gravidade: string
          id?: string
          medida: string
          prazo_dias?: number
          reincidencia: number
          responsavel: string
        }
        Update: {
          ativo?: boolean
          descricao?: string | null
          gravidade?: string
          id?: string
          medida?: string
          prazo_dias?: number
          reincidencia?: number
          responsavel?: string
        }
        Relationships: []
      }
      telemetria_ocorrencias: {
        Row: {
          alerta_id: string
          colaborador_id: string | null
          created_at: string
          criado_por: string | null
          evidencia_api: Json | null
          externo_id: string | null
          filial_id: string
          id: string
          local: string | null
          medida_sugerida: string | null
          motorista: string
          ocorrido_em: string
          origem: string
          placa: string
          prazo_em: string | null
          reincidencia: number | null
          responsavel: string | null
          status: string
          valor_medido: string | null
          veiculo_id: string | null
        }
        Insert: {
          alerta_id: string
          colaborador_id?: string | null
          created_at?: string
          criado_por?: string | null
          evidencia_api?: Json | null
          externo_id?: string | null
          filial_id: string
          id?: string
          local?: string | null
          medida_sugerida?: string | null
          motorista: string
          ocorrido_em: string
          origem?: string
          placa: string
          prazo_em?: string | null
          reincidencia?: number | null
          responsavel?: string | null
          status?: string
          valor_medido?: string | null
          veiculo_id?: string | null
        }
        Update: {
          alerta_id?: string
          colaborador_id?: string | null
          created_at?: string
          criado_por?: string | null
          evidencia_api?: Json | null
          externo_id?: string | null
          filial_id?: string
          id?: string
          local?: string | null
          medida_sugerida?: string | null
          motorista?: string
          ocorrido_em?: string
          origem?: string
          placa?: string
          prazo_em?: string | null
          reincidencia?: number | null
          responsavel?: string | null
          status?: string
          valor_medido?: string | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "telemetria_ocorrencias_alerta_id_fkey"
            columns: ["alerta_id"]
            isOneToOne: false
            referencedRelation: "telemetria_alertas"
            referencedColumns: ["id"]
          },
        ]
      }
      telemetria_politica_aceites: {
        Row: {
          aceito_em: string
          cpf: string
          filial_id: string | null
          id: string
          nome: string
          user_id: string
          versao: string
        }
        Insert: {
          aceito_em?: string
          cpf: string
          filial_id?: string | null
          id?: string
          nome: string
          user_id: string
          versao: string
        }
        Update: {
          aceito_em?: string
          cpf?: string
          filial_id?: string | null
          id?: string
          nome?: string
          user_id?: string
          versao?: string
        }
        Relationships: []
      }
      telemetria_politica_links: {
        Row: {
          assinado_cpf: string | null
          assinado_em: string | null
          assinado_ip: string | null
          assinado_nome: string | null
          created_at: string
          criado_por: string | null
          expira_em: string
          filial_id: string | null
          id: string
          motorista_nome: string
          revogado_em: string | null
          telefone: string | null
          token: string
          versao: string
        }
        Insert: {
          assinado_cpf?: string | null
          assinado_em?: string | null
          assinado_ip?: string | null
          assinado_nome?: string | null
          created_at?: string
          criado_por?: string | null
          expira_em: string
          filial_id?: string | null
          id?: string
          motorista_nome: string
          revogado_em?: string | null
          telefone?: string | null
          token: string
          versao: string
        }
        Update: {
          assinado_cpf?: string | null
          assinado_em?: string | null
          assinado_ip?: string | null
          assinado_nome?: string | null
          created_at?: string
          criado_por?: string | null
          expira_em?: string
          filial_id?: string | null
          id?: string
          motorista_nome?: string
          revogado_em?: string | null
          telefone?: string | null
          token?: string
          versao?: string
        }
        Relationships: []
      }
      telemetria_tratativas: {
        Row: {
          autor: string
          created_at: string
          descricao: string
          id: string
          medida: string
          ocorrencia_id: string
          status_apos: string
        }
        Insert: {
          autor?: string
          created_at?: string
          descricao: string
          id?: string
          medida: string
          ocorrencia_id: string
          status_apos: string
        }
        Update: {
          autor?: string
          created_at?: string
          descricao?: string
          id?: string
          medida?: string
          ocorrencia_id?: string
          status_apos?: string
        }
        Relationships: [
          {
            foreignKeyName: "telemetria_tratativas_ocorrencia_id_fkey"
            columns: ["ocorrencia_id"]
            isOneToOne: false
            referencedRelation: "telemetria_ocorrencias"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_attachments: {
        Row: {
          change_id: string | null
          created_at: string
          created_by: string | null
          id: string
          legenda: string | null
          mime: string | null
          momento: string | null
          storage_path: string
          ticket_id: string | null
          url_origem: string | null
        }
        Insert: {
          change_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          legenda?: string | null
          mime?: string | null
          momento?: string | null
          storage_path: string
          ticket_id?: string | null
          url_origem?: string | null
        }
        Update: {
          change_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          legenda?: string | null
          mime?: string | null
          momento?: string | null
          storage_path?: string
          ticket_id?: string | null
          url_origem?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ticket_attachments_change_id_fkey"
            columns: ["change_id"]
            isOneToOne: false
            referencedRelation: "ticket_changes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ticket_attachments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_changes: {
        Row: {
          aplicado_por: string | null
          aprovado_por: string | null
          arquivos_alterados: string[] | null
          branch: string | null
          commit_anterior: string | null
          commit_sha: string | null
          created_at: string
          diff_resumo: string | null
          flag_chave: string | null
          id: string
          pr_url: string | null
          revert_solicitado_em: string | null
          revertido_em: string | null
          rollback_disponivel: boolean
          ticket_id: string
        }
        Insert: {
          aplicado_por?: string | null
          aprovado_por?: string | null
          arquivos_alterados?: string[] | null
          branch?: string | null
          commit_anterior?: string | null
          commit_sha?: string | null
          created_at?: string
          diff_resumo?: string | null
          flag_chave?: string | null
          id?: string
          pr_url?: string | null
          revert_solicitado_em?: string | null
          revertido_em?: string | null
          rollback_disponivel?: boolean
          ticket_id: string
        }
        Update: {
          aplicado_por?: string | null
          aprovado_por?: string | null
          arquivos_alterados?: string[] | null
          branch?: string | null
          commit_anterior?: string | null
          commit_sha?: string | null
          created_at?: string
          diff_resumo?: string | null
          flag_chave?: string | null
          id?: string
          pr_url?: string | null
          revert_solicitado_em?: string | null
          revertido_em?: string | null
          rollback_disponivel?: boolean
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_changes_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_conversations: {
        Row: {
          anexos: Json | null
          autor_id: string
          conteudo: string
          created_at: string
          id: string
          papel: string
          ticket_id: string | null
        }
        Insert: {
          anexos?: Json | null
          autor_id?: string
          conteudo: string
          created_at?: string
          id?: string
          papel: string
          ticket_id?: string | null
        }
        Update: {
          anexos?: Json | null
          autor_id?: string
          conteudo?: string
          created_at?: string
          id?: string
          papel?: string
          ticket_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ticket_conversations_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_events: {
        Row: {
          acao: string
          ator_id: string | null
          ator_tipo: string
          created_at: string
          detalhe: Json | null
          id: number
          ticket_id: string
        }
        Insert: {
          acao: string
          ator_id?: string | null
          ator_tipo: string
          created_at?: string
          detalhe?: Json | null
          id?: never
          ticket_id: string
        }
        Update: {
          acao?: string
          ator_id?: string | null
          ator_tipo?: string
          created_at?: string
          detalhe?: Json | null
          id?: never
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_events_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          area: string
          auto_aplicavel: boolean
          autor_id: string
          confianca_risco: number | null
          created_at: string
          criterios_aceite: string[]
          descricao: string | null
          execucao_tipo: string | null
          id: string
          justificativa_risco: string | null
          motivos_portao: string[] | null
          parent_ticket_id: string | null
          prioridade: string
          protocolo: string
          risco: string | null
          sla_prazo: string | null
          spec: Json | null
          status: string
          tela_rota: string | null
          tipo: string
          titulo: string
          updated_at: string
        }
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          area: string
          auto_aplicavel?: boolean
          autor_id?: string
          confianca_risco?: number | null
          created_at?: string
          criterios_aceite?: string[]
          descricao?: string | null
          execucao_tipo?: string | null
          id?: string
          justificativa_risco?: string | null
          motivos_portao?: string[] | null
          parent_ticket_id?: string | null
          prioridade?: string
          protocolo?: string
          risco?: string | null
          sla_prazo?: string | null
          spec?: Json | null
          status?: string
          tela_rota?: string | null
          tipo: string
          titulo: string
          updated_at?: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          area?: string
          auto_aplicavel?: boolean
          autor_id?: string
          confianca_risco?: number | null
          created_at?: string
          criterios_aceite?: string[]
          descricao?: string | null
          execucao_tipo?: string | null
          id?: string
          justificativa_risco?: string | null
          motivos_portao?: string[] | null
          parent_ticket_id?: string | null
          prioridade?: string
          protocolo?: string
          risco?: string | null
          sla_prazo?: string | null
          spec?: Json | null
          status?: string
          tela_rota?: string | null
          tipo?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tickets_parent_ticket_id_fkey"
            columns: ["parent_ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_webhook_events: {
        Row: {
          delivery_id: string
          event: string
          id: string
          payload: Json
          processed_at: string | null
          processing_error: string | null
          proxima_tentativa: string
          received_at: string
          tentativas: number
        }
        Insert: {
          delivery_id: string
          event: string
          id?: string
          payload: Json
          processed_at?: string | null
          processing_error?: string | null
          proxima_tentativa?: string
          received_at?: string
          tentativas?: number
        }
        Update: {
          delivery_id?: string
          event?: string
          id?: string
          payload?: Json
          processed_at?: string | null
          processing_error?: string | null
          proxima_tentativa?: string
          received_at?: string
          tentativas?: number
        }
        Relationships: []
      }
    }
    Views: {
      qqp_balances: {
        Row: {
          contract_id: string | null
          descricao: string | null
          linha: string | null
          preco_unitario: number | null
          qqp_item_id: string | null
          qtd_medida: number | null
          qtd_saldo: number | null
          qtd_total: number | null
          unidade: string | null
          valor_medido: number | null
        }
        Insert: {
          contract_id?: string | null
          descricao?: string | null
          linha?: string | null
          preco_unitario?: number | null
          qqp_item_id?: string | null
          qtd_medida?: never
          qtd_saldo?: never
          qtd_total?: never
          unidade?: string | null
          valor_medido?: never
        }
        Update: {
          contract_id?: string | null
          descricao?: string | null
          linha?: string | null
          preco_unitario?: number | null
          qqp_item_id?: string | null
          qtd_medida?: never
          qtd_saldo?: never
          qtd_total?: never
          unidade?: string | null
          valor_medido?: never
        }
        Relationships: [
          {
            foreignKeyName: "qqp_items_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_folha_competencias: {
        Row: {
          competencia: string | null
          created_at: string | null
          data_fechamento: string | null
          empresa: string | null
          encerrada_em: string | null
          etapa: string | null
          fechada_em: string | null
          fechada_por: string | null
          id: string | null
          observacoes: string | null
        }
        Insert: {
          competencia?: string | null
          created_at?: string | null
          data_fechamento?: string | null
          empresa?: string | null
          encerrada_em?: string | null
          etapa?: string | null
          fechada_em?: string | null
          fechada_por?: string | null
          id?: string | null
          observacoes?: never
        }
        Update: {
          competencia?: string | null
          created_at?: string | null
          data_fechamento?: string | null
          empresa?: string | null
          encerrada_em?: string | null
          etapa?: string | null
          fechada_em?: string | null
          fechada_por?: string | null
          id?: string | null
          observacoes?: never
        }
        Relationships: []
      }
      v_budget_vs_actual: {
        Row: {
          ajustes: number | null
          budget_id: string | null
          classe_custo_codigo: string | null
          contract_id: string | null
          cost_center_code: string | null
          desvio: number | null
          desvio_pct: number | null
          month: number | null
          orcado: number | null
          realizado: number | null
          realizado_manual: number | null
          realizado_medicao: number | null
          year: number | null
        }
        Relationships: []
      }
      vw_rp_abastecimento_avaliacao: {
        Row: {
          abastecimento_id: string | null
          acao_requerida: string | null
          achados: Json | null
          alcada: string | null
          avaliacao_id: string | null
          avaliado_em: string | null
          bloqueia_custo: boolean | null
          classe_risco: string | null
          colaborador_id: string | null
          combustivel: string | null
          confianca: number | null
          data: string | null
          decisao: string | null
          engine_version: string | null
          features_snapshot_id: string | null
          filial_id: string | null
          km: number | null
          litros: number | null
          motorista: string | null
          nf_numero: string | null
          placa: string | null
          posto: string | null
          posto_id: string | null
          prazo_sla_horas: number | null
          preco_litro: number | null
          preco_referencia: Json | null
          score: number | null
          valor_total: number | null
          veiculo_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_abastecimentos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "sgg_colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimentos_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimentos_posto_id_fkey"
            columns: ["posto_id"]
            isOneToOne: false
            referencedRelation: "frota_postos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_abastecimentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "manut_veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rp_avaliacoes_features_snapshot_id_fkey"
            columns: ["features_snapshot_id"]
            isOneToOne: false
            referencedRelation: "rp_features_snapshot"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      abastecimento_ajustar: {
        Args: {
          _combustivel: string
          _confianca: string
          _excluir: boolean
          _id: string
          _litros: number
          _motivo: string
          _regra: string
          _valor: number
        }
        Returns: string
      }
      abastecimento_aplicar_ajuste_interno: {
        Args: {
          _automatica: boolean
          _combustivel: string
          _confianca: string
          _excluir: boolean
          _id: string
          _litros: number
          _motivo: string
          _regra: string
          _usuario: string
          _valor: number
        }
        Returns: string
      }
      abastecimento_corrigir_pela_fatura: {
        Args: {
          _id: string
          _km: number
          _litros: number
          _motivo: string
          _valor: number
        }
        Returns: string
      }
      abastecimento_decidir_exclusao: {
        Args: { _aprovar: boolean; _motivo: string; _pedido: string }
        Returns: string
      }
      abastecimento_definir_diesel_placa: {
        Args: { _motivo: string; _placa: string; _produto: string }
        Returns: number
      }
      abastecimento_desfazer_ajuste: {
        Args: { _ajuste: string }
        Returns: undefined
      }
      abastecimento_editar_km_combustivel_fatura: {
        Args: {
          _combustivel: string
          _item: string
          _km: number
          _motivo: string
        }
        Returns: Json
      }
      abastecimento_editar_linha_fatura: {
        Args: {
          _item: string
          _motivo: string
          _placa: string
          _quantidade: number
          _unidade: string
          _valor: number
        }
        Returns: Json
      }
      abastecimento_lancar_pela_fatura: {
        Args: { _itens: string[] }
        Returns: Json
      }
      abastecimento_manter: {
        Args: { _id: string; _motivo: string }
        Returns: string
      }
      abastecimento_padronizar_produtos: { Args: never; Returns: number }
      abastecimento_pode_ajustar: {
        Args: { _filial: string; _u: string }
        Returns: boolean
      }
      abastecimento_solicitar_exclusao_conferencia: {
        Args: {
          _abastecimento: string
          _fatura: string
          _motivo: string
          _usuario: string
        }
        Returns: string
      }
      abastecimento_validar_pela_fatura: {
        Args: {
          _id: string
          _km: number
          _litros: number
          _motivo: string
          _valor: number
        }
        Returns: string
      }
      accept_pending_invites: { Args: never; Returns: number }
      advance_measurement_status: {
        Args: {
          _measurement_id: string
          _motivo?: string
          _to: Database["public"]["Enums"]["measurement_status"]
        }
        Returns: Database["public"]["Enums"]["measurement_status"]
      }
      alerta_abastecimento_cupom: {
        Args: { _alerta: string; _conferencia: Json }
        Returns: undefined
      }
      alerta_abastecimento_status: {
        Args: { _alerta: string; _nota: string; _status: string }
        Returns: string
      }
      apply_contract_readjustment: {
        Args: {
          _contract_id: string
          _data_aplicacao: string
          _indice: string
          _observacoes?: string
          _percentual: number
        }
        Returns: number
      }
      billing_planned_dates: {
        Args: {
          _comp: string
          _dia_corte: number
          _dia_nf: number
          _dias_nf: number
          _prazo: number
        }
        Returns: {
          bmm_previsto: string
          nf_prevista: string
          periodo_fim: string
          periodo_inicio: string
          vencimento: string
        }[]
      }
      can_fiscal_review_measurement: {
        Args: { _measurement_id: string; _user_id: string }
        Returns: boolean
      }
      chamado_atende: { Args: { _setor: string; _u: string }; Returns: boolean }
      chamado_config_pode: { Args: { _u: string }; Returns: boolean }
      chamado_interno: { Args: { _u: string }; Returns: boolean }
      chamado_mudar_status: {
        Args: { _id: string; _motivo: string; _para: string }
        Returns: string
      }
      chamado_somar_horas_uteis: {
        Args: { _de: string; _horas: number }
        Returns: string
      }
      chamados_encerrar_automatico: { Args: never; Returns: number }
      chassi_norm: { Args: { _s: string }; Returns: string }
      classify_sla: {
        Args: { _contract: string; _score: number }
        Returns: {
          glosa_pct: number
          label: string
        }[]
      }
      colaborador_por_nome: { Args: { _nome: string }; Returns: string }
      confirm_complete_measurement_import: {
        Args: { _review_id: string }
        Returns: Json
      }
      confirmar_km_abastecimento: {
        Args: { _abastecimento: string; _motivo: string }
        Returns: number
      }
      consistencia_atualizar: { Args: never; Returns: Json }
      contrato_filial_ok: {
        Args: { _contract: string; _filial: string; _u: string }
        Returns: boolean
      }
      contrato_na_filial: {
        Args: { _contract: string; _u: string }
        Returns: boolean
      }
      corrigir_km_veiculo: {
        Args: { _km: number; _motivo: string; _veiculo: string }
        Returns: undefined
      }
      corrigir_placa_abastecimentos: {
        Args: { _correta: string; _motivo: string; _origem: string }
        Returns: number
      }
      create_organization: {
        Args: { _branch_name?: string; _document?: string; _name: string }
        Returns: string
      }
      ctrl_auditoria_resumo: {
        Args: { _entidade: string; _linha: Json }
        Returns: Json
      }
      ctrl_consultar_integridade: {
        Args: { _importacao: string }
        Returns: Json
      }
      ctrl_consultar_notificacoes: {
        Args: { _limite?: number }
        Returns: {
          acao: string
          alerta_id: string
          autor_id: string
          autor_nome: string
          depois: Json
          id: string
          importacao_id: string
          modulo: string
          nome_arquivo: string
          ocorreu_em: string
          total: number
        }[]
      }
      ctrl_registrar_exportacao: {
        Args: {
          _evento: string
          _formato: string
          _importacao: string
          _origem: string
          _quantidade: number
          _titulo: string
        }
        Returns: undefined
      }
      ctrl_registrar_revisao: {
        Args: {
          _alerta: string
          _importacao: string
          _justificativa: string
          _responsavel: string
          _status: string
          _versao: number
        }
        Returns: string
      }
      dashboard_sinergia: {
        Args: never
        Returns: {
          corridas: number
          despesas: number
          glosa: number
          itens: number
          measurement_id: string
          rateio: number
        }[]
      }
      decide_bm_send: {
        Args: { _aprovar: boolean; _measurement_id: string; _motivo?: string }
        Returns: string
      }
      decidir_salto_km: {
        Args: { _aplicar: boolean; _motivo: string; _salto: string }
        Returns: undefined
      }
      definir_filial_ativa: { Args: { _filial: string }; Returns: string }
      desfazer_correcao_placa: { Args: { _origem: string }; Returns: number }
      desfazer_vinculo_nome: { Args: { _nome: string }; Returns: number }
      e_motorista: { Args: { _u: string }; Returns: boolean }
      e_rh: { Args: { _u: string }; Returns: boolean }
      ehcombustivel_sql_ok: { Args: { _p: string }; Returns: boolean }
      epi_buscar_colaborador_ficha: {
        Args: { _cpf: string; _matricula: string; _nome: string }
        Returns: {
          admissao: string
          ativo: boolean
          contract_id: string
          cpf: string
          empresa: string
          filial_id: string
          funcao: string
          id: string
          matricula: string
          nome: string
          por: string
          telefone: string
          tomador: string
        }[]
      }
      epi_colab_ok: { Args: { _colab: string }; Returns: boolean }
      epi_completar_colaborador: {
        Args: {
          _admissao: string
          _cpf: string
          _funcao: string
          _id: string
          _matricula: string
        }
        Returns: string[]
      }
      epi_conferir_cas: { Args: never; Returns: number }
      epi_decidir_solicitacao: {
        Args: { _aprovar: boolean; _id: string; _motivo?: string }
        Returns: string[]
      }
      epi_link_assinatura: {
        Args: { _colaborador_id: string; _contato?: string; _dias?: number }
        Returns: {
          assinado_documento: string | null
          assinado_em: string | null
          assinado_nome: string | null
          assinatura_png: string | null
          colaborador_id: string
          contato: string | null
          conteudo_hash: string | null
          criado_em: string
          criado_por: string | null
          entregas: string[]
          expira_em: string
          id: string
          ip: string | null
          nome: string
          revogado_em: string | null
          revogado_por: string | null
          token: string
          user_agent: string | null
        }
        SetofOptions: {
          from: "*"
          to: "epi_assinaturas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      epi_nome_usuario: { Args: never; Returns: string }
      epi_recalcular_item: {
        Args: { _antes: number; _item_id: string; _origem: string }
        Returns: number
      }
      epi_recalcular_trocas: { Args: never; Returns: number }
      epi_registrar_devolucao: {
        Args: {
          _data: string
          _entrega: string
          _motivo: string
          _reutilizavel: boolean
        }
        Returns: undefined
      }
      estornar_periodo_locacao: {
        Args: { p_id: string; p_motivo: string }
        Returns: undefined
      }
      filiais_efetivas: { Args: { _u: string }; Returns: string[] }
      filiais_permitidas: { Args: { _u: string }; Returns: string[] }
      filial_filtro: { Args: { _u: string }; Returns: string }
      filial_padrao: { Args: { _u: string }; Returns: string }
      filial_visivel: {
        Args: { _filial: string; _u: string }
        Returns: boolean
      }
      fin_financ_confirmar_importacao: {
        Args: { _importacao: string; _p: Json }
        Returns: string
      }
      fin_financ_evento: {
        Args: {
          _contrato: string
          _dados?: Json
          _descricao: string
          _tipo: string
        }
        Returns: undefined
      }
      fin_financ_veiculo_por_chassi: {
        Args: { _chassi: string; _placa: string }
        Returns: string
      }
      fin_trocar_saldos_iniciais: {
        Args: { _bancos: Json; _empresa: string }
        Returns: undefined
      }
      finance_monthly: {
        Args: never
        Returns: {
          bruto: number
          contract_id: string
          glosa: number
          glosa_sla: number
          liquido: number
          mes: string
          qtd: number
          status: Database["public"]["Enums"]["measurement_status"]
        }[]
      }
      flag_ligada: { Args: { _chave: string }; Returns: boolean }
      folha_mudar_etapa: {
        Args: { _competencia: string; _etapa: string; _motivo?: string }
        Returns: undefined
      }
      frota_pode_editar: { Args: { _user_id: string }; Returns: boolean }
      generate_billing_cycles: {
        Args: { _competencia: string }
        Returns: number
      }
      generate_billing_cycles_system: {
        Args: { _competencia: string }
        Returns: number
      }
      gestor_can_view_profile: {
        Args: { _target: string; _viewer: string }
        Returns: boolean
      }
      get_contract_rules: { Args: { _contract: string }; Returns: Json }
      get_user_roles: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"][]
      }
      has_org_role: {
        Args: {
          _org: string
          _role: Database["public"]["Enums"]["org_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_complete_measurement: {
        Args: { _allocations: Json; _items: Json; _measurement_id: string }
        Returns: Json
      }
      import_formula_zero_supplier_closing: {
        Args: {
          _expenses: Json
          _glosa: number
          _measurement_id: string
          _services: Json
        }
        Returns: Json
      }
      importar_bmm_historico: {
        Args: {
          _arquivo: string
          _bm_numero: string
          _competencia: string
          _contract_id: string
          _itens: Json
          _periodo_fim: string
          _periodo_inicio: string
        }
        Returns: string
      }
      importar_fatura_locacao: {
        Args: { p_confirmacoes?: Json; p_contract: string; p_itens: Json }
        Returns: number
      }
      importar_fatura_posto: {
        Args: { p_fatura: Json; p_itens: Json }
        Returns: Json
      }
      importar_relatorio_locacao: {
        Args: {
          p_aliases: Json
          p_import: Json
          p_itens: Json
          p_liberar: Json
        }
        Returns: Json
      }
      is_master: { Args: { _u: string }; Returns: boolean }
      is_org_admin: { Args: { _org: string }; Returns: boolean }
      km_limite_salto: { Args: never; Returns: number }
      km_ultimo_valido: {
        Args: { _ate?: string; _exceto?: string; _veiculo: string }
        Returns: number
      }
      manut_brl: { Args: { _v: number }; Returns: string }
      manut_interno: { Args: never; Returns: boolean }
      manut_lavagem_aplicar: {
        Args: {
          _aprovar: boolean
          _aut: string
          _data: string
          _ip: string
          _motivo: string
        }
        Returns: string
      }
      manut_lavagem_decidir: {
        Args: {
          _aprovar: boolean
          _data: string
          _motivo: string
          _solicitacao: string
        }
        Returns: string
      }
      manut_mover_solicitacao: {
        Args: { _etapa: string; _id: string; _nota: string }
        Returns: undefined
      }
      manut_nota_solicitacao: {
        Args: { _id: string; _nota: string }
        Returns: undefined
      }
      manut_os_aprovar_orcamentos: {
        Args: { _justificativa: string; _os: string; _selecao: Json }
        Returns: string
      }
      manut_os_cadastro_aprender: { Args: { _itens: Json }; Returns: number }
      manut_os_decidir_duplicada: {
        Args: {
          _cancelar: boolean
          _mantida: string
          _motivo: string
          _os: string
        }
        Returns: string
      }
      manut_os_desfazer_duplicada: {
        Args: { _registro: string }
        Returns: undefined
      }
      manut_os_escolher_orcamento: {
        Args: {
          _copiar_itens?: boolean
          _justificativa: string
          _orcamento: string
        }
        Returns: string
      }
      manut_os_fornecedor_aprender_nf: {
        Args: { _dados: Json; _nome: string }
        Returns: undefined
      }
      manut_os_link_assinatura: {
        Args: {
          _contato?: string
          _dias?: number
          _nome: string
          _os_id: string
          _papel: string
        }
        Returns: {
          assinado_documento: string | null
          assinado_em: string | null
          assinado_nome: string | null
          assinatura_png: string | null
          contato: string | null
          conteudo_hash: string | null
          criado_em: string
          criado_por: string | null
          expira_em: string
          id: string
          ip: string | null
          nome: string
          os_id: string
          papel: string
          revogado_em: string | null
          revogado_por: string | null
          token: string
          user_agent: string | null
        }
        SetofOptions: {
          from: "*"
          to: "manut_os_assinaturas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      manut_os_orc_bruto_sel: {
        Args: {
          _itens: Json
          _pecas: number
          _sel: number[]
          _servicos: number
        }
        Returns: number
      }
      manut_os_para_esteira: { Args: { _os: string }; Returns: string }
      manut_os_reuso_aplicar: {
        Args: {
          _automatica: boolean
          _decisao: string
          _justificativa: string
          _motivos: Json
          _origem: string
          _os: string
        }
        Returns: Json
      }
      manut_os_reuso_descartar: {
        Args: {
          _decisao: string
          _justificativa: string
          _motivos: Json
          _origem: string
          _os: string
        }
        Returns: Json
      }
      manut_os_reuso_pode: { Args: { _os: string }; Returns: boolean }
      manut_qr_consumir_verificacao: {
        Args: { _contrato: string; _hash: string; _id: string; _qr: string }
        Returns: {
          expira_em: string
          token: string
        }[]
      }
      manut_qr_garantir_tokens: { Args: never; Returns: number }
      manut_reuso_chave: {
        Args: { _modelo: string; _planos: string[] }
        Returns: string
      }
      manut_robos_limpar_teste: { Args: { _prefixo: string }; Returns: number }
      minha_visao_filial: { Args: never; Returns: Json }
      motorista_lancar_abastecimento: {
        Args: {
          _combustivel: string
          _data: string
          _fotos: string[]
          _km: number
          _litros: number
          _placa: string
          _posto: string
          _valor: number
        }
        Returns: string
      }
      motorista_solicitar_manutencao: {
        Args: {
          _categoria: string
          _descricao: string
          _foto: string
          _km: number
          _placa: string
        }
        Returns: string
      }
      my_branch_ids: { Args: never; Returns: string[] }
      my_contract_ids: { Args: never; Returns: string[] }
      my_is_manager: { Args: never; Returns: boolean }
      my_measurement_ids: { Args: never; Returns: string[] }
      my_org_id: { Args: never; Returns: string }
      my_org_ids: { Args: never; Returns: string[] }
      nada_consta_assinar_quitacao: {
        Args: { _competencia: string; _contract: string }
        Returns: Json
      }
      nada_consta_emitir: {
        Args: { _competencia: string; _contract: string; _motivo?: string }
        Returns: string
      }
      nada_consta_montar: {
        Args: {
          _competencia: string
          _contract: string
          _motivo: string
          _origem: string
          _user: string
          _versao: number
        }
        Returns: string
      }
      nada_consta_notas_mes_anterior: {
        Args: { _competencia: string; _contract: string }
        Returns: Json
      }
      nada_consta_registrar_bloqueio: {
        Args: {
          _competencia: string
          _contract: string
          _etapa: string
          _motivo: string
        }
        Returns: undefined
      }
      nome_curto: { Args: { _nome: string }; Returns: string }
      nome_norm: { Args: { _s: string }; Returns: string }
      nora_decidir_acao: {
        Args: { _confirmar: boolean; _id: string }
        Returns: {
          antes: Json | null
          conversa_id: string | null
          created_at: string
          decidido_em: string | null
          depois: Json | null
          erro: string | null
          expira_em: string
          ferramenta: string
          id: string
          parametros: Json
          resumo: string
          status: string
          user_id: string
          usuario_email: string | null
          usuario_nome: string | null
        }
        SetofOptions: {
          from: "*"
          to: "nora_acoes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      oficina_assinatura_solicitar: {
        Args: { _papel: string; _servico: string }
        Returns: undefined
      }
      oficina_evidencia_registrar: {
        Args: {
          _bytes: number
          _hash: string
          _legenda?: string
          _mime: string
          _momento: string
          _nome: string
          _path: string
          _posicao?: string
          _servico: string
          _usuario: string
        }
        Returns: string
      }
      oficina_gestor: {
        Args: { _acao: string; _os: string; _uid: string }
        Returns: boolean
      }
      oficina_servico_acao: {
        Args: {
          _acao: string
          _execucao?: string
          _medicao?: string
          _motivo?: string
          _resultado?: string
          _servico: string
        }
        Returns: undefined
      }
      oficina_servico_criar: {
        Args: {
          _checklist?: string
          _compra?: string
          _executor: string
          _fornecedor?: string
          _os: string
          _perfil: string
          _prazo?: string
        }
        Returns: string
      }
      placa_norm: { Args: { _p: string }; Returns: string }
      produto_padrao_sql: {
        Args: { _fatura: string; _p: string }
        Returns: string
      }
      qqp_exec_agg: {
        Args: { _contract: string }
        Returns: {
          qqp_item_id: string
          qtd: number
          qtd_glosa: number
          valor: number
          valor_glosa: number
        }[]
      }
      recalc_all_measurements: { Args: never; Returns: number }
      recalc_budget_actuals_for_contract_year: {
        Args: { _contract_id: string; _year: number }
        Returns: number
      }
      recalc_budget_actuals_for_measurement: {
        Args: { _measurement_id: string }
        Returns: undefined
      }
      recalc_budget_total: { Args: { _budget: string }; Returns: undefined }
      recalc_measurement_totals: { Args: { _m: string }; Returns: undefined }
      registrar_nf_fatura_posto: {
        Args: {
          _arquivo: string
          _cnpj: string
          _fatura: string
          _numero: string
          _valor: number
        }
        Returns: string
      }
      rh_documento_vinculo: {
        Args: {
          _acao: string
          _colaborador: string
          _escopo: string
          _veiculo: string
        }
        Returns: boolean
      }
      rh_folha_colaborador: {
        Args: { _acao: string; _colaborador: string }
        Returns: boolean
      }
      rh_folha_competencia_visivel: {
        Args: { _competencia: string }
        Returns: boolean
      }
      rh_folha_comprovante: {
        Args: {
          _acao: string
          _competencia: string
          _extras: string[]
          _funcionario: string
        }
        Returns: boolean
      }
      rh_folha_funcionario: {
        Args: { _acao: string; _funcionario: string }
        Returns: boolean
      }
      rh_folha_global: { Args: { _acao: string }; Returns: boolean }
      rh_folha_tomador: {
        Args: { _acao: string; _tomador: string }
        Returns: boolean
      }
      rh_just_pode_ver: {
        Args: { _colab: string; _filial: string; _u: string }
        Returns: boolean
      }
      rh_ponto_cancelar: {
        Args: { _id: string; _motivo: string }
        Returns: undefined
      }
      rh_ponto_colaboradores: { Args: never; Returns: Json }
      rh_ponto_criar_termo: {
        Args: {
          _data: string
          _hash: string
          _importacao: string
          _motivo: string
          _proposta: Json
        }
        Returns: string
      }
      rh_ponto_importar: {
        Args: {
          _base64: string
          _fim: string
          _grupos: Json
          _hash: string
          _inicio: string
          _mapa: Json
          _nome: string
        }
        Returns: undefined
      }
      rh_ponto_link: {
        Args: { _expira: string; _id: string; _token: string }
        Returns: string
      }
      rh_ponto_proprio: { Args: { _colaborador: string }; Returns: boolean }
      rh_ponto_solicitar_revisao: {
        Args: { _motivo: string; _termo: string }
        Returns: undefined
      }
      rh_ponto_vincular: {
        Args: { _colaborador: string; _usuario: string }
        Returns: undefined
      }
      rh_sgg_arquivo_enviar: { Args: { _path: string }; Returns: boolean }
      rh_sgg_arquivo_ler: { Args: { _path: string }; Returns: boolean }
      robo_calcular_saude: { Args: { _dia?: string }; Returns: number }
      robo_cruzar_telemetria: { Args: never; Returns: number }
      robo_executar_regra: { Args: { _id: string }; Returns: Json }
      robo_feature_da_tabela: { Args: { _t: string }; Returns: string }
      robo_mascarar: { Args: { _v: string }; Returns: string }
      robo_registrar_eventos: { Args: { _eventos: Json }; Returns: number }
      rp_ativar_proposta: { Args: { _id: string }; Returns: string }
      rp_calibracao_desfazer: { Args: { _id: string }; Returns: undefined }
      rp_cnpj_valido: { Args: { _c: string }; Returns: boolean }
      rp_descartar_proposta: { Args: { _id: string }; Returns: undefined }
      rp_filial_ve: { Args: { _f: string; _u: string }; Returns: boolean }
      rp_gestor: { Args: { _u: string }; Returns: boolean }
      rp_importacao_registrar: {
        Args: {
          _completar: boolean
          _dados: Json
          _esperado: Json
          _fonte: Json
          _id: string
          _motivo: string
        }
        Returns: Json
      }
      rp_nivel_exigido: {
        Args: { _filial: string; _valor: number }
        Returns: number
      }
      rp_nivel_perfil: { Args: { _p: string }; Returns: number }
      rp_nivel_usuario: { Args: { _u: string }; Returns: number }
      rp_nova_engine: {
        Args: { _execucao: string; _motivo: string; _proposta: string }
        Returns: string
      }
      rp_posto_definir_cnpj: {
        Args: { _cnpj: string; _posto: string }
        Returns: string
      }
      rp_regra_nova_versao: {
        Args: { _chave: string; _filial: string; _inicio: string; _valor: Json }
        Returns: string
      }
      set_user_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      sgg_pode: { Args: { _user_id: string }; Returns: boolean }
      sgg_treinamento_dispensar: {
        Args: {
          _colaborador: string
          _motivo: string
          _treinamento: string
          _valida_ate: string
        }
        Returns: string
      }
      sgg_treinamento_revogar_dispensa: {
        Args: { _dispensa: string; _motivo: string }
        Returns: undefined
      }
      sgq_acesso: {
        Args: { _acao: string; _filial?: string }
        Returns: boolean
      }
      sgq_criar: {
        Args: { _categoria: string; _codigo: string; _titulo: string }
        Returns: string
      }
      sgq_decidir: {
        Args: {
          _decisao: string
          _observacao: string
          _versao: string
          _vigencia?: string
        }
        Returns: string
      }
      sgq_enviar: {
        Args: {
          _documento: string
          _nome: string
          _observacao: string
          _path: string
          _revisao: string
          _sha: string
          _texto: string
        }
        Returns: string
      }
      sgq_importar: {
        Args: { _base64: string; _linhas: Json; _nome: string; _sha: string }
        Returns: number
      }
      sgq_listar: { Args: never; Returns: Json }
      sgq_recadastrar_base: {
        Args: { _documento: string; _motivo: string }
        Returns: string
      }
      sgq_registrar_acesso: { Args: { _versao: string }; Returns: string }
      sgq_relacionar: {
        Args: { _descricao: string; _destino: string; _origem: string }
        Returns: string
      }
      subir_km_veiculo: {
        Args: { _km: number; _origem: string; _veiculo: string }
        Returns: string
      }
      telemetria_aceitar_politica: {
        Args: { _cpf: string; _nome: string; _versao: string }
        Returns: string
      }
      telemetria_pode_configurar: { Args: { _u: string }; Returns: boolean }
      telemetria_pode_ver: { Args: { _u: string }; Returns: boolean }
      telemetria_politica_criar_link: {
        Args: {
          _dias?: number
          _nome: string
          _telefone: string
          _versao: string
        }
        Returns: {
          assinado_cpf: string | null
          assinado_em: string | null
          assinado_ip: string | null
          assinado_nome: string | null
          created_at: string
          criado_por: string | null
          expira_em: string
          filial_id: string | null
          id: string
          motorista_nome: string
          revogado_em: string | null
          telefone: string | null
          token: string
          versao: string
        }
        SetofOptions: {
          from: "*"
          to: "telemetria_politica_links"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      telemetria_registrar_tratativa: {
        Args: {
          _descricao: string
          _medida: string
          _ocorrencia: string
          _prazo: string
          _responsavel: string
          _status: string
        }
        Returns: string
      }
      tem_permissao: {
        Args: { _acao: string; _modulo: string; _uid: string }
        Returns: boolean
      }
      ticket_acesso: { Args: { _ticket: string }; Returns: boolean }
      ticket_aprovar_merge: { Args: { _ticket: string }; Returns: undefined }
      ticket_eh_ti: { Args: never; Returns: boolean }
      ticket_mudar_status: {
        Args: {
          _detalhe?: Json
          _motivo?: string
          _novo: string
          _ticket: string
        }
        Returns: undefined
      }
      ticket_pedir_revert: {
        Args: { _change: string; _motivo: string }
        Returns: undefined
      }
      transferir_veiculo: {
        Args: {
          _destino: string
          _km: number
          _manter_contrato?: boolean
          _motivo: string
          _veiculo: string
        }
        Returns: string
      }
      try_automation_lock: {
        Args: { _minutes: number; _name: string }
        Returns: boolean
      }
      user_can_access_contract: {
        Args: { _contract_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_access_measurement: {
        Args: { _measurement_id: string; _user_id: string }
        Returns: boolean
      }
      validar_bm_padrao: { Args: { _id: string }; Returns: undefined }
      ve_tudo: { Args: { _u: string }; Returns: boolean }
      veiculo_qr: {
        Args: { _placa: string }
        Returns: {
          filial: string
          id: string
          km_atual: number
          modelo: string
          placa: string
          tag_cliente: string
        }[]
      }
      veiculo_qr_ok: { Args: { _filial: string; _u: string }; Returns: boolean }
      vincular_nome_colaborador: {
        Args: {
          _automatico?: boolean
          _colaborador: string
          _confianca?: number
          _motivo?: string
          _nome: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "gestor"
        | "fiscal"
        | "analista"
        | "fornecedor"
        | "gerente_geral"
        | "motorista"
        | "ti"
        | "agente"
      measurement_status:
        | "rascunho"
        | "enviado_fornecedor"
        | "em_validacao_fiscal"
        | "em_rateio_analista"
        | "aprovacao_gestor"
        | "aprovado"
        | "rejeitado"
      org_role: "admin_master" | "gerente_filial" | "usuario"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "gestor",
        "fiscal",
        "analista",
        "fornecedor",
        "gerente_geral",
        "motorista",
        "ti",
        "agente",
      ],
      measurement_status: [
        "rascunho",
        "enviado_fornecedor",
        "em_validacao_fiscal",
        "em_rateio_analista",
        "aprovacao_gestor",
        "aprovado",
        "rejeitado",
      ],
      org_role: ["admin_master", "gerente_filial", "usuario"],
    },
  },
} as const
