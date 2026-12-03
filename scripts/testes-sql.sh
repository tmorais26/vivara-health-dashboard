#!/usr/bin/env bash
# Corre todos os testes da base de dados (supabase/tests/*.sql) contra uma base Postgres.
# Uso: DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres scripts/testes-sql.sh
# Cada teste termina com um erro "RESULTADOS" (tudo revertido) com uma linha OK/FALHA por
# verificação; rls_clinica.sql devolve uma tabela com a coluna ok. Sai com erro se algo falhar.
set -uo pipefail
DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
cd "$(dirname "$0")/.."
falhas=0
for f in supabase/tests/*.sql; do
  nome=$(basename "$f" .sql)
  saida=$(psql "$DB_URL" -X -q -At -v ON_ERROR_STOP=0 -f "$f" 2>&1)
  if [[ "$nome" == "rls_clinica" ]]; then
    if grep -q '|f$' <<<"$saida" || ! grep -q '|t$' <<<"$saida"; then estado="FALHOU"; else estado="ok"; fi
  else
    if grep -q 'RESULTADOS' <<<"$saida" && ! grep -q 'FALHA' <<<"$saida"; then estado="ok"; else estado="FALHOU"; fi
  fi
  if [[ "$estado" == "ok" ]]; then
    n=$(grep -cE '^OK |\|t$' <<<"$saida")
    printf '✔ %-32s %s verificações\n' "$nome" "$n"
  else
    falhas=$((falhas + 1))
    printf '✘ %s\n' "$nome"
    grep -E 'FALHA|\|f$|ERROR|ERRO' <<<"$saida" | grep -v 'RESULTADOS' | sed 's/^/    /' | head -20
    grep -q 'RESULTADOS' <<<"$saida" || sed 's/^/    /' <<<"$saida" | head -10
  fi
done
echo
if [[ $falhas -gt 0 ]]; then echo "$falhas ficheiro(s) com falhas."; exit 1; fi
echo "Todos os testes passaram."
