# Vivara: análise granular de funcionalidades (para decidir o MVP)

Levantamento de 11 dez 2026, feito sobre o código da app do utente (`src/routes/app-v2.tsx` e `src/lib/`), a base de dados partilhada (70 tabelas, 122 funções) e os testes em produção.

**O que está auditado e o que não está**
- **App do utente:** auditada no código e testada com contas reais no site publicado.
- **Portal da clínica:** vive noutro projeto (`vivara-plataforma-medico`), que não auditei. O que digo sobre o portal é **inferido do modelo de dados** (tabelas e funções que a app já usa). As telas `/`, `/agenda`, `/utentes`, `/app`… que estão neste repositório são **maquetas com dados fictícios**, não o portal real.
- Os esforços (S/M/L) são estimativas minhas, relativas, para ajudar a comparar. Não são prazos.

## Como ler

| Coluna | Valores |
|---|---|
| **Estado** | ✅ Real (ligado ao servidor e testado) · 🟡 Parcial (só no telemóvel, ou depende de algo externo ainda pendente) · 🎭 Só demonstração (dados fictícios) · ⛔ Não existe |
| **Risco** | Regulatório / legal: **B**aixo · **M**édio · **A**lto (ver `docs/conformidade/finalidade-pretendida.md`) |
| **Falta** | Esforço para fechar o que falta: **S** (horas a 1 dia) · **M** (alguns dias) · **L** (1 a 3 semanas) · **XL** (mais, ou depende de terceiros). «—» = nada a fechar |
| **MVP** | Proposta: **M**ust (sem isto não há produto) · **S**hould (entra se couber) · **L**ater (depois do MVP) · **X** (cortar ou esconder) |

---

## Visão de conjunto

A Vivara são **três produtos** sobre a mesma base de dados:

1. **App do utente** (paciente): análises próprias + ligação à clínica + subscrição.
2. **Portal da clínica** (médicos, receção, financeiro): agenda, fichas, documentos, cobranças, faturação.
3. **Camada de conformidade e operações** (RGPD, dispositivo médico, contratos, DPO): quase tudo isto **não é código**.

| Número | Valor |
|---|---|
| App do utente | 1 ficheiro principal de ~8.800 linhas, cerca de 40 ecrãs, 114 testes automáticos (só lógica pura) |
| Base de dados | cerca de 70 tabelas, 122 funções, RLS em todas |
| Dados hoje | 9 fichas de utente, 25 consultas, 2 contas de utente ligadas: **tudo de teste**, ainda não há utilizadores reais |
| Em produção | Tudo o que está marcado ✅ abaixo, menos a cobrança de subscrição (planos desligados) |

---

## A. App · Conta e acesso

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| A1 | Registo com email e palavra-passe | Cria conta; o servidor valida e regista os consentimentos | ✅ | B | — | M |
| A2 | Declaração de 18+ e aceitação de Termos e Política | Caixas obrigatórias, texto versionado | ✅ | B | Revisão do advogado | M |
| A3 | Consentimento explícito de dados de saúde | Caixa própria, separada, com hash do texto e IP | ✅ | M | Revisão do advogado | M |
| A4 | Entrada por convite da clínica | Ligação `?convite=` liga a conta à ficha | ✅ | B | — | M |
| A5 | Entrada por código de recomendação | `?codigo=VIV-…` valida e aplica | ✅ | B | — | S |
| A6 | Início de sessão | Sessão Supabase | ✅ | B | — | M |
| A7 | Confirmação de email | Ecrã «Verifique o email» | 🟡 | B | Email por SMTP na UE (hoje é o do Supabase) | M |
| A8 | **Recuperar palavra-passe** | Não existe «Esqueci-me» | ⛔ | B | S | **M** |
| A9 | Alterar palavra-passe, email, nome | Não existe | ⛔ | B | S | S |
| A10 | Verificação em dois passos (2FA) do utente | Não existe (a base já suporta `mfa_ok`) | ⛔ | M | M | L |
| A11 | Bloqueio da app por PIN ou biometria | Não existe (mitiga telemóvel perdido, ver AIPD) | ⛔ | M | M | S |
| A12 | Entrar com Apple ou Google | Não existe | ⛔ | B | M | L |
| A13 | Várias clínicas na mesma conta | Funciona (consultas, mensagens, pagamentos por clínica) | ✅ | B | — | M |
| A14 | Conta de demonstração | Dados fictícios, nada vai ao servidor | ✅ | B | — | S (para vendas) |
| A15 | Idioma PT / EN | Interface bilingue; conteúdos clínicos só PT | ✅ | B | Rever EN | S |

## B. App · Privacidade e direitos RGPD

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| B1 | Registo de consentimentos por finalidade | Só acréscimo, com versão e hash (`consent_events`) | ✅ | B | — | M |
| B2 | Novo consentimento quando o texto muda | Ecrã de re-aceitação | ✅ | B | — | M |
| B3 | Retirar consentimentos (marketing, IA, wearables) | Interruptores em Privacidade | ✅ | B | — | M |
| B4 | Encerrar conta com janela de exportação (90 dias) | Pedido e apagamento automático | ✅ | B | Ligar a tarefa diária (feito) | M |
| B5 | **Apagar a conta já**, dentro da app | Apaga conta, ficheiros e dados do telemóvel | ✅ | B | — | M |
| B6 | Exportar os meus dados (JSON) | Telemóvel (análises, diário, condições…) + do servidor só perfil, consentimentos e encerramentos | 🟡 | M | Incluir o que a Vivara guarda e hoje fica de fora: orientações nutricionais, subscrição e cópia das análises na conta | M |
| B7 | Apagar uma análise ou limpar o dispositivo | Botão por análise | ✅ | B | — | M |
| B8 | Dados na UE | Base em Frankfurt, funções em Frankfurt, IA na UE, letras locais | ✅ | B | — | M |
| B9 | Ecrã «Privacidade» (onde ficam os dados, quem vê) | Texto explicativo | ✅ | M | Rever com advogado | M |
| B10 | **Quem viu os meus dados** | Não existe (o portal já regista acessos às fichas) | ⛔ | B | M (precisa de função no portal) | L |
| B11 | Cópia das análises na conta, com interruptor | Ligada por omissão; desligar apaga | ✅ | M | — | S |

## C. App · Análises e resultados (o «núcleo Vivara»)

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| C1 | Carregar PDF com texto | Lê no telemóvel (pdf.js); deteta laboratório e data | ✅ | B | — | M |
| C2 | Carregar fotografia ou PDF digitalizado | OCR no telemóvel (tesseract), menos fiável | ✅ | B | — | M |
| C3 | Reconhecimento de marcadores e unidades | 77 marcadores com conversão de unidades; 7 laboratórios reconhecidos | ✅ | B | Alargar catálogo e laboratórios | M |
| C4 | Revisão valor a valor antes de guardar | Corrige, retira, assume unidades em falta | ✅ | B | — | M |
| C5 | Marcação de valores suspeitos | Avisa quando o valor é fisicamente impossível | ✅ | B | — | M |
| C6 | Guardar no telemóvel + original | localStorage + IndexedDB, por conta | ✅ | B | — | M |
| C7 | Cópia na conta (vários telemóveis) | Sincroniza nos dois sentidos, incluindo apagadas | ✅ | M | — | S |
| C8 | Lista de marcadores por estado e por painel | «Fora do alvo / dentro / sem dados» por intervalo do laboratório | ✅ | **M** | Rever o rótulo «fora do alvo» | M |
| C9 | Detalhe do marcador | Gráfico, historial, linha de mudança de laboratório | ✅ | B | — | M |
| C10 | Origem de cada valor | «PDF p. 2 · confirmado por si» | ✅ | B | — | M |
| C11 | Valores de laboratórios diferentes avisados | Nota quando muda o laboratório | ✅ | B | — | S |
| C12 | **Para levar à consulta** | Lista de marcadores + nota + PDF para partilhar | ✅ | B | — | S |
| C13 | Ver o documento original | Abre o PDF ou a imagem guardada | ✅ | B | — | M |
| C14 | Pesquisa nos meus dados | Por marcador | ✅ | B | — | L |
| C15 | Registos (linha do tempo) e calendário | Análises carregadas + consultas | ✅ | B | — | S |
| C16 | Importar resultados enviados pela clínica | Os resultados do portal (`analises`, `resultados`) **não aparecem** na app | ⛔ | B | L (função no portal + ecrã) | S |
| C17 | Importar exportações de wearables (Apple Health, Oura) | Não existe | ⛔ | B | L | L |
| C18 | Imagiologia (DICOM) e receitas manuscritas | Não existe | ⛔ | B | XL | L |
| C19 | Notas clínicas por marcador | Textos fixos só da demonstração; escondidos em contas reais | 🎭 | M | — (já escondido) | X |

## D. App · Indicadores calculados (zona de risco regulatório)

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| D1 | **Idade biológica (PhenoAge)** | Calcula com 9 marcadores carregados | ✅ | **A** | Parecer de regulamentação (MDR) ou esconder | X até haver parecer |
| D2 | Score de longevidade | Valores fixos de demonstração | 🎭 | A | Não implementar | X |
| D3 | Ritmo face ao histórico (Whoop) | Compara o último dia com a mediana dos anteriores | ✅ | M | — | L |
| D4 | «Sinais dos últimos 7 dias» | Só com wearable ligado; senão convida a ligar | 🟡 | B | — | L |
| D5 | Plano de hoje (medicação e suplementos) | Dados fictícios; escondido em contas reais | 🎭 | M | Só faz sentido com dados da clínica | X |
| D6 | Nutrição e suplementos (histórico, doses) | Dados fictícios; escondido em contas reais | 🎭 | M | Idem | X |

## E. App · Registo pessoal

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| E1 | Diário (humor, energia, sono, sintomas) | Só no telemóvel; a clínica **não vê** | 🟡 | B | Função no portal para partilhar | S |
| E2 | Registo de sintomas com intensidade e tendência | Só no telemóvel | 🟡 | B | Idem | S |
| E3 | Condições de saúde | Lista própria, só no telemóvel | 🟡 | M | Idem | L |
| E4 | Lembretes | Só no telemóvel, aparecem no calendário | 🟡 | B | Notificações push | L |
| E5 | Calendário | Consultas reais + lembretes | ✅ | B | — | S |
| E6 | Assistente | Responde por regras (datas, documentos, lembretes); **não** é IA e não interpreta | ✅ | M | — | L |

## F. App · Wearables

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| F1 | **Whoop** | OAuth real; sono, HRV, FC em repouso, recuperação | ✅ | M | — | L |
| F2 | Apple Watch / Apple Health | Só aparece na lista; não liga | 🎭 | M | XL (precisa de app nativa ou importação de ficheiro) | L |
| F3 | Oura, Garmin, Fitbit, Google Health Connect, Libre | Só aparecem na lista; não ligam | 🎭 | M | L por cada integração | L |
| F4 | Escolha da fonte principal por métrica | Evita duas fontes na mesma linha | ✅ | B | — | L |

## G. App · Orientação nutricional com IA

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| G1 | Consentimento específico da IA, versionado | Caixa própria, retirável | ✅ | M | — | S |
| G2 | Regras de segurança antes da IA (gate) | Bloqueia menores, gravidez, condições, valores críticos | ✅ | A | — | S |
| G3 | Orientação gerada (Claude no Google Vertex AI, UE) | Alimentos a privilegiar e a reduzir, ligados a marcadores | 🟡 | **A** | Variáveis do Google Cloud na Vercel; parecer MDR | X até haver parecer |
| G4 | Etiqueta «Gerado por AI · não validado» | Sempre visível | ✅ | M | — | S |
| G5 | Pedir validação a um profissional | Cria pedido no portal; o profissional edita e valida | 🟡 | M | O portal tem de ter a fila (prompt já escrito) | L |
| G6 | Minimização para a IA | Só marcadores nutricionais, faixa etária, sexo, IMC | ✅ | B | — | S |

## H. App · Consultas (ligação à clínica)

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| H1 | Ver consultas (próximas e passadas) | Por clínica; horas em Lisboa | ✅ | B | — | M |
| H2 | Confirmar ou dizer que não vai | Resposta por token | ✅ | B | — | M |
| H3 | Reagendar | Escolha de nova vaga | ✅ | B | — | M |
| H4 | **Marcar consulta** | Serviço → profissional → vaga → confirmação | ✅ | B | — | M |
| H5 | Regra «quem pode marcar» por clínica | O portal já a aplica; a app mostra o motivo | ✅ | B | Testar com um utente sem médico atribuído | M |
| H6 | Pedidos de marcação pendentes | A clínica aprova ou recusa | ✅ | B | — | M |
| H7 | Link de videoconsulta | Abre o link seguro da consulta | ✅ | B | — | M |
| H8 | Cancelar consulta | Só via «não vou» ou contacto com a clínica | 🟡 | B | Rever regras com a clínica | S |
| H9 | Lista de espera | Existe no portal; não na app | ⛔ | B | M | L |

## I. App · Mensagens com a clínica

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| I1 | Conversa por clínica, em tempo real | Texto + realtime | ✅ | M | — | M |
| I2 | Anexos (PDF e imagem até 10 MB, 5 por mensagem) | Armazenamento privado | ✅ | M | — | M |
| I3 | Conversa ativada ou bloqueada pela clínica | Só lê se bloqueada | ✅ | B | — | M |
| I4 | Aviso de urgência (112 / SNS 24) | Sempre visível | ✅ | M | Rever texto com advogado | M |
| I5 | Contador de não lidas | No separador | ✅ | B | — | M |
| I6 | Notificação fora da app (push ou email) | Não existe | ⛔ | B | M | S |

## J. App · Pagamentos à clínica

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| J1 | Lista de pagamentos por pagar e pagos | Por clínica | ✅ | B | — | M |
| J2 | Pagar (cartão, MB WAY, Multibanco) | Abre a página de pagamento do portal; **nada é pago dentro da app** | ✅ | B | — | M |
| J3 | Referência Multibanco e prazo | Mostradas quando existem | ✅ | B | — | M |
| J4 | Aviso no Início e notificação | Quando há pagamento por pagar | ✅ | B | — | M |
| J5 | Email da clínica ao utente | Pedido ao portal (prompt já escrito) | 🟡 | B | Portal | M |
| J6 | Faturas e recibos | Pedir fatura existe no portal; não na app | ⛔ | B | M | S |

## K. App · Documentos e dados da clínica

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| K1 | Exames pedidos | Lista dos pedidos da clínica | ✅ | B | — | S |
| K2 | Requisições em PDF | Gera o PDF; descarregar e partilhar | ✅ | B | — | S |
| K3 | Documentos emitidos (declarações, atestados) em PDF | Idem, com registo de auditoria | ✅ | B | — | S |
| K4 | Os meus dados (NIF, SNS, seguro) | Editar, com auditoria só dos nomes dos campos | ✅ | B | — | S |
| K5 | Receitas e prescrições | Não existe na app | ⛔ | M | L (depende do portal) | L |
| K6 | Medicação e alergias vindas da clínica | Existem no portal; não na app | ⛔ | M | M | L |
| K7 | Partilhar um documento | Folha de partilha do telemóvel | ✅ | B | — | S |

## L. App · Notificações

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| L1 | Caixa de avisos dentro da app | Consultas por confirmar, pagamentos, mensagens | ✅ | B | — | M |
| L2 | Preferências de notificação | Interruptores só locais, sem efeito | 🎭 | B | M | S |
| L3 | **Push no telemóvel** | Não existe (precisa de chaves próprias e do portal para enviar) | ⛔ | B | L | S |
| L4 | Email de lembrete de consulta | Feito pelo portal | ✅ | B | — | M |

## M. App · Subscrição e crescimento (negócio)

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| M1 | Escolher plano (mensal ou anual) | Ecrã de planos logo a seguir ao registo | 🟡 | M | **Preços e dias de teste por definir** | M se o utente paga |
| M2 | Teste grátis com cartão (checkout Easypay dentro da app) | Funciona no sandbox | 🟡 | M | Conta Easypay de produção | M se o utente paga |
| M3 | Cobrança automática, cancelar, voltar a subscrever | Funciona; tolerância de 7 dias se falhar | 🟡 | M | Idem | M se o utente paga |
| M4 | Aviso da Easypay (webhook) | Rota com código partilhado e confirmação na API | 🟡 | B | Código e URL no backoffice da Easypay | M se o utente paga |
| M5 | Parar a cobrança ao encerrar a conta | Feito | ✅ | B | — | M se o utente paga |
| M6 | Textos de renovação e livre resolução (14 dias) | Marcados para o advogado | 🟡 | **A** | Advogado | M se o utente paga |
| M7 | Programa de recomendação de médicos | Código, convites, meses grátis | ✅ | B | — | S |
| M8 | Aplicar o mês grátis na Easypay | O mês fica registado, não adia a cobrança | 🟡 | B | M | L |
| M9 | Pagar subscrição com MB WAY ou Multibanco | A Easypay não faz recorrência por esses métodos | ⛔ | B | — (limite do fornecedor) | X |
| M10 | Faturação da subscrição (fatura ao utente) | Não existe | ⛔ | M | M | M se o utente paga |

## N. App · Plataforma e infraestrutura

| # | Funcionalidade | O que faz hoje | Estado | Risco | Falta | MVP |
|---|---|---|---|---|---|---|
| N1 | Instalável no telemóvel (PWA) | Ícone, ecrã inteiro, abre sem rede | ✅ | B | — | M |
| N2 | App nativa (iOS e Android) | Não existe | ⛔ | M | XL | L |
| N3 | Testes automáticos | 114 testes de lógica no GitHub; **sem testes de ecrã** | 🟡 | B | M | S |
| N4 | Tarefa diária de apagamento de contas | Vercel Cron | ✅ | B | — | M |
| N5 | Ficheiro de 8.800 linhas | Difícil de mudar com segurança | 🟡 | B | L (dividir) | S |
| N6 | Registo de erros e monitorização | Só logs da Vercel | ⛔ | B | S | S |
| N7 | Ambientes (teste e produção) separados | Mesma base e mesmo projeto | ⛔ | M | M | S |
| N8 | Cópias de segurança e recuperação | Padrão do Supabase, não testado | 🟡 | M | S | M |

## O. Portal da clínica (**inferido da base de dados**, não auditado)

| # | Funcionalidade | Evidência no modelo de dados | Perto da app? | MVP |
|---|---|---|---|---|
| O1 | Espaços (clínica ou consultório), equipa, papéis (admin, clínico, receção, faturação), convites | `espacos`, `membros`, `convidar_membro`, `e_admin`… | Sim | M |
| O2 | Fichas de utente, médico que segue, convite para a app | `utentes`, `seguimentos`, `convites_app` | Sim | M |
| O3 | Agenda: horários, ausências, consultas, lista de espera | `horarios`, `ausencias`, `consultas`, `lista_espera` | Sim | M |
| O4 | Marcação online (pública e pela app), regras, antecedência, aprovação | `marcacoes_online`, `marcacao_regra`, `vagas_online` | Sim | M |
| O5 | Lembretes e confirmação de consulta por token | `consultas_para_lembrete`, `consulta_por_token` | Sim | M |
| O6 | Registo clínico, observações, partilhas com outros profissionais | `registos_clinicos`, `observacoes`, `observacao_partilhas` | Não | S |
| O7 | Diários do utente visíveis ao clínico (partilha) | `diarios`, `diario_partilhas` | Parcial | L |
| O8 | Medicação e alergias | `medicacoes`, `alergias` | Não | S |
| O9 | Análises e resultados da clínica, alvos por marcador | `analises`, `resultados`, `alvos_marcador` | Não (C16) | S |
| O10 | Pedidos de exame, requisições, documentos emitidos e modelos | `pedidos_exame`, `requisicoes`, `documentos_emitidos`, `modelos_documento` | Sim | M |
| O11 | Chat com utentes, canal interno | `chat_mensagens`, `canal_mensagens` | Sim | M |
| O12 | Notificações para a equipa | `notificacoes`, `preferencias_notificacao` | Parcial | M |
| O13 | Serviços e preços | `servicos`, `itens_cobranca` | Sim | M |
| O14 | Pedidos de pagamento ao utente, cobrança automática, tentativas | `pedidos_pagamento`, `pagamentos_config`, `chamar_cobrancas` | Sim | M |
| O15 | Caixa e movimentos | `caixas`, `movimentos_caixa` | Não | L |
| O16 | Despesas e fornecedores | `despesas`, `fornecedores` | Não | L |
| O17 | Prestadores, comissões e pagamentos a prestadores | `prestadores`, `comissoes_regras`, `mapa_comissoes` | Não | L |
| O18 | Entidades (seguros, convenções), preços por entidade, faturação a entidades, recebimentos | `entidades`, `entidade_precos`, `recebimentos_entidade` | Não | L |
| O19 | Faturação certificada (documentos, integração com programa) | `faturacao_config`, `documentos_faturacao`, `definir_faturacao_programa` | Parcial | L |
| O20 | Painéis financeiros (receita, relatórios, insights) | `painel_receita`, `relatorio_financeiro`, `insights_financeiros` | Não | L |
| O21 | Exportação de dados com aprovação e auditoria de acessos | `pedidos_exportacao`, `auditoria`, `acessos_ficha` | Sim (B10) | M |
| O22 | Validação de orientações nutricionais da IA | `pedidos_validacao_nutricao`, `orientacoes_auditoria` | Sim (G5) | L |
| O23 | Resumo por IA para o clínico | `definir_ia_resumo`, `registar_resumo_ia` | Não | X (risco A) |
| O24 | 2FA para profissionais | `mfa_ok` existe, mas só vale para quem ativou um fator; **não é obrigatória** | Não | S (obrigar) |

Os módulos O15 a O20 são, na prática, um **programa de gestão de clínica**. Não são necessários para o utente e pesam muito em manutenção.

## P. Conformidade e operações (quase tudo fora do código)

| # | Item | Estado | Quem | MVP |
|---|---|---|---|---|
| P1 | Nomear DPO e comunicar à CNPD | ⛔ | Vivara | **M** |
| P2 | AIPD (avaliação de impacto) fechada | 🟡 rascunho | DPO + advogado | **M** |
| P3 | Contratos de subcontratação (art. 28) com cada clínica | ⛔ | Advogado | **M** |
| P4 | Contratos com subcontratantes (Supabase, Vercel, Google Cloud, Easypay, SMTP) | ⛔ | Vivara | **M** |
| P5 | Parecer de regulamentação sobre dispositivo médico (idade biológica, IA nutricional) | ⛔ | Especialista MDR | M para decidir D1 e G3 |
| P6 | Termos, Política de Privacidade e livre resolução revistos | 🟡 | Advogado | **M** |
| P7 | Prazos de conservação aprovados | 🟡 proposta | DPO | M |
| P8 | Procedimento de violação de dados (72 h) | 🟡 rascunho | DPO | M |
| P9 | Email por SMTP na UE | ⛔ | Vivara | M |
| P10 | Variáveis de produção: Google Vertex AI, Easypay de produção | ⛔ | Vivara | M (se G3 e M entrarem) |
| P11 | Proteção contra palavras-passe expostas no Supabase | ⛔ | Vivara (1 interruptor) | M |
| P12 | Política de apoio ao cliente e resposta a pedidos RGPD | ⛔ | Vivara | M |

## Q. Ecrãs ainda de demonstração (sem caminho em contas reais, mas ainda no código)

Equipa clínica (com «Revogar» fictício), Laboratórios ligados, Farmácia e renovações, Resumo de consulta, Mensagens de demonstração, Importar para calendário, Notas clínicas por marcador, Score de longevidade, Plano de hoje, Nutrição e suplementos, Avisos de demonstração. **Proposta: cortar do MVP** (ou deixar só na conta de demonstração), para não dar a ideia de que existem.

---

## Lacunas que um utilizador real nota logo

1. **Não há «Esqueci-me da palavra-passe»** (A8). Bloqueia qualquer utilizador real.
2. **Os resultados que a clínica regista no portal não aparecem na app** (C16). Hoje só se vê o que a pessoa carrega.
3. **Diário e sintomas não chegam à clínica** (E1, E2), embora a app diga «registe… para a sua equipa».
4. **Não há avisos fora da app** (I6, L3): mensagens e consultas dependem de a pessoa abrir a app.
5. **Os pagamentos e a subscrição ainda não cobram de verdade** (M): planos sem preço, conta Easypay de teste.
6. **O que a app mostra como «Fora do alvo»** (C8) é uma comparação com o intervalo impresso no laboratório. Convém que o texto o diga, para não ser lido como diagnóstico.

## Proposta de MVP

**Princípio:** o MVP é «a minha clínica e as minhas análises, no telemóvel, sem riscos regulatórios por resolver». Fica de fora tudo o que pode ser dispositivo médico ou que só existe como demonstração.

### Núcleo do MVP (Must)
| Bloco | Itens |
|---|---|
| Conta | A1–A4, A6, A7, **A8**, A13 |
| Privacidade | B1–B9 |
| Análises | C1–C6, C8–C10, C13 |
| Clínica | H1–H7, I1–I5, J1–J5, L1, L4 |
| Plataforma | N1, N4, N8 |
| Portal | O1–O5, O10, O11, O13, O14, O21 |
| Conformidade | P1–P4, P6–P12 |
| Negócio | M1–M6, M10 **só se o utente é quem paga** |

### Se couber (Should)
C7, C11, C12, C15, E1, E2, E5, G1, G4, H8, I6, J6, K1–K4, K7, L2, L3, M7, A5, A9, A11, N3, N5–N7, O6, O8, O9 (com C16).

### Depois do MVP (Later)
Verificação em dois passos do utente (A10), wearables (F1–F4, C17), importação de DICOM (C18), partilha de diário e condições (E3, E4, O7), assistente (E6), pesquisa (C14), validação profissional da IA (G5, O22), módulos financeiros do portal (O15–O20), app nativa (N2), push (se não couber).

### Fora do MVP (cortar ou esconder)
- **D1 idade biológica** e **G3 orientação nutricional com IA** até haver parecer de regulamentação (P5). Estão feitas, só ficam desligadas por uma opção.
- D2, D5, D6 e todos os ecrãs do grupo Q.
- O23 resumo por IA para o clínico.
- M9 pagamento recorrente por MB WAY ou Multibanco (a Easypay não o permite).

## Decisões que dependem de si

1. **Quem paga?** O utente (subscrição, M) ou a clínica (por utente ou por lugar)? Muda o que é Must.
2. **O MVP inclui o portal completo ou só o essencial para a clínica?** Os módulos O15–O20 são grandes e podem esperar.
3. **Idade biológica e IA nutricional:** esperar pelo parecer ou lançar com a ressalva? (recomendo esperar).
4. **Resultados da clínica na app (C16):** entram no MVP? Faz a app útil a quem não carrega ficheiros.
5. **Avisos fora da app:** email chega para o MVP, ou push é obrigatório?
6. **Preços e dias de teste** (M1).
