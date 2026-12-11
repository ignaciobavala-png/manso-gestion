#!/usr/bin/env bash
# Arma en el Escritorio los dos CSV de BLUR para subir a mano en Meta (Lista de clientes).
# Solo pide la clave de Supabase. No usa ningún token de Meta.
set -e
cd "$(dirname "$0")/.."

echo "== CSV de audiencias de BLUR para Meta =="
echo "Clave: https://supabase.com/dashboard/project/oefbhdulibjduwqwaxoj/settings/api-keys"
echo "  → View legacy API keys → service_role → Reveal → copiar"
echo "(lo que pegás no se ve en pantalla, es normal)"
read -rsp "Clave de Supabase: " SUPABASE_SERVICE_ROLE_KEY && echo
SUPABASE_SERVICE_ROLE_KEY=$(printf '%s' "$SUPABASE_SERVICE_ROLE_KEY" | tr -d '"\r\n\t ')
case "$SUPABASE_SERVICE_ROLE_KEY" in
  eyJ*|sb_secret_*) ;;
  *) echo "✗ Eso no parece la service_role (empieza con eyJ). Volvé a correrlo."; exit 1;;
esac
export SUPABASE_SERVICE_ROLE_KEY

node scripts/meta-audiencia-blur.mjs --csv
