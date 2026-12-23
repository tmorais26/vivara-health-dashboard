# Nota para a app do utente: plano do médico

O médico pode deixar na ficha um **plano**: os passos que combinou com o utente na consulta. Exemplos: «Tomar vitamina D 2000 UI ao pequeno-almoço», «Caminhar 30 minutos», «Repetir ferritina até 2 de janeiro».

Os passos podem ser escritos à mão ou vir de um rascunho feito por IA a partir das notas do médico. Em ambos os casos, só chegam à app depois de o médico os aprovar. Os que vieram de um rascunho de IA trazem a marca `gerado_por_ia`, mas o médico já os reviu.

Isto substitui o «Plano de hoje» (D5), que hoje mostra dados fictícios e está escondido nas contas reais.

## O que existe na base de dados

### `meu_plano_app()`

Devolve os passos do utente com sessão iniciada, em todas as clínicas e consultórios: os que estão em vigor e os concluídos nos últimos 30 dias.

| Coluna                     | Tipo         | Notas                                                             |
| -------------------------- | ------------ | ----------------------------------------------------------------- |
| `id`                       | uuid         |                                                                   |
| `espaco_id`, `espaco_nome` | uuid, text   | Consultório ou clínica                                            |
| `profissional`             | text         | Nome de quem escreveu o passo                                     |
| `tipo`                     | text         | `medicacao`, `habito`, `analise`, `consulta` ou `outro`           |
| `texto`                    | text         | Já escrito para o utente                                          |
| `frequencia`               | text ou null | Ex.: «1 vez por dia»                                              |
| `data_alvo`                | date ou null | Hábitos e medicação: até quando. Análise e consulta: quando fazer |
| `estado`                   | text         | `ativo` ou `concluido`                                            |
| `criado_em`                | timestamptz  |                                                                   |
| `feito_hoje`               | boolean      | Se o utente já o marcou hoje (dia de Lisboa)                      |
| `dias_feitos_7`            | int          | Dias marcados como feitos nos últimos 7                           |

### `marcar_passo_plano(p_passo uuid, p_dia date, p_feito boolean)`

Marca ou desmarca um passo num dia.

- Só aceita hoje e os 7 dias anteriores.
- Só aceita passos em vigor.
- O médico vê o resultado na ficha: «feito em 5 dos últimos 7 dias».

## O que a app tem de fazer

- **Início, «Plano de hoje»:** mostrar os passos `medicacao` e `habito` em vigor, cada um com uma caixa «Feito hoje», que chama `marcar_passo_plano(id, hoje, true/false)`. Por baixo, o nome do profissional e o do consultório.
- **«A fazer»:** mostrar os passos `analise` e `consulta` com `data_alvo`.
  - Ordem: por data. Os atrasados aparecem a laranja.
  - Num passo `consulta`, juntar o botão «Marcar consulta», que abre o fluxo de marcação que já existe.
  - Num passo `analise`, se houver requisição, juntar a ligação para ela (K2).
- **Concluídos:** a secção pode ficar recolhida.
- **Texto fixo no ecrã:** «Plano definido pelo seu médico. Em caso de dúvida, fale com ele pelas mensagens.» O texto do aviso de urgência mantém-se como está.
- **Sem notificações push por agora** (L3 por fazer). Os lembretes ficam para quando houver push.
- **O que a app não faz:**
  - não deixa o utente criar ou editar passos;
  - não mostra nada que o médico não tenha aprovado;
  - não interpreta os passos com IA.
