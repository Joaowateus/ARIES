// Segundo Cérebro · Fase 7 — núcleo 04 Operações & Experiência (estoque, entrega, atendimento, pós-venda, Reativação).
//
// O agente vivo deste núcleo é o RESGATE de perdidos (follow automático da Reativação): ele manda mensagens a
// clientes reais com os textos que a gestão configurou. Por isso, aqui o Cérebro NÃO mexe no motor nem nos
// textos (mensagem para pessoa só com ordem do João). O ciclo é:
//   1. Diagnóstico por passo do resgate (90 dias): quantos receberam, quantos responderam ou voltaram, contra a
//      média do fluxo; passo fraco (< 50% da média) e passo forte (> 130%), só com volume mínimo.
//   2. Proposta versionada (pacote): passos a revisar/promover + o conhecimento aprovado do núcleo 04 que embasa
//      (ensinamentos do João, fichas externas e pesquisas aprovadas). Testes fixos: volume, evidência, sem dinheiro.
//   3. O João aplica a mudança ele mesmo (WhatsApp → Follow → "Resgate de perdido"), e marca "aplicada": começa o antes × depois.
//   4. Antes × depois pela taxa de recuperação do resgate (mesmo número de dias), com mínimos; o João decide manter
//      ou desfazer (desfazer também é no Follow do WhatsApp; aqui fica registrado).
import { prisma } from './prisma'
import { ErroCerebro } from './cerebroMemoria'
import { garantirFichasDe, type FichaAgente } from './cerebroNucleo'
import { envioDoResgate, passosDoResgate } from './detectoresOnda4'
import { mascararSensivel } from './mascarar'

export const AGENTE_RESGATE = 'resgate-reativacao'
const DIA = 86_400_000
const JANELA_DIAS = 90
const VOLUME_PASSO = 15
const DIAS_MINIMOS = 14
const ENVIOS_MINIMOS = 30

export const FICHAS_NUCLEO_04: FichaAgente[] = [
  {
    chave: AGENTE_RESGATE, nome: 'Resgate de perdidos (Reativação)', nucleo: '04', departamento: 'Reativação e Experiência', tipo: 'EXECUTOR', autonomia: 2, responsavel: 'Gestão (configura os passos); vendedor recebe quem voltou',
    ficha: {
      objetivo: 'Mandar, no ritmo configurado, os passos do resgate para clientes perdidos e devolver ao vendedor quem responder.',
      indicadores: ['taxa de recuperação da Reativação', 'resposta por passo do resgate'],
      fontes: ['Passos do resgate configurados pela gestão', 'Conversas do Assistente'],
      ferramentas: ['Enviar o passo configurado (texto e mídia)', 'Passar para o vendedor no fim do fluxo'],
      limites: ['Só manda os textos que a gestão configurou', 'Para quando o cliente escreve', 'Respeita horário e teto diário', 'O Cérebro não altera estes textos'],
      aprendizado: 'Resposta e recuperação por passo; antes × depois de cada mudança aplicada pela gestão.',
      notaAutonomia: 'Nível 2: executa sozinho o que a gestão configurou; mudar o que ele manda é decisão humana.',
    },
  },
  {
    chave: 'detectores-operacao', nome: 'Detectores de operação', nucleo: '04', departamento: 'Qualidade da Operação', tipo: 'ANALISTA', autonomia: 0, responsavel: 'Supervisor; dono',
    ficha: {
      objetivo: 'Detectar por regra roteiro que recupera, prioridade esquecida, recuperação caindo, campanha sem resposta, limite do fluxo chegando, resposta lenta e crédito emperrado.',
      indicadores: ['taxa de recuperação', 'tempo de resposta', 'tempo no crédito'],
      fontes: ['Dicionário de métricas', 'CRM, Reativação e Crédito'],
      ferramentas: ['Criar recomendação (não age)'],
      limites: ['Sem IA', 'A ação depende de uma pessoa'],
      aprendizado: 'Recomendações aceitas e recusadas viram episódios.',
    },
  },
]

// ---------- Regras puras (testáveis) ----------
export interface EnvioResgate { passo: number; respondeu: boolean; voltou: boolean }
export interface DiagnosticoPasso { passo: number; texto: string | null; enviados: number; recuperou: number; taxa: number; leitura: 'FRACO' | 'FORTE' | 'NA_MEDIA' | 'POUCO_VOLUME' }

export function diagnosticarPassos(envios: EnvioResgate[], textos: Array<string | null>) {
  const porPasso = new Map<number, { n: number; v: number }>()
  for (const e of envios) { const x = porPasso.get(e.passo) ?? { n: 0, v: 0 }; x.n++; if (e.respondeu || e.voltou) x.v++; porPasso.set(e.passo, x) }
  const total = [...porPasso.values()].reduce((s, x) => ({ n: s.n + x.n, v: s.v + x.v }), { n: 0, v: 0 })
  const media = total.n ? total.v / total.n : 0
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
  const passos: DiagnosticoPasso[] = [...porPasso.entries()].sort((a, b) => a[0] - b[0]).map(([passo, x]) => {
    const taxa = x.n ? x.v / x.n : 0
    const leitura = x.n < VOLUME_PASSO || media <= 0 ? 'POUCO_VOLUME' : taxa < media * 0.5 ? 'FRACO' : taxa > media * 1.3 ? 'FORTE' : 'NA_MEDIA'
    return { passo, texto: textos[passo - 1] ? mascararSensivel(textos[passo - 1]!) : null, enviados: x.n, recuperou: x.v, taxa: pct(x.v, x.n), leitura }
  })
  return { passos, total: total.n, recuperou: total.v, media: pct(total.v, total.n), volumeMinimo: VOLUME_PASSO }
}

const DINHEIRO = /R\$\s*\d|\breais\b|\bpreço\b|\bcusto\b|\bmargem\b|\bfaturamento\b/i
export function testarProposta(diag: ReturnType<typeof diagnosticarPassos>, embasamento: Array<{ enunciado: string; estado: string }>) {
  const acionaveis = diag.passos.filter(p => p.leitura === 'FRACO' || p.leitura === 'FORTE')
  const motivos: string[] = []
  if (diag.total < ENVIOS_MINIMOS) motivos.push(`menos de ${ENVIOS_MINIMOS} envios do resgate em ${JANELA_DIAS} dias`)
  if (!acionaveis.length) motivos.push('nenhum passo foge da média com volume suficiente (nada a propor)')
  const naoAprovado = embasamento.filter(e => !['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO'].includes(e.estado))
  if (naoAprovado.length) motivos.push(`${naoAprovado.length} item(ns) de embasamento sem aprovação`)
  const comDinheiro = embasamento.filter(e => DINHEIRO.test(e.enunciado) || /•••/.test(mascararSensivel(e.enunciado)))
  if (comDinheiro.length) motivos.push(`${comDinheiro.length} item(ns) de embasamento falam de dinheiro`)
  return { aprovado: motivos.length === 0, acionaveis: acionaveis.map(p => p.passo), motivos }
}

export function compararRecuperacao(antes: { envios: number; recuperou: number; dias: number }, depois: { envios: number; recuperou: number; dias: number }) {
  const taxa = (p: { envios: number; recuperou: number }) => (p.envios ? Math.round((p.recuperou / p.envios) * 1000) / 10 : null)
  const a = taxa(antes), d = taxa(depois)
  const suficiente = depois.dias >= DIAS_MINIMOS && antes.envios >= ENVIOS_MINIMOS && depois.envios >= ENVIOS_MINIMOS
  const variacaoPp = a !== null && d !== null ? Math.round((d - a) * 10) / 10 : null
  return {
    antes: { ...antes, taxa: a }, depois: { ...depois, taxa: d }, variacaoPp, minimos: { dias: DIAS_MINIMOS, envios: ENVIOS_MINIMOS },
    veredito: !suficiente || variacaoPp === null ? 'INCONCLUSIVO' : variacaoPp >= 2 ? 'GANHO' : variacaoPp <= -2 ? 'PERDA' : 'EMPATE',
  }
}

// ---------- Banco ----------
async function diagnostico(usuarioId: string, agora = new Date()) {
  const [envios, passos] = await Promise.all([envioDoResgate(usuarioId, new Date(agora.getTime() - JANELA_DIAS * DIA), agora), passosDoResgate(usuarioId)])
  return diagnosticarPassos(envios, passos.map(p => p.texto ?? null))
}
async function embasamento04(usuarioId: string) {
  const linhas = await prisma.cerebroAfirmacao.findMany({
    where: { usuarioId, nucleo: '04', estado: { in: ['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO'] }, visibilidade: { not: 'PRIVADO' } },
    orderBy: [{ aprovadoEm: 'desc' }, { atualizadoEm: 'desc' }], take: 6, select: { id: true, tipo: true, enunciado: true, estado: true, autor: true },
  })
  return linhas
}
async function recuperacaoNaJanela(usuarioId: string, ini: Date, fim: Date) {
  const e = await envioDoResgate(usuarioId, ini, fim)
  return { envios: e.length, recuperou: e.filter(x => x.respondeu || x.voltou).length }
}
export async function resultadoDaMudanca(usuarioId: string, inicio: Date, agora = new Date()) {
  const dias = Math.max(0, Math.floor((agora.getTime() - inicio.getTime()) / DIA))
  const [antes, depois] = await Promise.all([recuperacaoNaJanela(usuarioId, new Date(inicio.getTime() - dias * DIA), inicio), recuperacaoNaJanela(usuarioId, inicio, new Date(inicio.getTime() + dias * DIA))])
  return compararRecuperacao({ ...antes, dias }, { ...depois, dias })
}
type Marco = { estado: string; em: string; por: string; motivo: string }
const marco = (estado: string, por: string, motivo: string): Marco => ({ estado, em: new Date().toISOString(), por, motivo })
const hist = (h: unknown) => (Array.isArray(h) ? h : []) as Marco[]

export async function gerarProposta04(usuarioId: string, papel: string, pessoa: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono gera propostas do núcleo.')
  await garantirFichasDe(usuarioId, FICHAS_NUCLEO_04)
  if (await prisma.cerebroExperimento.findFirst({ where: { usuarioId, agenteChave: AGENTE_RESGATE, estado: 'RODANDO' } })) throw new ErroCerebro(409, 'Já existe uma mudança em medição; conclua antes de propor outra.')
  const [diag, base] = await Promise.all([diagnostico(usuarioId), embasamento04(usuarioId)])
  const testes = testarProposta(diag, base)
  const ultima = await prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_RESGATE }, orderBy: { versao: 'desc' }, select: { versao: true } })
  const fracos = diag.passos.filter(p => p.leitura === 'FRACO').map(p => p.passo), fortes = diag.passos.filter(p => p.leitura === 'FORTE').map(p => p.passo)
  const criterio = `Hipótese: ${fracos.length ? `revisar o(s) passo(s) ${fracos.join(', ')} do resgate` : ''}${fracos.length && fortes.length ? ' e ' : ''}${fortes.length ? `usar o(s) passo(s) ${fortes.join(', ')} como referência` : ''}${!fracos.length && !fortes.length ? 'sem passo fora da média' : ''} aumenta a recuperação de perdidos.`
  return prisma.cerebroPacote.create({
    data: {
      usuarioId, agenteChave: AGENTE_RESGATE, versao: (ultima?.versao ?? 0) + 1, criterio,
      itens: { diagnostico: diag, embasamento: base.map(b => ({ afirmacaoId: b.id, enunciado: mascararSensivel(b.enunciado), tipo: b.tipo, fonte: b.autor })) } as object, removidos: [],
      estado: testes.aprovado ? 'RASCUNHO' : 'REPROVADO', testes: testes as object, criadoPor: pessoa,
      historico: [marco('HIPOTESE', pessoa, criterio), marco(testes.aprovado ? 'TESTES_FIXOS_OK' : 'REPROVADO', 'SISTEMA', testes.aprovado ? `Testes fixos ok (${diag.total} envios em ${JANELA_DIAS} dias)` : testes.motivos.join('; '))],
    },
  })
}

/** O João aplicou a mudança na configuração da Reativação: começa a medição antes × depois. */
export async function marcarAplicada04(usuarioId: string, papel: string, pessoa: string, entrada: { pacoteId: string; oQueMudou: string; dias: number }) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono marca a mudança como aplicada.')
  const p = await prisma.cerebroPacote.findFirst({ where: { id: entrada.pacoteId, usuarioId, agenteChave: AGENTE_RESGATE } })
  if (!p) throw new ErroCerebro(404, 'Proposta não encontrada')
  if (p.estado !== 'RASCUNHO') throw new ErroCerebro(409, p.estado === 'REPROVADO' ? 'Proposta reprovada nos testes fixos não entra em medição.' : 'Só proposta aprovada nos testes e ainda não medida entra em medição.')
  const oQueMudou = mascararSensivel(entrada.oQueMudou.trim()).slice(0, 400)
  if (oQueMudou.length < 5) throw new ErroCerebro(400, 'Descreva em poucas palavras o que você mudou na Reativação.')
  if (await prisma.cerebroExperimento.findFirst({ where: { usuarioId, agenteChave: AGENTE_RESGATE, estado: 'RODANDO' } })) throw new ErroCerebro(409, 'Já existe uma mudança em medição.')
  const dias = Math.max(DIAS_MINIMOS, Math.min(90, Math.round(entrada.dias) || 30))
  return prisma.$transaction(async tx => {
    await tx.cerebroPacote.update({ where: { id: p.id }, data: { estado: 'EM_TESTE', historico: [...hist(p.historico), marco('EM_TESTE', pessoa, `Aplicada na Reativação pelo João: ${oQueMudou}`)] } })
    return tx.cerebroExperimento.create({ data: { usuarioId, agenteChave: AGENTE_RESGATE, pacoteId: p.id, hipotese: `${p.criterio} Mudança aplicada: ${oQueMudou}`, metrica: 'taxa_recuperacao_resgate', grupo: [], fimPrevisto: new Date(Date.now() + dias * DIA), estado: 'RODANDO' } })
  })
}

export async function concluir04(usuarioId: string, papel: string, pessoa: string, id: string, decisao: 'MANTER' | 'DESFAZER') {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono decide.')
  const e = await prisma.cerebroExperimento.findFirst({ where: { id, usuarioId, agenteChave: AGENTE_RESGATE } })
  if (!e) throw new ErroCerebro(404, 'Medição não encontrada')
  if (e.estado !== 'RODANDO') throw new ErroCerebro(409, 'Esta medição já foi encerrada.')
  const resultado = await resultadoDaMudanca(usuarioId, e.inicio)
  const p = await prisma.cerebroPacote.findUniqueOrThrow({ where: { id: e.pacoteId } })
  const texto = `Recuperação antes ${resultado.antes.taxa ?? '—'}% × depois ${resultado.depois.taxa ?? '—'}% (${resultado.depois.dias} dias)`
  const atual = await prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_RESGATE, estado: 'ATIVO' } })
  await prisma.$transaction(async tx => {
    await tx.cerebroExperimento.update({ where: { id: e.id }, data: { estado: 'CONCLUIDO', resultado: resultado as object, decisao, decididoPor: pessoa, decididoEm: new Date() } })
    if (decisao === 'MANTER') {
      if (atual) await tx.cerebroPacote.update({ where: { id: atual.id }, data: { estado: 'SUBSTITUIDO', historico: [...hist(atual.historico), marco('SUBSTITUIDO', pessoa, `Substituída pela versão ${p.versao}`)] } })
      await tx.cerebroPacote.update({ where: { id: p.id }, data: { estado: 'ATIVO', ativadoEm: new Date(), historico: [...hist(p.historico), marco(resultado.veredito === 'GANHO' ? 'VALIDADA' : `RESULTADO_${resultado.veredito}`, 'SISTEMA', texto), marco('APROVADA', pessoa, 'Manter decidido pelo João')] } })
    } else {
      await tx.cerebroPacote.update({ where: { id: p.id }, data: { estado: 'REVERTIDO', historico: [...hist(p.historico), marco(`RESULTADO_${resultado.veredito}`, 'SISTEMA', texto), marco('REVERTIDO', pessoa, 'Desfazer decidido pelo João (a volta é feita no Follow do WhatsApp)')] } })
    }
  })
  return { resultado, decisao }
}

export async function lerNucleo04(usuarioId: string, papel: string) {
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') throw new ErroCerebro(403, 'O núcleo é visto pela gestão.')
  await garantirFichasDe(usuarioId, FICHAS_NUCLEO_04)
  const [agentes, diag, base, pacotes, experimentos] = await Promise.all([
    prisma.cerebroAgente.findMany({ where: { usuarioId, nucleo: '04' }, orderBy: { chave: 'asc' } }),
    diagnostico(usuarioId), embasamento04(usuarioId),
    prisma.cerebroPacote.findMany({ where: { usuarioId, agenteChave: AGENTE_RESGATE }, orderBy: { versao: 'desc' }, take: 10 }),
    prisma.cerebroExperimento.findMany({ where: { usuarioId, agenteChave: AGENTE_RESGATE }, orderBy: { inicio: 'desc' }, take: 5 }),
  ])
  const rodando = experimentos.find(e => e.estado === 'RODANDO')
  return {
    agentes: agentes.map(a => ({ chave: a.chave, nome: a.nome, departamento: a.departamento, tipo: a.tipo, autonomia: a.autonomia, responsavel: a.responsavel, ficha: a.ficha, versao: a.versao })),
    diagnostico: diag,
    embasamento: base.map(b => ({ enunciado: mascararSensivel(b.enunciado), tipo: b.tipo, fonte: b.autor })),
    pacotes: pacotes.map(p => ({ id: p.id, versao: p.versao, criterio: p.criterio, estado: p.estado, testes: p.testes, historico: p.historico, ativadoEm: p.ativadoEm })),
    experimentos: await Promise.all(experimentos.map(async e => ({ id: e.id, pacoteId: e.pacoteId, hipotese: e.hipotese, inicio: e.inicio, fimPrevisto: e.fimPrevisto, estado: e.estado, decisao: e.decisao, resultado: e === rodando ? await resultadoDaMudanca(usuarioId, e.inicio) : e.resultado }))),
  }
}
