# Erros nos formulários

## A regra

Um erro sobre um campo aparece **junto desse campo**, nunca numa mensagem solta no fundo do formulário.

- **Onde:** o texto fica logo por baixo do campo, a vermelho. O rótulo e a borda do campo também ficam a vermelho.
- **Foco:** ao carregar em guardar, o cursor vai para o primeiro campo com erro, que fica à vista.
- **Limpeza:** quando a pessoa mexe nesse campo, o erro desaparece.
- **Texto:** diz o que fazer, em frases curtas, como «Escolha o utente.», «Indique um valor maior que zero.» ou «A data de fim tem de ser depois da de início.». Não se usa «Este campo é obrigatório» sem dizer qual.
- **Vários erros ao mesmo tempo:** mostram-se todos de uma vez, cada um no seu campo.
- **Mensagem geral:** continua junto aos botões, mas só para o que não é de um campo. Por exemplo: sem rede, o servidor recusou, ou não foi possível guardar.

## Como se faz no código

| Peça | Para quê |
| --- | --- |
| `useErrosCampo()` (`src/lib/validacao.ts`) | `mostrar({ campo: "mensagem" \| undefined })` mostra os erros, põe o foco no primeiro e devolve `true` se houver algum. `campo("nome")` dá as propriedades para o `<Field>`. `limpar()` apaga os erros. |
| `<Field label … {...ec.campo("nome")}>` | Campo com rótulo: mostra o erro, marca `aria-invalid` e limpa o erro quando a pessoa escreve. |
| `<ComErro error … onEditar …>` | Campo sem rótulo (só com placeholder) ou grupo de campos. |
| `ErroCampo`, `CAMPO_COM_ERRO` | Casos à medida: linhas de uma tabela, intervalos de horário, listas. |
| `t.validacao.*` | Textos comuns: obrigatório, escolher utente ou profissional, valor, email, NIF, datas, intervalos. |

Exemplo:

```tsx
const ec = useErrosCampo();
async function guardar() {
  const v = lerNumero(valor);
  if (
    ec.mostrar({
      descricao: descricao.trim() ? undefined : t.validacao.obrigatorio,
      valor: v === null || v <= 0 ? t.validacao.valorMaiorZero : undefined,
    }) ||
    v === null
  )
    return;
  // … gravar; se o servidor falhar: setErro(t.conta.erroGenerico)
}
```

## Onde foi aplicado (15 dez 2026)

| Fluxo | Campos com erro próprio |
| --- | --- |
| Marcar consulta | Utente, profissional, hora (data passada ou sobreposição), ligação da videoconsulta |
| Reagendar consulta | Nova data e hora (passada ou sobreposição) |
| Lista de espera | Utente |
| Horários e ausências | Cada dia com intervalo inválido; data de fim da ausência |
| Novo utente | Nome, data de nascimento, email |
| Editar utente | (já estava por campo) |
| Registar pagamento (consulta e conta-corrente) | Valor |
| Novo débito na conta-corrente | Descrição, valor |
| Recibo verde | NIF (com dígito de controlo) |
| Serviços e preços | Nome, preço |
| Medicação | Substância, posologia, n.º da receita, data de fim |
| Documentos | Título, texto (vazio ou com campos por preencher) |
| Pedidos de exame | Descrição (antes não fazia nada), prazo |
| Requisição de exames | Exames, nome da entidade |
| Análises | Marcador e valor em cada linha; alvo mínimo e máximo |
| Despesas e fornecedores | Descrição, total; nome do fornecedor |
| Caixa | Valor e descrição do movimento; numerário contado |
| Prestadores (comissões) | Cada regra; retenção; bruto e retenção do pagamento |
| Seguros | Nome da entidade (duplicada); copagamento; valor recebido na conciliação |
| Pagamentos online | Account ID, chave, métodos, validade, lembretes |
| Pedido de pagamento | Descrição, valor |
| Marcação online (definições) | Endereço, antecedência, janela, prazo de alteração |
| Página pública de marcação | Nome, telefone, email, consentimento |
| Equipa (convidar) | Email, nome, profissão |
| Primeiros passos | Nome do espaço, nome a mostrar, profissão |
| Nova palavra-passe | Palavra-passe, confirmação |
| Calendário pessoal | Endereço iCal |
| Videoconsulta (ligação) | Ligação, na consulta e nas definições |
| Dois fatores | Código |
| Entrar e criar conta | (já estava por campo) |

Ficaram com mensagem geral, de propósito, os erros que não são de um campo: falhas a guardar, sem rede, ficheiro que não carregou, e pedidos recusados pelo servidor.
