#!/usr/bin/env bash
# Applies every migration to a throwaway local Postgres 15+ and runs the
# business-rule tests. Needs postgres server binaries (initdb, pg_ctl) on PATH
# or in PG_BIN. Never touches your Supabase project.
#
#   pnpm db:test
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/initdb 2>/dev/null | tail -1)")}"
PORT="${PGTEST_PORT:-54329}"
WORK="$(mktemp -d)"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  # Postgres refuses to run as root.
  chown postgres "$WORK"
  RUN_AS=(runuser -u postgres --)
fi

cleanup() {
  "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

"${RUN_AS[@]}" "$PG_BIN/initdb" -D "$WORK/data" -U postgres --auth=trust >/dev/null
"${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)

echo "→ Supabase stand-in"
"${PSQL[@]}" -f "$ROOT/supabase/tests/00_supabase_stub.sql"
"${PSQL[@]}" -f "$ROOT/supabase/tests/00b_storage_stub.sql"

for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done

echo "→ seed.sql"
"${PSQL[@]}" -f "$ROOT/supabase/seed.sql"
"${PSQL[@]}" -f "$ROOT/supabase/tests/01_helpers.sql"

for f in "$ROOT"/supabase/tests/[1-9]*.sql; do
  echo "→ $(basename "$f")"
  "${PSQL[@]}" -o /dev/null -f "$f" 2>&1 | sed -e 's/^psql:[^ ]* NOTICE:  /  /' -e 's/^NOTICE:  /  /'
done

echo "→ seed-demo.sql (run twice: it must be safe to re-run)"
"${PSQL[@]}" -o /dev/null -f "$ROOT/supabase/seed-demo.sql"
"${PSQL[@]}" -o /dev/null -f "$ROOT/supabase/seed-demo.sql"
"${PSQL[@]}" -At -c "select case when (select count(*) from public.technician_profiles tp join public.users u on u.id = tp.user_id where u.is_demo and tp.approval_status = 'approved') = 4
                                  and (select count(*) from public.reviews r join public.users u on u.id = r.customer_id where u.is_demo) = 8
                             then '  demo seed: 4 approved demo technicians with 8 reviews, all flagged'
                             else 'FAIL demo seed' end" | tee /dev/stderr | grep -q FAIL && exit 1
echo "Demo seed checks passed."
