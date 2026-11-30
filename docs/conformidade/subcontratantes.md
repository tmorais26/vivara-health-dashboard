# Subcontratantes e transferências — rascunho

Para cada um: contrato de subcontratação (art. 28), região dos dados, e se há transferência para fora do EEE (cap. V).

| Fornecedor | Para quê | Dados | Região | Fora do EEE? | O que falta confirmar |
|---|---|---|---|---|---|
| **Supabase** | base de dados, autenticação, ficheiros | todos os dados do servidor | Frankfurt (eu-central-1) | empresa dos EUA (acesso de suporte) | DPA assinado; cláusulas-tipo / DPF; sub-subcontratantes (AWS) |
| **Vercel** | alojamento da app e funções | pedidos, IP, registos técnicos; dados que passam nas funções | funções em Frankfurt (fra1); rede global de distribuição | sim (empresa dos EUA; logs) | DPA; retenção dos logs; garantir que os logs não guardam dados de saúde |
| **Anthropic** | gerar a orientação nutricional | marcadores nutricionais, faixa etária, sexo, IMC, cintura (sem identificação direta) | EUA | **sim** | DPA comercial; cláusulas-tipo/DPF; política de retenção e de não-treino; mencionar na política de privacidade e no consentimento da IA |
| **WHOOP** | dados do wearable, por iniciativa do utente | métricas fisiológicas | EUA | sim, mas o utente liga a sua própria conta | é um terceiro escolhido pelo utente (não subcontratante); explicar na política |
| **Easypay** (via portal) | pagamentos | valor, referência, método | Portugal | não | contrato da clínica/portal |
| **Serviço de email** (portal) | lembretes, avisos de pagamento | email, nome, clínica, valor | a confirmar | a confirmar | DPA; região |
| ~~Google Fonts~~ | letras | IP do utente | — | — | **removido a 30 nov 2026** (letras servidas pelo próprio site) |

Notas
- A imagem de pré-visualização para redes sociais vem de um armazenamento externo (`r2.dev`). Só é pedida por robôs das redes sociais, não pelos utentes; ainda assim, convém mover para o próprio site.
- A pseudonimização para a IA reduz o risco mas **não** torna os dados anónimos: continuam a ser dados de saúde.
