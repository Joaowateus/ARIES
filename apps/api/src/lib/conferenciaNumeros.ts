// Fase 0 · números oficiais (parte 2): Funil e conversão lead → venda com uma fonte só,
// e o teste diário de divergência.
//
// Confere, no mês até hoje, os números que precisam ser IGUAIS em todas as telas
// (ficha oficial do dicionário × Painel do mês × Inteligência) e explica, com o número,
// as leituras que são diferentes por definição (sem suspeitos, coorte, referência madura).
// Só lê. A rotina do dia grava quantos pares não bateram (pro_labore_metricas_padrao,
// chave conferencia_numeros#divergencias), para o histórico diário.
import { prisma } from './prisma'
import { calcular, hojeBrt, type Escopo } from './metricas'
import { funilDaCoorte, funilDoMesDashboard, inicioMesBrasilia, maiorEstagio } from './jornada'
import { PASSAGENS, conversaoEtapa, conversaoTotal } from './intelMotor'

export interface Par { chave: string; nome: string; telas: Array<{ tela: string; valor: number | null }>; bate: boolean; explicacao: string }
export interface Leitura { chave: string; tela: string; valor: number | null; unidade: 'QTD' | 'PCT'; definicao: string; porQueDifere: string }
export interface ConferenciaNumeros { mes: string; ate: string; pares: Par[]; leituras: Leitura[]; divergencias: number; historico: Array<{ dia: string; divergencias: number }> }

const DIA = 86_400_000
const CHAVE_DIARIA = 'conferencia_numeros#divergencias'
const pct1 = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 10000) / 100 : null)
const NOME: Record<string, string> = { LEAD: 'Lead', ABORDADO: 'Abordado', NEGOCIACAO: 'Negociação', PROPOSTA: 'Proposta', FECHADO: 'Fechado' }

/** Mesmos valores ⇒ bate (conversão com tolerância de arredondamento de 0,05 ponto). */
const iguais = (xs: Array<number | null>, tol = 0) => xs.every(x => x != null && Math.abs(x - (xs[0] as number)) <= tol) || xs.every(x => x == null)

export async function conferirNumeros(usuarioId: string, agora = new Date()): Promise<ConferenciaNumeros> {
  const hoje = hojeBrt(agora)
  const mes = hoje.slice(0, 7)
  const [ano, m] = mes.split('-').map(Number)
  const p = { inicio: `${mes}-01`, fim: hoje }
  const e: Escopo = { usuarioId, papel: 'DONO' }

  // Ficha oficial do dicionário (Indicadores, Pergunte, Copiloto, Cérebro).
  const [conv, convLimpa] = await Promise.all([
    calcular('conversao_lead_venda', e, p, agora),
    calcular('conversao_lead_venda', { ...e, semSuspeitos: true }, p, agora),
  ])
  const det = (conv.detalhe ?? {}) as { vendas?: number | null; leads?: number | null }
  const detL = (convLimpa.detalhe ?? {}) as { vendas?: number | null; leads?: number | null }
  const oficialLeads = det.leads ?? null, oficialVendas = det.vendas ?? null

  // Painel do mês e Inteligência: o mesmo código das duas telas (mês de Brasília; vendas confirmadas pelo middleware).
  const inicioMes = inicioMesBrasilia(ano, m - 1), fimHoje = new Date(Date.parse(`${hoje}T03:00:00.000Z`) + DIA)
  const [leadsMes, vendasMes, vendasSemLead, manual] = await Promise.all([
    prisma.lead.findMany({ where: { usuarioId, criadoEm: { gte: inicioMes, lt: fimHoje } }, select: { id: true, estagio: true, vendaId: true, criadoEm: true, historico: { select: { estagioNovo: true, criadoEm: true } } } }),
    // O Painel soma o mês inteiro pela data da venda (inclusive data futura lançada por engano); a ficha vai até hoje.
    prisma.venda.findMany({ where: { usuarioId, data: { gte: new Date(Date.UTC(ano, m - 1, 1)), lt: new Date(Date.UTC(ano, m, 1)) } }, select: { id: true, data: true, lead: { select: { id: true } } } }),
    prisma.venda.count({ where: { usuarioId, lead: null, data: { gte: new Date(Date.UTC(ano, m - 1, 1)), lt: new Date(Date.parse(`${hoje}T00:00:00.000Z`) + DIA) } } }),
    prisma.funilMensal.findFirst({ where: { usuarioId, mesReferencia: new Date(Date.UTC(ano, m - 1, 1)) } }),
  ])
  const painel = funilDoMesDashboard(leadsMes, vendasMes.length, manual)
  const painelConv = painel.leads > 0 ? pct1(vendasMes.length, painel.leads) : null

  const pares: Par[] = []
  const leadsTelas = [{ tela: 'Ficha oficial (Indicadores, Pergunte, Cérebro)', valor: oficialLeads }, { tela: 'Painel do mês e Inteligência (Funil)', valor: painel.leads }]
  const leadsBate = iguais(leadsTelas.map(t => t.valor))
  pares.push({
    chave: 'leads_do_mes', nome: 'Leads do mês (topo do Funil)', telas: leadsTelas, bate: leadsBate,
    explicacao: leadsBate ? 'Mesma contagem: leads criados no mês, pelo horário de Brasília.'
      : painel.fonte === 'MANUAL' ? 'O Painel está usando o funil digitado em Indicadores (mês sem leads no CRM); a ficha conta o CRM.'
        : `Diferença de ${Math.abs((oficialLeads ?? 0) - painel.leads)} leads entre a ficha e o Painel no mesmo mês: precisa de correção no código.`,
  })
  const futuras = vendasMes.filter(v => v.data.toISOString().slice(0, 10) > hoje).length
  const vendasTelas = [{ tela: 'Ficha oficial', valor: oficialVendas }, { tela: 'Painel do mês e Inteligência', valor: vendasMes.length }]
  const vendasBate = iguais(vendasTelas.map(t => t.valor))
  pares.push({
    chave: 'vendas_do_mes', nome: 'Vendas confirmadas do mês', telas: vendasTelas, bate: vendasBate,
    explicacao: vendasBate ? 'Mesma contagem: vendas confirmadas pelo dono com data no mês até hoje.'
      : futuras > 0 ? `${futuras} ${futuras === 1 ? 'venda confirmada tem' : 'vendas confirmadas têm'} data depois de hoje: o Painel já soma, a ficha só conta quando a data chega. Confira a data em Vendas.`
        : 'As telas contam vendas diferentes no mesmo período: precisa de correção no código.',
  })
  const convTelas = [{ tela: 'Ficha oficial', valor: conv.valor }, { tela: 'Painel do mês e Plano de crescimento', valor: painelConv }]
  const convBate = iguais(convTelas.map(t => t.valor), 0.05)
  pares.push({
    chave: 'conversao_lead_venda', nome: 'Conversão lead → venda (mês)', telas: convTelas, bate: convBate,
    explicacao: convBate ? 'Mesma conta: vendas confirmadas do mês ÷ leads criados no mês.' : 'Segue a diferença de leads ou de vendas acima.',
  })

  // Leituras diferentes por definição — cada uma com o porquê, em número.
  const leituras: Leitura[] = []
  const foraSuspeitos = (oficialLeads ?? 0) - (detL.leads ?? 0)
  leituras.push({
    chave: 'sem_suspeitos', tela: 'Alertas e recomendações do ARIES', valor: convLimpa.valor, unidade: 'PCT',
    definicao: `Vendas ÷ leads do mês sem leads suspeitos e sem cliente bloqueado (${detL.leads ?? 0} leads).`,
    porQueDifere: foraSuspeitos > 0 ? `${foraSuspeitos} ${foraSuspeitos === 1 ? 'lead suspeito ou bloqueado fica' : 'leads suspeitos ou bloqueados ficam'} fora para não virar evidência.` : 'Nenhum lead suspeito ou bloqueado no mês: igual à oficial.',
  })
  const vendidosCoorte = leadsMes.filter(l => l.vendaId || maiorEstagio(l) >= 4).length
  const idsDoMes = new Set(leadsMes.map(l => l.id))
  const vendasDeAntes = vendasMes.filter(v => v.lead && !idsDoMes.has(v.lead.id)).length
  leituras.push({
    chave: 'coorte_mes', tela: 'Inteligência · coorte do período', valor: pct1(vendidosCoorte, leadsMes.length), unidade: 'PCT',
    definicao: `Dos ${leadsMes.length} leads criados no mês, quantos já viraram venda (${vendidosCoorte}).`,
    porQueDifere: `Não conta venda de lead de mês anterior (${vendasDeAntes} no mês) nem venda sem lead (${vendasSemLead}); a oficial conta todas as vendas do mês.`,
  })
  // Referência madura da Inteligência: leads de 90 a 7 dias atrás, produto das passagens.
  const refIni = new Date(Date.parse(`${hoje}T03:00:00.000Z`) - 90 * DIA), refFim = new Date(Date.parse(`${hoje}T03:00:00.000Z`) - 7 * DIA)
  const coorteRef = await prisma.lead.findMany({ where: { usuarioId, criadoEm: { gte: refIni, lt: refFim } }, select: { estagio: true, criadoEm: true, historico: { select: { estagioNovo: true, criadoEm: true } } } })
  const contRef = funilDaCoorte(coorteRef)
  const convRef = PASSAGENS.map(([de, para]) => conversaoEtapa(contRef[para], contRef[de]))
  const ctRef = conversaoTotal(convRef)
  const zerada = PASSAGENS.findIndex((_, i) => convRef[i] === 0)
  leituras.push({
    chave: 'referencia_madura', tela: 'Inteligência · conversão total (referência)', valor: ctRef == null ? null : Math.round(ctRef * 10000) / 100, unidade: 'PCT',
    definicao: `Leads criados de 90 a 7 dias atrás (${coorteRef.length}), multiplicando a conversão de cada passagem do funil.`,
    porQueDifere: zerada >= 0 ? `A passagem ${NOME[PASSAGENS[zerada][0]]} → ${NOME[PASSAGENS[zerada][1]]} está em 0% nessa coorte, então o total dá 0%: o estágio do CRM não acompanhou as vendas.`
      : ctRef == null ? 'Sem leads suficientes na coorte de referência.' : 'Outra coorte (leads maduros, não os do mês) e conta etapa por etapa: não é para bater com a do mês.',
  })

  const divergencias = pares.filter(x => !x.bate).length
  const desde = new Date(Date.parse(`${hoje}T00:00:00.000Z`) - 29 * DIA)
  const hist = await prisma.metricaPadrao.findMany({ where: { usuarioId, chave: CHAVE_DIARIA, escopo: 'LOJA', dia: { gte: desde } }, orderBy: { dia: 'asc' }, select: { dia: true, valor: true } })
  return { mes, ate: hoje, pares, leituras, divergencias, historico: hist.map(h => ({ dia: h.dia.toISOString().slice(0, 10), divergencias: h.valor ?? 0 })) }
}

/** Rotina do dia: grava, por conta, quantos pares não bateram hoje (histórico do teste diário). */
export async function conferirNumerosTodas(agora = new Date()) {
  const contas = await prisma.proLaboreUsuario.findMany({ select: { id: true } })
  const dia = new Date(`${hojeBrt(agora)}T00:00:00.000Z`)
  let conferidas = 0, comDivergencia = 0
  for (const c of contas) {
    const r = await conferirNumeros(c.id, agora).catch(() => null)
    if (!r) continue
    await prisma.metricaPadrao.upsert({
      where: { usuarioId_chave_escopo_dia: { usuarioId: c.id, chave: CHAVE_DIARIA, escopo: 'LOJA', dia } },
      create: { usuarioId: c.id, chave: CHAVE_DIARIA, escopo: 'LOJA', dia, valor: r.divergencias }, update: { valor: r.divergencias },
    })
    conferidas++
    if (r.divergencias > 0) { comDivergencia++; console.warn('[numeros-divergentes]', c.id, r.pares.filter(x => !x.bate).map(x => `${x.chave}: ${x.telas.map(t => t.valor).join(' × ')}`).join('; ')) }
  }
  return { numerosConferidos: conferidas, numerosDivergentes: comDivergencia }
}
