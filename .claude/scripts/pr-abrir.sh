#!/usr/bin/env bash
# Abre ou atualiza o PR de uma branch de trabalho claude/* para a branch de produção (ordem do João, 29/12/2026).
# Uso: bash .claude/scripts/pr-abrir.sh "<título>" <arquivo-do-corpo> [numero-para-atualizar]
# Não mescla nada: só cria ou edita título e corpo do PR.
set -euo pipefail
REPO=joaowateus/aries; BASE=claude/soe-project-setup-sqgryt
T="${1:-}"; F="${2:-}"; N="${3:-}"
[[ -n "$T" && -f "$F" ]] || { echo "uso: pr-abrir.sh \"<título>\" <arquivo-corpo> [numero]" >&2; exit 2; }
H=$(git rev-parse --abbrev-ref HEAD)
[[ "$H" == claude/* && "$H" != "$BASE" ]] || { echo "RECUSADO: branch atual $H não é de trabalho claude/*" >&2; exit 1; }
if [[ -n "$N" ]]; then
  [[ "$N" =~ ^[0-9]+$ ]] || { echo "numero inválido" >&2; exit 2; }
  gh api -X PATCH "repos/$REPO/pulls/$N" -f title="$T" -F body=@"$F" --jq '"PR "+(.number|tostring)+" atualizado"'
else
  gh api "repos/$REPO/pulls" -f title="$T" -f head="$H" -f base="$BASE" -F body=@"$F" --jq '"PR "+(.number|tostring)+" aberto"'
fi
