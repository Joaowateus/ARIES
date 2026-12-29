#!/usr/bin/env bash
# Mescla um PR do joaowateus/aries SÓ se estiver verde (ordem do João, 29/12/2026).
# Uso: bash .claude/scripts/merge-verde.sh <numero> [--verificar]
# Recusa (sai com erro, sem mesclar) se: PR fechado, rascunho, com conflito, não "clean",
# algum check-run não concluído com sucesso, algum status (Vercel etc.) não "success",
# ou nenhum check/status. Mescla com merge commit (sem squash, sem rebase, sem force),
# preso ao SHA verificado: se alguém empurrar algo no meio, o GitHub recusa.
set -euo pipefail
REPO=joaowateus/aries
N="${1:-}"; MODO="${2:-}"
[[ "$N" =~ ^[0-9]+$ ]] || { echo "uso: merge-verde.sh <numero> [--verificar]" >&2; exit 2; }
[[ -z "$MODO" || "$MODO" == "--verificar" ]] || { echo "opção desconhecida: $MODO" >&2; exit 2; }
PR=$(gh api "repos/$REPO/pulls/$N")
estado=$(jq -r .state <<<"$PR"); rascunho=$(jq -r .draft <<<"$PR"); sha=$(jq -r .head.sha <<<"$PR")
mstate=$(jq -r .mergeable_state <<<"$PR"); base=$(jq -r .base.ref <<<"$PR"); head=$(jq -r .head.ref <<<"$PR")
echo "PR $N: $head -> $base · estado=$estado rascunho=$rascunho mergeable_state=$mstate sha=${sha:0:7}"
[[ "$estado" == open ]] || { echo "RECUSADO: PR não está aberto" >&2; exit 1; }
[[ "$rascunho" == false ]] || { echo "RECUSADO: PR em rascunho" >&2; exit 1; }
[[ "$mstate" == clean ]] || { echo "RECUSADO: mergeable_state=$mstate (precisa clean: sem conflito e checks ok)" >&2; exit 1; }
runs=$(gh api "repos/$REPO/commits/$sha/check-runs?per_page=100")
total_runs=$(jq '.check_runs|length' <<<"$runs")
ruins=$(jq -r '[.check_runs[]|select(.status!="completed" or (.conclusion|IN("success","neutral","skipped")|not))|.name+"="+(.conclusion//.status)]|join(", ")' <<<"$runs")
[[ -z "$ruins" ]] || { echo "RECUSADO: check-runs não verdes: $ruins" >&2; exit 1; }
sts=$(gh api "repos/$REPO/commits/$sha/statuses?per_page=100")
ultimos=$(jq '[group_by(.context)[]|max_by(.updated_at)]' <<<"$sts")
total_sts=$(jq 'length' <<<"$ultimos")
ruins=$(jq -r '[.[]|select(.state!="success")|.context+"="+.state]|join(", ")' <<<"$ultimos")
[[ -z "$ruins" ]] || { echo "RECUSADO: status não verdes: $ruins" >&2; exit 1; }
(( total_runs + total_sts > 0 )) || { echo "RECUSADO: nenhum check nem status no commit; sem prova verde" >&2; exit 1; }
echo "VERDE: $total_runs check-runs ok · $total_sts status ok ($(jq -r '[.[].context]|join(", ")' <<<"$ultimos"))"
[[ "$MODO" == --verificar ]] && { echo "Só verificação: nada mesclado."; exit 0; }
M=$(gh api -X PUT "repos/$REPO/pulls/$N/merge" -f merge_method=merge -f sha="$sha" --jq .sha)
echo "MESCLADO: merge $M"
