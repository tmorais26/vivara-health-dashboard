export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type Rel = {
  foreignKeyName: string
  columns: string[]
  isOneToOne: boolean
  referencedRelation: string
  referencedColumns: string[]
}

// Gerado a partir do projeto Supabase (generate_typescript_types). Relações omitidas por brevidade.
export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      auditoria: {
        Row: { acao: string; alvo: string | null; criado_em: string; detalhe: Json | null; espaco_id: string | null; id: number; user_id: string | null }
        Insert: { acao: string; alvo?: string | null; criado_em?: string; detalhe?: Json | null; espaco_id?: string | null; user_id?: string | null }
        Update: { acao?: string; alvo?: string | null; criado_em?: string; detalhe?: Json | null; espaco_id?: string | null; user_id?: string | null }
        Relationships: Rel[]
      }
      canal_mensagens: {
        Row: { autor_id: string; criado_em: string; espaco_id: string; id: string; para_id: string | null; texto: string }
        Insert: { autor_id: string; criado_em?: string; espaco_id: string; id?: string; para_id?: string | null; texto: string }
        Update: { autor_id?: string; criado_em?: string; espaco_id?: string; id?: string; para_id?: string | null; texto?: string }
        Relationships: Rel[]
      }
      chat_mensagens: {
        Row: { anexos: Json; autor_membro_id: string | null; criada_em: string; do_utente: boolean; espaco_id: string; id: string; texto: string; utente_id: string }
        Insert: { anexos?: Json; autor_membro_id?: string | null; criada_em?: string; do_utente?: boolean; espaco_id: string; id?: string; texto?: string; utente_id: string }
        Update: { anexos?: Json; autor_membro_id?: string | null; criada_em?: string; do_utente?: boolean; espaco_id?: string; id?: string; texto?: string; utente_id?: string }
        Relationships: Rel[]
      }
      codigos_recomendacao: {
        Row: { codigo: string; criado_em: string; titular: string; user_id: string }
        Insert: { codigo: string; criado_em?: string; titular: string; user_id: string }
        Update: { codigo?: string; criado_em?: string; titular?: string; user_id?: string }
        Relationships: Rel[]
      }
      rascunhos_ia: {
        Row: { audio_path: string | null; autor_id: string; consentimento_em: string; consentimento_texto: string | null; consulta_id: string | null; conteudo: Json | null; criado_em: string; decidido_em: string | null; diario_id: string | null; erro: string | null; espaco_id: string; estado: string; id: string; tipo: string; transcricao_ref: string | null; utente_id: string }
        Insert: { audio_path?: string | null; autor_id: string; consentimento_em?: string; consentimento_texto?: string | null; consulta_id?: string | null; conteudo?: Json | null; criado_em?: string; decidido_em?: string | null; diario_id?: string | null; erro?: string | null; espaco_id: string; estado?: string; id?: string; tipo?: string; transcricao_ref?: string | null; utente_id: string }
        Update: { audio_path?: string | null; autor_id?: string; consentimento_em?: string; consentimento_texto?: string | null; consulta_id?: string | null; conteudo?: Json | null; criado_em?: string; decidido_em?: string | null; diario_id?: string | null; erro?: string | null; espaco_id?: string; estado?: string; id?: string; tipo?: string; transcricao_ref?: string | null; utente_id?: string }
        Relationships: Rel[]
      }
      planos_passos: {
        Row: { autor_id: string; consulta_id: string | null; criado_em: string; data_alvo: string | null; espaco_id: string; estado: string; estado_em: string | null; frequencia: string | null; gerado_por_ia: boolean; id: string; texto: string; tipo: string; atualizado_em: string; utente_id: string }
        Insert: { autor_id: string; consulta_id?: string | null; criado_em?: string; data_alvo?: string | null; espaco_id: string; estado?: string; estado_em?: string | null; frequencia?: string | null; gerado_por_ia?: boolean; id?: string; texto: string; tipo: string; atualizado_em?: string; utente_id: string }
        Update: { autor_id?: string; consulta_id?: string | null; criado_em?: string; data_alvo?: string | null; espaco_id?: string; estado?: string; estado_em?: string | null; frequencia?: string | null; gerado_por_ia?: boolean; id?: string; texto?: string; tipo?: string; atualizado_em?: string; utente_id?: string }
        Relationships: Rel[]
      }
      paineis_exames: {
        Row: { id: string; membro_id: string; nome: string; exames: string[]; criado_em: string }
        Insert: { id?: string; membro_id: string; nome: string; exames: string[]; criado_em?: string }
        Update: { id?: string; membro_id?: string; nome?: string; exames?: string[]; criado_em?: string }
        Relationships: Rel[]
      }
      planos_registos: {
        Row: { passo_id: string; dia: string; feito: boolean; registado_em: string }
        Insert: { passo_id: string; dia: string; feito?: boolean; registado_em?: string }
        Update: { passo_id?: string; dia?: string; feito?: boolean; registado_em?: string }
        Relationships: Rel[]
      }
      utente_contas: {
        Row: { ligado_em: string; origem: string; user_id: string; utente_id: string }
        Insert: { ligado_em?: string; origem?: string; user_id: string; utente_id: string }
        Update: { ligado_em?: string; origem?: string; user_id?: string; utente_id?: string }
        Relationships: Rel[]
      }
      requisicoes: {
        Row: { autor_id: string; cabecalho: Json; emitida_em: string; entidade: string; entidade_nome: string | null; espaco_id: string; exames: Json; id: string; informacao_clinica: string | null; numero_beneficiario: string | null; urgente: boolean; utente_id: string }
        Insert: { autor_id: string; cabecalho?: Json; emitida_em?: string; entidade: string; entidade_nome?: string | null; espaco_id: string; exames: Json; id?: string; informacao_clinica?: string | null; numero_beneficiario?: string | null; urgente?: boolean; utente_id: string }
        Update: { autor_id?: string; cabecalho?: Json; emitida_em?: string; entidade?: string; entidade_nome?: string | null; espaco_id?: string; exames?: Json; id?: string; informacao_clinica?: string | null; numero_beneficiario?: string | null; urgente?: boolean; utente_id?: string }
        Relationships: Rel[]
      }
      servicos: {
        Row: { online: boolean; ativo: boolean; criado_em: string; duracao_min: number; espaco_id: string; id: string; iva_isencao: string | null; iva_taxa: number; nome: string; preco: number }
        Insert: { online?: boolean; ativo?: boolean; criado_em?: string; duracao_min?: number; espaco_id: string; id?: string; iva_isencao?: string | null; iva_taxa?: number; nome: string; preco: number }
        Update: { online?: boolean; ativo?: boolean; criado_em?: string; duracao_min?: number; espaco_id?: string; id?: string; iva_isencao?: string | null; iva_taxa?: number; nome?: string; preco?: number }
        Relationships: Rel[]
      }
      pagamentos_config: {
        Row: { espaco_id: string; ativo: boolean; ambiente: string; account_id: string | null; api_key_id: string | null; metodos: string[]; validade_dias: number; atualizado_em: string; cobranca_auto: boolean; espera_horas: number; lembrete1_dias: number; lembrete2_dias: number }
        Insert: { espaco_id: string; ativo?: boolean; ambiente?: string; account_id?: string | null; api_key_id?: string | null; metodos?: string[]; validade_dias?: number; atualizado_em?: string }
        Update: { espaco_id?: string; ativo?: boolean; ambiente?: string; account_id?: string | null; api_key_id?: string | null; metodos?: string[]; validade_dias?: number; atualizado_em?: string }
        Relationships: Rel[]
      }
      pedidos_pagamento: {
        Row: { id: string; espaco_id: string; utente_id: string; consulta_id: string | null; valor: number; descricao: string; token: string; estado: string; metodo: string | null; mb_entidade: string | null; mb_referencia: string | null; mb_expira: string | null; pagamento_id: string | null; criado_por: string; criado_em: string; expira_em: string; pago_em: string | null; origem: string; enviado_em: string | null; lembrete1_em: string | null; lembrete2_em: string | null }
        Insert: { id?: string; espaco_id: string; utente_id: string; consulta_id?: string | null; valor: number; descricao: string; token?: string; estado?: string; metodo?: string | null; mb_entidade?: string | null; mb_referencia?: string | null; mb_expira?: string | null; pagamento_id?: string | null; criado_por: string; criado_em?: string; expira_em: string; pago_em?: string | null }
        Update: { id?: string; espaco_id?: string; utente_id?: string; consulta_id?: string | null; valor?: number; descricao?: string; token?: string; estado?: string; metodo?: string | null; mb_entidade?: string | null; mb_referencia?: string | null; mb_expira?: string | null; pagamento_id?: string | null; criado_por?: string; criado_em?: string; expira_em?: string; pago_em?: string | null }
        Relationships: Rel[]
      }
      pagamentos_tentativas: {
        Row: { easypay_id: string; pedido_id: string; metodo: string; estado: string; criado_em: string }
        Insert: { easypay_id: string; pedido_id: string; metodo: string; estado?: string; criado_em?: string }
        Update: { easypay_id?: string; pedido_id?: string; metodo?: string; estado?: string; criado_em?: string }
        Relationships: Rel[]
      }
      pagamentos: {
        Row: { item_id: string | null; online: boolean; anulado_motivo: string | null; consulta_id: string | null; criado_em: string; espaco_id: string; estado: string; fatura_ref: string | null; id: string; metodo: string; nota: string | null; recebido_em: string; registado_por: string; utente_id: string; valor: number }
        Insert: { item_id?: string | null; online?: boolean; anulado_motivo?: string | null; consulta_id?: string | null; criado_em?: string; espaco_id: string; estado?: string; fatura_ref?: string | null; id?: string; metodo: string; nota?: string | null; recebido_em?: string; registado_por: string; utente_id: string; valor: number }
        Update: { item_id?: string | null; online?: boolean; anulado_motivo?: string | null; consulta_id?: string | null; criado_em?: string; espaco_id?: string; estado?: string; fatura_ref?: string | null; id?: string; metodo?: string; nota?: string | null; recebido_em?: string; registado_por?: string; utente_id?: string; valor?: number }
        Relationships: Rel[]
      }
      disposicao_hoje: {
        Row: { membro_id: string; layout: Json; nota: string; atualizado_em: string }
        Insert: { membro_id: string; layout?: Json; nota?: string; atualizado_em?: string }
        Update: { membro_id?: string; layout?: Json; nota?: string; atualizado_em?: string }
        Relationships: Rel[]
      }
      preferencias_notificacao: {
        Row: { atualizado_em: string; desligadas: string[]; user_id: string }
        Insert: { atualizado_em?: string; desligadas?: string[]; user_id: string }
        Update: { atualizado_em?: string; desligadas?: string[]; user_id?: string }
        Relationships: Rel[]
      }
      horarios: {
        Row: { dia_semana: number; espaco_id: string; fim: string; id: string; inicio: string; membro_id: string }
        Insert: { dia_semana: number; espaco_id: string; fim: string; id?: string; inicio: string; membro_id: string }
        Update: { dia_semana?: number; espaco_id?: string; fim?: string; id?: string; inicio?: string; membro_id?: string }
        Relationships: Rel[]
      }
      ausencias: {
        Row: { ate: string; criado_em: string; de: string; espaco_id: string; id: string; membro_id: string; motivo: string | null }
        Insert: { ate: string; criado_em?: string; de: string; espaco_id: string; id?: string; membro_id: string; motivo?: string | null }
        Update: { ate?: string; criado_em?: string; de?: string; espaco_id?: string; id?: string; membro_id?: string; motivo?: string | null }
        Relationships: Rel[]
      }
      itens_cobranca: {
        Row: { id: string; espaco_id: string; utente_id: string; servico_id: string | null; descricao: string; valor: number; data: string; estado: string; criado_por: string; criado_em: string }
        Insert: { id?: string; espaco_id: string; utente_id: string; servico_id?: string | null; descricao: string; valor: number; data?: string; estado?: string; criado_por: string; criado_em?: string }
        Update: { id?: string; espaco_id?: string; utente_id?: string; servico_id?: string | null; descricao?: string; valor?: number; data?: string; estado?: string; criado_por?: string; criado_em?: string }
        Relationships: Rel[]
      }
      caixas: {
        Row: { id: string; espaco_id: string; dia: string; fundo_inicial: number; aberta_por: string; aberta_em: string; contado_numerario: number | null; notas: string | null; fechada_por: string | null; fechada_em: string | null }
        Insert: { id?: string; espaco_id: string; dia: string; fundo_inicial?: number; aberta_por: string; aberta_em?: string; contado_numerario?: number | null; notas?: string | null; fechada_por?: string | null; fechada_em?: string | null }
        Update: { id?: string; espaco_id?: string; dia?: string; fundo_inicial?: number; aberta_por?: string; aberta_em?: string; contado_numerario?: number | null; notas?: string | null; fechada_por?: string | null; fechada_em?: string | null }
        Relationships: Rel[]
      }
      movimentos_caixa: {
        Row: { id: string; caixa_id: string; espaco_id: string; tipo: string; metodo: string; valor: number; descricao: string; criado_por: string; criado_em: string }
        Insert: { id?: string; caixa_id: string; espaco_id: string; tipo: string; metodo?: string; valor: number; descricao: string; criado_por: string; criado_em?: string }
        Update: { id?: string; caixa_id?: string; espaco_id?: string; tipo?: string; metodo?: string; valor?: number; descricao?: string; criado_por?: string; criado_em?: string }
        Relationships: Rel[]
      }
      fornecedores: {
        Row: { id: string; espaco_id: string; nome: string; nif: string | null; email: string | null; telefone: string | null; categoria: string | null; notas: string | null; ativo: boolean; criado_em: string }
        Insert: { id?: string; espaco_id: string; nome: string; nif?: string | null; email?: string | null; telefone?: string | null; categoria?: string | null; notas?: string | null; ativo?: boolean; criado_em?: string }
        Update: { id?: string; espaco_id?: string; nome?: string; nif?: string | null; email?: string | null; telefone?: string | null; categoria?: string | null; notas?: string | null; ativo?: boolean; criado_em?: string }
        Relationships: Rel[]
      }
      despesas: {
        Row: { id: string; espaco_id: string; fornecedor_id: string | null; data: string; descricao: string; categoria: string; base: number; iva_taxa: number; iva: number; documento_ref: string | null; vencimento: string | null; estado: string; pago_em: string | null; metodo: string | null; criado_por: string; criado_em: string }
        Insert: { id?: string; espaco_id: string; fornecedor_id?: string | null; data?: string; descricao: string; categoria: string; base: number; iva_taxa?: number; iva: number; documento_ref?: string | null; vencimento?: string | null; estado?: string; pago_em?: string | null; metodo?: string | null; criado_por: string; criado_em?: string }
        Update: { id?: string; espaco_id?: string; fornecedor_id?: string | null; data?: string; descricao?: string; categoria?: string; base?: number; iva_taxa?: number; iva?: number; documento_ref?: string | null; vencimento?: string | null; estado?: string; pago_em?: string | null; metodo?: string | null; criado_por?: string; criado_em?: string }
        Relationships: Rel[]
      }
      comissoes_regras: {
        Row: { id: string; espaco_id: string; membro_id: string; servico_id: string | null; tipo: string; valor: number }
        Insert: { id?: string; espaco_id: string; membro_id: string; servico_id?: string | null; tipo: string; valor: number }
        Update: { id?: string; espaco_id?: string; membro_id?: string; servico_id?: string | null; tipo?: string; valor?: number }
        Relationships: Rel[]
      }
      prestadores: {
        Row: { membro_id: string; espaco_id: string; retencao_pct: number; notas: string | null }
        Insert: { membro_id: string; espaco_id: string; retencao_pct?: number; notas?: string | null }
        Update: { membro_id?: string; espaco_id?: string; retencao_pct?: number; notas?: string | null }
        Relationships: Rel[]
      }
      pagamentos_prestadores: {
        Row: { id: string; espaco_id: string; membro_id: string; periodo_de: string; periodo_ate: string; bruto: number; retencao: number; liquido: number; pago_em: string; referencia: string | null; estado: string; registado_por: string; criado_em: string }
        Insert: { id?: string; espaco_id: string; membro_id: string; periodo_de: string; periodo_ate: string; bruto: number; retencao?: number; liquido: number; pago_em?: string; referencia?: string | null; estado?: string; registado_por: string; criado_em?: string }
        Update: { id?: string; espaco_id?: string; membro_id?: string; periodo_de?: string; periodo_ate?: string; bruto?: number; retencao?: number; liquido?: number; pago_em?: string; referencia?: string | null; estado?: string; registado_por?: string; criado_em?: string }
        Relationships: Rel[]
      }
      marcacoes_online: {
        Row: { id: string; espaco_id: string; servico_id: string; profissional_id: string; inicio: string; duracao_min: number; nome: string; email: string | null; telefone: string | null; data_nascimento: string | null; nota: string | null; consentimento_em: string; estado: string; consulta_id: string | null; utente_id: string | null; decidido_por: string | null; decidido_em: string | null; criado_em: string }
        Insert: { id?: string; espaco_id: string; servico_id: string; profissional_id: string; inicio: string; duracao_min: number; nome: string; email?: string | null; telefone: string; data_nascimento?: string | null; nota?: string | null; consentimento_em: string; estado?: string; consulta_id?: string | null; utente_id?: string | null; decidido_por?: string | null; decidido_em?: string | null; criado_em?: string }
        Update: { id?: string; espaco_id?: string; servico_id?: string; profissional_id?: string; inicio?: string; duracao_min?: number; nome?: string; email?: string | null; telefone?: string; data_nascimento?: string | null; nota?: string | null; consentimento_em?: string; estado?: string; consulta_id?: string | null; utente_id?: string | null; decidido_por?: string | null; decidido_em?: string | null; criado_em?: string }
        Relationships: Rel[]
      }
      lista_espera: {
        Row: { atualizado_em: string; criado_em: string; criado_por: string; espaco_id: string; estado: string; id: string; nota: string | null; profissional_id: string | null; utente_id: string }
        Insert: { atualizado_em?: string; criado_em?: string; criado_por: string; espaco_id: string; estado?: string; id?: string; nota?: string | null; profissional_id?: string | null; utente_id: string }
        Update: { atualizado_em?: string; criado_em?: string; criado_por?: string; espaco_id?: string; estado?: string; id?: string; nota?: string | null; profissional_id?: string | null; utente_id?: string }
        Relationships: Rel[]
      }
      pedidos_exame: {
        Row: { analise_id: string | null; atualizado_em: string; autor_id: string; criado_em: string; descricao: string; espaco_id: string; estado: string; id: string; pedido_em: string; prazo: string | null; utente_id: string }
        Insert: { analise_id?: string | null; atualizado_em?: string; autor_id: string; criado_em?: string; descricao: string; espaco_id: string; estado?: string; id?: string; pedido_em?: string; prazo?: string | null; utente_id: string }
        Update: { analise_id?: string | null; atualizado_em?: string; autor_id?: string; criado_em?: string; descricao?: string; espaco_id?: string; estado?: string; id?: string; pedido_em?: string; prazo?: string | null; utente_id?: string }
        Relationships: Rel[]
      }
      analises: {
        Row: { atualizado_em: string; autor_id: string; criado_em: string; data_colheita: string; espaco_id: string; estado: string; ficheiro_nome: string | null; ficheiro_path: string | null; id: string; laboratorio: string | null; notas: string | null; tipo: string; titulo: string | null; utente_id: string }
        Insert: { atualizado_em?: string; autor_id: string; criado_em?: string; data_colheita: string; espaco_id: string; estado?: string; ficheiro_nome?: string | null; ficheiro_path?: string | null; id?: string; laboratorio?: string | null; notas?: string | null; tipo?: string; titulo?: string | null; utente_id: string }
        Update: { atualizado_em?: string; autor_id?: string; criado_em?: string; data_colheita?: string; espaco_id?: string; estado?: string; ficheiro_nome?: string | null; ficheiro_path?: string | null; id?: string; laboratorio?: string | null; notas?: string | null; tipo?: string; titulo?: string | null; utente_id?: string }
        Relationships: Rel[]
      }
      resultados: {
        Row: { analise_id: string; atualizado_em: string; autor_id: string; criado_em: string; espaco_id: string; id: string; marcador: string; ref_max: number | null; ref_min: number | null; unidade: string | null; utente_id: string; valor: number | null; valor_texto: string | null }
        Insert: { analise_id: string; atualizado_em?: string; autor_id: string; criado_em?: string; espaco_id: string; id?: string; marcador: string; ref_max?: number | null; ref_min?: number | null; unidade?: string | null; utente_id: string; valor?: number | null; valor_texto?: string | null }
        Update: { analise_id?: string; atualizado_em?: string; autor_id?: string; criado_em?: string; espaco_id?: string; id?: string; marcador?: string; ref_max?: number | null; ref_min?: number | null; unidade?: string | null; utente_id?: string; valor?: number | null; valor_texto?: string | null }
        Relationships: Rel[]
      }
      alvos_marcador: {
        Row: { alvo_max: number | null; alvo_min: number | null; atualizado_em: string; autor_id: string; criado_em: string; espaco_id: string; id: string; justificacao: string | null; marcador: string; utente_id: string }
        Insert: { alvo_max?: number | null; alvo_min?: number | null; atualizado_em?: string; autor_id: string; criado_em?: string; espaco_id: string; id?: string; justificacao?: string | null; marcador: string; utente_id: string }
        Update: { alvo_max?: number | null; alvo_min?: number | null; atualizado_em?: string; autor_id?: string; criado_em?: string; espaco_id?: string; id?: string; justificacao?: string | null; marcador?: string; utente_id?: string }
        Relationships: Rel[]
      }
      medicacoes: {
        Row: { autor_id: string; criado_em: string; atualizado_em: string; cronica: boolean; dci: string; dosagem: string | null; embalagens: number | null; espaco_id: string; estado: string; estado_em: string | null; estado_motivo: string | null; fim: string | null; forma: string | null; id: string; inicio: string; motivo: string | null; nome_comercial: string | null; numero_receita: string | null; origem: string; posologia: string; utente_id: string; via: string | null }
        Insert: { autor_id: string; criado_em?: string; atualizado_em?: string; cronica?: boolean; dci: string; dosagem?: string | null; embalagens?: number | null; espaco_id: string; estado?: string; estado_em?: string | null; estado_motivo?: string | null; fim?: string | null; forma?: string | null; id?: string; inicio?: string; motivo?: string | null; nome_comercial?: string | null; numero_receita?: string | null; origem?: string; posologia: string; utente_id: string; via?: string | null }
        Update: { autor_id?: string; criado_em?: string; atualizado_em?: string; cronica?: boolean; dci?: string; dosagem?: string | null; embalagens?: number | null; espaco_id?: string; estado?: string; estado_em?: string | null; estado_motivo?: string | null; fim?: string | null; forma?: string | null; id?: string; inicio?: string; motivo?: string | null; nome_comercial?: string | null; numero_receita?: string | null; origem?: string; posologia?: string; utente_id?: string; via?: string | null }
        Relationships: Rel[]
      }
      alergias: {
        Row: { ativa: boolean; atualizado_em: string; autor_id: string; criado_em: string; espaco_id: string; gravidade: string; id: string; reacao: string | null; substancia: string; utente_id: string }
        Insert: { ativa?: boolean; atualizado_em?: string; autor_id: string; criado_em?: string; espaco_id: string; gravidade?: string; id?: string; reacao?: string | null; substancia: string; utente_id: string }
        Update: { ativa?: boolean; atualizado_em?: string; autor_id?: string; criado_em?: string; espaco_id?: string; gravidade?: string; id?: string; reacao?: string | null; substancia?: string; utente_id?: string }
        Relationships: Rel[]
      }
      modelos_documento: {
        Row: { alterado_em: string; autor_id: string; corpo: string; criado_em: string; espaco_id: string; id: string; nome: string; partilhado: boolean; tipo: string }
        Insert: { alterado_em?: string; autor_id: string; corpo: string; criado_em?: string; espaco_id: string; id?: string; nome: string; partilhado?: boolean; tipo: string }
        Update: { alterado_em?: string; autor_id?: string; corpo?: string; criado_em?: string; espaco_id?: string; id?: string; nome?: string; partilhado?: boolean; tipo?: string }
        Relationships: Rel[]
      }
      documentos_emitidos: {
        Row: { autor_id: string; cabecalho: Json; consulta_id: string | null; corpo: string; emitido_em: string; espaco_id: string; id: string; tipo: string; titulo: string; utente_id: string; verificacao_token: string | null; pdf_path: string | null; pdf_sha256: string | null }
        Insert: { autor_id: string; cabecalho?: Json; consulta_id?: string | null; corpo: string; emitido_em?: string; espaco_id: string; id?: string; tipo: string; titulo: string; utente_id: string; verificacao_token?: string | null; pdf_path?: string | null; pdf_sha256?: string | null }
        Update: { autor_id?: string; cabecalho?: Json; consulta_id?: string | null; corpo?: string; emitido_em?: string; espaco_id?: string; id?: string; tipo?: string; titulo?: string; utente_id?: string }
        Relationships: Rel[]
      }
      calendarios_externos: {
        Row: { id: string; espaco_id: string; membro_id: string; nome: string | null; url: string; ultima_sincronizacao: string | null; ultimo_erro: string | null; n_ocupacoes: number; criado_em: string }
        Insert: { id?: string; espaco_id: string; membro_id: string; nome?: string | null; url: string; ultima_sincronizacao?: string | null; ultimo_erro?: string | null; n_ocupacoes?: number; criado_em?: string }
        Update: { id?: string; espaco_id?: string; membro_id?: string; nome?: string | null; url?: string; ultima_sincronizacao?: string | null; ultimo_erro?: string | null; n_ocupacoes?: number; criado_em?: string }
        Relationships: Rel[]
      }
      ocupacoes_externas: {
        Row: { id: string; calendario_id: string; espaco_id: string; membro_id: string; de: string; ate: string }
        Insert: { id?: string; calendario_id: string; espaco_id: string; membro_id: string; de: string; ate: string }
        Update: { id?: string; calendario_id?: string; espaco_id?: string; membro_id?: string; de?: string; ate?: string }
        Relationships: Rel[]
      }
      feeds_calendario: {
        Row: { membro_id: string; espaco_id: string; token: string; iniciais: boolean; criado_em: string }
        Insert: { membro_id: string; espaco_id: string; token?: string; iniciais?: boolean; criado_em?: string }
        Update: { membro_id?: string; espaco_id?: string; token?: string; iniciais?: boolean; criado_em?: string }
        Relationships: Rel[]
      }
      identidade_profissional: {
        Row: { user_id: string; assinatura_path: string | null; vinheta_path: string | null; usar_assinatura: boolean; usar_vinheta: boolean; atualizado_em: string }
        Insert: { user_id: string; assinatura_path?: string | null; vinheta_path?: string | null; usar_assinatura?: boolean; usar_vinheta?: boolean; atualizado_em?: string }
        Update: { user_id?: string; assinatura_path?: string | null; vinheta_path?: string | null; usar_assinatura?: boolean; usar_vinheta?: boolean; atualizado_em?: string }
        Relationships: Rel[]
      }
      convites_app: {
        Row: { convidante_id: string; criado_em: string; token: string; usado_em: string | null; usado_por: string | null; utente_id: string | null }
        Insert: { convidante_id: string; criado_em?: string; token?: string; usado_em?: string | null; usado_por?: string | null; utente_id?: string | null }
        Update: { convidante_id?: string; criado_em?: string; token?: string; usado_em?: string | null; usado_por?: string | null; utente_id?: string | null }
        Relationships: Rel[]
      }
      recomendacao_declaracoes: {
        Row: { aceite_em: string; ip: string | null; texto: string; user_id: string }
        Insert: { aceite_em?: string; ip?: string | null; texto: string; user_id: string }
        Update: { aceite_em?: string; ip?: string | null; texto?: string; user_id?: string }
        Relationships: Rel[]
      }
      entidade_precos: {
        Row: { id: string; espaco_id: string; entidade_id: string; servico_id: string; valor: number | null; copagamento: number; atualizado_em: string }
        Insert: { id?: string; espaco_id: string; entidade_id: string; servico_id: string; valor?: number | null; copagamento: number; atualizado_em?: string }
        Update: { id?: string; espaco_id?: string; entidade_id?: string; servico_id?: string; valor?: number | null; copagamento?: number; atualizado_em?: string }
        Relationships: Rel[]
      }
      faturacao_entidade_eventos: {
        Row: { id: string; espaco_id: string; consulta_id: string; entidade_id: string | null; estado: string; motivo: string | null; valor: number | null; autor_id: string | null; criado_em: string }
        Insert: { id?: string; espaco_id: string; consulta_id: string; entidade_id?: string | null; estado: string; motivo?: string | null; valor?: number | null; autor_id?: string | null; criado_em?: string }
        Update: { id?: string; espaco_id?: string; consulta_id?: string; entidade_id?: string | null; estado?: string; motivo?: string | null; valor?: number | null; autor_id?: string | null; criado_em?: string }
        Relationships: Rel[]
      }
      recebimentos_entidade: {
        Row: { id: string; espaco_id: string; entidade_id: string; data: string; referencia: string | null; valor_total: number; criado_por: string | null; criado_em: string }
        Insert: { id?: string; espaco_id: string; entidade_id: string; data: string; referencia?: string | null; valor_total: number; criado_por?: string | null; criado_em?: string }
        Update: { id?: string; espaco_id?: string; entidade_id?: string; data?: string; referencia?: string | null; valor_total?: number; criado_por?: string | null; criado_em?: string }
        Relationships: Rel[]
      }
      recebimentos_entidade_linhas: {
        Row: { id: string; recebimento_id: string; espaco_id: string; consulta_id: string; valor: number }
        Insert: { id?: string; recebimento_id: string; espaco_id: string; consulta_id: string; valor: number }
        Update: { id?: string; recebimento_id?: string; espaco_id?: string; consulta_id?: string; valor?: number }
        Relationships: Rel[]
      }
      faturacao_config: {
        Row: { espaco_id: string; fornecedor: string; conta: string | null; api_key_id: string | null; modo: string; emitir_auto: boolean; ultimo_teste_em: string | null; ultimo_teste_ok: boolean | null; atualizado_em: string }
        Insert: { espaco_id: string; fornecedor?: string; conta?: string | null; api_key_id?: string | null; modo?: string; emitir_auto?: boolean; ultimo_teste_em?: string | null; ultimo_teste_ok?: boolean | null; atualizado_em?: string }
        Update: { espaco_id?: string; fornecedor?: string; conta?: string | null; api_key_id?: string | null; modo?: string; emitir_auto?: boolean; ultimo_teste_em?: string | null; ultimo_teste_ok?: boolean | null; atualizado_em?: string }
        Relationships: Rel[]
      }
      documentos_faturacao: {
        Row: { id: string; espaco_id: string; pagamento_id: string; tipo: string; origem_id: string | null; fornecedor: string; estado: string; numero: string | null; externo_id: string | null; motivo: string | null; erro: string | null; tentativas: number; tentado_em: string | null; criado_em: string; emitido_em: string | null }
        Insert: { id?: string; espaco_id: string; pagamento_id: string; tipo: string; origem_id?: string | null; fornecedor: string; estado?: string; numero?: string | null; externo_id?: string | null; motivo?: string | null; erro?: string | null; tentativas?: number; tentado_em?: string | null; criado_em?: string; emitido_em?: string | null }
        Update: { id?: string; espaco_id?: string; pagamento_id?: string; tipo?: string; origem_id?: string | null; fornecedor?: string; estado?: string; numero?: string | null; externo_id?: string | null; motivo?: string | null; erro?: string | null; tentativas?: number; tentado_em?: string | null; criado_em?: string; emitido_em?: string | null }
        Relationships: Rel[]
      }
      entidades: {
        Row: { id: string; espaco_id: string; nome: string; tipo: string; ativo: boolean; criado_em: string }
        Insert: { id?: string; espaco_id: string; nome: string; tipo: string; ativo?: boolean; criado_em?: string }
        Update: { id?: string; espaco_id?: string; nome?: string; tipo?: string; ativo?: boolean; criado_em?: string }
        Relationships: Rel[]
      }
      consultas: {
        Row: { motivo_recusa: string | null; regime: string; entidade_id: string | null; copagamento: number | null; autorizacao: string | null; estado_entidade: string | null; estado_entidade_em: string | null; valor_utente: number | null; presenca: string | null; chegou_em: string | null; confirmacao: string; confirmacao_em: string | null; confirmacao_token: string; servico_id: string | null; valor: number | null; video_link: string | null; lembrete_enviado_em: string | null; criado_em: string; criado_por: string | null; duracao_min: number; espaco_id: string; estado: string; id: string; inicio: string; motivo: string | null; profissional_id: string; tipo: string; utente_id: string }
        Insert: { motivo_recusa?: string | null; regime?: string; entidade_id?: string | null; copagamento?: number | null; autorizacao?: string | null; estado_entidade?: string | null; estado_entidade_em?: string | null; presenca?: string | null; chegou_em?: string | null; confirmacao?: string; confirmacao_em?: string | null; confirmacao_token?: string; servico_id?: string | null; valor?: number | null; video_link?: string | null; lembrete_enviado_em?: string | null; criado_em?: string; criado_por?: string | null; duracao_min?: number; espaco_id: string; estado?: string; id?: string; inicio: string; motivo?: string | null; profissional_id: string; tipo?: string; utente_id: string }
        Update: { motivo_recusa?: string | null; regime?: string; entidade_id?: string | null; copagamento?: number | null; autorizacao?: string | null; estado_entidade?: string | null; estado_entidade_em?: string | null; presenca?: string | null; chegou_em?: string | null; confirmacao?: string; confirmacao_em?: string | null; confirmacao_token?: string; servico_id?: string | null; valor?: number | null; video_link?: string | null; lembrete_enviado_em?: string | null; criado_em?: string; criado_por?: string | null; duracao_min?: number; espaco_id?: string; estado?: string; id?: string; inicio?: string; motivo?: string | null; profissional_id?: string; tipo?: string; utente_id?: string }
        Relationships: Rel[]
      }
      diario_partilhas: {
        Row: { diario_id: string; membro_id: string }
        Insert: { diario_id: string; membro_id: string }
        Update: { diario_id?: string; membro_id?: string }
        Relationships: Rel[]
      }
      diarios: {
        Row: { atualizado_em: string; autor_id: string; consulta_id: string | null; criado_em: string; espaco_id: string; gerado_por_ia: boolean; id: string; texto: string; utente_id: string; visibilidade: string }
        Insert: { atualizado_em?: string; autor_id: string; consulta_id?: string | null; criado_em?: string; espaco_id: string; gerado_por_ia?: boolean; id?: string; texto: string; utente_id: string; visibilidade?: string }
        Update: { atualizado_em?: string; autor_id?: string; consulta_id?: string | null; criado_em?: string; espaco_id?: string; id?: string; texto?: string; utente_id?: string; visibilidade?: string }
        Relationships: Rel[]
      }
      espacos: {
        Row: { marcacao_regra: string; alteracao_ate_h: number; marcacao_online: boolean; slug: string | null; marcacao_auto: boolean; marcacao_antecedencia_h: number; marcacao_dias: number; marcacao_mensagem: string | null; ia_resumo: boolean; ia_resumo_ligado_por: string | null; ia_resumo_ligado_em: string | null; ia_transcricao: boolean; ia_transcricao_ligado_por: string | null; ia_transcricao_ligado_em: string | null; ia_plano: boolean; ia_plano_ligado_por: string | null; ia_plano_ligado_em: string | null; lembretes_email: boolean; criado_em: string; criado_por: string; id: string; nome: string; tipo: string }
        Insert: { marcacao_regra?: string; alteracao_ate_h?: number; marcacao_online?: boolean; slug?: string | null; marcacao_auto?: boolean; marcacao_antecedencia_h?: number; marcacao_dias?: number; marcacao_mensagem?: string | null; ia_resumo?: boolean; ia_resumo_ligado_por?: string | null; ia_resumo_ligado_em?: string | null; ia_transcricao?: boolean; ia_transcricao_ligado_por?: string | null; ia_transcricao_ligado_em?: string | null; ia_plano?: boolean; ia_plano_ligado_por?: string | null; ia_plano_ligado_em?: string | null; lembretes_email?: boolean; criado_em?: string; criado_por: string; id?: string; nome: string; tipo: string }
        Update: { marcacao_regra?: string; alteracao_ate_h?: number; marcacao_online?: boolean; slug?: string | null; marcacao_auto?: boolean; marcacao_antecedencia_h?: number; marcacao_dias?: number; marcacao_mensagem?: string | null; ia_resumo?: boolean; ia_resumo_ligado_por?: string | null; ia_resumo_ligado_em?: string | null; ia_transcricao?: boolean; ia_transcricao_ligado_por?: string | null; ia_transcricao_ligado_em?: string | null; ia_plano?: boolean; ia_plano_ligado_por?: string | null; ia_plano_ligado_em?: string | null; lembretes_email?: boolean; criado_em?: string; criado_por?: string; id?: string; nome?: string; tipo?: string }
        Relationships: Rel[]
      }
      medico_consentimento_marketing: {
        Row: { aceite: boolean; alterado_em: string; id: string; ip: string | null; texto_caixa: string | null; user_id: string }
        Insert: { aceite: boolean; alterado_em?: string; id?: string; ip?: string | null; texto_caixa?: string | null; user_id: string }
        Update: { aceite?: boolean; alterado_em?: string; id?: string; ip?: string | null; texto_caixa?: string | null; user_id?: string }
        Relationships: Rel[]
      }
      medico_consentimentos: {
        Row: { aceite_em: string; caixa_id: string; codigo: string; id: string; ip: string | null; texto_caixa: string; tipo: string; user_id: string; versao: string }
        Insert: { aceite_em?: string; caixa_id: string; codigo: string; id?: string; ip?: string | null; texto_caixa: string; tipo: string; user_id: string; versao: string }
        Update: { aceite_em?: string; caixa_id?: string; codigo?: string; id?: string; ip?: string | null; texto_caixa?: string; tipo?: string; user_id?: string; versao?: string }
        Relationships: Rel[]
      }
      medico_perfis: {
        Row: { cedula_profissional: string | null; cedula_validada: boolean; clinica: string | null; criado_em: string; especialidade: string | null; nome: string | null; user_id: string }
        Insert: { cedula_profissional?: string | null; cedula_validada?: boolean; clinica?: string | null; criado_em?: string; especialidade?: string | null; nome?: string | null; user_id: string }
        Update: { cedula_profissional?: string | null; cedula_validada?: boolean; clinica?: string | null; criado_em?: string; especialidade?: string | null; nome?: string | null; user_id?: string }
        Relationships: Rel[]
      }
      medico_utente_fundamento: {
        Row: { confirmado_em: string; id: string; ip: string | null; texto_confirmado: string; user_id: string; utente_ref: string }
        Insert: { confirmado_em?: string; id?: string; ip?: string | null; texto_confirmado: string; user_id: string; utente_ref: string }
        Update: { confirmado_em?: string; id?: string; ip?: string | null; texto_confirmado?: string; user_id?: string; utente_ref?: string }
        Relationships: Rel[]
      }
      membros: {
        Row: { marcacao_online: boolean; video_link_padrao: string | null; criado_em: string; espaco_id: string; estado: string; funcao: string; id: string; nome_exibicao: string; papel_admin: string | null; profissao: string | null; user_id: string }
        Insert: { marcacao_online?: boolean; video_link_padrao?: string | null; criado_em?: string; espaco_id: string; estado?: string; funcao: string; id?: string; nome_exibicao: string; papel_admin?: string | null; profissao?: string | null; user_id: string }
        Update: { marcacao_online?: boolean; video_link_padrao?: string | null; criado_em?: string; espaco_id?: string; estado?: string; funcao?: string; id?: string; nome_exibicao?: string; papel_admin?: string | null; profissao?: string | null; user_id?: string }
        Relationships: Rel[]
      }
      notificacoes: {
        Row: { criada_em: string; detalhe: Json | null; espaco_id: string | null; id: string; lida: boolean; ref_id: string | null; tipo: string; user_id: string; utente_id: string | null }
        Insert: { criada_em?: string; detalhe?: Json | null; espaco_id?: string | null; id?: string; lida?: boolean; ref_id?: string | null; tipo: string; user_id: string; utente_id?: string | null }
        Update: { criada_em?: string; detalhe?: Json | null; espaco_id?: string | null; id?: string; lida?: boolean; ref_id?: string | null; tipo?: string; user_id?: string; utente_id?: string | null }
        Relationships: Rel[]
      }
      observacao_partilhas: {
        Row: { membro_id: string; observacao_id: string }
        Insert: { membro_id: string; observacao_id: string }
        Update: { membro_id?: string; observacao_id?: string }
        Relationships: Rel[]
      }
      observacoes: {
        Row: { autor_id: string; consulta_id: string | null; criado_em: string; espaco_id: string; id: string; texto: string; utente_id: string; visibilidade: string }
        Insert: { autor_id: string; consulta_id?: string | null; criado_em?: string; espaco_id: string; id?: string; texto: string; utente_id: string; visibilidade?: string }
        Update: { autor_id?: string; consulta_id?: string | null; criado_em?: string; espaco_id?: string; id?: string; texto?: string; utente_id?: string; visibilidade?: string }
        Relationships: Rel[]
      }
      pedidos_exportacao: {
        Row: { ambito: string; criado_em: string; decidido_em: string | null; decidido_por: string | null; espaco_id: string; estado: string; expira_em: string | null; id: string; motivo: string | null; requerente_id: string; usado_em: string | null; utente_id: string | null }
        Insert: { ambito: string; criado_em?: string; decidido_em?: string | null; decidido_por?: string | null; espaco_id: string; estado?: string; expira_em?: string | null; id?: string; motivo?: string | null; requerente_id: string; usado_em?: string | null; utente_id?: string | null }
        Update: { ambito?: string; criado_em?: string; decidido_em?: string | null; decidido_por?: string | null; espaco_id?: string; estado?: string; expira_em?: string | null; id?: string; motivo?: string | null; requerente_id?: string; usado_em?: string | null; utente_id?: string | null }
        Relationships: Rel[]
      }
      registos_clinicos: {
        Row: { autor_id: string | null; criado_em: string; dados: Json; espaco_id: string; id: string; tipo: string; utente_id: string }
        Insert: { autor_id?: string | null; criado_em?: string; dados?: Json; espaco_id: string; id?: string; tipo: string; utente_id: string }
        Update: { autor_id?: string | null; criado_em?: string; dados?: Json; espaco_id?: string; id?: string; tipo?: string; utente_id?: string }
        Relationships: Rel[]
      }
      seguimentos: {
        Row: { desde: string; membro_id: string; origem: string; utente_id: string }
        Insert: { desde?: string; membro_id: string; origem: string; utente_id: string }
        Update: { desde?: string; membro_id?: string; origem?: string; utente_id?: string }
        Relationships: Rel[]
      }
      utentes: {
        Row: { nif: string | null; numero_sns: string | null; subsistema: string | null; numero_beneficiario: string | null; lembretes_email: boolean; chat_estado: string; cidade: string | null; clinica_onde_visto: string | null; criado_em: string; criado_por: string | null; data_nascimento: string | null; email: string | null; espaco_id: string; id: string; nome: string; sexo: string | null; telefone: string | null }
        Insert: { nif?: string | null; numero_sns?: string | null; subsistema?: string | null; numero_beneficiario?: string | null; lembretes_email?: boolean; chat_estado?: string; cidade?: string | null; clinica_onde_visto?: string | null; criado_em?: string; criado_por?: string | null; data_nascimento?: string | null; email?: string | null; espaco_id: string; id?: string; nome: string; sexo?: string | null; telefone?: string | null }
        Update: { nif?: string | null; numero_sns?: string | null; subsistema?: string | null; numero_beneficiario?: string | null; lembretes_email?: boolean; chat_estado?: string; cidade?: string | null; clinica_onde_visto?: string | null; criado_em?: string; criado_por?: string | null; data_nascimento?: string | null; email?: string | null; espaco_id?: string; id?: string; nome?: string; sexo?: string | null; telefone?: string | null }
        Relationships: Rel[]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      convidar_membro: { Args: { p_email: string; p_espaco: string; p_funcao: string; p_nome_exibicao: string; p_profissao?: string }; Returns: string }
      criar_espaco: { Args: { p_funcao: string; p_nome: string; p_nome_exibicao: string; p_profissao?: string; p_tipo: string }; Returns: string }
      decidir_exportacao: { Args: { p_aprovar: boolean; p_pedido: string }; Returns: undefined }
      definir_chat: { Args: { p_estado: string; p_utente: string }; Returns: undefined }
      definir_estado_membro: { Args: { p_estado: string; p_membro: string }; Returns: undefined }
      definir_manager: { Args: { p_manager: boolean; p_membro: string }; Returns: undefined }
      eliminar_conversa: { Args: { p_utente: string }; Returns: undefined }
      guardar_perfil: { Args: { p_cedula: string; p_clinica: string; p_especialidade: string; p_nome: string }; Returns: undefined }
      pedir_exportacao: { Args: { p_ambito: string; p_espaco: string; p_motivo?: string; p_utente?: string }; Returns: string }
      segue_utente: { Args: { p_utente: string }; Returns: boolean }
      usar_exportacao: { Args: { p_pedido: string }; Returns: undefined }
      meu_codigo: { Args: never; Returns: string }
      validar_codigo: { Args: { p_codigo: string }; Returns: boolean }
      minhas_conversas: {
        Args: never
        Returns: { utente_id: string; espaco_id: string; espaco_nome: string; profissionais: string | null; estado: string; ultima_mensagem_em: string | null; ultima_mensagem: string | null; ultima_do_utente: boolean | null }[]
      }
      enviar_mensagem_app: { Args: { p_utente: string; p_texto: string; p_anexos?: Json }; Returns: string }
      aceitar_convite_app: { Args: { p_token: string }; Returns: string }
      resumo_faturacao: { Args: { p_espaco: string; p_de: string; p_ate: string }; Returns: Json }
      consulta_por_token: { Args: { p_token: string }; Returns: Json }
      responder_confirmacao: { Args: { p_token: string; p_vem: boolean }; Returns: Json }
      definir_ia_resumo: { Args: { p_espaco: string; p_ligar: boolean }; Returns: undefined }
      registar_resumo_ia: { Args: { p_utente: string }; Returns: undefined }
      conta_corrente: { Args: { p_utente: string }; Returns: Json }
      mapa_comissoes: { Args: { p_espaco: string; p_de: string; p_ate: string }; Returns: Json }
      relatorio_financeiro: { Args: { p_espaco: string; p_de: string; p_ate: string }; Returns: Json }
      pagina_marcacao: { Args: { p_slug: string }; Returns: Json }
      vagas_online: { Args: { p_slug: string; p_servico: string; p_profissional: string; p_de: string; p_ate: string }; Returns: string[] }
      marcar_online: { Args: { p_slug: string; p_servico: string; p_profissional: string; p_inicio: string; p_nome: string; p_email: string | null; p_telefone: string; p_data_nascimento: string | null; p_nota: string | null; p_consentimento: boolean }; Returns: Json }
      decidir_marcacao: { Args: { p_pedido: string; p_aceitar: boolean }; Returns: string | null }
      definir_marcacao_membro: { Args: { p_membro: string; p_ligar: boolean }; Returns: undefined }
      vagas_por_token: { Args: { p_token: string; p_de: string; p_ate: string }; Returns: string[] }
      reagendar_por_token: { Args: { p_token: string; p_inicio: string }; Returns: Json }
      definir_pagamentos_online: { Args: { p_espaco: string; p_ativo: boolean; p_ambiente: string; p_account_id: string | null; p_api_key: string | null; p_metodos: string[]; p_validade_dias: number }; Returns: undefined }
      easypay_credenciais: { Args: { p_espaco: string }; Returns: { ambiente: string; account_id: string; api_key: string }[] }
      criar_pedido_pagamento: { Args: { p_utente: string; p_consulta: string | null; p_valor: number; p_descricao: string }; Returns: Json }
      cancelar_pedido_pagamento: { Args: { p_pedido: string }; Returns: undefined }
      pedido_pagamento_por_token: { Args: { p_token: string }; Returns: Json }
      registar_tentativa_pagamento: { Args: { p_token: string; p_easypay_id: string; p_metodo: string; p_entidade: string | null; p_referencia: string | null; p_mb_expira: string | null }; Returns: undefined }
      confirmar_pagamento_online: { Args: { p_easypay_id: string; p_valor: number }; Returns: string }
      falhar_tentativa_pagamento: { Args: { p_easypay_id: string }; Returns: undefined }
      meus_pagamentos_app: { Args: Record<string, never>; Returns: { espaco_nome: string; descricao: string; valor: number; estado: string; token: string | null; criado_em: string; expira_em: string }[] }
      insights_financeiros: { Args: { p_espaco: string; p_de: string; p_ate: string }; Returns: Json }
      definir_cobranca_auto: { Args: { p_espaco: string; p_ligar: boolean; p_espera_horas: number; p_lembrete1: number; p_lembrete2: number }; Returns: undefined }
      cobrancas_devidas: { Args: Record<string, never>; Returns: { consulta_id: string; espaco_id: string; utente_id: string; valor: number; inicio: string }[] }
      criar_pedido_auto: { Args: { p_consulta: string; p_valor: number }; Returns: string | null }
      envios_cobranca_pendentes: { Args: Record<string, never>; Returns: { pedido_id: string; token: string; tipo: string; email: string; nome: string; espaco: string; valor: number; descricao: string; mb_entidade: string | null; mb_referencia: string | null; expira_em: string; metodos: string[] }[] }
      marcar_envio_cobranca: { Args: { p_pedido: string; p_tipo: string }; Returns: undefined }
      validar_segredo_cron: { Args: { p_segredo: string }; Returns: boolean }
      mfa_ok: { Args: Record<string, never>; Returns: boolean }
      registar_acesso_ficha: { Args: { p_utente: string }; Returns: undefined }
      acessos_ficha: { Args: { p_utente: string }; Returns: { quando: string; acao: string; pessoa: string; funcao: string | null }[] }
      definir_regime_consulta: { Args: { p_consulta: string; p_entidade: string | null; p_valor: number | null; p_copagamento: number | null; p_autorizacao: string | null }; Returns: undefined }
      marcar_faturacao_entidade: { Args: { p_consultas: string[]; p_estado: string }; Returns: number }
      definir_preco_entidade: { Args: { p_entidade: string; p_servico: string; p_valor: number | null; p_copagamento: number | null }; Returns: undefined }
      recusar_faturacao_entidade: { Args: { p_consultas: string[]; p_motivo: string }; Returns: number }
      registar_recebimento_entidade: { Args: { p_entidade: string; p_data: string; p_referencia: string | null; p_valor_total: number; p_linhas: Json }; Returns: Json }
      painel_receita: { Args: { p_espaco: string; p_de: string; p_ate: string }; Returns: Json }
      marcacao_app_utente: { Args: { p_utente: string }; Returns: Json }
      whoop_da_ficha: { Args: { p_utente: string; p_dias?: number }; Returns: Json }
      definir_ia_transcricao: { Args: { p_espaco: string; p_ligar: boolean }; Returns: undefined }
      definir_ia_plano: { Args: { p_espaco: string; p_ligar: boolean }; Returns: undefined }
      aprovar_rascunho_plano: { Args: { p_rascunho: string; p_passos: Json }; Returns: number }
      marcar_passo_plano: { Args: { p_passo: string; p_dia: string; p_feito: boolean }; Returns: undefined }
      aprovar_rascunho_ia: { Args: { p_rascunho: string; p_diario: string }; Returns: undefined }
      rejeitar_rascunho_ia: { Args: { p_rascunho: string }; Returns: undefined }
      dados_email_cancelamento: { Args: { p_consulta: string }; Returns: Json }
      verificar_documento: { Args: { p_codigo: string }; Returns: Json }
      feed_calendario: { Args: { p_token: string }; Returns: Json }
      definir_faturacao_programa: { Args: { p_espaco: string; p_fornecedor: string; p_conta: string | null; p_api_key: string | null; p_modo: string; p_auto: boolean }; Returns: undefined }
      faturacao_credenciais: { Args: { p_espaco: string }; Returns: { fornecedor: string; conta: string | null; modo: string; api_key: string }[] }
      registar_teste_faturacao: { Args: { p_espaco: string; p_ok: boolean }; Returns: undefined }
      pedir_fatura_pagamento: { Args: { p_pagamento: string }; Returns: string }
      reservar_documentos_faturacao: { Args: { p_espaco: string | null; p_limite: number }; Returns: Database["public"]["Tables"]["documentos_faturacao"]["Row"][] }
      concluir_documento_faturacao: { Args: { p_id: string; p_numero: string | null; p_externo: string | null; p_erro: string | null }; Returns: undefined }
      minhas_clinicas_app: { Args: Record<string, never>; Returns: { espaco_id: string; nome: string; slug: string | null; marcacao_online: boolean; marcacao_auto: boolean }[] }
      marcar_app: { Args: { p_slug: string; p_servico: string; p_profissional: string; p_inicio: string; p_nota: string | null }; Returns: Json }
      meus_pedidos_app: { Args: Record<string, never>; Returns: { pedido_id: string; espaco_nome: string; profissional: string; servico: string; inicio: string; estado: string }[] }
      definir_video_padrao: { Args: { p_espaco: string; p_link: string | null }; Returns: undefined }
      consultas_para_lembrete: {
        Args: { p_de: string; p_ate: string }
        Returns: { consulta_id: string; inicio: string; tipo: string; email: string; utente_nome: string; espaco_nome: string; profissional_nome: string }[]
      }
      marcar_lembrete_enviado: { Args: { p_consulta: string }; Returns: undefined }
      ja_declarou_recomendacao: { Args: never; Returns: boolean }
      resumo_recomendacoes: { Args: never; Returns: Json }
      resumo_recomendacoes_clinica: { Args: { p_espaco: string }; Returns: Json }
      registar_recomendacao: { Args: { p_codigo: string; p_convidado: string; p_convidado_tipo: string }; Returns: string }
      usar_codigo: { Args: { p_codigo: string }; Returns: string }
    }
    Enums: {
      user_role: "physician" | "patient"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      user_role: ["physician", "patient"],
    },
  },
} as const
