// Item 6 da auditoria geral (19/12/2026): qualidade de vendas/CRM.
// Regras puras, sem banco e sem inventar dado: o que não foi registrado
// vira pendência visível, nunca preenchimento chutado.
//
// Etapa × estágio: a etapa (jornada de 10) é preservada quando o lead é
// perdido (registrarPerda grava estagio=PERDIDO + estagioPerda e mantém a
// etapa onde ele estava, para a Reativação). Contar por etapa crua infla
// LEAD/ABORDADO com perdido dentro — por isso a contagem oficial usa
// etapaEfetiva(). LEVANTAMENTO→ABORDADO, VENDA→FECHADO, AGENDAMENTO/
// VISITA→PROPOSTA e MQL/SQL→NEGOCIACAO são o mapa legado, não divergência.

export const MAPA_ETAPA_ESTAGIO: Record<string, string> = {
  LEAD: 'LEAD', ABORDADO: 'ABORDADO', LEVANTAMENTO: 'ABORDADO',
  MQL: 'NEGOCIACAO', SQL: 'NEGOCIACAO', NEGOCIACAO: 'NEGOCIACAO',
  PROPOSTA: 'PROPOSTA', AGENDAMENTO: 'PROPOSTA', VISITA: 'PROPOSTA',
  VENDA: 'FECHADO', PERDIDO: 'PERDIDO',
}

/** Etapa para contagem/exibição: perdido e fechado mandam no estágio. */
export function etapaEfetiva(lead: { etapa: string | null; estagio: string }): string {
  if (lead.estagio === 'PERDIDO') return 'PERDIDO'
  if (lead.estagio === 'FECHADO') return 'VENDA'
  return lead.etapa ?? lead.estagio
}

export type DivergenciaEtapa =
  | 'PERDIDO_SEM_DATA'        // estagio PERDIDO sem perdidoEm (não entra em relatório de perda por período)
  | 'PERDIDO_SEM_ETAPA_PERDA' // estagio PERDIDO sem estagioPerda (não diz onde perdeu)
  | 'ETAPA_ESTAGIO_FORA_DO_MAPA'

/** Divergência real etapa×estágio (o mapa legado não conta como erro). */
export function divergenciasEtapaEstagio(lead: {
  etapa: string | null; estagio: string; perdidoEm?: Date | string | null; estagioPerda?: string | null
}): DivergenciaEtapa[] {
  const out: DivergenciaEtapa[] = []
  if (lead.estagio === 'PERDIDO') {
    if (!lead.perdidoEm) out.push('PERDIDO_SEM_DATA')
    if (!lead.estagioPerda) out.push('PERDIDO_SEM_ETAPA_PERDA')
    return out // etapa preservada é desenho, não divergência
  }
  if (lead.etapa && MAPA_ETAPA_ESTAGIO[lead.etapa] && MAPA_ETAPA_ESTAGIO[lead.etapa] !== lead.estagio) {
    out.push('ETAPA_ESTAGIO_FORA_DO_MAPA')
  }
  return out
}

/** Normaliza modelo digitado: caixa alta, espaços únicos, sem placa colada. */
export function normalizarModelo(bruto: string | null | undefined): string | null {
  if (!bruto) return null
  const limpo = bruto.trim().toUpperCase().replace(/\s+/g, ' ')
    .replace(/\/[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/, '') // "FZ 250/TWN6J72" -> "FZ 250"
    .replace(/\s*-\s*$/, '').trim()
  return limpo.length >= 2 && limpo.length <= 60 ? limpo : null
}

const OBS_TEMPLATE = /^(importado|convertido)\b/i
/**
 * Modelo que já estava escrito na observação da venda (ex.: "FAN 160",
 * "FZ25 - CINZA"). Observação de importação/conversão não é modelo.
 * Devolve o texto registrado normalizado; nunca deduz modelo de outra fonte.
 */
export function modeloDaObservacao(observacao: string | null | undefined): string | null {
  if (!observacao || OBS_TEMPLATE.test(observacao.trim())) return null
  if (observacao.trim().split(/\s+/).length > 4) return null
  return normalizarModelo(observacao)
}

export interface VendaQualidade {
  situacao: string; vendedorId: string | null; motoId: string | null
  modelo: string | null; cidade: string | null; origem: string | null
  lead: { etapa: string | null; estagio: string; modeloInteresse: string | null; origemTipo: string | null } | null
  moto: { modelo: string } | null
}

export type PendenciaVenda =
  | 'SEM_LEAD' | 'LEAD_FORA_DE_VENDA' | 'SEM_MOTO' | 'SEM_MODELO'
  | 'SEM_CIDADE' | 'SEM_VENDEDOR' | 'SEM_ORIGEM'

/** Modelo exibível da venda + fonte honesta (interesse do lead não é modelo vendido). */
export function modeloDaVenda(v: Pick<VendaQualidade, 'modelo' | 'moto' | 'lead'>):
  { modelo: string | null; fonte: 'ESTOQUE' | 'REGISTRADO_NA_VENDA' | 'INTERESSE_DO_LEAD' | null } {
  if (v.moto?.modelo) return { modelo: normalizarModelo(v.moto.modelo), fonte: 'ESTOQUE' }
  if (v.modelo) return { modelo: normalizarModelo(v.modelo), fonte: 'REGISTRADO_NA_VENDA' }
  if (v.lead?.modeloInteresse) return { modelo: normalizarModelo(v.lead.modeloInteresse), fonte: 'INTERESSE_DO_LEAD' }
  return { modelo: null, fonte: null }
}

/** Pendências completas de uma venda confirmada (histórica ou nova). */
export function pendenciasDaVenda(v: VendaQualidade): PendenciaVenda[] {
  if (v.situacao !== 'CONFIRMADA') return []
  const out: PendenciaVenda[] = []
  if (!v.lead) out.push('SEM_LEAD')
  else if (!(v.lead.etapa === 'VENDA' && v.lead.estagio === 'FECHADO')) out.push('LEAD_FORA_DE_VENDA')
  if (!v.motoId) out.push('SEM_MOTO')
  if (!modeloDaVenda(v).modelo) out.push('SEM_MODELO')
  if (!v.cidade?.trim()) out.push('SEM_CIDADE')
  if (!v.vendedorId) out.push('SEM_VENDEDOR')
  const origem = v.lead?.origemTipo ?? v.origem
  if (!origem || origem === 'DESCONHECIDA') out.push('SEM_ORIGEM')
  return out
}

// ---------- Mutirão de follows (preparação; nada é enviado daqui) ----------

export interface FollowMutirao {
  id: string; leadId: string; vendedorId: string | null
  agendadoPara: Date | string; etapa: string | null; estagio: string
  atualizadoEm: Date | string
}

const PESO_ETAPA: Record<string, number> = {
  VISITA: 60, AGENDAMENTO: 55, PROPOSTA: 50, NEGOCIACAO: 45, SQL: 40,
  MQL: 35, LEVANTAMENTO: 25, ABORDADO: 20, LEAD: 10,
}
const DIA = 86_400_000

/** Prioridade do follow vencido: etapa quente e atraso pesam; perdido/venda sai da fila de ataque. */
export function prioridadeFollow(f: FollowMutirao, agora = new Date()): { pontos: number; diasVencido: number; encerrar: boolean } {
  const diasVencido = Math.max(0, Math.floor((agora.getTime() - new Date(f.agendadoPara).getTime()) / DIA))
  const encerrar = f.estagio === 'PERDIDO' || f.estagio === 'FECHADO' || etapaEfetiva(f) === 'VENDA'
  const diasParado = Math.max(0, Math.floor((agora.getTime() - new Date(f.atualizadoEm).getTime()) / DIA))
  const pontos = (PESO_ETAPA[etapaEfetiva(f)] ?? 5) + Math.min(diasVencido, 60) + Math.min(Math.floor(diasParado / 7), 20)
  return { pontos, diasVencido, encerrar }
}

/**
 * Fila do mutirão por responsável: ordenada por prioridade, com teto por
 * dia para a fila ser executável. Follow de lead perdido/vendido vai para
 * `encerrar` (decisão humana), nunca é cancelado automaticamente aqui.
 */
export function filaMutirao<T extends FollowMutirao>(follows: T[], tetoPorDia = 20, agora = new Date()) {
  const ordenados = follows
    .map(f => ({ follow: f, ...prioridadeFollow(f, agora) }))
    .sort((a, b) => b.pontos - a.pontos || b.diasVencido - a.diasVencido)
  const atacar = ordenados.filter(x => !x.encerrar)
  return {
    total: follows.length,
    atacarHoje: atacar.slice(0, tetoPorDia),
    atacarDepois: atacar.slice(tetoPorDia),
    encerrar: ordenados.filter(x => x.encerrar),
    diasEstimados: Math.ceil(atacar.length / Math.max(1, tetoPorDia)),
  }
}
