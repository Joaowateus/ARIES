// Regras puras do lead único do motor + fila única do vendedor (Fase 0,
// desenho 21/12/2026, aprovado pelo João 22/12/2026). Sem banco aqui: o
// serviço (leadCrmMotor.ts) aplica estas regras na transação; os testes
// cobrem esta camada sem tocar produção.
//
// Flag: LEAD_CRM_MOTOR desligada por padrão (ausente ou != '1'). Desligada,
// o endpoint recusa e o motor mantém a fila local de hoje — zero mudança.

import { createHash } from 'node:crypto'

export const leadCrmMotorLigado = (env: Record<string, string | undefined> = process.env): boolean =>
  env.LEAD_CRM_MOTOR === '1'

export const MOTIVOS_FILA = [
  'CONTATO_NOVO', 'INTENCAO_AMBIGUA', 'POS_VENDA', 'JA_COMPROU', 'INTENCAO_COMPRA', 'PRONTO_PROPOSTA',
] as const
export type MotivoFila = (typeof MOTIVOS_FILA)[number]

export const ORIGENS_FILA = ['WHATSAPP_MOTOR', 'ANUNCIO', 'ORGANICO', 'INDICACAO'] as const
export type OrigemFila = (typeof ORIGENS_FILA)[number]

export const STATUS_FILA = ['AGUARDANDO', 'ASSUMIDO', 'RESOLVIDO', 'EXPIRADO'] as const
export type StatusFila = (typeof STATUS_FILA)[number]

export const DESFECHOS_FILA = ['RESPONDIDO', 'VIROU_FLUXO', 'JA_CLIENTE', 'SEM_INTERESSE', 'DUPLICADO'] as const
export type DesfechoFila = (typeof DESFECHOS_FILA)[number]

/** Motivo que reabre oportunidade de quem já comprou (lead novo de recompra).
 *  Nos demais, lead FECHADO vira só fila pós-venda, sem lead novo/pitch. */
export const motivoReabreCliente = (motivo: MotivoFila): boolean =>
  motivo === 'INTENCAO_COMPRA' || motivo === 'PRONTO_PROPOSTA'

/** Só dígitos, sem DDI 55 quando o tamanho é de número brasileiro. */
export function normalizarTelefoneMotor(v: string | null | undefined): string {
  let d = String(v ?? '').replace(/\D/g, '')
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2)
  return d
}

export const telefoneMascarado = (v: string | null | undefined): string => {
  const d = normalizarTelefoneMotor(v)
  return d.length >= 4 ? `****${d.slice(-4)}` : '****'
}

/** Dia em America/Belem (UTC-3 fixo, sem horário de verão) p/ idempotência. */
export function diaBelem(agora: Date): string {
  return new Date(agora.getTime() - 3 * 3600e3).toISOString().slice(0, 10)
}

/**
 * Chave de idempotência do registro do motor: mesmo contato + motivo no
 * mesmo dia (Belem) na mesma pessoa = mesmo item de fila (ocorrências
 * somam), nunca lead/fila duplicados por replay ou rajada.
 */
export function chaveIdempotenciaFila(pessoaId: string, telefone: string, motivo: MotivoFila, agora = new Date()): string {
  const base = `${pessoaId}|${normalizarTelefoneMotor(telefone)}|${motivo}|${diaBelem(agora)}`
  return createHash('sha256').update(base).digest('hex')
}

/**
 * SLA de 5 min seg–sáb 08–18 America/Belem (meta já aprovada). Fora do
 * horário vence às 08:05 do próximo dia útil (sáb depois das 18h e domingo
 * caem na segunda). Belem é UTC-3 fixo.
 */
export function slaVenceEmFila(agora = new Date()): Date {
  const belem = new Date(agora.getTime() - 3 * 3600e3)
  const dia = belem.getUTCDay() // 0 dom .. 6 sáb
  const hora = belem.getUTCHours()
  const dentro = dia >= 1 && dia <= 6 && hora >= 8 && hora < 18
  if (dentro) return new Date(agora.getTime() + 5 * 60e3)
  const alvo = new Date(belem)
  alvo.setUTCHours(8, 5, 0, 0)
  // Antes das 08h em dia útil: vence hoje 08:05. Depois das 18h ou domingo:
  // próximo dia útil (sáb->seg soma 2, dom->seg soma 1, dia útil soma 1).
  if (dia === 0) alvo.setUTCDate(alvo.getUTCDate() + 1)
  else if (hora >= 18) alvo.setUTCDate(alvo.getUTCDate() + (dia === 6 ? 2 : 1))
  return new Date(alvo.getTime() + 3 * 3600e3)
}

export interface EntradaLeadMotor {
  pessoaId: string
  telefone: string
  nomePerfil: string | null
  motivo: MotivoFila
  origem: OrigemFila
  origemAnuncio: string | null
  modeloInteresse: string | null
  ultimaMensagemMascarada: string | null
  tipoMidia: string | null
  mensagemExternaId: string | null
  idempotencyKey: string | null
}

const textoOuNull = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null

/** Valida o corpo do POST lead-motor. Telefone inteiro só entra aqui (motor
 *  -> servidor, chave do dono); nunca volta em resposta/log. */
export function validarEntradaLeadMotor(
  body: unknown,
): { ok: true; dados: EntradaLeadMotor } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const pessoaId = textoOuNull(b.pessoaId, 64)
  if (!pessoaId) return { ok: false, erro: 'pessoaId é obrigatório (dono do motor que recebeu o contato).' }
  const telefone = normalizarTelefoneMotor(typeof b.telefone === 'string' ? b.telefone : '')
  if (telefone.length < 10 || telefone.length > 11) {
    return { ok: false, erro: 'telefone deve ter DDD + número (10 ou 11 dígitos, com ou sem 55).' }
  }
  const motivo = textoOuNull(b.motivo, 32)
  if (!motivo || !(MOTIVOS_FILA as readonly string[]).includes(motivo)) {
    return { ok: false, erro: `motivo deve ser um de: ${MOTIVOS_FILA.join(', ')}.` }
  }
  const origemBruta = textoOuNull(b.origem, 32) ?? 'WHATSAPP_MOTOR'
  if (!(ORIGENS_FILA as readonly string[]).includes(origemBruta)) {
    return { ok: false, erro: `origem deve ser uma de: ${ORIGENS_FILA.join(', ')}.` }
  }
  return {
    ok: true,
    dados: {
      pessoaId,
      telefone,
      nomePerfil: textoOuNull(b.nomePerfil, 120),
      motivo: motivo as MotivoFila,
      origem: origemBruta as OrigemFila,
      origemAnuncio: textoOuNull(b.origemAnuncio, 64),
      modeloInteresse: textoOuNull(b.modeloInteresse, 80),
      // Já chega mascarada do motor; teto curto p/ não virar depósito de texto.
      ultimaMensagemMascarada: textoOuNull(b.ultimaMensagemMascarada, 280),
      tipoMidia: textoOuNull(b.tipoMidia, 32),
      mensagemExternaId: textoOuNull(b.mensagemExternaId, 128),
      idempotencyKey: textoOuNull(b.idempotencyKey, 128),
    },
  }
}

export interface ItemFilaRegra {
  status: string
  vendedorId: string
  assumidoPorId: string | null
}

/** Quem enxerga o item: gestão (dono/supervisor) tudo; vendedor só a fila
 *  dele (dono do lead/motor) ou o que ele mesmo assumiu. */
export const podeVerItemFila = (
  item: ItemFilaRegra, quem: { gestao: boolean; vendedorId: string | null },
): boolean => quem.gestao || (!!quem.vendedorId && (item.vendedorId === quem.vendedorId || item.assumidoPorId === quem.vendedorId))

/** Assumir é condicional: só AGUARDANDO; quem já assumiu recebe 409 com o
 *  nome de quem pegou (a trava de verdade é o update condicional no banco). */
export function decisaoAssumir(
  item: ItemFilaRegra, quemId: string,
): { ok: true; jaEraMeu: boolean } | { ok: false; status: 409; assumidoPorId: string | null } {
  if (item.status === 'AGUARDANDO') return { ok: true, jaEraMeu: false }
  if (item.status === 'ASSUMIDO' && item.assumidoPorId === quemId) return { ok: true, jaEraMeu: true }
  return { ok: false, status: 409, assumidoPorId: item.assumidoPorId }
}

/** Resolver: só quem assumiu ou a gestão; item já resolvido é idempotente. */
export function decisaoResolver(
  item: ItemFilaRegra, quem: { gestao: boolean; id: string },
): { ok: true; jaResolvido: boolean } | { ok: false; status: 409 } {
  if (item.status === 'RESOLVIDO') return { ok: true, jaResolvido: true }
  if (quem.gestao || item.assumidoPorId === quem.id) return { ok: true, jaResolvido: false }
  return { ok: false, status: 409 }
}
