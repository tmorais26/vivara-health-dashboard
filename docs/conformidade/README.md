# Conformidade: proteção de dados e regulamentação (app do utente)

> **Rascunho técnico para o advogado / encarregado de proteção de dados (DPO).**
> Descreve o que a app faz hoje, a partir do código e da base de dados. Não é um parecer jurídico.
> Atualizado: 30 nov 2026.

## Documentos

| Documento | Para quê |
|---|---|
| [registo-tratamentos.md](registo-tratamentos.md) | Registo das atividades de tratamento (RGPD, art. 30) |
| [subcontratantes.md](subcontratantes.md) | Fornecedores que tratam dados e transferências para fora da UE |
| [finalidade-pretendida.md](finalidade-pretendida.md) | Análise «é ou não dispositivo médico?» e declaração de finalidade |
| [aipd-rascunho.md](aipd-rascunho.md) | Avaliação de impacto (AIPD / DPIA), rascunho |
| [procedimentos.md](procedimentos.md) | Conservação, direitos dos titulares e violação de dados |

## Decisões tomadas pela Vivara (30 nov 2026)

1. **Papéis (confirmado):**
   - **Clínica = responsável** pelos dados clínicos do portal (consultas, exames, requisições, documentos, pagamentos, dados administrativos).
   - **Vivara = subcontratante** da clínica para esses dados (contrato art. 28 com cada clínica).
   - **Vivara = responsável** pelo que o utente faz na app por iniciativa própria (conta, consentimentos, análises carregadas, wearables, orientação nutricional, recomendações).
2. **Não é dispositivo médico (posição da Vivara).** A declaração de finalidade tem de ser igual em todo o lado e as funções têm de ser coerentes com ela; ver `finalidade-pretendida.md` (idade biológica e orientação nutricional são as que exigem mais cuidado).
3. **Dados dos utentes europeus ficam na Europa.** Ver `subcontratantes.md`. Feito na app: base de dados em Frankfurt, funções em Frankfurt, IA na multi-região UE do Google Vertex AI, letras servidas pelo próprio site.
4. **Apagar a conta dentro da app.** Feito: Perfil → Privacidade → «Apagar conta e dados»; opção de apagar já, sem esperar a janela de exportação; apaga também o que está guardado no telemóvel.

## Decisões que ainda faltam

1. **DPO.** Nomear (interno ou externo) e comunicar à CNPD.
2. **AIPD.** Rever e fechar o rascunho antes de abrir a utentes reais.
3. **Contratos** com os subcontratantes (ver lista) e com as clínicas.
4. **Prazos de conservação** (proposta em `procedimentos.md`).

## O que já está feito na app

- Consentimento explícito para dados de saúde, separado por finalidade (dados de saúde, marketing, cada wearable, IA nutricional), com versão do documento, hash do texto mostrado, data, IP e navegador; registo só de acréscimo.
- Retirar consentimentos (wearables, IA) e encerrar a conta com janela de exportação.
- Base de dados em Frankfurt (eu-central-1); funções do servidor em Frankfurt (fra1).
- Acesso por linha (RLS): cada pessoa só lê o que é seu; consultas, marcação e pagamentos só por funções que filtram pela conta.
- Auditoria nas ações sensíveis (downloads de documentos, alteração de dados administrativos, orientação nutricional, consultas alteradas/desmarcadas).
- Minimização para a IA: só marcadores nutricionais, faixa etária, sexo, IMC e cintura; nunca nome, email ou identificadores.
- Emails de pagamento sem conteúdo clínico (pedido ao portal).
- **30 nov 2026:** as letras deixaram de ser carregadas da Google (o IP do utente já não vai para a Google ao abrir a app).
- **30 nov 2026:** a orientação nutricional com IA passou a correr só na UE (Google Vertex AI, multi-região «eu»); deixou de haver caminho para a API da Anthropic nos EUA.
- **30 nov 2026:** «Apagar já» no ecrã de conta encerrada, que apaga a conta e os dados deste dispositivo.
- **30 nov 2026:** texto do consentimento da IA atualizado (Claude, processado na UE através do Google Cloud), versão `ia-nutricao-v2`; quem autorizou o texto anterior volta a ser perguntado.
- **3 dez 2026:** contas reais deixaram de mostrar dados de demonstração (e a IA nutricional deixou de receber o perfil e os marcadores de demonstração).
- **3 dez 2026:** cópia das análises carregadas na conta (Frankfurt, só o próprio, ligada por omissão com interruptor; desligar apaga a cópia). Cada conta tem o seu espaço no telemóvel. Os ficheiros são apagados com a conta («Apagar já» e tarefa diária após 90 dias).
- Pedido ao portal para passar exames, documentos e dados administrativos para funções RPC: `docs/portal-funcoes-app-exames-documentos.md`.

## E a Octo Health? O que se pode reaproveitar

O que a Octo Health declara publicamente (nov 2026):
- Apresenta-se como **«serviço de bem-estar», não dispositivo médico**, que «não dá aconselhamento médico, diagnóstico ou tratamento».
- Dados de membros na Europa **guardados na Europa**; direitos RGPD explicados num FAQ; apagar a conta dentro da app.
- Declara-se «GDPR ready» e conforme HIPAA (é uma afirmação de marketing; não se encontrou certificação, AIPD pública nem marcação CE).
- Nota: a ficha da App Store indica a Octo Health S.A. e a política de privacidade é da Octo Health Technologies Inc.: duas entidades, o que confunde quem é o responsável. **A Vivara deve evitar isto: uma só entidade responsável, identificada em todo o lado.**

Vale a pena reaproveitar a **estrutura** (não o texto, que é deles):
- uma declaração de finalidade curta e consistente (app, loja, termos, ecrãs);
- um FAQ «os seus dados» simples (onde ficam, quem vê, como apagar);
- o caminho para apagar a conta dentro da app (a Vivara já tem).

**Diferença importante:** a Vivara não é só uma app de bem-estar. Liga-se ao portal das clínicas e mostra dados do processo clínico (consultas, requisições, atestados). Uma frase «isto é só bem-estar» não chega: a classificação depende do que as funções fazem, não do aviso. Ver `finalidade-pretendida.md`.
