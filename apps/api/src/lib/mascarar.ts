// Mascaramento de dados sensíveis (R$, CPF, data de nascimento) usado em telas e antes de qualquer texto ir
// para a IA. Movido de routes/proLaboreCentral.ts (que reexporta) para ser usado por libs sem ciclo de importação.
/** Esconde valores em R$, CPF e data de nascimento num texto que vai para a tela da visão geral. */
export function mascararSensivel(t: string): string {
  return t
    // CPF com pontuação, espaços ou só dígitos (antes dos valores, para não sobrar pedaço).
    .replace(/\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}\b/g, '•••.•••.•••-••')
    // Nascimento/aniversário com ou sem a palavra "nascido", em dd/mm/aaaa ou aaaa-mm-dd.
    .replace(/((?:nasc\w*|anivers[aá]rio|data de nascimento|d\.?n\.?)\D{0,24})(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/gi, '$1••/••/••••')
    // Valor com R$, com "reais" ou em contexto de valor/preço/parcela/entrada/total.
    .replace(/R\$\s?-?[\d.]+(?:,\d{1,2})?/gi, 'R$ •••')
    .replace(/\b[\d.]+(?:,\d{1,2})?\s*(?:reais|real)\b/gi, '••• reais')
    .replace(/((?:valor|pre[cç]o|parcela|entrada|total|saldo|comiss[aã]o)\D{0,16})[\d.]+(?:,\d{1,2})?/gi, '$1•••')
    // Valor formatado sem R$ (1.234,56) — data de visita dd/mm/aaaa não casa aqui.
    .replace(/\b\d{1,3}(?:\.\d{3})+,\d{2}\b/g, '•••')
}
