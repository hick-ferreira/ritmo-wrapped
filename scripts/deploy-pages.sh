#!/usr/bin/env bash
# Publica o site estático no GitHub Pages (branch gh-pages do remoto "origin").
# Uso: scripts/deploy-pages.sh
# - Constrói numa CÓPIA temporária (não mexe na pasta .nuxt do servidor de desenvolvimento).
# - Nunca copia arquivos .csv (seus dados pessoais ficam fora do pacote).
# - Só a branch gh-pages é sobrescrita; ela contém apenas o resultado do build.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE="$(git -C "$ROOT" remote get-url origin)"
NAME="$(basename "$REMOTE" .git)"
AUTHOR_NAME="$(git -C "$ROOT" config user.name)"
AUTHOR_EMAIL="$(git -C "$ROOT" config user.email)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

rsync -a --exclude node_modules --exclude .nuxt --exclude .output --exclude .git --exclude '*.csv' --exclude test-results "$ROOT/" "$WORK/src/"
ln -s "$ROOT/node_modules" "$WORK/src/node_modules"
(cd "$WORK/src" && NODE_ENV=production NUXT_APP_BASE_URL="/$NAME/" npx nuxt generate)

OUT="$WORK/src/.output/public"
if grep -rqE "DEMONSTRAÇÃO|SceneGallery" "$OUT"; then echo "ERRO: código de demonstração no pacote; publicação cancelada." >&2; exit 1; fi
if find "$OUT" -name '*.csv' | grep -q .; then echo "ERRO: há CSV no pacote; publicação cancelada." >&2; exit 1; fi
touch "$OUT/.nojekyll" # o Pages ignoraria a pasta _nuxt sem isto

cd "$OUT"
git init -q -b gh-pages
git add -A
git -c user.name="$AUTHOR_NAME" -c user.email="$AUTHOR_EMAIL" commit -q -m "Publicação do site estático"
git push -f "$REMOTE" gh-pages
echo "Publicado. URL: https://$(git -C "$ROOT" config user.name).github.io/$NAME/"
