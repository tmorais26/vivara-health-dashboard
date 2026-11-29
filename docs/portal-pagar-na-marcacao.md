# Prompt para o chat do portal: «pagar agora ou depois» na marcação pela app

Copie o texto abaixo para o chat do projeto do portal (vivara-plataforma-medico).

---

Contexto: a app do utente já marca consultas com `marcar_app` e já mostra os pagamentos com `meus_pagamentos_app` e a página `/pagar/<token>`. Falta uma coisa: quando o utente marca, deve poder escolher **pagar agora** ou **pagar depois da consulta**. Hoje `marcar_app` não recebe essa escolha e os pedidos de pagamento só são criados pela clínica.

A app já está preparada: só mostra a escolha quando `pagina_marcacao` disser que a clínica aceita pagamentos online, e só envia o parâmetro novo nesse caso. Enquanto isto não existir, a app continua a funcionar como hoje (sem a escolha).

Implementa no PORTAL (base de dados e ecrãs):

1) `pagina_marcacao(p_slug)` passa a devolver também
   - `pagar_online: boolean` = a clínica tem pagamentos online ativos (`pagamentos_config.ativo` e pelo menos um método).

2) `marcar_app` recebe um parâmetro novo, no fim e com valor por omissão:
   - `p_pagar_agora boolean default false`.
   - Para não haver duas versões da função, substitui a antiga (drop da assinatura antiga + create da nova com o default), mantendo os grants a `authenticated`.
   - Guarda a escolha no pedido de marcação (coluna nova em `marcacoes_online`, por exemplo `pagar_agora boolean not null default false`).
   - Só tem efeito se a clínica tiver pagamentos online ativos e o serviço tiver preço > 0; caso contrário ignora-se.

3) Quando a consulta fica criada (marcação automática, ou quando a clínica aceita em `decidir_marcacao`) e `pagar_agora = true`:
   - cria o pedido de pagamento dessa consulta (como `criar_pedido_pagamento`: valor = preço do serviço, descrição = nome do serviço, `consulta_id` preenchido);
   - na marcação automática, `marcar_app` devolve também `pagamento_token` (o token desse pedido), além de `estado` e `token`:
     `{ estado: 'marcada'|'pendente', token, pagamento_token }`.
   - Se ficar `pendente`, não se cria pagamento até a clínica aceitar; depois aparece em `meus_pagamentos_app`.

4) Ecrãs do portal
   - No pedido de marcação e na consulta, mostrar à clínica «Quer pagar antes» ou «Paga depois da consulta».
   - Se uma consulta com pagamento pendente for desmarcada ou recusada, cancelar o pedido de pagamento pendente.
   - Se já estiver paga e for desmarcada, avisar a clínica (o reembolso é decisão dela; não automatizar).

5) Regras
   - Nunca criar pagamento para serviços sem preço.
   - Português europeu, tratamento por «você».

Antes de escrever código, diz-me as alterações à base de dados e aos ecrãs.
