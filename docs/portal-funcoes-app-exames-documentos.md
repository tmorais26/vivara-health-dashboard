# Prompt para o chat do portal: funções da app para exames, documentos e dados do utente

Copie o texto abaixo para o chat do projeto do portal (vivara-plataforma-medico).

---

Contexto: a app do utente usa o mesmo Supabase. As consultas e os pagamentos já são lidos só por funções RPC com a sessão do utente (`minhas_consultas_app`, `meus_pagamentos_app`, …). Os exames pedidos, as requisições, os documentos e os dados administrativos ainda são lidos pelo servidor da app com a chave de serviço (sempre filtrados por `utente_contas.user_id`). Para a regra de acesso ficar num só sítio (a base de dados), cria estas funções no mesmo estilo das que já existem: `security definer`, `search_path = public`, filtradas por `utente_contas.user_id = auth.uid()`, `execute` só para `authenticated`, sem devolver IDs internos que a app não precise.

1) `meus_exames_app()` → tabela
   `pedido_id, descricao, pedido_em (date), prazo (date), estado ('pendente'|'recebido')` (sem cancelados), do mais recente para o mais antigo.

2) `minhas_requisicoes_app()` → tabela
   `requisicao_id, emitida_em, exames (jsonb: lista de nomes), entidade (texto já legível: entidade_nome ou Particular/ADSE/Seguro), urgente, profissional (nome de exibição)`.

3) `requisicao_app(p_id uuid)` → jsonb para gerar o PDF
   `{ cabecalho, utente: { nome, numero_sns, nif }, entidade, numero_beneficiario, exames, informacao_clinica, urgente, emitida_em }`; `null` se não for do utente. Regista em `auditoria` («documento_descarregado_app»).

4) `meus_documentos_app()` → tabela
   `documento_id, tipo ('presenca'|'acompanhante'|'atestado'), titulo, emitido_em, profissional`. Só estes três tipos (relatórios e outros não vão para a app).

5) `documento_app(p_id uuid)` → jsonb `{ tipo, titulo, corpo, cabecalho, emitido_em }`; `null` se não for do utente ou não for um dos três tipos. Regista em `auditoria`.

6) `meus_dados_app()` → jsonb `{ nif, numero_sns, seguro, numero_beneficiario, clinicas: [nomes] }` (da ficha mais recente com dados).

7) `guardar_meus_dados_app(p_nif text, p_numero_sns text, p_seguro text, p_numero_beneficiario text)` → `'ok'` ou erro com mensagem clara.
   - Valida: NIF 9 dígitos com dígito de controlo; SNS 9 dígitos; seguro ≤ 120; beneficiário ≤ 40; vazio = null.
   - Atualiza todas as fichas ligadas à conta.
   - Regista em `auditoria` por clínica só QUAIS campos mudaram (nunca os valores).

Regras: não alterar tabelas existentes; português de Portugal nas mensagens de erro.

Antes de escrever código, diz-me as funções e os grants que vais criar.
