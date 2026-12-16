# Nota para a app do utente: partilhar a Whoop com a equipa clínica

O portal do médico tem um separador «Whoop» na ficha do utente. Mostra:

- as médias de 30 ou 90 dias;
- os gráficos de recuperação, HRV, FC em repouso e sono;
- os últimos treinos.

Só há dados quando o **utente liga a partilha na app**. Ligar a Whoop não chega: isso só autoriza a Vivara a receber os dados.

## O que a app tem de fazer

1. **Onde:** no cartão da Whoop (Dispositivos), ou em «Equipa clínica». Há uma linha por cada ficha ligada à conta. O interruptor está **desligado de início**.
2. **Lista de fichas:** `supabase.rpc("partilhas_whoop_app")` devolve uma linha por ficha ligada à conta:
   - `utente_id`: a ficha;
   - `espaco_nome`: o consultório ou a clínica;
   - `profissionais`: os nomes dos profissionais clínicos que seguem a ficha, separados por vírgulas;
   - `partilhada` (boolean) e `alterada_em`.
3. **Ligar:** antes de ligar, mostrar este texto aprovado, com o nome preenchido a partir de `profissionais`:

   > «Autoriza [nome do médico] a ver os dados da sua Whoop (recuperação, HRV, FC em repouso, SpO2, temperatura, sono, strain e treinos)? Pode deixar de partilhar a qualquer momento.»

   Depois de o utente aceitar:
   `supabase.rpc("definir_partilha_whoop", { p_utente: utente_id, p_partilhar: true, p_texto: <texto exato mostrado> })`.
   - O texto é obrigatório e fica guardado, tal como foi mostrado.

4. **Desligar:** `supabase.rpc("definir_partilha_whoop", { p_utente: utente_id, p_partilhar: false })`.
   - Não pede confirmação. O médico deixa de ver os dados logo a seguir.
5. **Respostas possíveis:**
   - `ok`;
   - `nao_ligada`: a ficha não pertence a esta conta;
   - `texto_em_falta`: ao ligar, sem texto.

## Comportamento

- **Quem vê:** os profissionais clínicos (médico ou profissional de saúde) que seguem a ficha. O administrativo não vê.
- **O que vêem:** o médico lê os registos através de `whoop_da_ficha`, nunca diretamente da tabela `app_whoop_registos`.
- **Histórico:** cada vez que o utente liga ou desliga fica uma linha em `partilhas_whoop_registo`.
- **Se o utente desligar a Whoop:** o histórico é apagado, mas a partilha mantém-se. O médico vê «desligou a Whoop». Se voltar a ligar, os dados aparecem outra vez sem nova autorização.
  - Se preferirem que desligar a Whoop também desligue a partilha, chamem `definir_partilha_whoop(..., false)` no `whoopDisconnect`.
- **Migração:** `supabase/migrations/20260207000000_partilha_whoop.sql` neste repositório (ramo do portal).
- **Formato dos dados:** o portal usa o mesmo formato compacto de `src/lib/whoop.dados.ts`, com uma cópia em `src/lib/whoop-ficha.ts`. Se o formato mudar na app, avisem para atualizar a cópia.
