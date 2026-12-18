// CRM/funil do agente pessoal (Doutrina ARIES v10, decisão do João,
// 18/12/2026): o agente mexe no CRM/funil DA DONA somente a pedido direto
// dela (pedidoDona: true), só na carteira dela conforme o papel, com
// histórico de etapa e auditoria. Diretiva/mensagem da Central sozinha não
// autoriza mexer no funil: ela avisa a pessoa, que decide e pede.
// Regras puras aqui; banco em musePessoalAcoes.ts / musePessoalLeituras.ts.
import { pedidoDaDona } from './centralUltron'

/** Etapas da jornada (10) + PERDIDO como destino explícito do funil. */
export const ETAPAS_CRM_AGENTE = [
  'LEAD', 'ABORDADO', 'LEVANTAMENTO', 'MQL', 'SQL', 'NEGOCIACAO',
  'PROPOSTA', 'AGENDAMENTO', 'VISITA', 'VENDA', 'PERDIDO',
] as const
export type EtapaCrmAgente = (typeof ETAPAS_CRM_AGENTE)[number]

/** Etapa -> estágio legado + fase, como o restante do sistema grava. */
export const MAPA_ETAPA_CRM: Record<EtapaCrmAgente, { estagio: string; fase: string }> = {
  LEAD: { estagio: 'LEAD', fase: 'PRE_VENDA' },
  ABORDADO: { estagio: 'ABORDADO', fase: 'PRE_VENDA' },
  LEVANTAMENTO: { estagio: 'ABORDADO', fase: 'PRE_VENDA' },
  MQL: { estagio: 'NEGOCIACAO', fase: 'PRE_VENDA' },
  SQL: { estagio: 'NEGOCIACAO', fase: 'PRE_VENDA' },
  NEGOCIACAO: { estagio: 'NEGOCIACAO', fase: 'VENDA' },
  PROPOSTA: { estagio: 'PROPOSTA', fase: 'VENDA' },
  AGENDAMENTO: { estagio: 'PROPOSTA', fase: 'VENDA' },
  VISITA: { estagio: 'PROPOSTA', fase: 'VENDA' },
  VENDA: { estagio: 'FECHADO', fase: 'FECHAMENTO' },
  PERDIDO: { estagio: 'PERDIDO', fase: 'PRE_VENDA' },
}

const textoLimpo = (v: unknown, max: number) =>
  (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const corpo = (body: unknown): Record<string, unknown> =>
  (body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {})

const ERRO_PEDIDO = 'Mexer no CRM/funil só a pedido direto da dona: mande pedidoDona: true depois que ela pedir na conversa. Diretiva da Central sozinha não autoriza.'

export interface EntradaMoverEtapa { leadId: string; etapa: EtapaCrmAgente; motivo: string | null }
export function validarMoverEtapaAgente(body: unknown): { ok: true; dados: EntradaMoverEtapa } | { ok: false; erro: string } {
  const b = corpo(body)
  if (!pedidoDaDona(b)) return { ok: false, erro: ERRO_PEDIDO }
  const leadId = textoLimpo(b.leadId, 40)
  if (!leadId) return { ok: false, erro: 'Informe leadId da própria carteira.' }
  const etapaBruta = typeof b.etapa === 'string' ? b.etapa.trim().toUpperCase() : ''
  if (!(ETAPAS_CRM_AGENTE as readonly string[]).includes(etapaBruta)) {
    return { ok: false, erro: `etapa deve ser uma de: ${ETAPAS_CRM_AGENTE.join(', ')}.` }
  }
  return { ok: true, dados: { leadId, etapa: etapaBruta as EtapaCrmAgente, motivo: textoLimpo(b.motivo, 500) } }
}

export interface EntradaVincularVenda { leadId: string; vendaId: string }
export function validarVincularVendaAgente(body: unknown): { ok: true; dados: EntradaVincularVenda } | { ok: false; erro: string } {
  const b = corpo(body)
  if (!pedidoDaDona(b)) return { ok: false, erro: ERRO_PEDIDO }
  const leadId = textoLimpo(b.leadId, 40)
  const vendaId = textoLimpo(b.vendaId, 40)
  if (!leadId || !vendaId) return { ok: false, erro: 'Informe leadId e vendaId da própria carteira.' }
  return { ok: true, dados: { leadId, vendaId } }
}

export interface EntradaLeadHistorico { vendaId: string }
export function validarLeadHistoricoAgente(body: unknown): { ok: true; dados: EntradaLeadHistorico } | { ok: false; erro: string } {
  const b = corpo(body)
  if (!pedidoDaDona(b)) return { ok: false, erro: ERRO_PEDIDO }
  const vendaId = textoLimpo(b.vendaId, 40)
  if (!vendaId) return { ok: false, erro: 'Informe vendaId (venda confirmada própria sem lead).' }
  return { ok: true, dados: { vendaId } }
}

/** Ano da base de vendas: 2000–2100; ausente = ano corrente (America/Belem). */
export function anoVendasValido(entrada: unknown, agora = new Date()): number | null {
  if (entrada === undefined || entrada === null || entrada === '') {
    return new Date(agora.getTime() - 3 * 3600e3).getUTCFullYear()
  }
  const n = Number(entrada)
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null
}

export interface EntradaCorrigirPendencias { ano: number; pessoaId: string | null }
export function validarCorrigirPendenciasAgente(body: unknown): { ok: true; dados: EntradaCorrigirPendencias } | { ok: false; erro: string } {
  const b = corpo(body)
  if (!pedidoDaDona(b)) return { ok: false, erro: ERRO_PEDIDO }
  const ano = anoVendasValido(b.ano)
  if (ano === null) return { ok: false, erro: 'ano deve ser um ano válido (2000–2100).' }
  return { ok: true, dados: { ano, pessoaId: textoLimpo(b.pessoaId, 40) } }
}

/**
 * Isolamento da carteira: chave PROPRIO só mexe em lead/venda do próprio
 * vendedorId (responsável de fechamento/qualificação também conta como
 * carteira, igual à leitura do CRM); gestão (EQUIPE) mexe na loja conforme
 * o papel. Lead/venda de outra carteira = não encontrado, nunca vazado.
 */
export interface EscopoCarteira { escopoDados: 'PROPRIO' | 'EQUIPE' | 'SOCIAL'; vendedorId: string | null }
export function leadNaCarteira(ctx: EscopoCarteira, lead: {
  vendedorId: string | null; responsavelFechamentoId?: string | null; responsavelQualificacaoId?: string | null
}): boolean {
  if (ctx.escopoDados === 'EQUIPE') return true
  if (!ctx.vendedorId) return false
  return lead.vendedorId === ctx.vendedorId
    || lead.responsavelFechamentoId === ctx.vendedorId
    || lead.responsavelQualificacaoId === ctx.vendedorId
}
export function vendaNaCarteira(ctx: EscopoCarteira, venda: { vendedorId: string | null }): boolean {
  if (ctx.escopoDados === 'EQUIPE') return true
  return !!ctx.vendedorId && venda.vendedorId === ctx.vendedorId
}

/**
 * Nome numérico do lead histórico de venda sem lead no CRM: nunca inventar
 * nome/telefone de cliente. Sequencial estável do ano na loja.
 */
export const codigoLeadHistorico = (ano: number, sequencial: number) =>
  `VENDA-${ano}-${String(Math.max(1, sequencial)).padStart(4, '0')}`

/** Pendência de uma venda confirmada na base do ano. */
export function pendenciaDaVenda(venda: { situacao: string }, lead: { etapa: string | null; estagio: string } | null):
  'SEM_LEAD' | 'FORA_DE_VENDA' | null {
  if (venda.situacao !== 'CONFIRMADA') return null
  if (!lead) return 'SEM_LEAD'
  return lead.etapa === 'VENDA' && lead.estagio === 'FECHADO' ? null : 'FORA_DE_VENDA'
}
