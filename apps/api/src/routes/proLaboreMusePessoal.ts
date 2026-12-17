// Ponte ARIES <-> Muse pessoal.
// 1) Sessão (Pergunte): a própria pessoa gera/lista/revoga a chave dela.
//    A chave pura aparece uma vez; o banco guarda só o SHA-256.
// 2) Chave pessoal (Bearer ar_muse_...): somente leitura, escopo mínimo,
//    isolamento usuarioId+pessoa (dono = equipe, demais = só eles mesmos),
//    rate limit, auditoria sem PII e resposta mascarada (P1).
// Esta ponte nunca chama IA paga, nunca escreve dado da operação e nunca
// manda mensagem para a equipe ou para clientes.
import { Router, Request, Response, NextFunction } from 'express'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { requireProLaboreAuth } from '../middleware/authProLabore'
import { nivelAtende, permissoesEfetivas, requireModulo } from '../lib/acessos'
import { hojeChave } from '../lib/copiloto'
import { chaveDia } from '../lib/copilotoFatos'
import { playbookAtual } from '../lib/copilotoPlaybook'
import {
  ESCOPOS_MUSE, MAX_TOKENS_ATIVOS_MUSE, briefingDaPonte, diasValidadeMuse, funilDaPonte,
  gargalosDaPonte, gerarTokenMuse, hashConfere, hashTokenMuse, indicadoresDaPonte, limparEscoposMuse,
  mascararProfundo, pessoaDaSessaoMuse, pessoaSolicitadaConfere, temEscopoMuse, tokenMuseAtivo,
  tokenMuseValidoFormato, type EscopoMuse,
} from '../lib/musePessoal'

const router = Router()
const DIA = 24 * 3600e3

interface CtxMuse { tokenId: string; usuarioId: string; pessoa: string; papel: string; escopos: string[]; expiraEm: Date }
interface CtxSessao { usuarioId: string; pessoa: string; papel: string }
declare global { namespace Express { interface Request { musePessoal?: CtxMuse; museSessao?: CtxSessao } } }

const semCache = (res: Response) => { res.set('Cache-Control', 'no-store'); res.set('Pragma', 'no-cache') }

// ---------- Sessão: gerar / listar / revogar a própria chave ----------

async function contextoSessao(req: Request, res: Response, next: NextFunction): Promise<void> {
  const u = req.proLaboreUser!
  const pessoa = pessoaDaSessaoMuse(u)
  if (!pessoa) { res.status(403).json({ error: 'Seu acesso não tem uma pessoa vinculada para gerar a chave pessoal.' }); return }
  if (pessoa === 'EQUIPE') {
    const dono = await prisma.proLaboreUsuario.findUnique({ where: { id: u.sub }, select: { id: true } })
    if (!dono) { res.status(401).json({ error: 'Não autorizado' }); return }
  } else {
    const v = await prisma.vendedor.findFirst({ where: { id: pessoa, usuarioId: u.sub, ativo: true }, select: { id: true } })
    if (!v) { res.status(403).json({ error: 'Acesso restrito' }); return }
  }
  req.museSessao = { usuarioId: u.sub, pessoa, papel: u.papel }
  next()
}
const baseSessao = [requireProLaboreAuth, requireModulo('copiloto', 'VER'), contextoSessao]

const dtoToken = (t: { id: string; nome: string | null; prefixoVisivel: string; escopos: string[]; papel: string; expiraEm: Date; revogadoEm: Date | null; ultimoUsoEm: Date | null; criadoEm: Date }) => ({
  id: t.id, nome: t.nome, prefixo: t.prefixoVisivel, escopos: t.escopos, papel: t.papel,
  expiraEm: t.expiraEm, revogadoEm: t.revogadoEm, ultimoUsoEm: t.ultimoUsoEm, criadoEm: t.criadoEm,
  ativo: tokenMuseAtivo(t),
})

router.get('/copiloto/pergunte/muse-tokens', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const tokens = await prisma.musePessoalToken.findMany({
    where: { usuarioId: c.usuarioId, pessoa: c.pessoa }, orderBy: { criadoEm: 'desc' }, take: 20,
    select: { id: true, nome: true, prefixoVisivel: true, escopos: true, papel: true, expiraEm: true, revogadoEm: true, ultimoUsoEm: true, criadoEm: true },
  })
  res.json({ tokens: tokens.map(dtoToken), escoposDisponiveis: ESCOPOS_MUSE, maxAtivos: MAX_TOKENS_ATIVOS_MUSE, host: 'api.ariessalessystems.app' })
})

const gerarSchema = z.object({
  nome: z.string().trim().max(60).optional(),
  escopos: z.array(z.string()).max(ESCOPOS_MUSE.length).optional(),
  diasValidade: z.number().int().optional(),
})
router.post('/copiloto/pergunte/muse-tokens', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  // Gerar credencial é escrita sensível: exige o mesmo nível de editar o Pergunte.
  if (c.papel !== 'DONO' && !nivelAtende(req.acessos?.copiloto, 'EDITAR')) {
    res.status(403).json({ error: 'Seu acesso ao Desenvolvimento é só para ver; peça ao gestor para liberar a edição.' }); return
  }
  const p = gerarSchema.safeParse(req.body ?? {})
  if (!p.success) { res.status(400).json({ error: p.error.issues[0]?.message ?? 'Dados inválidos' }); return }
  const escopos = p.data.escopos === undefined ? [...ESCOPOS_MUSE] : limparEscoposMuse(p.data.escopos)
  if (!escopos.length) { res.status(400).json({ error: 'Escolha pelo menos um escopo de leitura.' }); return }
  const dias = diasValidadeMuse(p.data.diasValidade)
  if (dias === null) { res.status(400).json({ error: 'Validade deve ser de 1 a 365 dias.' }); return }
  const agora = new Date()
  const [ativos, criadosHoje] = await Promise.all([
    prisma.musePessoalToken.count({ where: { usuarioId: c.usuarioId, pessoa: c.pessoa, revogadoEm: null, expiraEm: { gt: agora } } }),
    prisma.musePessoalToken.count({ where: { usuarioId: c.usuarioId, pessoa: c.pessoa, criadoEm: { gte: new Date(agora.getTime() - DIA) } } }),
  ])
  if (ativos >= MAX_TOKENS_ATIVOS_MUSE) { res.status(409).json({ error: `Você já tem ${MAX_TOKENS_ATIVOS_MUSE} chaves ativas. Revogue uma antes de gerar outra.` }); return }
  if (criadosHoje >= 10) { res.status(429).json({ error: 'Muitas chaves geradas hoje. Tente amanhã ou revogue uma existente.' }); return }
  const { token, tokenHash, prefixoVisivel } = gerarTokenMuse()
  const criado = await prisma.musePessoalToken.create({
    data: {
      usuarioId: c.usuarioId, pessoa: c.pessoa, papel: c.papel, nome: p.data.nome || 'Meu Muse',
      tokenHash, prefixoVisivel, escopos, expiraEm: new Date(agora.getTime() + dias * DIA),
    },
    select: { id: true, nome: true, prefixoVisivel: true, escopos: true, papel: true, expiraEm: true, revogadoEm: true, ultimoUsoEm: true, criadoEm: true },
  })
  await prisma.musePessoalAuditoria.create({ data: { tokenId: criado.id, usuarioId: c.usuarioId, pessoa: c.pessoa, rota: 'sessao/gerar', resultado: 'GERADO' } }).catch(() => undefined)
  // Única vez em que a chave pura sai do servidor.
  res.status(201).json({ ...dtoToken(criado), token, aviso: 'Copie agora: esta chave não será mostrada de novo.' })
})

router.delete('/copiloto/pergunte/muse-tokens/:id', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await prisma.musePessoalToken.updateMany({
    where: { id: String(req.params.id), usuarioId: c.usuarioId, pessoa: c.pessoa, revogadoEm: null },
    data: { revogadoEm: new Date() },
  })
  if (r.count) await prisma.musePessoalAuditoria.create({ data: { tokenId: String(req.params.id), usuarioId: c.usuarioId, pessoa: c.pessoa, rota: 'sessao/revogar', resultado: 'REVOGADO' } }).catch(() => undefined)
  res.json({ ok: true, revogado: r.count > 0 })
})

// ---------- Chave pessoal: somente leitura ----------

const limitePonte = rateLimit({
  windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => {
    const h = req.headers.authorization
    const token = h?.startsWith('Bearer ') ? h.slice(7) : ''
    return tokenMuseValidoFormato(token) ? `muse:${hashTokenMuse(token).slice(0, 16)}` : `ip:${ipKeyGenerator(req.ip ?? '')}`
  },
  message: { error: 'Muitas leituras pela ponte. Aguarde um minuto.' },
})

async function auditar(dados: { tokenId?: string | null; usuarioId?: string | null; pessoa?: string | null; rota: string; escopo?: string | null; resultado: string }) {
  await prisma.musePessoalAuditoria.create({ data: { tokenId: dados.tokenId ?? null, usuarioId: dados.usuarioId ?? null, pessoa: dados.pessoa ?? null, rota: dados.rota, escopo: dados.escopo ?? null, resultado: dados.resultado } })
}

async function authMusePessoal(req: Request, res: Response, next: NextFunction): Promise<void> {
  semCache(res)
  const rota = req.path.replace(/^\/muse-pessoal\/?/, '') || 'eu'
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!tokenMuseValidoFormato(token)) {
    await auditar({ rota, resultado: 'NEGADO_FORMATO' }).catch(() => undefined)
    res.status(401).json({ error: 'Chave pessoal inválida, expirada ou revogada.' }); return
  }
  const registro = await prisma.musePessoalToken.findUnique({
    where: { tokenHash: hashTokenMuse(token) },
    select: { id: true, usuarioId: true, pessoa: true, papel: true, tokenHash: true, escopos: true, expiraEm: true, revogadoEm: true },
  })
  if (!registro || !hashConfere(registro.tokenHash, token) || !tokenMuseAtivo(registro)) {
    await auditar({ tokenId: registro?.id, usuarioId: registro?.usuarioId, pessoa: registro?.pessoa, rota, resultado: 'NEGADO_CHAVE' }).catch(() => undefined)
    res.status(401).json({ error: 'Chave pessoal inválida, expirada ou revogada.' }); return
  }
  // O acesso vale pelo estado atual da pessoa, não só pelo dia da criação:
  // desativar o login ou tirar o módulo desliga a ponte na hora.
  if (registro.pessoa === 'EQUIPE') {
    const dono = registro.papel === 'DONO' ? await prisma.proLaboreUsuario.findUnique({ where: { id: registro.usuarioId }, select: { id: true } }) : null
    if (!dono) { res.status(401).json({ error: 'Chave pessoal inválida, expirada ou revogada.' }); return }
  } else {
    const v = await prisma.vendedor.findFirst({
      where: { id: registro.pessoa, usuarioId: registro.usuarioId },
      select: { ativo: true, email: true, senhaHash: true, papel: true, permissoes: true },
    })
    const papelAtual = v?.papel === 'SUPERVISOR' ? 'SUPERVISOR' : 'VENDEDOR'
    if (!v || !v.ativo || !v.email || !v.senhaHash || !nivelAtende(permissoesEfetivas(papelAtual, v.permissoes).copiloto, 'VER')) {
      await auditar({ tokenId: registro.id, usuarioId: registro.usuarioId, pessoa: registro.pessoa, rota, resultado: 'NEGADO_ACESSO' }).catch(() => undefined)
      res.status(401).json({ error: 'Chave pessoal inválida, expirada ou revogada.' }); return
    }
    registro.papel = v.papel
  }
  if (!pessoaSolicitadaConfere(registro.pessoa, req.query.pessoa) || !pessoaSolicitadaConfere(registro.pessoa, (req.body as { pessoa?: unknown } | undefined)?.pessoa)) {
    await auditar({ tokenId: registro.id, usuarioId: registro.usuarioId, pessoa: registro.pessoa, rota, resultado: 'NEGADO_PESSOA' }).catch(() => undefined)
    res.status(403).json({ error: 'Esta chave só lê os dados da própria pessoa.' }); return
  }
  req.musePessoal = { tokenId: registro.id, usuarioId: registro.usuarioId, pessoa: registro.pessoa, papel: registro.papel, escopos: registro.escopos, expiraEm: registro.expiraEm }
  next()
}

function exigeEscopo(escopo: EscopoMuse | 'resumo' | 'eu') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const c = req.musePessoal!
    if (escopo !== 'eu' && escopo !== 'resumo' && !temEscopoMuse(c.escopos, escopo)) {
      await auditar({ tokenId: c.tokenId, usuarioId: c.usuarioId, pessoa: c.pessoa, rota: escopo, escopo, resultado: 'NEGADO_ESCOPO' }).catch(() => undefined)
      res.status(403).json({ error: `Esta chave não tem o escopo de leitura "${escopo}". Gere outra no Pergunte ao ARIES.` }); return
    }
    try {
      // Auditoria e último uso antes de entregar dado: sem trilha, sem leitura.
      await prisma.$transaction([
        prisma.musePessoalToken.update({ where: { id: c.tokenId }, data: { ultimoUsoEm: new Date() } }),
        prisma.musePessoalAuditoria.create({ data: { tokenId: c.tokenId, usuarioId: c.usuarioId, pessoa: c.pessoa, rota: escopo, escopo: escopo === 'eu' ? null : escopo, resultado: 'PERMITIDO' } }),
      ])
    } catch {
      res.status(503).json({ error: 'Ponte temporariamente indisponível.' }); return
    }
    next()
  }
}
const basePonte = [limitePonte, authMusePessoal]

// ---------- Leituras (todas recortadas por usuarioId + pessoa) ----------

async function ultimoDia(c: CtxMuse) {
  return prisma.copilotoDia.findFirst({
    where: { usuarioId: c.usuarioId, pessoa: c.pessoa }, orderBy: { dia: 'desc' },
    select: { dia: true, indice: true, origem: true, fatos: true, achados: true, relatorio: true, geradoEm: true },
  })
}
const semDia = { disponivel: false, motivo: 'Ainda não há briefing gerado para você. Abra o Pergunte ao ARIES uma vez; a ponte não gera análise nem chama IA.' }

async function lerBriefing(c: CtxMuse) {
  const dia = await ultimoDia(c)
  if (!dia) return semDia
  const acoes = await prisma.copilotoAcao.findMany({ where: { usuarioId: c.usuarioId, pessoa: c.pessoa, dia: dia.dia }, orderBy: { ordem: 'asc' }, select: { tipo: true, texto: true, porque: true, status: true } })
  return { disponivel: true, atual: dia.dia === hojeChave(), geradoEm: dia.geradoEm, ...briefingDaPonte(dia, acoes) }
}
async function lerIndicadores(c: CtxMuse) {
  const dia = await ultimoDia(c)
  if (!dia) return semDia
  return { disponivel: true, atual: dia.dia === hojeChave(), ...indicadoresDaPonte(dia.fatos, dia.indice) }
}
async function lerGargalos(c: CtxMuse) {
  const dia = await ultimoDia(c)
  if (!dia) return semDia
  return { disponivel: true, atual: dia.dia === hojeChave(), ...gargalosDaPonte(dia.fatos, dia.achados) }
}
async function lerFunil(c: CtxMuse) {
  const proprio = c.pessoa === 'EQUIPE' ? {} : { OR: [{ vendedorId: c.pessoa }, { responsavelFechamentoId: c.pessoa }, { responsavelQualificacaoId: c.pessoa }] }
  const linhas = await prisma.lead.groupBy({ by: ['etapa', 'estagio'], where: { usuarioId: c.usuarioId, ...proprio }, _count: { _all: true } })
  const mensal = c.pessoa === 'EQUIPE'
    ? await prisma.funilMensal.findMany({ where: { usuarioId: c.usuarioId }, orderBy: { mesReferencia: 'desc' }, take: 6, select: { mesReferencia: true, leads: true, abordados: true, negociacao: true, proposta: true } })
    : null
  return { escopo: c.pessoa === 'EQUIPE' ? 'EQUIPE' : 'PROPRIO', ...funilDaPonte(linhas), funilMensalOperacao: mensal }
}
async function lerPlaybook(c: CtxMuse) {
  const pb = await playbookAtual(c.usuarioId, c.pessoa)
  if (!pb) return { disponivel: false, motivo: 'Ainda não há playbook seu. Ele nasce no sábado ou pelo botão no Pergunte ao ARIES.' }
  return mascararProfundo({ disponivel: true, semana: pb.semana, foco: pb.foco, gargalo: pb.gargalo, origem: pb.origem, indiceAntes: pb.indiceAntes, indiceDepois: pb.indiceDepois, geradoEm: pb.geradoEm, conteudo: pb.conteudo })
}
async function lerAnotacoes(c: CtxMuse) {
  // Só o resumo mascarado das anotações que a pessoa ligou em "Ensinar ao
  // ARIES". A anotação original nunca sai pela ponte.
  const itens = await prisma.copilotoMemoria.findMany({
    where: { usuarioId: c.usuarioId, pessoa: c.pessoa, ativa: true, chave: { startsWith: 'anotacao:' } },
    orderBy: { atualizadoEm: 'desc' }, take: 30, select: { texto: true, atualizadoEm: true },
  })
  return mascararProfundo({ total: itens.length, itens })
}
async function lerEvolucao(c: CtxMuse, diasPedido: unknown) {
  const dias = Math.min(90, Math.max(7, Number(diasPedido) || 30))
  const desde = chaveDia(new Date(Date.now() - dias * DIA))
  const [registros, acoes, estudosConcluidos] = await Promise.all([
    prisma.copilotoDia.findMany({ where: { usuarioId: c.usuarioId, pessoa: c.pessoa, dia: { gte: desde } }, orderBy: { dia: 'asc' }, select: { dia: true, indice: true } }),
    prisma.copilotoAcao.findMany({ where: { usuarioId: c.usuarioId, pessoa: c.pessoa, dia: { gte: desde } }, select: { dia: true, tipo: true, status: true, resultado: true } }),
    prisma.copilotoEstudo.count({ where: { usuarioId: c.usuarioId, pessoa: c.pessoa, status: 'CONCLUIDO' } }),
  ])
  const porTipo: Record<string, { total: number; feitas: number; efeito: number }> = {}
  for (const a of acoes) {
    const x = porTipo[a.tipo] ?? { total: 0, feitas: 0, efeito: 0 }
    x.total++; if (a.status === 'FEITA') x.feitas++; if (a.resultado === 'AVANCOU' || a.resultado === 'RESPONDIDA') x.efeito++
    porTipo[a.tipo] = x
  }
  let sequencia = 0
  for (let k = 1; k <= dias; k++) {
    const d = chaveDia(new Date(Date.now() - 3 * 3600e3 - k * DIA))
    if (acoes.some(a => a.dia === d && a.status === 'FEITA')) sequencia++; else break
  }
  return { dias, serie: registros, porTipo, estudosConcluidos, sequencia }
}
async function lerEstudos(c: CtxMuse) {
  const itens = await prisma.copilotoEstudo.findMany({
    where: { usuarioId: c.usuarioId, pessoa: c.pessoa, status: { not: 'DESCARTADO' } },
    orderBy: { criadoEm: 'desc' }, take: 30,
    select: { competencia: true, titulo: true, tipo: true, url: true, fonte: true, porque: true, origem: true, status: true, util: true, anotacao: true, criadoEm: true, concluidoEm: true },
  })
  return mascararProfundo({ total: itens.length, itens })
}

const LEITORES: Record<EscopoMuse, (c: CtxMuse, req: Request) => Promise<unknown>> = {
  briefing: c => lerBriefing(c), indicadores: c => lerIndicadores(c), funil: c => lerFunil(c),
  gargalos: c => lerGargalos(c), playbook: c => lerPlaybook(c), anotacoes: c => lerAnotacoes(c),
  evolucao: (c, req) => lerEvolucao(c, req.query.dias), estudos: c => lerEstudos(c),
}

router.get('/muse-pessoal/eu', ...basePonte, exigeEscopo('eu'), (req: Request, res: Response) => {
  const c = req.musePessoal!
  res.json({
    papel: c.papel, escopoDados: c.pessoa === 'EQUIPE' ? 'EQUIPE' : 'PROPRIO', escopos: c.escopos,
    somenteLeitura: true, expiraEm: c.expiraEm,
    leituras: ESCOPOS_MUSE.filter(e => temEscopoMuse(c.escopos, e)).map(e => `/pro-labore/muse-pessoal/${e}`),
  })
})
for (const escopo of ESCOPOS_MUSE) {
  router.get(`/muse-pessoal/${escopo}`, ...basePonte, exigeEscopo(escopo), async (req: Request, res: Response) => {
    res.json(await LEITORES[escopo](req.musePessoal!, req))
  })
}
// Leitura completa numa chamada só: só as seções que a chave tem escopo.
router.get('/muse-pessoal/resumo', ...basePonte, exigeEscopo('resumo'), async (req: Request, res: Response) => {
  const c = req.musePessoal!
  const secoes: Record<string, unknown> = {}
  for (const escopo of ESCOPOS_MUSE) if (temEscopoMuse(c.escopos, escopo)) secoes[escopo] = await LEITORES[escopo](c, req)
  res.json({ papel: c.papel, escopoDados: c.pessoa === 'EQUIPE' ? 'EQUIPE' : 'PROPRIO', somenteLeitura: true, geradoEm: new Date(), secoes })
})
router.all('/muse-pessoal/*splat', ...basePonte, (_req: Request, res: Response) => {
  res.status(405).json({ error: 'A ponte do Muse pessoal é somente leitura: use GET nas leituras da sua chave.' })
})

export default router
