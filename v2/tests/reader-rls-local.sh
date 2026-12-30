#!/usr/bin/env bash
# Test local des policies lecteur. N’utilise aucune credential production.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DB="commercebox_reader_rls_test"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1)

if ! command -v psql >/dev/null 2>&1; then
  echo "psql absent : test SQL local impossible ici."
  exit 1
fi

sudo -u postgres dropdb --if-exists "$DB"
sudo -u postgres createdb "$DB"

"${PSQL[@]}" -d "$DB" -f "$ROOT/v2/tests/reader-rls-local.sql"
"${PSQL[@]}" -d "$DB" -f "$ROOT/v2/docs/supabase-v2-rls.sql"

# Placeholders encore présents : le SQL lecteur doit refuser de s’appliquer à moitié métier
if "${PSQL[@]}" -d "$DB" -f "$ROOT/v2/docs/supabase-v2-reader.sql" >/tmp/reader-placeholder.out 2>/tmp/reader-placeholder.err; then
  echo "Le SQL lecteur aurait dû refuser les placeholders."
  exit 1
fi
if ! grep -q 'Remplacez REMPLACER_PAR_EMAIL_OU_UUID_LECTEUR' /tmp/reader-placeholder.err; then
  echo "Message placeholder inattendu :"
  cat /tmp/reader-placeholder.err
  exit 1
fi

TMP_SQL="$(mktemp /tmp/commercebox-reader-rls.XXXXXX.sql)"
chmod 644 "$TMP_SQL"
sed \
  -e "s/REMPLACER_PAR_EMAIL_OU_UUID_LECTEUR/reader-test@example.invalid/g" \
  -e "s/REMPLACER_PAR_EMAIL_OU_UUID_PROPRIETAIRE/owner-test@example.invalid/g" \
  "$ROOT/v2/docs/supabase-v2-reader.sql" > "$TMP_SQL"

"${PSQL[@]}" -d "$DB" -f "$TMP_SQL"
# Rejeu idempotent
"${PSQL[@]}" -d "$DB" -f "$TMP_SQL"
"${PSQL[@]}" -d "$DB" -f "$ROOT/v2/tests/reader-rls-assert.sql"

rm -f "$TMP_SQL"
sudo -u postgres dropdb --if-exists "$DB"
echo "reader-rls-local.sh: ok"
