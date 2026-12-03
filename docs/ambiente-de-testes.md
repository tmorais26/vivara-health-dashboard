# Ambiente de testes e verificações automáticas

## Projetos Supabase

| Projeto | Para quê | Referência |
|---|---|---|
| Produção | Dados reais das clínicas e utentes | `ehyrelugnhtkdgrscxrm` |
| `vivara-testes` | Testes, demonstrações e ensaios; nunca dados reais | `jftitxnymjdlgnmdqdqe` |

Ambos em `eu-central-1` (Frankfurt).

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
