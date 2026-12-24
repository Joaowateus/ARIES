// Segundo Cérebro · Fase 7 — núcleo 05 Gestão & Performance (números, dinheiro, pessoas, governança).
//
// O agente central deste núcleo é o MOTOR DE RECOMENDAÇÕES (detectores por regra que avisam a gestão). Os
// parâmetros dele são internos (não chegam a cliente), então aqui o Cérebro pode aplicar a mudança — sempre por
// decisão do João, com histórico de parâmetro e reversão exata:
//   1. Qualidade das recomendações por detector (90 dias): geradas, aproveitadas (aceitas e seguintes),
//      descartadas, avaliadas como não pertinentes, avaliações MANTER × REVERTER.
//      Leitura: RUIDOSO (8+ e mais da metade ruim), VALIOSO (8+ e 60%+ aproveitadas), NORMAL, POUCO_VOLUME.
//   2. Pacote de calibragem: até 3 detectores ruidosos com volume mínimo × 1,5 (a mesma regra do ajuste mensal);
//      nunca desliga detector, nunca baixa o volume, não briga com sugestão mensal ainda pendente.
//   3. Aplicar (dono): grava o volume no detector e no histórico de parâmetros, guardando o valor anterior.
//   4. Antes × depois pelo aproveitamento dos detectores calibrados (14 dias e 10 recomendações de cada lado);
//      manter, ou reverter para os valores exatos de antes.
//   + Fecha o ciclo do ajuste mensal: mostra o antes × depois de cada ajuste de detector aprovado pelo João.
import { prisma } from './prisma'
import { ErroCerebro } from './cerebroMemoria'
import { garantirFichasDe, type FichaAgente } from './cerebroNucleo'
import { DETECTORES, configDetectores } from './detectores'

export const AGENTE_REC = 'motor-recomendacoes'
const DIA = 86_400_000
const JANELA_DIAS = 90
const VOLUME_LEITURA = 8
const MAX_CALIBRAR = 3
const DIAS_MINIMOS = 14
const RECS_MINIMAS = 10
const APROVEITADAS = ['ACEITA', 'EM_EXECUCAO', 'EXECUTADA', 'AVALIADA', 'ENCERRADA']

export const FICHAS_NUCLEO_05: FichaAgente[] = [
  {
    chave: AGENTE_REC, nome: 'Motor de recomendações (detectores)', nucleo: '05', departamento: 'Governança e BI', tipo: 'ANALISTA', autonomia: 0, responsavel: 'Dono (calibra); gestão (trata as recomendações)',
    ficha: {
      objetivo: 'Detectar por regra problemas e acertos em funil, crédito, atividades, pessoas, resultado, marketing e reativação, e recomendar uma ação a quem decide.',
      indicadores: ['aproveitamento das recomendações', 'pertinência avaliada', 'resultado avaliado (manter × reverter)'],
      fontes: ['Dicionário de métricas (fonte única dos números)', 'CRM, Assistente, Tráfego, Reativação'],
      ferramentas: ['Criar recomendação (não age)'],
      limites: ['Sem IA', 'Recomenda; a ação é de uma pessoa', 'Calibrar só com decisão do dono, com histórico e reversão'],
      aprendizado: 'Aceitas, descartadas e avaliadas por detector; antes × depois de cada calibragem.',
    },
  },
  {
    chave: 'ajuste-mensal', nome: 'Ajuste mensal de parâmetros', nucleo: '05', departamento: 'Governança e BI', tipo: 'ANALISTA', autonomia: 0, responsavel: 'Dono',
    ficha: {
      objetivo: 'No dia 1º, comparar detectores, tempos máximos por etapa e meta do SDR com o mês que fechou e sugerir ajustes.',
      indicadores: ['sugestões aprovadas', 'efeito dos ajustes aprovados'],
      fontes: ['Recomendações do mês', 'Histórico de etapas', 'Passagens do SDR'],
      ferramentas: ['Sugerir ajuste (nada muda sem o dono)'],
      limites: ['Nada muda sem aprovação do dono', 'Aprovar grava no histórico com a justificativa'],
      aprendizado: 'O Cérebro mede o antes × depois de cada ajuste de detector aprovado.',
    },
  },
  {
    chave: 'resumo-do-hoje', nome: 'Resumo do Hoje (IA)', nucleo: '05', departamento: 'Performance e Pessoas', tipo: 'EXECUTOR', autonomia: 1, responsavel: 'Cada pessoa lê o seu',
    ficha: {
      objetivo: 'Escrever o resumo diário de cada pessoa (como estamos, o que está bom, o ponto de atenção, por onde começar).',
      indicadores: ['resumos gerados', 'uso do Hoje'],
      fontes: ['Bússola do Hoje (números do dicionário)'],
      ferramentas: ['Redigir texto com espaços reservados (o sistema põe os números)'],
      limites: ['A IA não recebe número, R$, CPF nem data', 'Sem IA vale o modelo de texto'],
      aprendizado: 'Ainda sem medição de efeito.',
      notaAutonomia: 'Nível 1: prepara o texto; não decide nada.',
    },
  },
]

// ---------- Regras puras (testáveis) ----------
export interface RecResumo { detector: string; status: string; resultado: string | null; pertinencias: boolean[]; criadoEm: Date }
export interface QualidadeDetector { chave: string; nome: string; geradas: number; aproveitadas: number; descartadas: number; naoPertinentes: number; reverter: number; aproveitamento: number | null; leitura: 'RUIDOSO' | 'VALIOSO' | 'NORMAL' | 'POUCO_VOLUME' }

const ruim = (r: RecResumo) => r.status === 'DESCARTADA' || (r.pertinencias.length > 0 && r.pertinencias.every(p => !p))
export function qualidadePorDetector(recs: RecResumo[], nomes: Record<string, string>): QualidadeDetector[] {
  const grupos = new Map<string, RecResumo[]>()
  for (const r of recs) grupos.set(r.detector, [...(grupos.get(r.detector) ?? []), r])
  return [...grupos.entries()].map(([chave, l]) => {
    const fechadas = l.filter(r => r.status !== 'NOVA' && r.status !== 'ABERTA' && r.status !== 'PENDENTE')
    const aproveitadas = l.filter(r => APROVEITADAS.includes(r.status) && !ruim(r)).length
    const ruins = l.filter(ruim).length
    const aproveitamento = fechadas.length ? Math.round((aproveitadas / fechadas.length) * 1000) / 10 : null
    const leitura = l.length < VOLUME_LEITURA ? 'POUCO_VOLUME' : ruins * 2 > l.length ? 'RUIDOSO' : aproveitamento !== null && aproveitamento >= 60 ? 'VALIOSO' : 'NORMAL'
    return { chave, nome: nomes[chave] ?? chave, geradas: l.length, aproveitadas, descartadas: l.filter(r => r.status === 'DESCARTADA').length, naoPertinentes: l.filter(r => r.pertinencias.length > 0 && r.pertinencias.every(p => !p)).length, reverter: l.filter(r => r.resultado === 'REVERTER').length, aproveitamento, leitura } as QualidadeDetector
  }).sort((a, b) => b.geradas - a.geradas)
}

export interface Calibragem { chave: string; nome: string; volumeAtual: number; volumeNovo: number; linhaAnterior: number | null; motivo: string }
export function proporCalibragem(q: QualidadeDetector[], atuais: Record<string, { volumeMinimo: number; ativo: boolean }>, pendentesMensal: Set<string>, linhas: Record<string, number | null>) {
  const ruidosos = q.filter(d => d.leitura === 'RUIDOSO' && atuais[d.chave]?.ativo !== false && !pendentesMensal.has(d.chave))
  const itens: Calibragem[] = ruidosos.slice(0, MAX_CALIBRAR).map(d => {
    const atual = atuais[d.chave]?.volumeMinimo ?? 10
    return { chave: d.chave, nome: d.nome, volumeAtual: atual, volumeNovo: Math.min(100, Math.ceil(atual * 1.5)), linhaAnterior: linhas[d.chave] ?? null, motivo: `${d.descartadas + d.naoPertinentes} de ${d.geradas} recomendações descartadas ou não pertinentes` }
  })
  const motivos: string[] = []
  if (!itens.length) motivos.push(q.some(d => d.leitura === 'RUIDOSO') ? 'os detectores ruidosos já têm sugestão do ajuste mensal pendente (decida lá primeiro)' : 'nenhum detector ruidoso com volume suficiente')
  if (itens.some(i => i.volumeNovo <= i.volumeAtual)) motivos.push('calibragem não pode baixar o volume mínimo')
  return { aprovado: motivos.length === 0, itens, motivos, foraDoLimite: Math.max(0, ruidosos.length - MAX_CALIBRAR) }
}

export function compararAproveitamento(antes: { geradas: number; fechadas: number; aproveitadas: number; dias: number }, depois: { geradas: number; fechadas: number; aproveitadas: number; dias: number }) {
  const taxa = (p: { fechadas: number; aproveitadas: number }) => (p.fechadas ? Math.round((p.aproveitadas / p.fechadas) * 1000) / 10 : null)
  const a = taxa(antes), d = taxa(depois)
  const suficiente = depois.dias >= DIAS_MINIMOS && antes.fechadas >= RECS_MINIMAS && depois.fechadas >= RECS_MINIMAS
  const variacaoPp = a !== null && d !== null ? Math.round((d - a) * 10) / 10 : null
  return {
    antes: { ...antes, taxa: a }, depois: { ...depois, taxa: d }, variacaoPp, minimos: { dias: DIAS_MINIMOS, recomendacoes: RECS_MINIMAS },
    veredito: !suficiente || variacaoPp === null ? 'INCONCLUSIVO' : variacaoPp >= 5 ? 'GANHO' : variacaoPp <= -5 ? 'PERDA' : 'EMPATE',
  }
}

// ---------- Banco ----------
const NOMES = Object.fromEntries(DETECTORES.map(d => [d.chave, d.nome]))
async function recsDe(usuarioId: string, ini: Date, fim: Date, detectores?: string[]): Promise<RecResumo[]> {
  const l = await prisma.recomendacao.findMany({
    where: { usuarioId, criadoEm: { gte: ini, lt: fim }, ...(detectores && { detector: { in: detectores } }) },
    select: { detector: true, status: true, resultado: true, criadoEm: true, avaliacoes: { select: { pertinente: true } } },
  })
  return l.map(r => ({ detector: r.detector, status: r.status, resultado: r.resultado, criadoEm: r.criadoEm, pertinencias: r.avaliacoes.map(a => a.pertinente) }))
}
function contar(recs: RecResumo[], dias: number) {
  const fechadas = recs.filter(r => r.status !== 'NOVA' && r.status !== 'ABERTA' && r.status !== 'PENDENTE')
  return { geradas: recs.length, fechadas: fechadas.length, aproveitadas: recs.filter(r => APROVEITADAS.includes(r.status) && !ruim(r)).length, dias }
}
export async function antesDepois(usuarioId: string, detectores: string[], inicio: Date, agora = new Date()) {
  const dias = Math.max(0, Math.floor((agora.getTime() - inicio.getTime()) / DIA))
  const [a, d] = await Promise.all([recsDe(usuarioId, new Date(inicio.getTime() - dias * DIA), inicio, detectores), recsDe(usuarioId, inicio, new Date(inicio.getTime() + dias * DIA), detectores)])
  return compararAproveitamento(contar(a, dias), contar(d, dias))
}
type Marco = { estado: string; em: string; por: string; motivo: string }
const marco = (estado: string, por: string, motivo: string): Marco => ({ estado, em: new Date().toISOString(), por, motivo })
const hist = (h: unknown) => (Array.isArray(h) ? h : []) as Marco[]
const itensDo = (p: { itens: unknown }) => (Array.isArray(p.itens) ? (p.itens as unknown as Calibragem[]) : [])

async function leituraAtual(usuarioId: string, agora = new Date()) {
  const [recs, cfg, linhas, pendentes] = await Promise.all([
    recsDe(usuarioId, new Date(agora.getTime() - JANELA_DIAS * DIA), agora),
    configDetectores(usuarioId),
    prisma.detector.findMany({ where: { usuarioId }, select: { chave: true, volumeMinimo: true } }),
    prisma.sugestaoAjuste.findMany({ where: { usuarioId, status: 'PENDENTE', parametro: { startsWith: 'detector.' } }, select: { parametro: true } }),
  ])
  return {
    qualidade: qualidadePorDetector(recs, NOMES), cfg,
    linhas: Object.fromEntries(linhas.map(l => [l.chave, l.volumeMinimo])) as Record<string, number | null>,
    pendentes: new Set(pendentes.map(p => p.parametro.split('.')[1])),
  }
}

export async function gerarCalibragem05(usuarioId: string, papel: string, pessoa: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono gera calibragens.')
  await garantirFichasDe(usuarioId, FICHAS_NUCLEO_05)
  if (await prisma.cerebroExperimento.findFirst({ where: { usuarioId, agenteChave: AGENTE_REC, estado: 'RODANDO' } })) throw new ErroCerebro(409, 'Já existe uma calibragem em medição; conclua antes de gerar outra.')
  const l = await leituraAtual(usuarioId)
  const proposta = proporCalibragem(l.qualidade, l.cfg, l.pendentes, l.linhas)
  const ultima = await prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_REC }, orderBy: { versao: 'desc' }, select: { versao: true } })
  const criterio = proposta.itens.length ? `Hipótese: exigir mais casos de ${proposta.itens.map(i => i.nome).join(', ')} reduz alarmes fracos e aumenta o aproveitamento das recomendações.` : 'Hipótese: sem detector ruidoso para calibrar.'
  return prisma.cerebroPacote.create({
    data: {
      usuarioId, agenteChave: AGENTE_REC, versao: (ultima?.versao ?? 0) + 1, criterio, itens: proposta.itens as unknown as object, removidos: [],
      estado: proposta.aprovado ? 'RASCUNHO' : 'REPROVADO', testes: proposta as unknown as object, criadoPor: pessoa,
      historico: [marco('HIPOTESE', pessoa, criterio), marco(proposta.aprovado ? 'TESTES_FIXOS_OK' : 'REPROVADO', 'SISTEMA', proposta.aprovado ? `Testes fixos ok (${proposta.itens.length} detector(es); nenhum desligado; volume só sobe)` : proposta.motivos.join('; '))],
    },
  })
}

/** Aplica a calibragem (decisão do João): grava o volume e o histórico de parâmetros; começa o antes × depois. */
export async function aplicarCalibragem05(usuarioId: string, papel: string, pessoa: string, autorId: string, entrada: { pacoteId: string; dias: number }) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono aplica calibragens.')
  const p = await prisma.cerebroPacote.findFirst({ where: { id: entrada.pacoteId, usuarioId, agenteChave: AGENTE_REC } })
  if (!p) throw new ErroCerebro(404, 'Calibragem não encontrada')
  if (p.estado !== 'RASCUNHO') throw new ErroCerebro(409, p.estado === 'REPROVADO' ? 'Calibragem reprovada nos testes fixos não é aplicada.' : 'Só calibragem aprovada nos testes e ainda não aplicada pode ser aplicada.')
  if (await prisma.cerebroExperimento.findFirst({ where: { usuarioId, agenteChave: AGENTE_REC, estado: 'RODANDO' } })) throw new ErroCerebro(409, 'Já existe uma calibragem em medição.')
  const itens = itensDo(p)
  const dias = Math.max(DIAS_MINIMOS, Math.min(90, Math.round(entrada.dias) || 30))
  return prisma.$transaction(async tx => {
    for (const i of itens) {
      await tx.detector.upsert({ where: { usuarioId_chave: { usuarioId, chave: i.chave } }, create: { usuarioId, chave: i.chave, volumeMinimo: i.volumeNovo, auditoriaAutor: `USUARIO|${autorId}|DONO|cerebro` }, update: { volumeMinimo: i.volumeNovo, auditoriaAutor: `USUARIO|${autorId}|DONO|cerebro` } })
      await tx.parametroHistorico.create({ data: { usuarioId, nome: `detector.${i.chave}.volumeMinimo`, valorAnterior: i.volumeAtual, valorNovo: i.volumeNovo, origem: 'HISTORICO', justificativa: `Segundo Cérebro (núcleo 05, calibragem v${p.versao}) aplicada pelo dono: ${i.motivo}.`, autorId } })
    }
    await tx.cerebroPacote.update({ where: { id: p.id }, data: { estado: 'EM_TESTE', historico: [...hist(p.historico), marco('EM_TESTE', pessoa, `Aplicada: ${itens.map(i => `${i.nome} ${i.volumeAtual}→${i.volumeNovo}`).join('; ')}`)] } })
    return tx.cerebroExperimento.create({ data: { usuarioId, agenteChave: AGENTE_REC, pacoteId: p.id, hipotese: p.criterio, metrica: 'aproveitamento_recomendacoes', grupo: itens.map(i => i.chave), fimPrevisto: new Date(Date.now() + dias * DIA), estado: 'RODANDO' } })
  })
}

export async function concluir05(usuarioId: string, papel: string, pessoa: string, autorId: string, id: string, decisao: 'MANTER' | 'REVERTER') {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono decide.')
  const e = await prisma.cerebroExperimento.findFirst({ where: { id, usuarioId, agenteChave: AGENTE_REC } })
  if (!e) throw new ErroCerebro(404, 'Medição não encontrada')
  if (e.estado !== 'RODANDO') throw new ErroCerebro(409, 'Esta medição já foi encerrada.')
  const resultado = await antesDepois(usuarioId, e.grupo, e.inicio)
  const p = await prisma.cerebroPacote.findUniqueOrThrow({ where: { id: e.pacoteId } })
  const itens = itensDo(p)
  const texto = `Aproveitamento antes ${resultado.antes.taxa ?? '—'}% × depois ${resultado.depois.taxa ?? '—'}% (${resultado.depois.dias} dias)`
  await prisma.$transaction(async tx => {
    await tx.cerebroExperimento.update({ where: { id: e.id }, data: { estado: 'CONCLUIDO', resultado: resultado as object, decisao, decididoPor: pessoa, decididoEm: new Date() } })
    if (decisao === 'MANTER') {
      await tx.cerebroPacote.update({ where: { id: p.id }, data: { estado: 'ATIVO', ativadoEm: new Date(), historico: [...hist(p.historico), marco(resultado.veredito === 'GANHO' ? 'VALIDADA' : `RESULTADO_${resultado.veredito}`, 'SISTEMA', texto), marco('APROVADA', pessoa, 'Manter decidido pelo João')] } })
    } else {
      // Volta exata: o valor que estava gravado antes (nulo = volta ao padrão do detector).
      for (const i of itens) {
        await tx.detector.update({ where: { usuarioId_chave: { usuarioId, chave: i.chave } }, data: { volumeMinimo: i.linhaAnterior, auditoriaAutor: `USUARIO|${autorId}|DONO|cerebro` } })
        await tx.parametroHistorico.create({ data: { usuarioId, nome: `detector.${i.chave}.volumeMinimo`, valorAnterior: i.volumeNovo, valorNovo: i.volumeAtual, origem: 'HISTORICO', justificativa: `Segundo Cérebro (núcleo 05): calibragem v${p.versao} revertida pelo dono. ${texto}.`, autorId } })
      }
      await tx.cerebroPacote.update({ where: { id: p.id }, data: { estado: 'REVERTIDO', historico: [...hist(p.historico), marco(`RESULTADO_${resultado.veredito}`, 'SISTEMA', texto), marco('REVERTIDO', pessoa, 'Reverter decidido pelo João: volumes de antes restaurados')] } })
    }
  })
  return { resultado, decisao }
}

export async function lerNucleo05(usuarioId: string, papel: string) {
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') throw new ErroCerebro(403, 'O núcleo é visto pela gestão.')
  await garantirFichasDe(usuarioId, FICHAS_NUCLEO_05)
  const [agentes, l, pacotes, experimentos, ajustes] = await Promise.all([
    prisma.cerebroAgente.findMany({ where: { usuarioId, nucleo: '05' }, orderBy: { chave: 'asc' } }),
    leituraAtual(usuarioId),
    prisma.cerebroPacote.findMany({ where: { usuarioId, agenteChave: AGENTE_REC }, orderBy: { versao: 'desc' }, take: 10 }),
    prisma.cerebroExperimento.findMany({ where: { usuarioId, agenteChave: AGENTE_REC }, orderBy: { inicio: 'desc' }, take: 5 }),
    prisma.sugestaoAjuste.findMany({ where: { usuarioId, status: 'APROVADA', parametro: { startsWith: 'detector.' } }, orderBy: { decididoEm: 'desc' }, take: 5 }),
  ])
  const rodando = experimentos.find(e => e.estado === 'RODANDO')
  return {
    agentes: agentes.map(a => ({ chave: a.chave, nome: a.nome, departamento: a.departamento, tipo: a.tipo, autonomia: a.autonomia, responsavel: a.responsavel, ficha: a.ficha, versao: a.versao })),
    qualidade: l.qualidade.map(q => ({ ...q, volumeMinimo: l.cfg[q.chave]?.volumeMinimo ?? null, ajusteMensalPendente: l.pendentes.has(q.chave) })),
    pacotes: pacotes.map(p => ({ id: p.id, versao: p.versao, criterio: p.criterio, estado: p.estado, itens: itensDo(p).map(i => ({ chave: i.chave, nome: i.nome, volumeAtual: i.volumeAtual, volumeNovo: i.volumeNovo, motivo: i.motivo })), testes: p.testes, historico: p.historico, ativadoEm: p.ativadoEm })),
    experimentos: await Promise.all(experimentos.map(async e => ({ id: e.id, pacoteId: e.pacoteId, hipotese: e.hipotese, inicio: e.inicio, fimPrevisto: e.fimPrevisto, estado: e.estado, decisao: e.decisao, resultado: e === rodando ? await antesDepois(usuarioId, e.grupo, e.inicio) : e.resultado }))),
    efeitoAjustesMensais: await Promise.all(ajustes.filter(a => a.decididoEm).map(async a => {
      const chave = a.parametro.split('.')[1]
      return { chave, nome: NOMES[chave] ?? chave, mes: a.mes, de: a.valorAtual, para: a.valorSugerido, aprovadoEm: a.decididoEm, resultado: await antesDepois(usuarioId, [chave], a.decididoEm!) }
    })),
  }
}
