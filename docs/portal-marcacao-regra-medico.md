# Prompt para o chat do portal: quem pode marcar pela app (regra por clínica)

Copie o texto abaixo para o chat do projeto do portal (vivara-plataforma-medico).

---

Contexto: a app do utente marca consultas só com RPC (`minhas_clinicas_app`, `pagina_marcacao`, `vagas_online`, `marcar_app`). Hoje, para marcar pela app basta a conta estar ligada a uma ficha nessa clínica, a clínica ter `marcacao_online` e o serviço estar online. Não é preciso ter médico atribuído (`seguimentos`) e o utente pode escolher qualquer profissional com `membros.marcacao_online`.

Pedido: cada clínica escolhe QUEM pode marcar pela app. Decisão no servidor (não pode ser contornada pela app).

1) Nova definição por clínica (`espacos.marcacao_regra`, texto com check), configurável por administradores em Definições › Marcação online:
- `qualquer` (por omissão: mantém o comportamento de hoje). «Qualquer profissional com marcação online.»
- `meu_medico`: «Só com o médico que segue o utente.» O utente só marca com profissionais que o seguem (`seguimentos` com `m.funcao in ('medico','profissional')` e `m.estado = 'ativo'`).
- `primeira_livre`: «Primeira consulta livre; depois só com o médico que o segue.» Se o utente ainda não tem nenhuma consulta realizada/marcada nessa clínica, vale `qualquer`; caso contrário, vale `meu_medico`.
O portal continua a poder marcar tudo para o utente; isto só afeta a marcação feita PELO utente na app.

2) `pagina_marcacao(p_slug)`, quando chamada por um utilizador com sessão ligado a essa clínica:
- Filtrar `profissionais` conforme a regra efetiva desse utente (a lista fica só com quem o segue).
- Devolver dois campos novos no JSON: `regra` ('qualquer' | 'meu_medico' | 'primeira_livre') e `bloqueio`: 'sem_medico' quando a regra efetiva é `meu_medico` e o utente não tem nenhum médico atribuído (nesse caso `profissionais` vem vazio); caso contrário null.
- Para quem não tem sessão (a página pública /marcar/<slug>, `marcar_online`): sem alterações. Isto é para quem ainda não é utente.

3) `marcar_app`: validar a mesma regra no servidor, com a mensagem exata (a app reconhece o texto):
- Utente sem médico atribuído, regra efetiva `meu_medico`: `raise exception 'Para a primeira consulta, contacte a clínica.'`
- Profissional escolhido que não o segue: `raise exception 'Só pode marcar com o seu médico'`
- `vagas_online` fica como está (não revela nada além do que já mostra).

4) Portal: ao atribuir um médico a um utente (`seguimentos`), nada de novo; é isso que desbloqueia a marcação. Na ficha do utente, mostrar «Pode marcar pela app: sim/não (regra: …)».

5) Testes: utente sem médico com cada regra; utente com médico A a tentar marcar com médico B; utente de outra clínica; utilizador sem sessão a usar a página pública.

Não alterar mais nada nas funções existentes: a app já está preparada para os campos `regra` e `bloqueio` (se não vierem, assume `qualquer`).
