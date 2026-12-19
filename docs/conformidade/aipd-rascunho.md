# Avaliação de impacto sobre a proteção de dados (AIPD / DPIA) — rascunho

Obrigatória: tratamento de dados de saúde em larga escala (RGPD, art. 35.3.b; lista da CNPD). Fazer **antes** de abrir a utentes reais e rever quando houver mudanças relevantes.

## 1. Descrição

App web do utente da Vivara ligada ao portal das clínicas (mesma base de dados Supabase, UE). Finalidades: organizar análises e documentos de saúde, consultas, pagamentos, wearables e orientação nutricional opcional com IA. Ver `registo-tratamentos.md`.

## 2. Necessidade e proporcionalidade

- Bases legais por finalidade (registo, secção A/B).
- Minimização: diário e sintomas ficam **só no dispositivo**; as análises carregadas ficam no dispositivo e numa cópia na conta (UE, só o próprio acede, pode desligar); para a IA vão só dados nutricionais sem identificação direta; emails sem conteúdo clínico.
- WHOOP (conta real): guarda-se só um formato compacto dos registos (números usados nos ecrãs, sem identificadores da conta WHOOP), enquanto a Whoop estiver ligada e a conta existir (todo o histórico que a WHOOP tiver, a pedido do responsável em 12/2026); as chaves de acesso ficam cifradas e nunca chegam à app. Desligar apaga tudo e revoga o acesso na WHOOP.
- Titular das análises: ao carregar, a app lê o nome no documento (só no telemóvel, não é guardado) e compara-o com o da conta; sem nome, ou com outro nome, pede à pessoa que confirme que a análise é sua (evita dados de terceiros na conta).
- Transparência: consentimentos separados e versionados; política de privacidade (a rever).
- Direitos: exportar, retirar consentimentos, encerrar conta (ver `procedimentos.md`).

## 3. Riscos e medidas

| Risco | Probabilidade / gravidade | Medidas existentes | Medidas a acrescentar |
|---|---|---|---|
| Acesso indevido a dados de outro utente | baixa / alta | RLS; RPC filtradas por `auth.uid()`; servidor filtra por fichas ligadas; testes | passar exames/documentos/dados para RPC; teste com 2 contas reais |
| Dispositivo partilhado ou perdido (dados no telemóvel) | média / alta | botão para apagar as análises do dispositivo; «Apagar já» limpa tudo o que a app guarda no telemóvel | avisar no registo que as análises ficam no telemóvel; apagar dados locais ao sair (opção); bloqueio por PIN/biometria |
| Conta comprometida (palavra-passe) | média / alta | Supabase Auth | ligar «leaked password protection»; limite de tentativas; 2FA para profissionais no portal |
| Transferência para fora da UE | baixa / média | base de dados e funções em Frankfurt; IA na multi-região UE (Vertex AI); letras no próprio site; minimização; consentimento específico da IA | DPA com Supabase, Vercel e Google; SMTP europeu para os emails da autenticação |
| Erro de leitura/conversão de análises | média / média | revisão humana antes de guardar; testes; mostra valor original | aviso permanente «confirme com o original» |
| Orientação da IA inadequada | baixa / alta | regras sem IA (bloqueios), filtro de saída, rótulo «não validado», validação por profissional | decisão MDR; revisão clínica dos textos |
| Logs com dados de saúde | baixa / média | só mensagens de erro técnicas nos logs | política de retenção de logs na Vercel/Supabase |
| Email lido por terceiros | média / média | emails sem conteúdo clínico | manter regra nos templates do portal |
| Violação de dados | baixa / alta | auditoria, RLS | procedimento de 72 h (ver `procedimentos.md`), contactos definidos |

## 4. Parecer do DPO e decisão

(a preencher)
