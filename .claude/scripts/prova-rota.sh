#!/usr/bin/env bash
# Prova de que uma rota existe em produção sem mexer em nada (ordem do João, 29/12/2026).
# Uso: bash .claude/scripts/prova-rota.sh health
#      bash .claude/scripts/prova-rota.sh GET|POST /fila-pensamento/servico/<rota>
# Só fala com a API de produção do ARIES; para rotas de serviço manda sempre uma chave
# INVÁLIDA fixa e corpo vazio: a resposta esperada é 401 (rota existe) ou 404 (não existe).
set -euo pipefail
API=https://api.ariessalessystems.app
if [[ "${1:-}" == health ]]; then curl -s --max-time 20 "$API/health" | cut -c1-200; echo; exit 0; fi
M="${1:-}"; P="${2:-}"
[[ "$M" == GET || "$M" == POST ]] || { echo "método: GET ou POST" >&2; exit 2; }
[[ "$P" =~ ^/fila-pensamento/servico/[A-Za-z0-9/_.-]+$ ]] || { echo "rota: só /fila-pensamento/servico/... (letras, números, / _ . -)" >&2; exit 2; }
code=$(curl -s -o /dev/null --max-time 20 -w '%{http_code}' -X "$M" -H 'x-fila-chave: chave-invalida-prova-0000000000' -H 'content-type: application/json' --data-binary '{}' "$API/pro-labore$P")
echo "$M $P -> $code (chave inválida)"
