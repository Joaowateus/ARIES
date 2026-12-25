// Reversão só com cálculo de que valeu a pena (Etapa 5 do pacote do João, ligação de 25/12/2026).
//
// O cálculo compara a métrica de efeito da melhoria (do dicionário, sem R$, com direção de "melhor") em duas janelas
// do mesmo tamanho: antes da aplicação e depois dela (até 30 dias cada, no mínimo 7 dias depois), na conta da loja e
// sem registros suspeitos. Resultado:
//   COMPENSOU — melhorou mais de 5% na direção boa: o agente NÃO reverte; só o João.
//   PIOROU / EMPATE — não valeu a pena: o agente pode reverter, com o cálculo registrado.
//   CEDO / SEM_NUMERO — menos de 7 dias, amostra pequena ou métrica parada em zero: só o João.
// O agente usa a métrica de efeito declarada na proposta (não troca de métrica para achar um número que convém).
import { calcular, FICHAS_PADRAO, hojeBrt, type Periodo } from './metricas'
import { ErroCerebro } from './cerebroMemoria'

const DIA = 86_400_000
export const MINIMO_DIAS_DEPOIS = 7
export const JANELA_MAXIMA = 30
export const TOLERANCIA = 0.05
const AMOSTRA_MINIMA = 10

export type Resultado = 'COMPENSOU' | 'PIOROU' | 'EMPATE' | 'CEDO' | 'SEM_NUMERO'
export interface Calculo {
  metrica: string; nome: string; unidade: string; melhor: string
  antes: { periodo: Periodo; valor: number | null; amostra: number | null } | null
  depois: { periodo: Periodo; valor: number | null; amostra: number | null } | null
  variacao: number | null; resultado: Resultado; agentePodeReverter: boolean; explicacao: string; calculadoEm: string
}

/** Métricas que medem efeito: do dicionário, sem R$ (P1) e com direção (melhor maior ou menor). */
export function metricasDeEfeito() {
  return FICHAS_PADRAO.filter(f => f.unidade !== 'BRL' && f.melhor !== 'NEUTRO' && !f.retrato).map(f => ({ chave: f.chave, nome: f.nome, unidade: f.unidade, melhor: f.melhor }))
}
export function exigirMetricaDeEfeito(chave: unknown) {
  const m = metricasDeEfeito().find(x => x.chave === String(chave ?? '').trim())
  if (!m) throw new ErroCerebro(400, 'metrica deve ser uma métrica de efeito do dicionário (sem R$, com direção de melhor): veja servico/consensos/metricas-efeito.')
  return m
}

const fmt = (v: number | null, u: string) => (v == null ? '—' : `${String(Math.round(v * 10) / 10).replace('.', ',')}${u === 'PCT' ? '%' : ''}`)

/** A decisão sobre os dois números. Pura (testável). */
export function decidir(antes: number | null, depois: number | null, melhor: string): { resultado: Resultado; variacao: number | null } {
  if (antes == null || depois == null) return { resultado: 'SEM_NUMERO', variacao: null }
  // Zero antes e zero depois: a métrica não se mexeu nesta loja (não mede nada aqui). Sem número, não é empate —
  // senão bastaria escolher uma métrica morta para destravar a reversão.
  if (antes === 0 && depois === 0) return { resultado: 'SEM_NUMERO', variacao: null }
  const delta = depois - antes
  const variacao = Math.round((antes === 0 ? delta : delta / Math.abs(antes)) * 1000) / 10 // % (ou pontos quando antes = 0)
  const relativo = antes === 0 ? (delta === 0 ? 0 : 1) : Math.abs(delta / antes)
  if (relativo <= TOLERANCIA) return { resultado: 'EMPATE', variacao }
  const melhorou = melhor === 'MENOR' ? delta < 0 : delta > 0
  return { resultado: melhorou ? 'COMPENSOU' : 'PIOROU', variacao }
}

const somaDias = (d: string, n: number) => new Date(new Date(`${d}T12:00:00.000Z`).getTime() + n * DIA).toISOString().slice(0, 10)

/** Antes × depois da aplicação, na conta da loja. */
export async function calcularCompensou(usuarioId: string, metricaChave: unknown, aplicadoEm: Date, agora = new Date()): Promise<Calculo> {
  const m = exigirMetricaDeEfeito(metricaChave)
  const base = { metrica: m.chave, nome: m.nome, unidade: m.unidade, melhor: m.melhor, calculadoEm: agora.toISOString() }
  const dia = hojeBrt(aplicadoEm), hoje = hojeBrt(agora)
  const diasDepois = Math.round((new Date(`${hoje}T12:00:00Z`).getTime() - new Date(`${dia}T12:00:00Z`).getTime()) / DIA) + 1
  if (diasDepois < MINIMO_DIAS_DEPOIS) {
    return { ...base, antes: null, depois: null, variacao: null, resultado: 'CEDO', agentePodeReverter: false, explicacao: `Cedo para calcular: ${diasDepois} dia${diasDepois === 1 ? '' : 's'} desde a aplicação; o mínimo é ${MINIMO_DIAS_DEPOIS}. Sem cálculo, só o João reverte.` }
  }
  const n = Math.min(diasDepois, JANELA_MAXIMA)
  const pDepois: Periodo = { inicio: dia, fim: somaDias(dia, n - 1) }, pAntes: Periodo = { inicio: somaDias(dia, -n), fim: somaDias(dia, -1) }
  const e = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const [a, d] = await Promise.all([calcular(m.chave, e, pAntes, agora), calcular(m.chave, e, pDepois, agora)])
  const antes = { periodo: pAntes, valor: a.valor == null ? null : Number(a.valor), amostra: a.amostra ?? null }
  const depois = { periodo: pDepois, valor: d.valor == null ? null : Number(d.valor), amostra: d.amostra ?? null }
  const pouca = m.unidade === 'PCT' && [antes.amostra, depois.amostra].some(x => x != null && x < AMOSTRA_MINIMA)
  const { resultado, variacao } = pouca ? { resultado: 'SEM_NUMERO' as Resultado, variacao: null } : decidir(antes.valor, depois.valor, m.melhor)
  const numeros = `${m.nome}: ${fmt(antes.valor, m.unidade)} nos ${n} dias antes × ${fmt(depois.valor, m.unidade)} nos ${n} dias depois`
  const explicacao = {
    COMPENSOU: `Compensou: ${numeros} (${variacao! > 0 ? '+' : ''}${fmt(variacao, 'PCT')}, ${m.melhor === 'MENOR' ? 'menor é melhor' : 'maior é melhor'}). O agente não reverte; só o João.`,
    PIOROU: `Não compensou, piorou: ${numeros} (${variacao! > 0 ? '+' : ''}${fmt(variacao, 'PCT')}, ${m.melhor === 'MENOR' ? 'menor é melhor' : 'maior é melhor'}). O agente pode reverter.`,
    EMPATE: `Não compensou, ficou igual: ${numeros} (variação dentro de ${TOLERANCIA * 100}%). O agente pode reverter.`,
    SEM_NUMERO: `Sem número suficiente: ${numeros}${pouca ? ` (amostra abaixo de ${AMOSTRA_MINIMA})` : ''}. Sem cálculo, só o João reverte.`,
    CEDO: '',
  }[resultado]
  return { ...base, antes, depois, variacao, resultado, agentePodeReverter: resultado === 'PIOROU' || resultado === 'EMPATE', explicacao }
}
