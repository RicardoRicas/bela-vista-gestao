#!/usr/bin/env bash
# Restaura um backup.  Uso: scripts/restaurar.sh backups/banco_AAAA-MM-DD_HHMM.dump [backups/fotos_....tar.gz]
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f "${1:-}" ] || { echo "Informe o arquivo .dump do banco"; exit 1; }
read -rp "Isso SUBSTITUI os dados atuais. Digite RESTAURAR para continuar: " ok
[ "$ok" = "RESTAURAR" ] || exit 1
docker compose exec -T db pg_restore -U belavista -d belavista --clean --if-exists < "$1"
if [ -n "${2:-}" ]; then docker compose exec -T api tar -C /data -xzf - < "$2"; fi
echo "Restauração concluída."
