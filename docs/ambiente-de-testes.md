# Ambiente de testes e verificações automáticas

## Projetos Supabase

| Projeto | Para quê | Referência |
|---|---|---|
| Produção | Dados reais das clínicas e utentes | `ehyrelugnhtkdgrscxrm` |
| `vivara-testes` | Testes, demonstrações e ensaios; nunca dados reais | `jftitxnymjdlgnmdqdqe` |

Ambos em `eu-central-1` (Frankfurt).

## Pré-visualizações do Vercel

As pré-visualizações (cada ramo e cada pull request) usam o `vivara-testes`; a produção usa a
base de produção. No Vercel, `VITE_SUPABASE_URL`, `SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
e `SUPABASE_PUBLISHABLE_KEY` têm um valor para *Production* e outro para *Preview*.
Para as funções do servidor (pagamentos, faturação, IA…) funcionarem nas pré-visualizações, falta
`SUPABASE_SERVICE_ROLE_KEY` em *Preview* com a chave de servidor do `vivara-testes`.

## Contas de exemplo (só no `vivara-testes`)

Criadas por `supabase/dados-exemplo.sql`. Todas com a mesma palavra-passe das contas de teste
(não fica no repositório).

| Conta | Papel |
|---|---|
| `dona.clinica@vivara-teste.invalid` | Clínica Exemplo — dona (administração e médica) |
| `medico.clinica@vivara-teste.invalid` | Clínica Exemplo — médico |
| `rececao.clinica@vivara-teste.invalid` | Clínica Exemplo — receção (administrativa) |
| `medico.individual@vivara-teste.invalid` | Consultório individual |

A clínica tem 2 serviços, horários de segunda a sexta, 5 utentes fictícios, consultas
realizadas e marcadas, 2 pagamentos e o seguro Médis com tabela de preços. No primeiro acesso,
cada conta aceita os documentos legais (como em produção).

`supabase/dados-exemplo-consultorio.sql` (correr depois) acrescenta ao consultório individual mais 8
utentes com casos metabólicos e hormonais (diabetes tipo 2, dislipidemia, SOP, obesidade com GLP-1,
hipotiroidismo, anemia, pré-diabetes com hipertensão, check-up) e tudo o que a ficha mostra:
consultas de hoje, amanhã, futuras, faltas, canceladas e por fechar, videoconsultas, pagamentos e
valores por cobrar, análises com evolução e alvos, medicação e alergias, diário e observações,
pedidos de exame, requisições, documentos, mensagens e lista de espera. As datas são relativas ao
dia em que corre. Idempotente. A Filipa Gomes (do ficheiro anterior) tem 5 análises.

## Verificações automáticas (GitHub Actions, `.github/workflows/ci.yml`)

Em cada pull request e em cada alteração ao `main`:

1. **Aplicação**: tipos (TypeScript), regras do código e formatação, build.
2. **Base de dados**: recria a base do zero com `supabase/migrations` e corre todos os testes de
   `supabase/tests` (`scripts/testes-sql.sh`). Não toca em nenhum projeto Supabase.
3. **Ambiente de testes** (só no `main`): aplica as migrações novas ao projeto `vivara-testes`.

### Ligar o passo 3 (uma vez)

No GitHub: *Settings → Secrets and variables → Actions → New repository secret*:

- `SUPABASE_ACCESS_TOKEN`: em supabase.com → *Account → Access Tokens → Generate new token*.
- `SUPABASE_TESTES_DB_PASSWORD`: no projeto `vivara-testes` → *Project Settings → Database →
  Reset database password* (guarde-a só aqui).

Sem estes segredos o passo 3 não falha: só avisa que não aplicou as migrações.

## Correr os testes da base localmente

```bash
npx supabase@2 db start          # precisa de Docker; aplica todas as migrações
scripts/testes-sql.sh            # corre supabase/tests/*.sql
```

## Confirmar que produção e as migrações estão iguais

Corra `scripts/comparar-esquema.sql` em produção e na base local: os resumos (`h`) de cada
categoria têm de ser iguais. Se não forem, alguém alterou a base à mão sem migração.

## Diferenças do projeto de testes

- O agendamento horário das cobranças (`vivara-cobrancas`) está desligado no `vivara-testes`,
  para não chamar a produção. Os avisos diários (`vivara-notificacoes-diarias`) ficam ligados.

## Regras

- Alterações à base só por migração em `supabase/migrations` (nunca à mão no painel).
- Dados de teste só no `vivara-testes`. Em produção, só dados reais.
