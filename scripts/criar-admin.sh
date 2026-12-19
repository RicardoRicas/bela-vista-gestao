#!/usr/bin/env bash
# Cria o primeiro usuário administrador e os modelos de termo iniciais.
# Uso: scripts/criar-admin.sh "Jacqueline Teixeira" email@exemplo.com
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -eq 2 ] || { echo 'Uso: scripts/criar-admin.sh "Nome" email'; exit 1; }
read -rsp "Senha (mínimo 8 caracteres): " SENHA; echo
docker compose exec -T -e ADMIN_NOME="$1" -e ADMIN_EMAIL="$2" -e ADMIN_SENHA="$SENHA" api node db/seed.js
