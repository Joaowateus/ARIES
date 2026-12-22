// Dinheiro mínimo no servidor (22/12/2026, departamento Dinheiro 6+2):
// regras puras dos emissores venda/perda/MQL + custo mensal exato, atrás de
// DINHEIRO_MINIMO (desligada por padrão). Espelha o adaptador local provado
// (arquitetura-ultron/fase0-saida-dinheiro-observabilidade, 11/11) com os
// campos REAIS do schema atual. Nada inventado:
// - origem ausente/MANUAL = 'desconhecida' contada, nunca chute;
// - perda sem motivo utilizável NÃO vira evento: vira pendência visível;
// - avanço que pula MQL NÃO emite MQL: vira pendência visível (à vista, que
//   não passa por MQL/SQL por desenho, não é pendência);
// - margem = null nesta etapa: Venda.motoId aponta para SmMotoEstoque, que
//   NÃO tem valorCompra/custos (Unidade tem, mas não é a moto da venda) —
//   cobertura declarada até existir fonte real;
// - custo só exato com fonte (TRAFEGO/MANUAL via gastoDoMes); faixa
//   mascarada e fonte NENHUM são recusados, nunca estimados.
// Evento nunca carrega nome/telefone/CPF/placa/observação: só ids, valores
// agregáveis, origem, modelo e motivo. Finanças pessoais fora: só operação.

export const dinheiroMinimoLigado = (env: Record<string, string | undefined> = process.env): boolean =>
  env.DINHEIRO_MINIMO === '1'

export const TIPOS_EVENTO_DINHEIRO = ['mql', 'venda', 'perda', 'custo'] as const
export type TipoEventoDinheiro = typeof TIPOS_EVENTO_DINHEIRO[number]
export const ORIGENS_DINHEIRO = ['campanha', 'instagram', 'whatsapp', 'indicacao', 'loja', 'organico', 'desconhecida'] as const
export type OrigemDinheiro = typeof ORIGENS_DINHEIRO[number]
export const MOTIVOS_PERDA_DINHEIRO = ['preco_parcela', 'sem_credito', 'comprou_outro', 'sem_resposta', 'estoque', 'prazo', 'outro'] as const
export type MotivoPerdaDinheiro = typeof MOTIVOS_PERDA_DINHEIRO[number]
export const TIPOS_PENDENCIA_DINHEIRO = ['PERDIDO_SEM_MOTIVO', 'PULOU_MQL'] as const
export type TipoPendenciaDinheiro = typeof TIPOS_PENDENCIA_DINHEIRO[number]

/** Origem real (Lead.origemTipo / Venda.origem / canalEntrada) -> origem do evento. */
export function mapearOrigemDinheiro(raw: string | null | undefined): OrigemDinheiro {
  const o = String(raw ?? '').toUpperCase()
  if (['ANUNCIO', 'CAMPANHA', 'TRAFEGO', 'META'].includes(o)) return 'campanha'
  if (['INSTAGRAM_ORGANICO', 'POST', 'INSTAGRAM', 'DIRECT_COMENTARIO', 'DIRECT', 'COMENTARIO', 'COMENTE_QUERO', 'RESPOSTA_STORY'].includes(o)) return 'instagram'
  if (['WHATSAPP', 'LINK_WHATSAPP'].includes(o)) return 'whatsapp'
  if (o === 'INDICACAO') return 'indicacao'
  if (['LOJA_FISICA', 'LOJA'].includes(o)) return 'loja'
  if (o === 'ORGANICO') return 'organico'
  return 'desconhecida' // MANUAL/DESCONHECIDA/LISTA/null/outro: buraco contado
}

// Motivos reais: jornada de 10 etapas (etapasJornada.NOME_MOTIVO) + legado
// das 5 etapas (escopoLead.MOTIVOS_PERDA). SEM_MOTIVO/null ficam fora de
// propósito: perda sem motivo é pendência, nunca chute.
const MOTIVO_MAP: Record<string, MotivoPerdaDinheiro> = {
  ACHOU_CARO: 'preco_parcela', DESISTIU_SIMULACAO: 'preco_parcela', PRECO: 'preco_parcela',
  RECUSADO_TODOS_BANCOS: 'sem_credito', CREDITO_NAO_LIBERADO: 'sem_credito', SEM_CREDITO: 'sem_credito', SEM_ENTRADA: 'sem_credito',
  COMPROU_OUTRO_LUGAR: 'comprou_outro', CONCORRENCIA: 'comprou_outro',
  NUNCA_RESPONDEU: 'sem_resposta', PAROU_DE_RESPONDER: 'sem_resposta', FALTOU_NAO_REMARCOU: 'sem_resposta', SEM_RESPOSTA: 'sem_resposta',
  MOTO_INDISPONIVEL: 'estoque', SEM_ESTOQUE: 'estoque',
  APROVACAO_VENCEU: 'prazo', DOCUMENTACAO_PENDENTE: 'prazo', SEM_MOMENTO: 'prazo',
  CONTATO_INVALIDO: 'outro', NAO_E_LEAD: 'outro', SEM_INTERESSE: 'outro', SEM_CNH: 'outro',
  SO_PESQUISANDO: 'outro', DESISTIU: 'outro', NAO_AUTORIZOU: 'outro', DESISTIU_APROVACAO: 'outro',
  NAO_ACEITOU_CONDICAO: 'outro', NAO_GOSTOU_MOTO: 'outro', CONDICAO_NAO_FECHOU: 'outro',
  CANCELADA_DESISTENCIA: 'outro', ERRO_REGISTRO: 'outro', PEDIU_NAO_CONTATO: 'outro',
  OUTRO: 'outro', OUTRO_ANTERIOR_MIGRACAO: 'outro',
}
export const mapearMotivoPerdaDinheiro = (raw: string | null | undefined): MotivoPerdaDinheiro | null =>
  MOTIVO_MAP[String(raw ?? '').toUpperCase()] ?? null

const cent = (reais: number | null | undefined): number | null =>
  reais == null || !Number.isFinite(Number(reais)) ? null : Math.round(Number(reais) * 100)

export interface EventoDinheiro {
  chave: string; tipo: TipoEventoDinheiro; ocorridoEm: Date; origem: OrigemDinheiro
  campanhaId: string | null; leadId: string | null; vendaId: string | null
  vendedorId: string | null; produto: string | null
  motivoPerda: MotivoPerdaDinheiro | null; motivoOriginal: string | null; etapaPerda: string | null
  receitaCentavos: number | null; margemCentavos: number | null; comissaoCentavos: number | null
  custoCentavos: number | null; fonteCusto: string | null; fonte: string
}
export type ResultadoEvento = { evento: EventoDinheiro } | { recusado: string; pendencia?: TipoPendenciaDinheiro }

export interface VendaDinheiro {
  id: string; situacao?: string | null; data?: Date | string | null; criadoEm?: Date | string | null
  valorVenda?: number | null; valorComissao?: number | null
  origem?: string | null; canalEntrada?: string | null; modelo?: string | null; vendedorId?: string | null
  lead?: { id: string; origemTipo?: string | null; origemCampanha?: string | null } | null
}
export function vendaParaEventoDinheiro(v: VendaDinheiro): ResultadoEvento {
  if (v.situacao && v.situacao !== 'CONFIRMADA')
    return { recusado: `venda ${v.id}: situacao ${v.situacao} não conta (só CONFIRMADA)` }
  return { evento: {
    chave: `venda:${v.id}`, tipo: 'venda',
    ocorridoEm: new Date(v.data ?? v.criadoEm ?? Date.now()),
    origem: mapearOrigemDinheiro(v.lead?.origemTipo ?? v.origem ?? v.canalEntrada),
    campanhaId: v.lead?.origemCampanha ?? null, leadId: v.lead?.id ?? null, vendaId: v.id,
    vendedorId: v.vendedorId ?? null, produto: v.modelo ?? null,
    motivoPerda: null, motivoOriginal: null, etapaPerda: null,
    receitaCentavos: cent(v.valorVenda),
    margemCentavos: null, // sem fonte real (SmMotoEstoque sem valorCompra): null declarado
    comissaoCentavos: cent(v.valorComissao),
    custoCentavos: null, fonteCusto: null, fonte: 'aries-vendas',
  } }
}

export interface LeadDinheiro {
  id: string; etapa?: string | null; estagio?: string | null
  motivoPerda?: string | null; estagioPerda?: string | null; perdidoEm?: Date | string | null
  atualizadoEm?: Date | string | null; entrouNaEtapaEm?: Date | string | null; criadoEm?: Date | string | null
  origemTipo?: string | null; origem?: string | null; canalEntrada?: string | null
  origemCampanha?: string | null; vendedorId?: string | null; modeloInteresse?: string | null
  formaPagamento?: string | null
}
export function perdaParaEventoDinheiro(l: LeadDinheiro): ResultadoEvento {
  const motivo = mapearMotivoPerdaDinheiro(l.motivoPerda)
  if (!motivo)
    return { recusado: `lead ${l.id}: PERDIDO sem motivoPerda utilizável (${l.motivoPerda ?? 'null'}) — pendência, não inventar`, pendencia: 'PERDIDO_SEM_MOTIVO' }
  return { evento: {
    chave: `perda:${l.id}`, tipo: 'perda',
    ocorridoEm: new Date(l.perdidoEm ?? l.atualizadoEm ?? Date.now()),
    origem: mapearOrigemDinheiro(l.origemTipo ?? l.origem ?? l.canalEntrada),
    campanhaId: l.origemCampanha ?? null, leadId: l.id, vendaId: null,
    vendedorId: l.vendedorId ?? null, produto: l.modeloInteresse ?? null,
    motivoPerda: motivo, motivoOriginal: l.motivoPerda ?? null,
    etapaPerda: l.estagioPerda ?? l.etapa ?? l.estagio ?? null,
    receitaCentavos: null, margemCentavos: null, comissaoCentavos: null,
    custoCentavos: null, fonteCusto: null, fonte: 'aries-crm',
  } }
}

export const ETAPAS_DINHEIRO = ['LEAD', 'ABORDADO', 'LEVANTAMENTO', 'MQL', 'SQL', 'NEGOCIACAO', 'PROPOSTA', 'AGENDAMENTO', 'VISITA', 'VENDA'] as const
const idxEtapa = (e: string | null | undefined) => ETAPAS_DINHEIRO.indexOf(String(e ?? '').toUpperCase() as typeof ETAPAS_DINHEIRO[number])

export function mqlParaEventoDinheiro(l: LeadDinheiro, fonte = 'aries-crm-etapa'): ResultadoEvento {
  if (idxEtapa(l.etapa) < idxEtapa('MQL'))
    return { recusado: `lead ${l.id}: etapa ${l.etapa ?? 'null'} ainda não é MQL` }
  return { evento: {
    chave: `mql:${l.id}`, tipo: 'mql',
    ocorridoEm: new Date(l.entrouNaEtapaEm ?? l.criadoEm ?? Date.now()),
    origem: mapearOrigemDinheiro(l.origemTipo ?? l.origem ?? l.canalEntrada),
    campanhaId: l.origemCampanha ?? null, leadId: l.id, vendaId: null,
    vendedorId: l.vendedorId ?? null, produto: l.modeloInteresse ?? null,
    motivoPerda: null, motivoOriginal: null, etapaPerda: null,
    receitaCentavos: null, margemCentavos: null, comissaoCentavos: null,
    custoCentavos: null, fonteCusto: null, fonte,
  } }
}

/**
 * Decisão do avanço de etapa (ponto gravarEtapa): entrar EM MQL emite;
 * pular MQL (anterior < MQL < destino) não emite — pendência visível,
 * exceto à vista (não passa por MQL/SQL por desenho). Voltar de etapa
 * nunca apaga evento já emitido (MQL uma vez, chave única).
 */
export function decisaoAvancoDinheiro(anterior: string | null | undefined, destino: string, formaPagamento?: string | null):
  { emitirMql: boolean; pendencia: TipoPendenciaDinheiro | null } {
  const ia = idxEtapa(anterior), id = idxEtapa(destino), im = idxEtapa('MQL')
  if (id === im && ia < im) return { emitirMql: true, pendencia: null }
  if (ia < im && id > im && formaPagamento !== 'A_VISTA') return { emitirMql: false, pendencia: 'PULOU_MQL' }
  return { emitirMql: false, pendencia: null }
}

/** Custo mensal exato a partir de gastoAnuncios.gastoDoMes (fonte TRAFEGO/MANUAL). */
export function custoParaEventoDinheiro(usuarioId: string, g: { mes: string; valor: number; fonte: string }): ResultadoEvento {
  if (g.fonte === 'NENHUM' || !['TRAFEGO', 'MANUAL'].includes(g.fonte))
    return { recusado: `custo ${g.mes}: sem valor exato com fonte (fonte ${g.fonte}) — recusado, não estimar` }
  if (!Number.isFinite(g.valor) || g.valor < 0)
    return { recusado: `custo ${g.mes}: valor inválido — recusado` }
  return { evento: {
    chave: `custo:${usuarioId}:${g.mes}`, tipo: 'custo',
    ocorridoEm: new Date(`${g.mes}-01T00:00:00Z`), origem: 'campanha',
    campanhaId: null, leadId: null, vendaId: null, vendedorId: null, produto: null,
    motivoPerda: null, motivoOriginal: null, etapaPerda: null,
    receitaCentavos: null, margemCentavos: null, comissaoCentavos: null,
    custoCentavos: cent(g.valor), fonteCusto: g.fonte === 'TRAFEGO' ? 'meta-ads-trafego' : 'gasto-anuncio-mensal-manual',
    fonte: 'aries-trafego',
  } }
}

export interface IndicadoresDinheiro {
  mqls: number; vendas: number; perdas: number; motivosPerda: Record<string, number>
  origemDesconhecida: number; custoConhecidoCentavos: number | null; eventosCusto: number
  custoPorMql: { valorCentavos: number | null; motivo: string | null }
  custoPorVenda: { valorCentavos: number | null; motivo: string | null }
  receita: { totalCentavos: number | null; cobertura: string }
  margem: { totalCentavos: number | null; cobertura: string }
  comissao: { totalCentavos: number | null; cobertura: string }
}
/** Indicadores só de eventos ATIVOS já filtrados por período/origem. */
export function calcularIndicadoresDinheiro(evs: Array<Pick<EventoDinheiro, 'tipo' | 'origem' | 'motivoPerda' | 'receitaCentavos' | 'margemCentavos' | 'comissaoCentavos' | 'custoCentavos'>>): IndicadoresDinheiro {
  const mqls = evs.filter(e => e.tipo === 'mql').length
  const vendas = evs.filter(e => e.tipo === 'venda')
  const perdas = evs.filter(e => e.tipo === 'perda')
  const custos = evs.filter(e => e.tipo === 'custo')
  const custoConhecidoCentavos = custos.length ? custos.reduce((s, e) => s + (e.custoCentavos ?? 0), 0) : null
  const soma = (lista: typeof vendas, campo: 'receitaCentavos' | 'margemCentavos' | 'comissaoCentavos') => {
    const com = lista.filter(e => e[campo] != null)
    return { totalCentavos: com.length ? com.reduce((s, e) => s + (e[campo] ?? 0), 0) : null, cobertura: `${com.length}/${lista.length}` }
  }
  const porUnidade = (n: number, nome: string) => custoConhecidoCentavos == null
    ? { valorCentavos: null, motivo: 'sem custo exato com fonte no período — não inventar' }
    : n === 0
      ? { valorCentavos: null, motivo: `sem ${nome} no período — divisão impossível` }
      : { valorCentavos: Math.round(custoConhecidoCentavos / n), motivo: null }
  const motivos: Record<string, number> = {}
  for (const p of perdas) if (p.motivoPerda) motivos[p.motivoPerda] = (motivos[p.motivoPerda] ?? 0) + 1
  return {
    mqls, vendas: vendas.length, perdas: perdas.length, motivosPerda: motivos,
    origemDesconhecida: evs.filter(e => e.origem === 'desconhecida').length,
    custoConhecidoCentavos, eventosCusto: custos.length,
    custoPorMql: porUnidade(mqls, 'MQL'), custoPorVenda: porUnidade(vendas.length, 'venda'),
    receita: soma(vendas, 'receitaCentavos'), margem: soma(vendas, 'margemCentavos'), comissao: soma(vendas, 'comissaoCentavos'),
  }
}
