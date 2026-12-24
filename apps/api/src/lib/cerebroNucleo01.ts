// Segundo Cérebro · Fase 7 — núcleo 01 Inteligência & Estratégia (mercado, cliente, posicionamento, ofertas, modelo).
//
// Duas peças, ambas por decisão do João:
//   A. DIÁRIO DE DECISÕES: toda decisão estratégica aprovada (tipo Decisão, ou do núcleo 01) vira hipótese
//      acompanhada — uma métrica do dicionário (fonte única dos números; sem métricas em R$ aqui) e uma data de
//      revisão. O Cérebro mede a métrica no mesmo número de dias antes × depois da decisão; o João mantém ou revê.
//   B. DECISÕES NA LEITURA EXECUTIVA: as decisões vigentes entram como contexto no pedido da leitura executiva da
//      Inteligência (lib/intelIA). Liga e desliga pelo João; testes fixos: aprovadas, sem dígitos (a leitura só
//      pode citar números dos fatos), sem dinheiro, até 6 e 1.200 caracteres. Não há métrica de qualidade da
//      leitura, então aqui não existe experimento: é contexto, com volta imediata.
import { prisma } from './prisma'
import { ErroCerebro } from './cerebroMemoria'
import { garantirFichasDe, type FichaAgente } from './cerebroNucleo'
import { FICHAS_PADRAO, ler, type Periodo } from './metricas'
import { mascararSensivel } from './mascarar'

export const AGENTE_DECISOES = 'diario-decisoes'
export const AGENTE_LEITURA = 'leitura-executiva'
const DIA = 86_400_000
const DIAS_MINIMOS = 14
const MAX_CONTEXTO = 6
const MAX_CARACTERES = 1200
const ESTADOS_OK = ['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO']

export const FICHAS_NUCLEO_01: FichaAgente[] = [
  {
    chave: AGENTE_LEITURA, nome: 'Leitura executiva da Inteligência (IA)', nucleo: '01', departamento: 'Inteligência & Estratégia', tipo: 'EXECUTOR', autonomia: 1, responsavel: 'Dono e diretoria',
    ficha: {
      objetivo: 'Escrever a leitura executiva do dia: onde a operação está frente à meta, as 3 prioridades e as perguntas da reunião.',
      indicadores: ['leituras geradas', 'leituras descartadas por número fora dos fatos'],
      fontes: ['Central de Inteligência e diagnóstico por departamento (sem valores em R$)', 'Decisões estratégicas vigentes (quando o João liga)'],
      ferramentas: ['Redigir texto (não decide)'],
      limites: ['Só cita números dos fatos (a resposta é conferida)', 'Não recebe dinheiro', 'Sem IA vale a leitura pelas regras'],
      aprendizado: 'Ainda sem medição de qualidade da leitura.',
      notaAutonomia: 'Nível 1: prepara a leitura; quem decide é a diretoria.',
    },
  },
  {
    chave: 'diagnostico-departamentos', nome: 'Diagnóstico por departamento', nucleo: '01', departamento: 'Inteligência & Estratégia', tipo: 'ANALISTA', autonomia: 0, responsavel: 'Dono',
    ficha: {
      objetivo: 'Comparar cada departamento com a meta e o padrão da loja e apontar onde está o gargalo.',
      indicadores: ['métricas do dicionário por departamento'],
      fontes: ['Dicionário de métricas', 'Premissas e planejamento'],
      ferramentas: ['Calcular e classificar (não age)'],
      limites: ['Sem IA', 'Só regras sobre números do dicionário'],
      aprendizado: 'Vira fato para a leitura executiva.',
    },
  },
  {
    chave: AGENTE_DECISOES, nome: 'Diário de decisões (Cérebro)', nucleo: '01', departamento: 'Inteligência & Estratégia', tipo: 'ANALISTA', autonomia: 0, responsavel: 'Dono',
    ficha: {
      objetivo: 'Transformar cada decisão estratégica em hipótese acompanhada por uma métrica e uma data de revisão.',
      indicadores: ['decisões com métrica', 'decisões revistas no prazo'],
      fontes: ['Decisões ensinadas pelo João', 'Dicionário de métricas'],
      ferramentas: ['Medir antes × depois (não decide)'],
      limites: ['Não muda nenhuma decisão', 'Sem métricas em R$ (ficam no Financeiro)'],
      aprendizado: 'Cada revisão (manter ou rever) fica no histórico da decisão.',
    },
  },
]

// ---------- Regras puras (testáveis) ----------
export const METRICAS_ACOMPANHAVEIS = FICHAS_PADRAO.filter(f => f.unidade !== 'BRL' && !f.naoDefinido).map(f => ({ chave: f.chave, nome: f.nome, unidade: f.unidade, melhor: f.melhor }))

const DINHEIRO = /R\$|\breais\b|\bpreço\b|\bcusto\b|\bmargem\b|\bfaturamento\b|\blucro\b/i
export function testarContexto(itens: Array<{ enunciado: string; estado: string }>) {
  const tamanho = itens.reduce((s, i) => s + i.enunciado.length, 0)
  const motivos: string[] = []
  if (!itens.length) motivos.push('nenhuma decisão vigente sem números')
  if (itens.some(i => !ESTADOS_OK.includes(i.estado))) motivos.push('há decisão sem aprovação')
  if (itens.some(i => /\d/.test(i.enunciado))) motivos.push('há decisão com número (a leitura só pode citar números dos fatos)')
  if (itens.some(i => DINHEIRO.test(i.enunciado))) motivos.push('há decisão que fala de dinheiro')
  if (itens.length > MAX_CONTEXTO) motivos.push(`mais de ${MAX_CONTEXTO} decisões`)
  if (tamanho > MAX_CARACTERES) motivos.push(`texto acima de ${MAX_CARACTERES} caracteres`)
  return { aprovado: motivos.length === 0, tamanho, motivos }
}
export function blocoContexto(enunciados: string[]): string {
  if (!enunciados.length) return ''
  return ['', 'Decisões estratégicas vigentes do dono (contexto para interpretar os fatos; não são fatos nem números):', ...enunciados.map((t, i) => `${i + 1}. ${mascararSensivel(t)}`)].join('\n')
}
export function compararMetrica(antes: number | null, depois: number | null, melhor: string, dias: number) {
  const variacaoPct = antes !== null && depois !== null && antes !== 0 ? Math.round(((depois - antes) / Math.abs(antes)) * 1000) / 10 : null
  const suficiente = dias >= DIAS_MINIMOS && variacaoPct !== null
  const direcao = melhor === 'MENOR' ? -1 : melhor === 'MAIOR' ? 1 : 0
  const veredito = !suficiente || direcao === 0 ? 'INCONCLUSIVO' : variacaoPct! * direcao >= 5 ? 'GANHO' : variacaoPct! * direcao <= -5 ? 'PERDA' : 'EMPATE'
  return { antes, depois, variacaoPct, dias, minimoDias: DIAS_MINIMOS, veredito }
}

// ---------- Banco ----------
type Marco = { estado: string; em: string; por: string; motivo: string }
const marco = (estado: string, por: string, motivo: string): Marco => ({ estado, em: new Date().toISOString(), por, motivo })
const hist = (h: unknown) => (Array.isArray(h) ? h : []) as Marco[]
const dia = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)

async function decisoes(usuarioId: string) {
  return prisma.cerebroAfirmacao.findMany({
    where: { usuarioId, estado: { in: ESTADOS_OK }, visibilidade: { not: 'PRIVADO' }, OR: [{ tipo: 'DECISAO' }, { nucleo: '01' }] },
    orderBy: [{ aprovadoEm: 'desc' }, { atualizadoEm: 'desc' }], take: 30,
    select: { id: true, tipo: true, enunciado: true, estado: true, aprovadoEm: true, criadoEm: true },
  })
}

export async function medirDecisao(usuarioId: string, metrica: string, inicio: Date, agora = new Date()) {
  const f = METRICAS_ACOMPANHAVEIS.find(m => m.chave === metrica)
  if (!f) throw new ErroCerebro(400, 'Métrica não acompanhável (sem métricas em R$).')
  const dias = Math.max(0, Math.floor((agora.getTime() - inicio.getTime()) / DIA))
  if (dias < 1) return { ...compararMetrica(null, null, f.melhor, 0), metrica: f.chave, nome: f.nome, unidade: f.unidade }
  const depois: Periodo = { inicio: dia(inicio), fim: dia(new Date(inicio.getTime() + (dias - 1) * DIA)) }
  const antes: Periodo = { inicio: dia(new Date(inicio.getTime() - dias * DIA)), fim: dia(new Date(inicio.getTime() - DIA)) }
  const escopo = { usuarioId, papel: 'DONO' as const }
  const [a, d] = await Promise.all([ler(metrica, escopo, antes, agora).catch(() => null), ler(metrica, escopo, depois, agora).catch(() => null)])
  return { ...compararMetrica(a?.valor ?? null, d?.valor ?? null, f.melhor, dias), metrica: f.chave, nome: f.nome, unidade: f.unidade }
}

export async function acompanharDecisao(usuarioId: string, papel: string, pessoa: string, entrada: { afirmacaoId: string; metrica: string; diasRevisao: number }) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono acompanha decisões.')
  await garantirFichasDe(usuarioId, FICHAS_NUCLEO_01)
  const dec = (await decisoes(usuarioId)).find(d => d.id === entrada.afirmacaoId)
  if (!dec) throw new ErroCerebro(404, 'Decisão aprovada não encontrada')
  const f = METRICAS_ACOMPANHAVEIS.find(m => m.chave === entrada.metrica)
  if (!f) throw new ErroCerebro(400, 'Escolha uma métrica do dicionário (sem métricas em R$).')
  const abertos = await prisma.cerebroPacote.findMany({ where: { usuarioId, agenteChave: AGENTE_DECISOES, estado: 'EM_TESTE' }, select: { itens: true } })
  if (abertos.some(p => (p.itens as { afirmacaoId?: string } | null)?.afirmacaoId === dec.id)) throw new ErroCerebro(409, 'Esta decisão já está sendo acompanhada.')
  const inicio = dec.aprovadoEm ?? dec.criadoEm
  const dias = Math.max(DIAS_MINIMOS, Math.min(365, Math.round(entrada.diasRevisao) || 60))
  const ultima = await prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_DECISOES }, orderBy: { versao: 'desc' }, select: { versao: true } })
  const criterio = `Hipótese: a decisão “${mascararSensivel(dec.enunciado)}” melhora ${f.nome}.`
  return prisma.$transaction(async tx => {
    const p = await tx.cerebroPacote.create({
      data: {
        usuarioId, agenteChave: AGENTE_DECISOES, versao: (ultima?.versao ?? 0) + 1, criterio, itens: { afirmacaoId: dec.id, enunciado: mascararSensivel(dec.enunciado), metrica: f.chave, metricaNome: f.nome }, removidos: [],
        estado: 'EM_TESTE', testes: { aprovado: true, motivos: [] }, criadoPor: pessoa,
        historico: [marco('HIPOTESE', pessoa, criterio), marco('EM_TESTE', pessoa, `Acompanhar ${f.nome}; revisão em ${dias} dias a partir da decisão`)],
      },
    })
    await tx.cerebroAfirmacao.update({ where: { id: dec.id }, data: { revisarEm: new Date(inicio.getTime() + dias * DIA) } })
    return tx.cerebroExperimento.create({ data: { usuarioId, agenteChave: AGENTE_DECISOES, pacoteId: p.id, hipotese: criterio, metrica: f.chave, grupo: [], inicio, fimPrevisto: new Date(inicio.getTime() + dias * DIA), estado: 'RODANDO' } })
  })
}

export async function reverDecisao(usuarioId: string, papel: string, pessoa: string, id: string, decisao: 'MANTER' | 'REVER', nota: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono revê decisões.')
  const e = await prisma.cerebroExperimento.findFirst({ where: { id, usuarioId, agenteChave: AGENTE_DECISOES } })
  if (!e) throw new ErroCerebro(404, 'Acompanhamento não encontrado')
  if (e.estado !== 'RODANDO') throw new ErroCerebro(409, 'Esta decisão já foi revista.')
  const resultado = await medirDecisao(usuarioId, e.metrica, e.inicio)
  const p = await prisma.cerebroPacote.findUniqueOrThrow({ where: { id: e.pacoteId } })
  const texto = `${resultado.nome}: antes ${resultado.antes ?? '—'} × depois ${resultado.depois ?? '—'} (${resultado.dias} dias)${nota.trim() ? ` · nota do João: ${mascararSensivel(nota.trim()).slice(0, 300)}` : ''}`
  await prisma.$transaction(async tx => {
    await tx.cerebroExperimento.update({ where: { id: e.id }, data: { estado: 'CONCLUIDO', resultado: resultado as object, decisao, decididoPor: pessoa, decididoEm: new Date() } })
    await tx.cerebroPacote.update({ where: { id: p.id }, data: { estado: decisao === 'MANTER' ? 'ATIVO' : 'REVERTIDO', ativadoEm: decisao === 'MANTER' ? new Date() : null, historico: [...hist(p.historico), marco(`RESULTADO_${resultado.veredito}`, 'SISTEMA', texto), marco(decisao === 'MANTER' ? 'APROVADA' : 'REVER', pessoa, decisao === 'MANTER' ? 'Decisão mantida pelo João' : 'O João vai rever a decisão (ensine a nova no "Ensinar o ARIES")')] } })
  })
  return { resultado, decisao }
}

// ---------- B. Decisões na leitura executiva ----------
const vigenteLeitura = (usuarioId: string) => prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_LEITURA, estado: 'ATIVO' }, orderBy: { versao: 'desc' } })
async function candidatasContexto(usuarioId: string) {
  return (await decisoes(usuarioId)).filter(d => !/\d/.test(d.enunciado) && !DINHEIRO.test(d.enunciado)).slice(0, MAX_CONTEXTO)
}

export async function ligarContexto01(usuarioId: string, papel: string, pessoa: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono liga as decisões na leitura executiva.')
  await garantirFichasDe(usuarioId, FICHAS_NUCLEO_01)
  const itens = await candidatasContexto(usuarioId)
  const testes = testarContexto(itens)
  if (!testes.aprovado) throw new ErroCerebro(409, `Testes fixos reprovaram: ${testes.motivos.join('; ')}`)
  const atual = await vigenteLeitura(usuarioId)
  const ultima = await prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_LEITURA }, orderBy: { versao: 'desc' }, select: { versao: true } })
  const p = await prisma.$transaction(async tx => {
    if (atual) await tx.cerebroPacote.update({ where: { id: atual.id }, data: { estado: 'SUBSTITUIDO', historico: [...hist(atual.historico), marco('SUBSTITUIDO', pessoa, 'Substituído por versão nova')] } })
    return tx.cerebroPacote.create({
      data: {
        usuarioId, agenteChave: AGENTE_LEITURA, versao: (ultima?.versao ?? 0) + 1, criterio: 'Dar à leitura executiva as decisões estratégicas vigentes como contexto.',
        itens: itens.map(i => ({ afirmacaoId: i.id, enunciado: mascararSensivel(i.enunciado) })), removidos: [], estado: 'ATIVO', ativadoEm: new Date(), testes: testes as object, criadoPor: pessoa,
        historico: [marco('TESTES_FIXOS_OK', 'SISTEMA', `${itens.length} decisão(ões), ${testes.tamanho} caracteres`), marco('DISTRIBUIDA', pessoa, 'Ligado pelo João')],
      },
    })
  })
  cache.delete(usuarioId)
  return p
}
export async function desligarContexto01(usuarioId: string, papel: string, pessoa: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono desliga.')
  const atual = await vigenteLeitura(usuarioId)
  if (!atual) throw new ErroCerebro(409, 'As decisões já estão desligadas da leitura executiva.')
  await prisma.cerebroPacote.update({ where: { id: atual.id }, data: { estado: 'REVERTIDO', historico: [...hist(atual.historico), marco('REVERTIDO', pessoa, 'Desligado pelo João')] } })
  cache.delete(usuarioId)
  return { desligado: atual.versao }
}

const cache = new Map<string, { em: number; bloco: string }>()
/** Lido por lib/intelIA: decisões do pacote ativo; sem pacote, nada (a leitura segue como antes). */
export async function blocoDecisoesLeitura(usuarioId: string): Promise<string> {
  if ((process.env.CEREBRO_PACOTES ?? '').trim() === '0') return ''
  const c = cache.get(usuarioId)
  if (c && Date.now() - c.em < 60_000) return c.bloco
  let bloco = ''
  try {
    const p = await vigenteLeitura(usuarioId)
    bloco = blocoContexto(p && Array.isArray(p.itens) ? (p.itens as Array<{ enunciado: string }>).map(i => i.enunciado) : [])
  } catch { bloco = '' }
  cache.set(usuarioId, { em: Date.now(), bloco })
  return bloco
}

export async function lerNucleo01(usuarioId: string, papel: string) {
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') throw new ErroCerebro(403, 'O núcleo é visto pela gestão.')
  await garantirFichasDe(usuarioId, FICHAS_NUCLEO_01)
  const [agentes, decs, acompanhamentos, leitura, candidatas] = await Promise.all([
    prisma.cerebroAgente.findMany({ where: { usuarioId, nucleo: '01' }, orderBy: { chave: 'asc' } }),
    decisoes(usuarioId),
    prisma.cerebroExperimento.findMany({ where: { usuarioId, agenteChave: AGENTE_DECISOES }, orderBy: { inicio: 'desc' }, take: 20 }),
    vigenteLeitura(usuarioId),
    candidatasContexto(usuarioId),
  ])
  const pacotes = new Map((await prisma.cerebroPacote.findMany({ where: { id: { in: acompanhamentos.map(a => a.pacoteId) } }, select: { id: true, itens: true } })).map(p => [p.id, p.itens as { afirmacaoId: string; enunciado: string; metricaNome: string }]))
  const acompanhadas = new Set(acompanhamentos.filter(a => a.estado === 'RODANDO').map(a => pacotes.get(a.pacoteId)?.afirmacaoId))
  return {
    agentes: agentes.map(a => ({ chave: a.chave, nome: a.nome, departamento: a.departamento, tipo: a.tipo, autonomia: a.autonomia, responsavel: a.responsavel, ficha: a.ficha, versao: a.versao })),
    metricas: METRICAS_ACOMPANHAVEIS.map(m => ({ chave: m.chave, nome: m.nome })),
    decisoes: decs.map(d => ({ id: d.id, tipo: d.tipo, enunciado: mascararSensivel(d.enunciado), aprovadoEm: d.aprovadoEm, acompanhada: acompanhadas.has(d.id) })),
    acompanhamentos: await Promise.all(acompanhamentos.map(async a => ({
      id: a.id, enunciado: pacotes.get(a.pacoteId)?.enunciado ?? '', metrica: a.metrica, inicio: a.inicio, revisao: a.fimPrevisto, estado: a.estado, decisao: a.decisao,
      vencida: a.estado === 'RODANDO' && a.fimPrevisto.getTime() <= Date.now(),
      resultado: a.estado === 'RODANDO' ? await medirDecisao(usuarioId, a.metrica, a.inicio).catch(() => null) : a.resultado,
    }))),
    leituraExecutiva: { ligada: !!leitura, versao: leitura?.versao ?? null, itens: leitura && Array.isArray(leitura.itens) ? (leitura.itens as Array<{ enunciado: string }>).map(i => i.enunciado) : [], candidatas: candidatas.map(c => mascararSensivel(c.enunciado)), testes: testarContexto(candidatas) },
    chaveGeral: (process.env.CEREBRO_PACOTES ?? '').trim() === '0' ? 'DESLIGADA' : 'LIGADA',
  }
}
