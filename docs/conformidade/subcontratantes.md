# Subcontratantes e transferências — rascunho

Para cada um: contrato de subcontratação (art. 28), região dos dados, e se há transferência para fora do EEE (cap. V).

| Fornecedor | Para quê | Dados | Região | Fora do EEE? | O que falta confirmar |
|---|---|---|---|---|---|
| **Supabase** | base de dados, autenticação, ficheiros | todos os dados do servidor | Frankfurt (eu-central-1) | empresa dos EUA (acesso de suporte) | DPA assinado; cláusulas-tipo / DPF; sub-subcontratantes (AWS) |
| **Vercel** | alojamento da app e funções | pedidos, IP, registos técnicos; dados que passam nas funções | funções em Frankfurt (fra1); rede global de distribuição | sim (empresa dos EUA; logs) | DPA; retenção dos logs; garantir que os logs não guardam dados de saúde |
| **Google Cloud (Vertex AI)** | gerar a orientação nutricional com o modelo Claude | marcadores nutricionais, faixa etária, sexo, IMC, cintura (sem identificação direta) | **multi-região UE** (`aiplatform.eu.rep.googleapis.com`) | processamento na UE; empresa dos EUA | DPA da Google Cloud; confirmar retenção e não-treino dos pedidos ao modelo; mencionar na política de privacidade e no consentimento da IA |
| ~~Anthropic (API direta)~~ | — | — | — | — | **deixou de ser usada a 30 nov 2026**: a API direta não permite fixar o processamento na UE |
| **WHOOP** | dados do wearable, por iniciativa do utente | métricas fisiológicas | EUA | sim, mas o utente liga a sua própria conta | é um terceiro escolhido pelo utente (não subcontratante); explicar na política |
| **Easypay** (via portal) | pagamentos | valor, referência, método | Portugal | não | contrato da clínica/portal |
| **Serviço de email** (portal) | lembretes, avisos de pagamento | email, nome, clínica, valor | a confirmar | a confirmar | DPA; região |
| ~~Google Fonts~~ | letras | IP do utente | — | — | **removido a 30 nov 2026** (letras servidas pelo próprio site) |

Notas
- **Emails da autenticação** (confirmação de conta, recuperar palavra-passe) saem pelo serviço de email do Supabase. Para ficarem na UE, configurar um SMTP próprio com fornecedor europeu (Supabase → Authentication → SMTP).
- **Vercel:** as funções correm em Frankfurt; a rede de distribuição é global (entrega dos ficheiros da app, sem dados de saúde). Confirmar a região e a retenção dos registos técnicos no DPA.
- A imagem de pré-visualização para redes sociais vem de um armazenamento externo (`r2.dev`). Só é pedida por robôs das redes sociais, não pelos utentes; ainda assim, convém mover para o próprio site.
- A pseudonimização para a IA reduz o risco mas **não** torna os dados anónimos: continuam a ser dados de saúde.
