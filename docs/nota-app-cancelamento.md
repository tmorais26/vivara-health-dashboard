# Nota para a app do utente: consulta cancelada pelo consultório

Quando o consultório cancela uma consulta, o portal:

- envia um email ao utente, se ele tiver email na ficha;
- deixa-o escolher nova hora durante 30 dias, pela ligação pessoal da consulta.

A app pode mostrar o mesmo aviso na caixa de avisos.

## O que mudou na base de dados

`minhas_consultas_app()` passa a devolver mais duas colunas:

- `cancelada_pela_clinica_em` (timestamptz ou null): a data e hora em que o consultório a cancelou.
  - Quando é o utente a desmarcar («Não posso ir»), fica null.
- `pode_remarcar` (boolean): o utente pode escolher nova hora para esta consulta.

Para escolher a nova hora:

1. As vagas: `vagas_por_token(token, de, ate)`.
2. A marcação: `reagendar_por_token(token, inicio)`.

A consulta volta a «agendada» na hora escolhida e o consultório recebe a notificação «consulta alterada».

Em alternativa, a app pode abrir a ligação pessoal `/confirmar/<token>?r=remarcar` no portal, que abre logo as vagas.

## O que a app tem de fazer

- **Caixa de avisos (L1):** para cada consulta com `estado = "cancelada"` e `cancelada_pela_clinica_em` nos últimos 30 dias, mostrar:

  > «A sua consulta de [dia] às [hora] com [profissional] foi cancelada por [consultório].»

  Se `pode_remarcar` for verdadeiro, juntar o botão **«Escolher nova hora»**.

- **Lista de consultas:** na consulta cancelada pelo consultório, juntar o mesmo botão.
- **Push:** a app ainda não tem notificações push. Por isso, por agora o aviso só aparece quando o utente abre a app.
