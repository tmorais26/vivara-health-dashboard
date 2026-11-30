# Dados de teste (Supabase, projeto da Vivara)

Criados a 30 nov 2026 para testar a app do utente com uma conta real. Tudo tem «TESTE» no nome e emails no domínio reservado `vivara-teste.invalid` (não recebe emails). As palavras-passe não estão aqui: foram dadas no chat.

| O quê | Valor |
|---|---|
| Clínica | «Clínica TESTE (app)», slug `clinica-teste-app`, marcação online automática |
| Médica | «Dra. Teste (TESTE)» — `medico.teste@vivara-teste.invalid` (também entra no portal) |
| Serviço | «Consulta de teste», 30 min, 50 € |
| Horários | segunda a sexta, 09:00–13:00 e 14:00–18:00 |
| Utente | «Utente Teste» — `utente.teste@vivara-teste.invalid`, ligado à clínica por convite |
| Também | consultas (vídeo, presencial, passada), requisição com 3 exames, declaração de presença, pagamento por pagar |

Uma segunda conta (`utente.apagar@…`) foi usada para testar «Apagar já» e já não existe; a ficha dela na clínica ficou, como deve ficar.

Os registos de consentimento das contas de teste têm `user_agent` = «TESTE criado pelo Claude (sem titular real)».

## Apagar tudo

```sql
do $$
declare e uuid := (select id from public.espacos where slug = 'clinica-teste-app');
begin
  delete from public.pedidos_pagamento where espaco_id = e;
  delete from public.documentos_emitidos where espaco_id = e;
  delete from public.requisicoes where espaco_id = e;
  delete from public.pedidos_exame where espaco_id = e;
  delete from public.marcacoes_online where espaco_id = e;
  delete from public.consultas where espaco_id = e;
  delete from public.espacos where id = e;            -- apaga em cascata membros, utentes, serviços, horários
  delete from auth.users where email like '%@vivara-teste.invalid';
end $$;
-- A auditoria e os registos de consentimento ficam (são só de acréscimo).
```
