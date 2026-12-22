# Registo das atividades de tratamento (RGPD, art. 30) — rascunho

Responsável: Vivara (entidade a identificar: nome, NIF, morada, contacto do DPO).
Titulares: utentes da app (maiores de 18 anos). Dados de saúde = categoria especial (art. 9).

## A. Vivara como responsável

| # | Atividade | Dados | Base legal | Onde | Quem acede | Conservação (proposta) |
|---|---|---|---|---|---|---|
| A1 | Conta e autenticação | email, nome, palavra-passe (hash), sessões | Contrato (6.1.b) | Supabase Auth (UE) | o próprio; equipa técnica em incidente | enquanto a conta existir + período de encerramento |
| A2 | Registo de consentimentos | tipo, ação, versão do documento, hash do texto, idioma, IP, navegador, data | Obrigação legal / prova do consentimento (6.1.c, 7.1) | `consent_events` (UE), só acréscimo | equipa jurídica | 5 anos após o fim da conta (prazo de prescrição; confirmar) |
| A3 | Encerramento e apagamento de conta | motivo, datas | Obrigação legal (17) | `account_closures` | equipa | prova do apagamento; o utente pode apagar já ou esperar 90 dias para exportar |
| A4 | Análises carregadas pelo utente | valores, unidades, referências, laboratório, data, PDF/imagem | Consentimento explícito (9.2.a) | no dispositivo (localStorage/IndexedDB) **e**, com a «cópia na conta» ligada (por omissão; o utente pode desligar), em `app_analises` + armazenamento `app-analises` (Supabase, Frankfurt); RLS: só o próprio | só o próprio | até o utente apagar; desligar a cópia apaga-a da conta; apagada com a conta (ficheiros pela tarefa diária `/api/cron/apagar-contas`) |
| A5 | Diário, sintomas, condições, lembretes, idade | texto livre, condições, datas | Consentimento explícito (9.2.a) | **só no dispositivo** | só o próprio | até o utente apagar |
| A6 | Wearable (WHOOP) | recuperação, VFC, FC em repouso, SpO2, temperatura da pele, sono e fases, frequência respiratória, strain, treinos (desporto, duração, FC, zonas, energia, distância), altura, peso | Consentimento explícito por dispositivo (9.2.a); texto atualizado em 12/2026 (guardado na conta, treinos) | conta real: ligação na conta (chaves cifradas AES-256-GCM, só o servidor) e histórico em formato compacto em `app_whoop_registos`; atualizado ao abrir a app, por avisos assinados da WHOOP (`/api/whoop/avisos`, só identificadores) e por uma tarefa diária; guarda-se o identificador da conta WHOOP para encaminhar os avisos (Supabase UE; o utente lê só os seus); demonstração: cookies httpOnly, sem guardar | o próprio; os profissionais clínicos que seguem cada ficha só se a pessoa ligar a partilha dessa ficha (desligada de início; texto mostrado guardado; cada mudança fica em `partilhas_whoop_registo`; o médico lê só por `whoop_da_ficha`); e as médias na folha «Para levar à consulta», se a pessoa as incluir | todo o histórico disponível na WHOOP, enquanto a ligação e a conta existirem (decisão de 12/2026, antes 12 meses); ao desligar: revoga na WHOOP e apaga ligação e histórico; ao apagar a conta: idem |
| A6b | Altura e peso (Perfil) | altura, peso; IMC calculado na app | Execução do serviço pedido pelo utente / consentimento de dados de saúde | `app_medidas` (Supabase UE; só o próprio, RLS); na demonstração, só no telemóvel | o próprio | até o utente apagar ou a conta ser apagada |
| A7 | Orientação nutricional com IA | marcadores nutricionais, faixa etária, sexo, IMC, cintura; texto gerado; versões; validação | Consentimento explícito específico (9.2.a) | `orientacoes_nutricionais` (UE); gerado no Google Vertex AI, multi-região UE | o próprio; profissional ligado, só se o utente pedir validação | enquanto a conta existir |
| A8 | Programa de recomendação | código, quem recomendou quem (sem nomes visíveis), meses grátis | Contrato / interesse legítimo (6.1.b/f) | tabelas do portal (UE) | equipa | enquanto a conta existir + prazo fiscal se aplicável |
| A9 | Marketing | email | Consentimento (6.1.a), opcional | `consent_events` | equipa | até retirar |

## B. Vivara como subcontratante das clínicas (dados do portal mostrados na app)

Responsável: cada clínica. Base legal da clínica: prestação de cuidados de saúde (9.2.h + Lei 58/2019, art. 29).

| # | Atividade | Dados | Como a app acede |
|---|---|---|---|
| B1 | Consultas e marcação | data, hora, profissional, tipo, estado, link de videoconsulta, pedidos de marcação | funções RPC com a sessão do utente (`minhas_consultas_app`, `marcar_app`, …) |
| B2 | Pagamentos | descrição, valor, estado, prazo, referência Multibanco | `meus_pagamentos_app`, `pedido_pagamento_por_token`; pagamento na página do portal |
| B3 | Exames pedidos e requisições | exames, entidade, informação clínica | servidor da app com chave de serviço, filtrado pelas fichas da conta (**a migrar para RPC**) |
| B4 | Documentos (declarações, atestados) | texto do documento, cabeçalho do profissional | idem B3; PDF gerado a pedido, download auditado |
| B5 | Dados administrativos | NIF, n.º SNS, seguro, n.º beneficiário | idem B3; o utente edita, alteração auditada (sem valores) |

Ponto aberto: B3–B5 usam a chave de serviço no servidor (sempre filtrado pela conta). Recomenda-se passar para funções RPC como B1–B2, para que a regra de acesso viva num só sítio (a base de dados).
