// Home de produção do usuário (pacote aprovado em 15/12/2026, docs/home-producao).
// Fórmulas puras: sem banco, sem relógio do sistema (o "agora" entra como parâmetro).
// Regra do pacote: sem dado suficiente = null ("sem dados"/"amostra pequena"), nunca zero inventado.

export type Eixo = 'atividade' | 'resposta' | 'follow_up' | 'conversao' | 'organizacao' | 'constancia'
export const EIXOS: Eixo[] = ['atividade', 'resposta', 'follow_up', 'conversao', 'organizacao', 'constancia']

/** Pesos aprovados: Conversão 25 · Atividade 20 · Follow-up 20 · Resposta 15 · Organização 10 · Constância 10. */
export const PESOS: Record<Eixo, number> = { conversao: 0.25, atividade: 0.2, follow_up: 0.2, resposta: 0.15, organizacao: 0.1, constancia: 0.1 }
/** O valor de cada eixo quando está exatamente na meta (para o cenário "corrigindo o pior eixo"). */
export const META_DO_EIXO: Record<Eixo, number> = { atividade: 100, resposta: 100, follow_up: 90, conversao: 100, organizacao: 95, constancia: 90 }
export const AMOSTRA_MINIMA = 10
export const META_RADAR = 75

export type Faixa = 'EXCELENTE' | 'BOM' | 'ATENCAO' | 'CRITICO'
export type Status = 'OK' | 'ATENCAO' | 'CRITICO'

export const faixaDoScore = (n: number): Faixa => (n >= 85 ? 'EXCELENTE' : n >= 70 ? 'BOM' : n >= 50 ? 'ATENCAO' : 'CRITICO')

/** Score 0–100. Eixo null (sem dados / amostra pequena) sai e o peso dele é redistribuído entre os demais. */
export function scoreDe(eixos: Partial<Record<Eixo, number | null>>): { score: number | null; bruto: number | null; faixa: Faixa | null; eixosUsados: Eixo[] } {
  const usados = EIXOS.filter(e => typeof eixos[e] === 'number' && Number.isFinite(eixos[e] as number))
  // Mesma aritmética do simulador do pacote (peso inteiro, v × w / 100 na ordem dos eixos), para o
  // arredondamento bater até nos casos de x,5. Eixo sem amostra sai e o peso é redistribuído.
  const w = (e: Eixo) => Math.round(PESOS[e] * 100)
  const peso = usados.reduce((s, e) => s + w(e), 0)
  if (!usados.length || peso <= 0) return { score: null, bruto: null, faixa: null, eixosUsados: [] }
  const bruto = usados.reduce((s, e) => s + ((eixos[e] as number) * w(e)) / 100, 0) / (peso / 100)
  const score = Math.round(bruto)
  return { score, bruto: Math.round(bruto * 100) / 100, faixa: faixaDoScore(score), eixosUsados: usados }
}

/** Esperado do papel: 75; 60 nos primeiros 30 dias (rampa). */
export function scoreEsperado(pessoaDesde: Date | null, agora: Date, padrao = 75, rampa = 60): number {
  if (!pessoaDesde) return padrao
  return agora.getTime() - pessoaDesde.getTime() < 30 * 864e5 ? rampa : padrao
}

const clamp = (n: number, a = 0, b = 100) => Math.min(b, Math.max(a, n))

// --- Fuso e horário comercial: America/Belem (UTC−3 o ano todo, sem horário de verão) ---
const OFFSET_MS = 3 * 3600e3
/** Dia local (AAAA-MM-DD) em America/Belem. */
export const diaLocal = (d: Date) => new Date(d.getTime() - OFFSET_MS).toISOString().slice(0, 10)
/** Dia da semana local (0 = domingo). */
export const diaDaSemana = (d: Date) => new Date(d.getTime() - OFFSET_MS).getUTCDay()
/** Dia útil padrão: segunda a sábado. */
export const ehDiaUtil = (d: Date, uteis = [1, 2, 3, 4, 5, 6]) => uteis.includes(diaDaSemana(d))

export interface HorarioComercial { inicioH: number; fimH: number; dias: number[] }
export const HORARIO_PADRAO: HorarioComercial = { inicioH: 8, fimH: 18, dias: [1, 2, 3, 4, 5, 6] }

/** Minutos entre dois instantes contando só o horário comercial (o relógio pausa fora dele). */
export function minutosComerciais(inicio: Date, fim: Date, h: HorarioComercial = HORARIO_PADRAO): number {
  if (fim.getTime() <= inicio.getTime()) return 0
  let total = 0
  // Percorre dia a dia no horário local.
  const loc = (d: Date) => d.getTime() - OFFSET_MS
  let t = loc(inicio)
  const f = loc(fim)
  while (t < f) {
    const dia = new Date(t)
    const base = Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate())
    if (h.dias.includes(dia.getUTCDay())) {
      const a = Math.max(t, base + h.inicioH * 3600e3)
      const b = Math.min(f, base + h.fimH * 3600e3)
      if (b > a) total += b - a
    }
    t = base + 864e5
  }
  return Math.round(total / 60000)
}

// --- 1. Atividade ---
export type TipoAcao = 'follow_up' | 'ligacao' | 'mensagem'
export interface Acao { leadId: string | null; tipo: TipoAcao; em: Date; resultado: string | null; automatica: boolean }

/** Ações válidas: com lead, com resultado, humanas; no máximo 3 por lead por dia. Devolve a contagem por dia e tipo. */
export function acoesValidasPorDia(acoes: Acao[]): Map<string, Record<TipoAcao, number>> {
  const porLeadDia = new Map<string, number>()
  const out = new Map<string, Record<TipoAcao, number>>()
  for (const a of [...acoes].sort((x, y) => x.em.getTime() - y.em.getTime())) {
    if (a.automatica || !a.leadId || !a.resultado?.trim()) continue
    const dia = diaLocal(a.em)
    const k = `${a.leadId}|${dia}`
    const n = porLeadDia.get(k) ?? 0
    if (n >= 3) continue
    porLeadDia.set(k, n + 1)
    const r = out.get(dia) ?? { follow_up: 0, ligacao: 0, mensagem: 0 }
    r[a.tipo]++
    out.set(dia, r)
  }
  return out
}
export const totalDoDia = (r: Record<TipoAcao, number> | undefined) => (r ? r.follow_up + r.ligacao + r.mensagem : 0)

/** Nota do eixo: min(100, média de ações válidas por dia útil ÷ meta × 100). */
export const notaAtividade = (mediaPorDiaUtil: number, meta: number) => (meta > 0 ? Math.round(clamp((mediaPorDiaUtil / meta) * 100)) : null)
export const statusAtividade = (pctDaMeta: number): Status => (pctDaMeta >= 90 ? 'OK' : pctDaMeta >= 60 ? 'ATENCAO' : 'CRITICO')

// --- 2. Resposta ao lead novo ---
const PONTOS_RESPOSTA: Array<[number, number]> = [[5, 100], [15, 70], [30, 40], [60, 10]]
/** Nota pela mediana (min): ≤5 = 100; 15 = 70; 30 = 40; 60 = 10; >60 = 0; linear entre os pontos. */
export function notaResposta(medianaMin: number): number {
  if (medianaMin <= 5) return 100
  if (medianaMin > 60) return 0
  for (let i = 1; i < PONTOS_RESPOSTA.length; i++) {
    const [x0, y0] = PONTOS_RESPOSTA[i - 1], [x1, y1] = PONTOS_RESPOSTA[i]
    if (medianaMin <= x1) return Math.round(y0 + ((medianaMin - x0) / (x1 - x0)) * (y1 - y0))
  }
  return 10
}
export const statusResposta = (pctNoSla: number): Status => (pctNoSla >= 80 ? 'OK' : pctNoSla >= 50 ? 'ATENCAO' : 'CRITICO')

export function mediana(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// --- 3. Follow-up no prazo ---
export interface FollowVencido { vencimento: Date; concluidoEm: Date | null; reagendadoAntesComMotivo: boolean }
/** % concluídos até o vencimento entre os que venceram na janela. Reagendado antes, com motivo, sai do denominador. */
export function pctFollowNoPrazo(follows: FollowVencido[]): { pct: number | null; noPrazo: number; vencidos: number } {
  const conta = follows.filter(f => !f.reagendadoAntesComMotivo)
  const noPrazo = conta.filter(f => f.concluidoEm && f.concluidoEm.getTime() <= f.vencimento.getTime()).length
  return { pct: conta.length ? Math.round((noPrazo / conta.length) * 100) : null, noPrazo, vencidos: conta.length }
}
export const statusFollow = (pct: number): Status => (pct >= 90 ? 'OK' : pct >= 70 ? 'ATENCAO' : 'CRITICO')

// --- 4. Conversão de etapa (coorte de 30 dias) ---
export const METAS_CONVERSAO = [70, 40, 20] as const
/** Peso maior nas etapas finais (decisão de implementação: 1 · 2 · 3). */
export const PESOS_CONVERSAO = [1, 2, 3] as const
export const NOMES_PASSAGEM = ['Lead→Abordado', 'Abordado→Negociação', 'Negociação→Vendido'] as const
export function conversaoDaCoorte(qtd: { lead: number; abordado: number; negociacao: number; vendido: number }) {
  const pares: Array<[number, number]> = [[qtd.abordado, qtd.lead], [qtd.negociacao, qtd.abordado], [qtd.vendido, qtd.negociacao]]
  const taxas = pares.map(([a, b]) => (b > 0 ? Math.round((a / b) * 100) : null))
  let soma = 0, pesos = 0
  const razoes: Array<number | null> = []
  taxas.forEach((t, i) => {
    if (t == null) { razoes.push(null); return }
    const r = Math.min(100, (t / METAS_CONVERSAO[i]) * 100)
    razoes.push(r)
    soma += r * PESOS_CONVERSAO[i]; pesos += PESOS_CONVERSAO[i]
  })
  const nota = pesos ? Math.round(soma / pesos) : null
  // Gargalo: a passagem mais distante da própria meta.
  let gargalo: number | null = null
  razoes.forEach((r, i) => { if (r != null && r < 100 && (gargalo == null || r < (razoes[gargalo] as number))) gargalo = i })
  return { taxas, metas: [...METAS_CONVERSAO], nota, gargalo: gargalo == null ? null : NOMES_PASSAGEM[gargalo] }
}
/** Motivos que tiram o lead da coorte (descarte válido: sem perfil, duplicado, engano). */
export const DESCARTE_VALIDO = new Set(['CONTATO_INVALIDO', 'NAO_E_LEAD', 'DUPLICADO', 'SEM_PERFIL', 'ENGANO'])
/**
 * Descarte com motivo válido sai da coorte; perda sem motivo (ou com motivo comercial) fica e conta como não convertido.
 * No sistema, o destino DESCARTADA só nasce de motivo válido (não é lead, erro de registro).
 */
export const saiDaCoorte = (l: { destinoPerda: string | null; motivoPerda: string | null }) => l.destinoPerda === 'DESCARTADA' || DESCARTE_VALIDO.has(l.motivoPerda ?? '')

/** Quem vê o quê na home (regra inegociável do pacote): vendedor só a si; gestor/dono alternam e abrem a equipe. */
export function escopoHome(u: { papel: string; vendedorId: string | null }, pedido: { visao?: unknown; usuario_id?: unknown }, equipe: string[]) {
  const gestor = u.papel === 'DONO' || u.papel === 'SUPERVISOR'
  const pedida = typeof pedido.usuario_id === 'string' && pedido.usuario_id ? pedido.usuario_id : null
  if (gestor && pedida && !equipe.includes(pedida)) return { erro: 404 as const, gestor, visao: 'eu' as const, alvo: null }
  const visao: 'eu' | 'equipe' = gestor && pedido.visao === 'equipe' && !pedida ? 'equipe' : 'eu'
  const alvo = gestor ? pedida ?? u.vendedorId : u.vendedorId
  return { erro: null, gestor, visao, alvo: alvo ?? null, recebeEquipe: gestor }
}

// --- 5. Organização do CRM ---
export interface LeadOrganizacao { temProximaAcao: boolean; etapaAtualizada: boolean; dadosCompletos: boolean; interacaoRegistrada: boolean }
export const PONTOS_ORGANIZACAO = { proxima_acao: 40, etapa: 25, dados: 20, interacao: 15 } as const
export function organizacao(leads: LeadOrganizacao[]) {
  if (!leads.length) return null
  const media = (f: (l: LeadOrganizacao) => boolean, pts: number) => (leads.filter(f).length / leads.length) * pts
  const criterios = {
    proxima_acao: media(l => l.temProximaAcao, 40),
    etapa: media(l => l.etapaAtualizada, 25),
    dados: media(l => l.dadosCompletos, 20),
    interacao: media(l => l.interacaoRegistrada, 15),
  }
  const nota = Math.round(criterios.proxima_acao + criterios.etapa + criterios.dados + criterios.interacao)
  const perdas = { proxima_acao: 40 - criterios.proxima_acao, etapa: 25 - criterios.etapa, dados: 20 - criterios.dados, interacao: 15 - criterios.interacao }
  const maiorPerda = (Object.keys(perdas) as Array<keyof typeof perdas>).reduce((a, b) => (perdas[b] > perdas[a] ? b : a))
  const r1 = (n: number) => Math.round(n)
  return {
    nota, meta: 95,
    criterios: { proxima_acao: [r1(criterios.proxima_acao), 40], etapa: [r1(criterios.etapa), 25], dados: [r1(criterios.dados), 20], interacao: [r1(criterios.interacao), 15] } as Record<keyof typeof PONTOS_ORGANIZACAO, [number, number]>,
    maiorPerda, semProximaAcao: leads.filter(l => !l.temProximaAcao).length,
  }
}
export const statusOrganizacao = (n: number): Status => (n >= 95 ? 'OK' : n >= 80 ? 'ATENCAO' : 'CRITICO')

// --- 6. Constância ---
/** % dos dias úteis com atividade ≥ 60% da meta. */
export function constancia(dias: Array<{ dia: string; acoes: number }>, meta: number): number | null {
  if (!dias.length || meta <= 0) return null
  return Math.round((dias.filter(d => d.acoes >= 0.6 * meta).length / dias.length) * 100)
}
export const statusConstancia = (pct: number): Status => (pct >= 90 ? 'OK' : pct >= 70 ? 'ATENCAO' : 'CRITICO')

// --- Carga, atraso e risco ---
export function carga(atrasadas: number, hoje: number, proximos7: number, metaDia: number) {
  const total = atrasadas + hoje + proximos7
  return {
    total, atrasadas, hoje, proximos_7d: proximos7,
    dias_de_fila: metaDia > 0 ? Math.round((total / metaDia) * 10) / 10 : null,
    pct_atrasadas: total ? Math.round((atrasadas / total) * 100) : 0,
    alerta: total > 0 && (atrasadas / total > 0.1 || atrasadas > 20),
    /** Para zerar as atrasadas em 5 dias mantendo o que vence. */
    acoes_dia_para_zerar_em_5: Math.ceil(atrasadas / 5 + (hoje + proximos7) / 7),
  }
}

/** Faixas de atraso em dias: 0–1, 2–7, 8–30, 30+. */
export function faixasDeAtraso(diasDeAtraso: number[]) {
  const f = [0, 0, 0, 0]
  for (const d of diasDeAtraso) f[d <= 1 ? 0 : d <= 7 ? 1 : d <= 30 ? 2 : 3]++
  const n = diasDeAtraso.length
  return { faixas: f, pct_ate_7d: n ? Math.round(((f[0] + f[1]) / n) * 100) : null, meta_pct_ate_7d: 80 }
}

export const PESO_ETAPA_RISCO: Record<string, number> = { lead: 1, abordado: 2, negociacao: 3 }
/**
 * Risco do lead 0–100 = atraso normalizado (30 dias = 1) × peso da etapa (÷3) × valor normalizado.
 * Sem valor conhecido, o fator de valor fica neutro (0,5): não sobe nem esconde o lead.
 */
export function riscoDoLead(diasAtraso: number, etapa: keyof typeof PESO_ETAPA_RISCO | string, valor: number | null, valorMax: number | null): number {
  const atraso = clamp(diasAtraso / 30, 0, 1)
  const peso = (PESO_ETAPA_RISCO[etapa] ?? 1) / 3
  const v = valor && valor > 0 && valorMax && valorMax > 0 ? clamp(valor / valorMax, 0, 1) : 0.5
  return Math.round(100 * atraso * peso * (0.5 + 0.5 * v))
}

// --- Tendência, projeção, mudança e correlação ---
/** Projeção: tendência linear dos últimos 14 pontos levada 30 dias à frente, limitada a 0–100. */
export function projecao(serie: number[], dias = 30): number | null {
  const ys = serie.slice(-14)
  if (ys.length < 7) return null
  const n = ys.length, xm = (n - 1) / 2, ym = ys.reduce((a, b) => a + b, 0) / n
  let num = 0, den = 0
  ys.forEach((y, x) => { num += (x - xm) * (y - ym); den += (x - xm) ** 2 })
  const incl = den ? num / den : 0
  return Math.round(clamp(ys[n - 1] + incl * dias))
}

/** Cenário "corrigindo o pior eixo": recalcula o score com o pior eixo (em relação à meta) na meta. */
export function scoreCorrigindoPiorEixo(eixos: Partial<Record<Eixo, number | null>>): { eixo: Eixo | null; score: number | null } {
  const usados = EIXOS.filter(e => typeof eixos[e] === 'number')
  if (!usados.length) return { eixo: null, score: null }
  const pior = usados.reduce((a, b) => ((eixos[b] as number) / META_DO_EIXO[b] < (eixos[a] as number) / META_DO_EIXO[a] ? b : a))
  return { eixo: pior, score: scoreDe({ ...eixos, [pior]: Math.max(eixos[pior] as number, META_DO_EIXO[pior]) }).score }
}

/** Correlação de Spearman (postos). Null com menos de 3 pares. */
export function spearman(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null
  const postos = (v: number[]) => {
    const ord = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0])
    const r = new Array<number>(v.length)
    for (let i = 0; i < ord.length;) {
      let j = i
      while (j + 1 < ord.length && ord[j + 1][0] === ord[i][0]) j++
      for (let k = i; k <= j; k++) r[ord[k][1]] = (i + j) / 2 + 1
      i = j + 1
    }
    return r
  }
  const a = postos(xs), b = postos(ys), n = a.length
  const ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n
  let num = 0, da = 0, db = 0
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return da && db ? Math.round((num / Math.sqrt(da * db)) * 100) / 100 : null
}
/** Só mostra correlação com 8+ semanas ou 30+ leads e |r| ≥ 0,3; senão, "sem padrão claro". */
export const correlacaoExibivel = (r: number | null, semanas: number, leads: number) => r != null && (semanas >= 8 || leads >= 30) && Math.abs(r) >= 0.3

/** Um lead acompanhado: o maior atraso das ações dele (dias), se avançou e a semana em que entrou. */
export interface LeadAtraso { atrasoDias: number; converteu: boolean; semana: string }
/**
 * Atraso × conversão (gráfico 14, opção B aprovada): taxa de conversão por faixa de atraso
 * (0–1 · 2–7 · 8–30 · 30+ dias) e Spearman entre atraso e conversão, lead a lead.
 * Só exibe com 8+ semanas ou 30+ leads e |r| ≥ 0,3; senão, "sem padrão claro".
 */
export function correlacaoAtrasoConversao(leads: LeadAtraso[]) {
  const qtd = [0, 0, 0, 0], conv = [0, 0, 0, 0]
  for (const l of leads) { const i = l.atrasoDias <= 1 ? 0 : l.atrasoDias <= 7 ? 1 : l.atrasoDias <= 30 ? 2 : 3; qtd[i]++; if (l.converteu) conv[i]++ }
  const r = spearman(leads.map(l => l.atrasoDias), leads.map(l => (l.converteu ? 1 : 0)))
  const semanas = new Set(leads.map(l => l.semana)).size
  return {
    conversao_por_faixa_atraso: qtd.map((n, i) => (n ? Math.round((conv[i] / n) * 100) : null)),
    qtd_por_faixa: qtd, r, amostra_semanas: semanas, amostra_leads: leads.length,
    exibir: correlacaoExibivel(r, semanas, leads.length),
  }
}

/** Percentil anônimo: só com 5+ usuários ativos. */
export function percentil(meu: number, todos: number[], minimo = 5): number | null {
  if (todos.length < minimo) return null
  return Math.round((todos.filter(x => x < meu).length / todos.length) * 100)
}
