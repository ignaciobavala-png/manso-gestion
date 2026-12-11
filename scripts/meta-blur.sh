#!/usr/bin/env bash
# Sube el público de Manso a Meta para la promo de BLUR. Pide todo y confirma antes de subir.
set -e
cd "$(dirname "$0")/.."

echo "== Audiencias de BLUR en Meta =="
echo "(lo que pegás no se ve en pantalla, es normal)"
echo

# La clave de Supabase se baja sola de Vercel (con tu sesión de la CLI) a una carpeta
# temporal que se borra al terminar. Si no se puede, la pide.
if [ -z "$SUPABASE_SERVICE_ROLE_KEY" ]; then
  echo "Buscando la clave de Supabase en Vercel..."
  TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
  if (cd "$TMP" && vercel link --yes --project manso-gestion >/dev/null 2>&1 \
      && vercel env pull .env --environment=production --yes >/dev/null 2>&1); then
    # Limpia comillas, espacios y un "\n" literal que Vercel a veces deja pegado al valor.
    limpiar() { grep "^$1=" "$TMP/.env" | head -1 | cut -d= -f2- | tr -d '"\r ' | sed 's/\\n$//'; }
    SUPABASE_SERVICE_ROLE_KEY=$(limpiar SUPABASE_SERVICE_ROLE_KEY)
    URL=$(limpiar VITE_SUPABASE_URL); [ -z "$URL" ] && URL=$(limpiar SUPABASE_URL)
    [ -n "$URL" ] && export VITE_SUPABASE_URL="$URL"
  fi
  # Si en Vercel es "Sensitive", el pull devuelve un reemplazo corto y no la clave real.
  case "$SUPABASE_SERVICE_ROLE_KEY" in eyJ*|sb_secret_*) ;; *) SUPABASE_SERVICE_ROLE_KEY="";; esac
  if [ -n "$SUPABASE_SERVICE_ROLE_KEY" ]; then echo "✓ Clave de Supabase lista (desde Vercel)"
  else
    echo "Vercel no entrega la clave real. Copiala de:"
    echo "  https://supabase.com/dashboard/project/oefbhdulibjduwqwaxoj/settings/api-keys"
    echo "  (la 'service_role' o la 'secret', NO la 'anon' ni la 'publishable')"
    read -rsp "Clave de Supabase: " SUPABASE_SERVICE_ROLE_KEY && echo
  fi
fi
SUPABASE_SERVICE_ROLE_KEY=$(printf '%s' "$SUPABASE_SERVICE_ROLE_KEY" | tr -d '"\r\n ')
case "$SUPABASE_SERVICE_ROLE_KEY" in
  eyJ*|sb_secret_*) ;;
  *) echo "✗ Eso no parece una clave service_role/secret (empieza con eyJ o sb_secret_). Volvé a correrlo."; exit 1;;
esac
[ -z "$META_TOKEN" ]                && read -rsp "Token de Meta: " META_TOKEN && echo
META_TOKEN=$(printf '%s' "$META_TOKEN" | tr -d '"\r\n\t ')
case "$META_TOKEN" in
  EAA*) echo "✓ Token de Meta: empieza con EAA…, ${#META_TOKEN} caracteres, termina en …${META_TOKEN: -4}";;
  *) echo "✗ El token de Meta tiene que empezar con EAA (pegaste ${#META_TOKEN} caracteres). Volvé a correrlo."; exit 1;;
esac
# Prueba el token contra Meta antes de contar y subir nada.
CHECK=$(curl -s "https://graph.facebook.com/v24.0/me?fields=id,name&access_token=$META_TOKEN")
if printf '%s' "$CHECK" | grep -q '"error"'; then
  echo "✗ Meta rechazó el token: $(printf '%s' "$CHECK" | grep -o '"message":"[^"]*"')"
  echo "  Pedile a Fran que te lo mande de nuevo (por texto, no captura) o que genere uno nuevo."
  exit 1
fi
echo "✓ Meta acepta el token ($(printf '%s' "$CHECK" | grep -o '"name":"[^"]*"' | cut -d'"' -f4))"
if [ -z "$META_AD_ACCOUNT" ]; then
  echo
  echo "Cuentas publicitarias a las que tiene acceso este token:"
  CUENTAS=$(curl -s "https://graph.facebook.com/v24.0/me/adaccounts?fields=account_id,name,account_status&limit=100&access_token=$META_TOKEN" \
    | node -e '
      let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
        const j=JSON.parse(s);
        if(j.error){console.error("  ✗ Meta: "+j.error.message);process.exit(0)}
        (j.data||[]).forEach((c,i)=>console.log(`${i+1}|${c.account_id}|${c.name}${c.account_status===1?"":" (inactiva)"}`));
      })')
  if [ -z "$CUENTAS" ]; then
    echo "  (ninguna)"
    echo
    echo "✗ El token no tiene ninguna cuenta publicitaria asignada."
    echo "  Fran tiene que darle acceso: Configuración del negocio → Usuarios del sistema (o Personas)"
    echo "  → el usuario del token → Asignar activos → Cuentas publicitarias → la de Manso/BLUR,"
    echo "  con 'Administrar campañas'. Y el token tiene que tener el permiso ads_management."
    exit 1
  fi
  printf '%s\n' "$CUENTAS" | awk -F'|' '{printf "  %s) %s  —  %s\n",$1,$3,$2}'
  read -rp "Número de la lista (1, 2…): " ELEGIDA
  META_AD_ACCOUNT=$(printf '%s\n' "$CUENTAS" | awk -F'|' -v n="$ELEGIDA" '$1==n{print $2}')
  [ -z "$META_AD_ACCOUNT" ] && { echo "✗ Opción inválida. Volvé a correrlo."; exit 1; }
  echo "✓ Cuenta elegida: act_$META_AD_ACCOUNT"
fi

export SUPABASE_SERVICE_ROLE_KEY META_TOKEN META_AD_ACCOUNT

echo
echo "Contando mails (todavía no se sube nada)..."
node scripts/meta-audiencia-blur.mjs --dry

read -rp "¿Subir a Meta? (s/n): " ok
[ "$ok" = "s" ] || { echo "Cancelado, no se subió nada."; exit 0; }

node scripts/meta-audiencia-blur.mjs --lookalike
