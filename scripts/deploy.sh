#!/bin/sh
# Teste, compile et publie dist/ sur la branche gh-pages (GitHub Pages).
set -e
cd "$(dirname "$0")/.."
npm test
npm run build
touch dist/.nojekyll
REMOTE=$(git remote get-url origin)
cd dist
rm -rf .git
git init -q -b gh-pages
git add -A
git commit -qm "Déploiement $(date '+%Y-%m-%d %H:%M')"
git -c credential.helper= -c credential.helper='!gh auth git-credential' push -f "$REMOTE" gh-pages
rm -rf .git
echo "Publié."
