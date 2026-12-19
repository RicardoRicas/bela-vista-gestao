#!/usr/bin/env bash
# Backup diário: banco + fotos (já criptografadas). Guarda os últimos 30 dias.
# Agende no cron do servidor, ex.:  0 2 * * * /opt/bela-vista-gestao/scripts/backup.sh
# Depois, sincronize a pasta BACKUP_DIR com o Google Drive para ter cópia fora da Ricas.
set -euo pipefail
cd "$(dirname "$0")/.."
BACKUP_DIR="${BACKUP_DIR:-$PWD/backups}"
DATA=$(date +%Y-%m-%d_%H%M)
mkdir -p "$BACKUP_DIR"

docker compose exec -T db pg_dump -U belavista -Fc belavista > "$BACKUP_DIR/banco_$DATA.dump"
docker compose exec -T api tar -C /data -czf - fotos 2>/dev/null > "$BACKUP_DIR/fotos_$DATA.tar.gz" || true

find "$BACKUP_DIR" -type f -mtime +30 -delete
echo "Backup concluído em $BACKUP_DIR ($DATA)"
