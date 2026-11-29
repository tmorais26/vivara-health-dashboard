# Prompt para o chat do portal: avisar o utente quando há um pagamento

Copie o texto abaixo para o chat do projeto do portal (vivara-plataforma-medico).

---

Divisão combinada:
- Notificação da app: só avisa («Pagamento por pagar · clínica · valor»). Já feito na app.
- Pagamentos na app: botão «Pagar» e, se já houver, entidade/referência Multibanco. Já feito na app.
- Email: sai sempre, com valor, clínica, prazo e botão «Pagar». É isto que falta (abaixo).

Contexto: quando a clínica não recebe o pagamento na consulta, cria um pedido com `criar_pedido_pagamento`. A app do utente já mostra esses pedidos (com `meus_pagamentos_app`): aviso no Início, notificação dentro da app e o botão «Pagar», que abre `/pagar/<token>`. Mas o utente só sabe que tem de pagar se abrir a app. Falta avisá-lo por email logo que o pedido é criado, e lembrá-lo antes de expirar.

Implementa no PORTAL (é o portal que já envia os emails de lembrete de consulta; usa o mesmo serviço de email e o mesmo remetente):

1) Email imediato (sai SEMPRE, tenha o utente a app ou não)
- O email é obrigatório para criar um pedido de pagamento: se a ficha do utente não tiver email, o portal pede-o à clínica antes de criar o pedido (não deixa avançar sem ele).
- Logo a seguir a `criar_pedido_pagamento` ter sucesso, envia um email para `utentes.email` desse utente.
- Conteúdo, em português de Portugal e por «você»:
  - Assunto: «Pagamento da sua consulta — [nome da clínica]»
  - Texto: «Tem um pagamento de [valor] à [clínica]. Pode pagar até [data, hora de Lisboa] por MB WAY, Multibanco ou cartão.»
  - Botão/ligação: `[PORTAL_URL]/pagar/[token]`
  - Rodapé: «Também pode pagar na app Vivara, em Perfil → Pagamentos.»
- NÃO pôr no email a descrição do serviço nem nada clínico (o email pode ser lido por outras pessoas): só clínica, valor, prazo e a ligação.
- Se o envio falhar, o pedido de pagamento fica criado na mesma; mostra à clínica «Não foi possível enviar o email ao utente» e um botão «Reenviar email».

2) Email com a referência Multibanco
- A referência só existe quando o utente escolhe Multibanco na página `/pagar/<token>` (não a gerar antes, para não escolher o método por ele).
- Quando isso acontece (`registar_tentativa_pagamento` com entidade e referência), envia um segundo email: «Dados para pagamento por Multibanco: Entidade [x], Referência [xxx xxx xxx], Valor [valor]. Válida até [data].»
- Mesma regra: sem nada clínico.

3) Lembretes
- Um lembrete 3 dias antes de `expira_em` e outro no último dia, só se o pedido continuar `pendente`.
- Usa o mesmo mecanismo dos lembretes de consulta (o job diário que já existe) para encontrar os pedidos a lembrar.
- Para não repetir envios, guarda quando foi enviado (por exemplo `aviso_enviado_em`, `lembrete_enviado_em` em `pedidos_pagamento`).
- Não enviar nada para pedidos pagos, cancelados ou expirados.

4) No portal
- Na ficha do pagamento, mostrar «Email enviado a [data]» / «Lembrete enviado a [data]» e o botão «Reenviar email».

5) Regras
- Emails transacionais (não precisam de consentimento de marketing), mas sem conteúdo clínico.
- Não alterar `meus_pagamentos_app` nem `pedido_pagamento_por_token`: a app já funciona com elas.

Antes de escrever código, diz-me as alterações à base de dados, ao servidor e aos ecrãs.
