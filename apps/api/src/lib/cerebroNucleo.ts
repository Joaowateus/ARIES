// Segundo Cérebro · Fase 5 — núcleo piloto 03 Vendas & Receita (arquitetura aprovada em 23/12/2026, Blocos G e I).
//
// O que existe aqui:
//   - Fichas padrão dos três agentes que já trabalham no núcleo 03 (Assistente Comercial, Copiloto Comercial e
//     Detectores), versionadas: mudar a ficha no código = versão nova na próxima leitura.
//   - Pacote de conhecimento versionado do Assistente. Funciona por EXCLUSÃO: retrata o que está aprovado e lista
//     o que o agente deixa de usar (removidos). Conhecimento novo aprovado continua chegando ao robô.
//   - Testes fixos antes de qualquer distribuição: integridade (só aprovado, sem conflito, sem vencido) e
//     regressão de reconhecimento com frases REAIS de clientes (ocorrências da base). Regressão bloqueia.
//   - Experimento: o pacote em teste vale só para os vendedores do grupo. O resultado vem dos episódios da Fase 4
//     (avanço do lead em até 3 dias), grupo × resto da equipe, com amostra mínima; sem amostra, "inconclusivo".
//   - Distribuir (o João decide) e reverter (volta a versão anterior, ou a base inteira). Nada é apagado.
// Chave geral de segurança: CEREBRO_PACOTES=0 no ambiente faz o Assistente ignorar qualquer pacote.
import { prisma } from './prisma'
import { acharConhecimento } from './assistenteConhecimento'
import { ErroCerebro } from './cerebroMemoria'

export const AGENTE_ASSISTENTE = 'assistente-comercial'
const AMOSTRA_MINIMA = 30
const TOLERANCIA_REGRESSAO_PP = 2

// ---------- Fichas (Bloco G) ----------
export interface FichaAgente {
  chave: string; nome: string; nucleo: string; departamento: string; tipo: 'EXECUTOR' | 'ANALISTA' | 'PESQUISADOR'; autonomia: 0 | 1 | 2 | 3; responsavel: string
  ficha: { objetivo: string; indicadores: string[]; fontes: string[]; ferramentas: string[]; limites: string[]; aprendizado: string; notaAutonomia?: string }
}
export const FICHAS_AGENTES: FichaAgente[] = [
  {
    chave: AGENTE_ASSISTENTE, nome: 'Assistente Comercial', nucleo: '03', departamento: 'Pré-vendas', tipo: 'EXECUTOR', autonomia: 3, responsavel: 'Vendedor dono do WhatsApp; dono da loja',
    ficha: {
      objetivo: 'Responder o lead no WhatsApp, conduzir o roteiro e passar para o vendedor com o lead mais perto da negociação.',
      indicadores: ['avanço do lead em até 3 dias (episódios)', 'tempo de primeira resposta', 'taxa de abordagem'],
      fontes: ['Base do Assistente (respostas aprovadas)', 'Vitrine do estoque', 'Pacote ativo do Cérebro'],
      ferramentas: ['Enviar mensagem no WhatsApp', 'Mover lead de etapa', 'Simular financiamento quando ligado'],
      limites: ['Só usa respostas aprovadas pela loja', 'Não envia valores fora da vitrine', 'Conversa pessoal nunca é lida pelo aprendizado'],
      aprendizado: 'Cada atuação vira episódio com o resultado; uso de resposta da base conta avanço.',
      notaAutonomia: 'Nível 3 (mensagem a cliente) já autorizado pelo dono no atendimento automático da loja; desligar a chave do atendimento volta ao nível 0.',
    },
  },
  {
    chave: 'copiloto-comercial', nome: 'Copiloto Comercial', nucleo: '03', departamento: 'Inteligência Comercial', tipo: 'ANALISTA', autonomia: 0, responsavel: 'Gestor comercial',
    ficha: {
      objetivo: 'Ler a produção de cada pessoa e da equipe, apontar achados e sugerir ações e respostas.',
      indicadores: ['índice de execução', 'conversão lead → venda', 'atividades atrasadas'],
      fontes: ['Dicionário de métricas', 'Base do Assistente', 'Agenda e atividades'],
      ferramentas: ['Sugerir (não age)'],
      limites: ['Não vê R$ de cliente; a IA só redige sobre fatos calculados', 'Não envia nada a cliente'],
      aprendizado: 'Avaliação de pertinência das sugestões; episódios do Assistente.',
    },
  },
  {
    chave: 'detectores', nome: 'Detectores (29 regras)', nucleo: '03', departamento: 'Inteligência Comercial', tipo: 'ANALISTA', autonomia: 0, responsavel: 'Gestor comercial; dono',
    ficha: {
      objetivo: 'Detectar por regra o que piorou (resposta lenta, funil parado, crédito emperrado…) e recomendar a ação.',
      indicadores: ['recomendações aceitas', 'recomendações recusadas'],
      fontes: ['Dicionário de métricas'],
      ferramentas: ['Criar recomendação (não age)'],
      limites: ['Sem IA', 'Recomendação precisa ser aceita por uma pessoa'],
      aprendizado: 'Memória das recomendações vira episódio (aceita/recusada).',
    },
  },
]

const hash = (o: unknown) => JSON.stringify(o)

export async function garantirFichas(usuarioId: string) { return garantirFichasDe(usuarioId, FICHAS_AGENTES) }
/** Grava ou versiona as fichas de um núcleo (Fase 7 reaproveita para os demais núcleos). */
export async function garantirFichasDe(usuarioId: string, fichas: FichaAgente[]) {
  const atuais = new Map((await prisma.cerebroAgente.findMany({ where: { usuarioId } })).map(a => [a.chave, a]))
  for (const f of fichas) {
    const h = hash(f), a = atuais.get(f.chave)
    const dados = { nome: f.nome, nucleo: f.nucleo, departamento: f.departamento, tipo: f.tipo, autonomia: f.autonomia, responsavel: f.responsavel, ficha: f.ficha, fichaHash: h }
    if (!a) await prisma.cerebroAgente.create({ data: { usuarioId, chave: f.chave, ...dados } })
    else if (a.fichaHash !== h) await prisma.cerebroAgente.update({ where: { id: a.id }, data: { ...dados, versao: a.versao + 1 } })
  }
}

// ---------- Testes fixos (puros, testáveis) ----------
export interface ItemPacote { afirmacaoId: string; origemId: string; versao: number; enunciado: string; estado: string; revisarEm: Date | null; palavrasChave: string[] }
export interface Frase { texto: string; conhecimentoId: string }
export interface ResultadoTestes {
  aprovado: boolean
  integridade: { naoAprovados: string[]; emConflito: string[]; vencidos: string[] }
  regressao: { frases: number; acertoAtual: number | null; acertoNovo: number | null; perdas: number; tolerancia: number; ok: boolean }
  motivos: string[]
}
const acerto = (frases: Frase[], itens: Array<{ id: string; palavrasChave: string[] }>) => {
  const ids = new Set(itens.map(i => i.id))
  const avaliadas = frases.filter(f => ids.has(f.conhecimentoId))
  if (!avaliadas.length) return { pct: null as number | null, n: 0 }
  const certos = avaliadas.filter(f => acharConhecimento(f.texto, itens)[0]?.item.id === f.conhecimentoId).length
  return { pct: Math.round((certos / avaliadas.length) * 1000) / 10, n: avaliadas.length }
}
/**
 * Integridade: tudo aprovado, nada em conflito, nada vencido.
 * Regressão: com as frases reais dos clientes, o reconhecimento do pacote novo não pode cair mais que a
 * tolerância em relação ao que o agente usa hoje. Frases de conhecimento retirado contam como "perdas" (aviso).
 */
export function rodarTestes(base: ItemPacote[], removidosNovo: string[], removidosAtual: string[], frases: Frase[], conflitos: Set<string>, agora = new Date()): ResultadoTestes {
  const sobra = (rem: string[]) => base.filter(i => !rem.includes(i.origemId)).map(i => ({ id: i.origemId, palavrasChave: i.palavrasChave }))
  const novo = base.filter(i => !removidosNovo.includes(i.origemId))
  const integridade = {
    naoAprovados: novo.filter(i => !['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO'].includes(i.estado)).map(i => i.enunciado),
    emConflito: novo.filter(i => conflitos.has(i.afirmacaoId)).map(i => i.enunciado),
    vencidos: novo.filter(i => i.revisarEm && i.revisarEm.getTime() < agora.getTime()).map(i => i.enunciado),
  }
  const atual = acerto(frases, sobra(removidosAtual)), nv = acerto(frases, sobra(removidosNovo))
  const perdas = frases.filter(f => removidosNovo.includes(f.conhecimentoId) && !removidosAtual.includes(f.conhecimentoId)).length
  const ok = atual.pct === null || nv.pct === null || nv.pct >= atual.pct - TOLERANCIA_REGRESSAO_PP
  const motivos: string[] = []
  if (integridade.naoAprovados.length) motivos.push(`${integridade.naoAprovados.length} item(ns) sem aprovação`)
  if (integridade.emConflito.length) motivos.push(`${integridade.emConflito.length} item(ns) em conflito aberto`)
  if (integridade.vencidos.length) motivos.push(`${integridade.vencidos.length} item(ns) com revisão vencida`)
  if (!ok) motivos.push(`reconhecimento caiu de ${atual.pct}% para ${nv.pct}% (tolerância ${TOLERANCIA_REGRESSAO_PP} pp)`)
  if (!novo.length) motivos.push('pacote vazio')
  return { aprovado: motivos.length === 0, integridade, regressao: { frases: frases.length, acertoAtual: atual.pct, acertoNovo: nv.pct, perdas, tolerancia: TOLERANCIA_REGRESSAO_PP, ok }, motivos }
}

/** Critério de melhoria: tirar respostas com pelo menos 10 usos medidos e menos de 15% de avanço. */
export function baixoDesempenho(itens: Array<{ id: string; usos: number; avancos: number }>, minUsos = 10, minTaxa = 0.15): string[] {
  return itens.filter(i => i.usos >= minUsos && i.avancos / i.usos < minTaxa).map(i => i.id)
}

/** Resultado do experimento: taxa de avanço do grupo × resto, só com atuações maduras. */
export function compararGrupos(grupo: { n: number; avancou: number }, resto: { n: number; avancou: number }) {
  const taxa = (g: { n: number; avancou: number }) => (g.n ? Math.round((g.avancou / g.n) * 1000) / 10 : null)
  const tg = taxa(grupo), tr = taxa(resto)
  const suficiente = grupo.n >= AMOSTRA_MINIMA && resto.n >= AMOSTRA_MINIMA
  const ganhoPp = tg !== null && tr !== null ? Math.round((tg - tr) * 10) / 10 : null
  return {
    grupo: { ...grupo, taxa: tg }, resto: { ...resto, taxa: tr }, ganhoPp, amostraMinima: AMOSTRA_MINIMA,
    veredito: !suficiente ? 'INCONCLUSIVO' : ganhoPp !== null && ganhoPp > 0 ? 'GANHO' : ganhoPp !== null && ganhoPp < 0 ? 'PERDA' : 'EMPATE',
  }
}

// ---------- Banco ----------
async function baseDoAssistente(usuarioId: string): Promise<ItemPacote[]> {
  const [afirmacoes, conhecimentos] = await Promise.all([
    prisma.cerebroAfirmacao.findMany({ where: { usuarioId, origemTabela: 'pro_labore_assistente_conhecimento', estado: { not: 'ARQUIVADA' } }, select: { id: true, origemId: true, versao: true, enunciado: true, estado: true, revisarEm: true } }),
    prisma.assistenteConhecimento.findMany({ where: { usuarioId, status: 'ATIVO' }, select: { id: true, palavrasChave: true } }),
  ])
  const chaves = new Map(conhecimentos.map(c => [c.id, c.palavrasChave]))
  return afirmacoes.filter(a => chaves.has(a.origemId)).map(a => ({ afirmacaoId: a.id, origemId: a.origemId, versao: a.versao, enunciado: a.enunciado, estado: a.estado, revisarEm: a.revisarEm, palavrasChave: chaves.get(a.origemId) ?? [] }))
}

async function pacoteVigente(usuarioId: string) {
  return prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_ASSISTENTE, estado: 'ATIVO' }, orderBy: { versao: 'desc' } })
}

const marco = (estado: string, por: string, motivo: string) => ({ estado, em: new Date().toISOString(), por, motivo })
type Marco = { estado: string; em: string; por: string; motivo: string }
const historicoDe = (h: unknown) => (Array.isArray(h) ? h : []) as Marco[]

/** Gera um pacote novo do Assistente pelo critério e roda os testes fixos na hora. */
export async function gerarPacote(usuarioId: string, papel: string, pessoa: string, criterio: 'SEM_BAIXO_DESEMPENHO' | 'BASE_ATUAL') {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono gera pacotes do núcleo.')
  await garantirFichas(usuarioId)
  const base = await baseDoAssistente(usuarioId)
  const desempenho = await prisma.assistenteConhecimento.findMany({ where: { usuarioId, status: 'ATIVO' }, select: { id: true, usos: true, avancos: true } })
  const removidos = criterio === 'SEM_BAIXO_DESEMPENHO' ? baixoDesempenho(desempenho) : []
  const vigente = await pacoteVigente(usuarioId)
  const frases = (await prisma.assistenteConhecimentoOcorrencia.findMany({ where: { usuarioId }, orderBy: { criadoEm: 'desc' }, take: 300, select: { texto: true, conhecimentoId: true } }))
  const conflitos = new Set((await prisma.cerebroRelacao.findMany({ where: { usuarioId, tipo: 'CONTRADIZ' }, select: { deId: true, paraId: true } })).flatMap(r => [r.deId, r.paraId]))
  const testes = rodarTestes(base, removidos, vigente?.removidos ?? [], frases, conflitos)
  const ultima = await prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_ASSISTENTE }, orderBy: { versao: 'desc' }, select: { versao: true } })
  const descricao = criterio === 'SEM_BAIXO_DESEMPENHO' ? 'Hipótese: tirar do robô as respostas com 10+ usos e menos de 15% de avanço aumenta o avanço do lead.' : 'Retrato da base aprovada atual (sem retirar nada).'
  return prisma.cerebroPacote.create({
    data: {
      usuarioId, agenteChave: AGENTE_ASSISTENTE, versao: (ultima?.versao ?? 0) + 1, criterio: descricao,
      itens: base.map(({ afirmacaoId, origemId, versao, enunciado }) => ({ afirmacaoId, origemId, versao, enunciado })), removidos,
      estado: testes.aprovado ? 'RASCUNHO' : 'REPROVADO', testes: testes as object, criadoPor: pessoa,
      historico: [marco('HIPOTESE', pessoa, descricao), marco(testes.aprovado ? 'TESTES_FIXOS_OK' : 'REPROVADO', 'SISTEMA', testes.aprovado ? 'Testes fixos sem regressão' : testes.motivos.join('; '))],
    },
  })
}

/** Inicia o experimento: o pacote vale só para o grupo, pelo prazo combinado. */
export async function iniciarExperimento(usuarioId: string, papel: string, pessoa: string, entrada: { pacoteId: string; grupo: string[]; dias: number }) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono inicia experimentos.')
  const pacote = await prisma.cerebroPacote.findFirst({ where: { id: entrada.pacoteId, usuarioId } })
  if (!pacote) throw new ErroCerebro(404, 'Pacote não encontrado')
  if (pacote.estado !== 'RASCUNHO') throw new ErroCerebro(409, pacote.estado === 'REPROVADO' ? 'Pacote reprovado nos testes fixos não entra em experimento.' : 'Só pacote aprovado nos testes e ainda não testado entra em experimento.')
  if (await prisma.cerebroExperimento.findFirst({ where: { usuarioId, agenteChave: pacote.agenteChave, estado: 'RODANDO' } })) throw new ErroCerebro(409, 'Já existe um experimento rodando para este agente.')
  const validos = await prisma.vendedor.findMany({ where: { usuarioId, id: { in: entrada.grupo }, ativo: true }, select: { id: true } })
  if (!validos.length) throw new ErroCerebro(400, 'Escolha pelo menos um vendedor ativo para o grupo.')
  const dias = Math.max(3, Math.min(60, Math.round(entrada.dias) || 14))
  return prisma.$transaction(async tx => {
    await tx.cerebroPacote.update({ where: { id: pacote.id }, data: { estado: 'EM_TESTE', historico: [...historicoDe(pacote.historico), marco('EM_TESTE', pessoa, `Experimento com ${validos.length} vendedor(es) por ${dias} dias`)] } })
    return tx.cerebroExperimento.create({ data: { usuarioId, agenteChave: pacote.agenteChave, pacoteId: pacote.id, hipotese: pacote.criterio, metrica: 'avanco_do_lead_3_dias', grupo: validos.map(v => v.id), fimPrevisto: new Date(Date.now() + dias * 86_400_000), estado: 'RODANDO' } })
  })
}

/** Resultado ao vivo do experimento, a partir dos episódios maduros do Assistente desde o início. */
export async function resultadoDoExperimento(usuarioId: string, exp: { inicio: Date; grupo: string[] }) {
  const maduro = new Date(Date.now() - 3 * 86_400_000)
  const linhas = await prisma.cerebroEpisodio.groupBy({
    by: ['pessoaId', 'resultado'],
    where: { usuarioId, origemTabela: 'assistente_conversa_dia', ocorridoEm: { gte: exp.inicio, lte: maduro }, resultado: { in: ['AVANCOU', 'NAO_AVANCOU'] } }, _count: true,
  })
  const soma = (noGrupo: boolean) => linhas.filter(l => exp.grupo.includes(l.pessoaId ?? '') === noGrupo).reduce((g, l) => ({ n: g.n + l._count, avancou: g.avancou + (l.resultado === 'AVANCOU' ? l._count : 0) }), { n: 0, avancou: 0 })
  return compararGrupos(soma(true), soma(false))
}

/** O João decide: distribuir para todos (vira o pacote ativo) ou reverter (o grupo volta ao que era). */
export async function concluirExperimento(usuarioId: string, papel: string, pessoa: string, id: string, decisao: 'DISTRIBUIR' | 'REVERTER') {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono decide o experimento.')
  const exp = await prisma.cerebroExperimento.findFirst({ where: { id, usuarioId } })
  if (!exp) throw new ErroCerebro(404, 'Experimento não encontrado')
  if (exp.estado !== 'RODANDO') throw new ErroCerebro(409, 'Este experimento já foi encerrado.')
  const resultado = await resultadoDoExperimento(usuarioId, exp)
  const pacote = await prisma.cerebroPacote.findUniqueOrThrow({ where: { id: exp.pacoteId } })
  const vigente = await pacoteVigente(usuarioId)
  const agora = new Date()
  await prisma.$transaction(async tx => {
    await tx.cerebroExperimento.update({ where: { id: exp.id }, data: { estado: 'CONCLUIDO', resultado: resultado as object, decisao, decididoPor: pessoa, decididoEm: agora } })
    const h = historicoDe(pacote.historico)
    if (decisao === 'DISTRIBUIR') {
      if (vigente) await tx.cerebroPacote.update({ where: { id: vigente.id }, data: { estado: 'SUBSTITUIDO', historico: [...historicoDe(vigente.historico), marco('SUBSTITUIDO', pessoa, `Substituído pela versão ${pacote.versao}`)] } })
      await tx.cerebroPacote.update({ where: { id: pacote.id }, data: { estado: 'ATIVO', ativadoEm: agora, historico: [...h, marco(resultado.veredito === 'GANHO' ? 'VALIDADA' : 'RESULTADO_' + resultado.veredito, 'SISTEMA', `Grupo ${resultado.grupo.taxa ?? '—'}% × resto ${resultado.resto.taxa ?? '—'}% (amostra ${resultado.grupo.n}/${resultado.resto.n})`), marco('APROVADA', pessoa, 'Distribuir decidido pelo João'), marco('DISTRIBUIDA', 'SISTEMA', 'Vale para todos os vendedores')] } })
    } else {
      await tx.cerebroPacote.update({ where: { id: pacote.id }, data: { estado: 'REVERTIDO', historico: [...h, marco('RESULTADO_' + resultado.veredito, 'SISTEMA', `Grupo ${resultado.grupo.taxa ?? '—'}% × resto ${resultado.resto.taxa ?? '—'}%`), marco('REVERTIDO', pessoa, 'Reverter decidido pelo João: o grupo volta ao pacote anterior')] } })
    }
  })
  limparCachePacote(usuarioId)
  return { resultado, decisao }
}

/** Reverter o pacote ativo: volta a versão substituída mais recente (ou a base inteira, se não houver). */
export async function reverterPacoteAtivo(usuarioId: string, papel: string, pessoa: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono reverte pacotes.')
  const vigente = await pacoteVigente(usuarioId)
  if (!vigente) throw new ErroCerebro(409, 'Não há pacote ativo: o Assistente já usa a base inteira.')
  const anterior = await prisma.cerebroPacote.findFirst({ where: { usuarioId, agenteChave: AGENTE_ASSISTENTE, estado: 'SUBSTITUIDO' }, orderBy: { versao: 'desc' } })
  await prisma.$transaction(async tx => {
    await tx.cerebroPacote.update({ where: { id: vigente.id }, data: { estado: 'REVERTIDO', historico: [...historicoDe(vigente.historico), marco('REVERTIDO', pessoa, anterior ? `Volta para a versão ${anterior.versao}` : 'Volta para a base inteira')] } })
    if (anterior) await tx.cerebroPacote.update({ where: { id: anterior.id }, data: { estado: 'ATIVO', ativadoEm: new Date(), historico: [...historicoDe(anterior.historico), marco('ATIVO', pessoa, `Reativada pela reversão da versão ${vigente.versao}`)] } })
  })
  limparCachePacote(usuarioId)
  return { revertido: vigente.versao, ativoAgora: anterior?.versao ?? null }
}

// ---------- O que o Assistente usa (lido em lib/assistenteRespostas) ----------
const cachePacote = new Map<string, { em: number; removidos: Set<string> | null }>()
export function limparCachePacote(usuarioId: string) { for (const k of [...cachePacote.keys()]) if (k.startsWith(`${usuarioId}|`)) cachePacote.delete(k) }
/** Ids de conhecimento que o Assistente deste vendedor deixa de usar (experimento do grupo, senão pacote ativo). */
export async function removidosParaVendedor(usuarioId: string, vendedorId: string): Promise<Set<string> | null> {
  if ((process.env.CEREBRO_PACOTES ?? '').trim() === '0') return null
  const k = `${usuarioId}|${vendedorId}`, c = cachePacote.get(k)
  if (c && Date.now() - c.em < 60_000) return c.removidos
  let removidos: Set<string> | null = null
  try {
    const exp = await prisma.cerebroExperimento.findFirst({ where: { usuarioId, agenteChave: AGENTE_ASSISTENTE, estado: 'RODANDO', grupo: { has: vendedorId } }, select: { pacoteId: true } })
    const pacote = exp ? await prisma.cerebroPacote.findUnique({ where: { id: exp.pacoteId }, select: { removidos: true } }) : await pacoteVigente(usuarioId)
    removidos = pacote && pacote.removidos.length ? new Set(pacote.removidos) : null
  } catch { removidos = null } // Cérebro fora do ar nunca para o atendimento: base inteira.
  cachePacote.set(k, { em: Date.now(), removidos })
  return removidos
}

/** Painel do núcleo: fichas, pacotes, experimento rodando com o resultado ao vivo. */
export async function lerNucleo(usuarioId: string, papel: string) {
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') throw new ErroCerebro(403, 'O núcleo é visto pela gestão.')
  await garantirFichas(usuarioId)
  const [agentes, pacotes, experimentos, vendedores] = await Promise.all([
    prisma.cerebroAgente.findMany({ where: { usuarioId, nucleo: '03' }, orderBy: { chave: 'asc' } }),
    prisma.cerebroPacote.findMany({ where: { usuarioId, agenteChave: AGENTE_ASSISTENTE }, orderBy: { versao: 'desc' }, take: 10 }),
    prisma.cerebroExperimento.findMany({ where: { usuarioId }, orderBy: { inicio: 'desc' }, take: 5 }),
    prisma.vendedor.findMany({ where: { usuarioId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: 'asc' } }),
  ])
  const rodando = experimentos.find(e => e.estado === 'RODANDO')
  return {
    chaveGeral: (process.env.CEREBRO_PACOTES ?? '').trim() === '0' ? 'DESLIGADA' : 'LIGADA',
    agentes: agentes.map(a => ({ chave: a.chave, nome: a.nome, departamento: a.departamento, tipo: a.tipo, autonomia: a.autonomia, responsavel: a.responsavel, ficha: a.ficha, versao: a.versao })),
    pacotes: pacotes.map(p => ({ id: p.id, versao: p.versao, criterio: p.criterio, estado: p.estado, itens: Array.isArray(p.itens) ? p.itens.length : 0, removidos: p.removidos.length, removidosNomes: (Array.isArray(p.itens) ? (p.itens as Array<{ origemId: string; enunciado: string }>) : []).filter(i => p.removidos.includes(i.origemId)).map(i => i.enunciado), testes: p.testes, historico: p.historico, criadoEm: p.criadoEm, ativadoEm: p.ativadoEm })),
    experimentos: await Promise.all(experimentos.map(async e => ({ id: e.id, pacoteId: e.pacoteId, hipotese: e.hipotese, grupo: e.grupo, grupoNomes: vendedores.filter(v => e.grupo.includes(v.id)).map(v => v.nome), inicio: e.inicio, fimPrevisto: e.fimPrevisto, estado: e.estado, decisao: e.decisao, resultado: e === rodando ? await resultadoDoExperimento(usuarioId, e) : e.resultado }))),
    vendedores,
  }
}
