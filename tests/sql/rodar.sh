#!/usr/bin/env bash
# Testes do banco num Postgres 16 local descartável: aplica todas as migrações e roda tests/sql/t_*.sql.
# Uso: bash tests/sql/rodar.sh            (todos)
#      bash tests/sql/rodar.sh t_estoque  (só os que casam com o nome)
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
DIR="$(mktemp -d)"
PORTA="${PG_PORTA:-54329}"
trap '"$BIN/pg_ctl" -D "$DIR/dados" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
if [ "$(id -u)" = "0" ]; then COMO="runuser -u postgres --"; chown -R postgres "$DIR"; else COMO=""; fi
$COMO "$BIN/initdb" -D "$DIR/dados" -U postgres -A trust >/dev/null
$COMO "$BIN/pg_ctl" -D "$DIR/dados" -o "-p $PORTA -k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
PSQL=("$BIN/psql" -h "$DIR" -p "$PORTA" -U postgres -v ON_ERROR_STOP=1 -q -X -v "conexao=host=$DIR port=$PORTA user=postgres dbname=caso")
"${PSQL[@]}" -d postgres -c "create database teste" >/dev/null
"${PSQL[@]}" -d teste -f "$RAIZ/tests/sql/00_supabase_stub.sql" >/dev/null
for m in "$RAIZ"/supabase/migrations/*.sql; do
  PGOPTIONS="-c client_min_messages=warning" "${PSQL[@]}" -d teste -f "$m" >/dev/null || { echo "FALHOU ao aplicar $(basename "$m")"; exit 1; }
done
falhas=0
for t in "$RAIZ"/tests/sql/${1:-t_}*.sql; do
  [ -e "$t" ] || continue
  "${PSQL[@]}" -d postgres -c "set client_min_messages=warning" -c "drop database if exists caso" -c "create database caso template teste" >/dev/null
  if saida=$("${PSQL[@]}" -d caso -f "$t" 2>&1); then
    echo "ok    $(basename "$t")"; echo "$saida" | grep -E "NOTICE:  ok:" | sed 's/.*NOTICE:  /      /' || true
  else
    echo "FALHA $(basename "$t")"; echo "$saida" | sed 's/^/      /'; falhas=$((falhas + 1))
  fi
done
exit $falhas
