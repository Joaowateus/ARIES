// Ponte ARIES <-> Muse pessoal.
// 1) Sessão (Pergunte): a própria pessoa gera/lista/revoga a chave dela.
//    A chave pura aparece uma vez; o banco guarda só o SHA-256. Sem escopos:
//    a chave lê tudo que o papel da pessoa já acessa (decisão do João,
//    17/12/2026); validade e revogação continuam.
// 2) Chave pessoal (Bearer ar_muse_...): somente leitura, aba por aba,
//    isolamento usuarioId + papel/escopo de dados resolvidos no servidor a
//    cada requisição (dono = operação, supervisor = equipe nos módulos que
//    acessa, vendedor/SDR = só o dele), rate limit, auditoria sem PII e
//    resposta mascarada (P1: nome/telefone/e-mail reduzidos, dinheiro em
//    faixa/percentual, segredo nunca).
// Esta ponte nunca chama IA paga, nunca escreve dado da operação e nunca
// manda mensagem para a equipe ou para clientes.
import { Router, Request, Response, NextFunction } from 'express'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { requireProLaboreAuth } from '../middleware/authProLabore'
import { MODULOS, TUDO, permissoesEfetivas } from '../lib/acessos'
import {
  ESCOPOS_MUSE, MAX_TOKENS_ATIVOS_MUSE, diasValidadeMuse, gerarTokenMuse, hashConfere,
  hashTokenMuse, mascararProfundo, pessoaDaSessaoMuse, tokenMuseAtivo, tokenMuseValidoFormato,
} from '../lib/musePessoal'
import {
  ABAS_MUSE, acessoAbaMuse, decodificarCursorMuse, limiteMuse, pessoaIdPermitido, resolverPeriodoMuse,
} from '../lib/musePessoalCatalogo'
import {
  lerAnotacoes, lerAtividades, lerBriefing, lerBusca, lerCatalogo, lerComercial, lerConfiguracoes,
  lerConversaDetalhe, lerCrm, lerDefinicoes, lerDisparo, lerEquipe, lerEstoque, lerEstudos,
  lerEu, lerEvolucao, lerFunil, lerGargalos, lerHome, lerIndicadores, lerInteligencia, lerLeadDetalhe,
  lerPainel, lerPlaybook, lerRelatorios, lerResumo, lerSocial, lerTrafego, lerWhatsapp,
  type CtxPonte, type ParamsPonte,
} from '../lib/musePessoalLeituras'

const router = Router()
const DIA = 24 * 3600e3

interface CtxSessao { usuarioId: string; pessoa: string; papel: string }
declare global { namespace Express { interface Request { musePessoal?: CtxPonte; museSessao?: CtxSessao } } }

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
const baseSessao = [requireProLaboreAuth, contextoSessao]

const dtoToken = (t: { id: string; nome: string | null; prefixoVisivel: string; papel: string; expiraEm: Date; revogadoEm: Date | null; ultimoUsoEm: Date | null; criadoEm: Date }) => ({
  id: t.id, nome: t.nome, prefixo: t.prefixoVisivel, papel: t.papel,
  acesso: 'TUDO_QUE_O_PAPEL_ACESSA',
  expiraEm: t.expiraEm, revogadoEm: t.revogadoEm, ultimoUsoEm: t.ultimoUsoEm, criadoEm: t.criadoEm,
  ativo: tokenMuseAtivo(t),
})
const selectToken = { id: true, nome: true, prefixoVisivel: true, papel: true, expiraEm: true, revogadoEm: true, ultimoUsoEm: true, criadoEm: true } as const

router.get('/copiloto/pergunte/muse-tokens', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const tokens = await prisma.musePessoalToken.findMany({
    where: { usuarioId: c.usuarioId, pessoa: c.pessoa }, orderBy: { criadoEm: 'desc' }, take: 20, select: selectToken,
  })
  const permissoes = c.papel === 'DONO' ? TUDO : (req.acessos ?? permissoesEfetivas(c.papel, null))
  const escopoDados = c.papel === 'DONO' || c.papel === 'SUPERVISOR' ? 'EQUIPE' as const : 'PROPRIO' as const
  res.json({
    tokens: tokens.map(dtoToken), maxAtivos: MAX_TOKENS_ATIVOS_MUSE, host: 'api.ariessalessystems.app',
    acesso: 'TUDO_QUE_O_PAPEL_ACESSA',
    abasDisponiveis: ABAS_MUSE.filter(a => acessoAbaMuse(a.chave, { papel: c.papel, escopoDados, permissoes }).disponivel)
      .map(a => ({ chave: a.chave, rotulo: a.rotulo })),
    modulos: MODULOS.map(m => ({ chave: m.chave, rotulo: m.rotulo, nivel: permissoes[m.chave] ?? 'NENHUM' })),
  })
})

const gerarSchema = z.object({
  nome: z.string().trim().max(60).optional(),
  // Legado: clientes antigos mandavam escopos; são aceitos e ignorados.
  escopos: z.array(z.string()).max(64).optional(),
  diasValidade: z.number().int().optional(),
})
router.post('/copiloto/pergunte/muse-tokens', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const p = gerarSchema.safeParse(req.body ?? {})
  if (!p.success) { res.status(400).json({ error: p.error.issues[0]?.message ?? 'Dados inválidos' }); return }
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
      // Coluna legada: grava a lista antiga só para rollback; a leitura ignora.
      tokenHash, prefixoVisivel, escopos: [...ESCOPOS_MUSE], expiraEm: new Date(agora.getTime() + dias * DIA),
    },
    select: selectToken,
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

// ---------- Chave pessoal: somente leitura, tudo do papel ----------

const limitePonte = rateLimit({
  windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => {
    const h = req.headers.authorization
    const token = h?.startsWith('Bearer ') ? h.slice(7) : ''
    return tokenMuseValidoFormato(token) ? `muse:${hashTokenMuse(token).slice(0, 16)}` : `ip:${ipKeyGenerator(req.ip ?? '')}`
  },
  message: { error: 'Muitas leituras pela ponte. Aguarde um minuto.' },
})

async function auditar(dados: { tokenId?: string | null; usuarioId?: string | null; pessoa?: string | null; rota: string; resultado: string }) {
  await prisma.musePessoalAuditoria.create({ data: { tokenId: dados.tokenId ?? null, usuarioId: dados.usuarioId ?? null, pessoa: dados.pessoa ?? null, rota: dados.rota, escopo: null, resultado: dados.resultado } })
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
    select: { id: true, usuarioId: true, pessoa: true, papel: true, tokenHash: true, expiraEm: true, revogadoEm: true },
  })
  if (!registro || !hashConfere(registro.tokenHash, token) || !tokenMuseAtivo(registro)) {
    await auditar({ tokenId: registro?.id, usuarioId: registro?.usuarioId, pessoa: registro?.pessoa, rota, resultado: 'NEGADO_CHAVE' }).catch(() => undefined)
    res.status(401).json({ error: 'Chave pessoal inválida, expirada ou revogada.' }); return
  }
  // Papel, permissões e escopo valem pelo estado ATUAL da pessoa, não pelo
  // dia da criação nem por escopo gravado na chave (ignorado): desativar o
  // login ou tirar um módulo desliga aquela aba na requisição seguinte.
  let ctx: CtxPonte
  if (registro.pessoa === 'EQUIPE') {
    const dono = registro.papel === 'DONO' ? await prisma.proLaboreUsuario.findUnique({ where: { id: registro.usuarioId }, select: { id: true } }) : null
    if (!dono) { res.status(401).json({ error: 'Chave pessoal inválida, expirada ou revogada.' }); return }
    ctx = {
      tokenId: registro.id, usuarioId: registro.usuarioId, pessoaChave: 'EQUIPE', vendedorId: null,
      papel: 'DONO', sdr: false, funcao: null, escopoDados: 'EQUIPE', permissoes: TUDO, expiraEm: registro.expiraEm,
    }
  } else {
    const v = await prisma.vendedor.findFirst({
      where: { id: registro.pessoa, usuarioId: registro.usuarioId },
      select: { ativo: true, email: true, senhaHash: true, papel: true, permissoes: true, funcao: true },
    })
    if (!v || !v.ativo || !v.email || !v.senhaHash) {
      await auditar({ tokenId: registro.id, usuarioId: registro.usuarioId, pessoa: registro.pessoa, rota, resultado: 'NEGADO_ACESSO' }).catch(() => undefined)
      res.status(401).json({ error: 'Chave pessoal inválida, expirada ou revogada.' }); return
    }
    const papel = v.papel === 'SUPERVISOR' ? 'SUPERVISOR' : 'VENDEDOR'
    ctx = {
      tokenId: registro.id, usuarioId: registro.usuarioId, pessoaChave: registro.pessoa, vendedorId: registro.pessoa,
      papel, sdr: v.papel === 'SDR',
      funcao: v.funcao === 'GESTOR_TRAFEGO' || v.funcao === 'FINANCEIRO' ? v.funcao : null,
      escopoDados: papel === 'SUPERVISOR' ? 'EQUIPE' : 'PROPRIO',
      permissoes: permissoesEfetivas(papel, v.permissoes), expiraEm: registro.expiraEm,
    }
  }
  const pessoaPedida = (req.query.pessoaId ?? req.query.pessoa) as string | undefined
  if (!pessoaIdPermitido(ctx.escopoDados, ctx.vendedorId, pessoaPedida)) {
    await auditar({ tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave, rota, resultado: 'NEGADO_PESSOA' }).catch(() => undefined)
    res.status(403).json({ error: 'Esta chave só lê os dados da própria pessoa.' }); return
  }
  req.musePessoal = ctx
  next()
}

/** Gate por aba (módulo do papel) + auditoria/último uso antes do dado. */
function exigeAba(aba: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const c = req.musePessoal!
    const acesso = acessoAbaMuse(aba, c)
    if (!acesso.disponivel) {
      await auditar({ tokenId: c.tokenId, usuarioId: c.usuarioId, pessoa: c.pessoaChave, rota: aba, resultado: 'NEGADO_MODULO' }).catch(() => undefined)
      res.status(403).json({ error: acesso.motivo ?? 'Seu acesso não inclui esta aba.', aba, catalogo: '/pro-labore/muse-pessoal/catalogo' }); return
    }
    try {
      await prisma.$transaction([
        prisma.musePessoalToken.update({ where: { id: c.tokenId }, data: { ultimoUsoEm: new Date() } }),
        prisma.musePessoalAuditoria.create({ data: { tokenId: c.tokenId, usuarioId: c.usuarioId, pessoa: c.pessoaChave, rota: aba, escopo: null, resultado: 'PERMITIDO' } }),
      ])
    } catch {
      res.status(503).json({ error: 'Ponte temporariamente indisponível.' }); return
    }
    next()
  }
}
const basePonte = [limitePonte, authMusePessoal]

/** Parâmetros comuns validados: período, limite, cursor, q e filtros. */
function paramsPonte(req: Request, res: Response, periodoPadrao = '30d'): ParamsPonte | null {
  const periodo = resolverPeriodoMuse(req.query.periodo, new Date(), periodoPadrao)
  if (!periodo) { res.status(400).json({ error: 'periodo deve ser hoje, ontem, 7d, 30d, 90d, mes ou mes_anterior.' }); return null }
  const limite = limiteMuse(req.query.limite)
  if (limite === null) { res.status(400).json({ error: 'limite deve ser de 1 a 100.' }); return null }
  const cursor = decodificarCursorMuse(req.query.cursor)
  if (cursor === 'invalido') { res.status(400).json({ error: 'cursor inválido; use o proximoCursor da página anterior.' }); return null }
  const qBruto = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : ''
  const filtros: Record<string, string | undefined> = {}
  for (const chave of ['etapa', 'estagio', 'origem', 'temperatura', 'modelo', 'status', 'situacao', 'competencia', 'aba']) {
    if (typeof req.query[chave] === 'string') filtros[chave] = (req.query[chave] as string).slice(0, 60)
  }
  return { periodo, limite, cursor, q: qBruto.length >= 2 ? qBruto : null, filtros }
}

const pessoaIdDe = (req: Request) => {
  const v = (req.query.pessoaId ?? req.query.pessoa) as string | undefined
  return v && v !== '' ? v : null
}

/** Envelope comum das abas novas; leituras legadas mantêm o formato antigo. */
function responderAba(res: Response, aba: string, ctx: CtxPonte, p: ParamsPonte, dados: unknown) {
  if (dados && typeof dados === 'object' && (dados as { erro?: string }).erro === 'NAO_ENCONTRADO') {
    res.status(404).json({ error: 'Não encontrado no seu acesso.' }); return
  }
  res.json(mascararProfundo({
    versao: 2, aba, geradoEm: new Date(), somenteLeitura: true,
    escopoAplicado: { papel: ctx.papel, escopoDados: ctx.escopoDados },
    periodo: { tipo: p.periodo.tipo, de: p.periodo.de, ate: p.periodo.ate, fuso: p.periodo.fuso },
    dados,
  }))
}

type LeitorAba = (ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) => Promise<unknown>
function rotaAba(caminho: string, aba: string, leitor: LeitorAba, periodoPadrao = '30d') {
  router.get(`/muse-pessoal/${caminho}`, ...basePonte, exigeAba(aba), async (req: Request, res: Response) => {
    const p = paramsPonte(req, res, periodoPadrao)
    if (!p) return
    responderAba(res, aba, req.musePessoal!, p, await leitor(req.musePessoal!, p, pessoaIdDe(req)))
  })
}

// Transversal. /eu mantém campos no topo (compatibilidade) + catálogo.
router.get('/muse-pessoal/eu', ...basePonte, exigeAba('eu'), (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  res.json(mascararProfundo({
    ...lerEu(ctx),
    leituras: ABAS_MUSE.filter(a => acessoAbaMuse(a.chave, ctx).disponivel).flatMap(a => a.endpoints),
  }))
})
rotaAba('catalogo', 'catalogo', async ctx => lerCatalogo(ctx))
rotaAba('capacidades', 'catalogo', async ctx => lerCatalogo(ctx))
rotaAba('definicoes', 'catalogo', async (_ctx, p) => lerDefinicoes(p))
router.get('/muse-pessoal/busca', ...basePonte, exigeAba('busca'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  if (!p.q) { res.status(400).json({ error: 'Informe q com pelo menos 2 caracteres. Busca nunca casa CPF, telefone ou e-mail.' }); return }
  responderAba(res, 'busca', req.musePessoal!, p, await lerBusca(req.musePessoal!, p))
})
rotaAba('resumo', 'catalogo', (ctx, p, pessoaId) => lerResumo(ctx, p, pessoaId))

// Aba por aba
rotaAba('home', 'home', lerHome)
rotaAba('painel', 'painel', lerPainel, 'mes')
rotaAba('crm', 'crm', lerCrm)
router.get('/muse-pessoal/crm/leads/:id', ...basePonte, exigeAba('crm'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  responderAba(res, 'crm', req.musePessoal!, p, await lerLeadDetalhe(req.musePessoal!, String(req.params.id)))
})
rotaAba('atividades', 'atividades', lerAtividades, '7d')
rotaAba('agenda', 'atividades', lerAtividades, '7d')
rotaAba('whatsapp', 'whatsapp', lerWhatsapp, '7d')
router.get('/muse-pessoal/whatsapp/conversas/:id', ...basePonte, exigeAba('whatsapp'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  responderAba(res, 'whatsapp', req.musePessoal!, p, await lerConversaDetalhe(req.musePessoal!, String(req.params.id)))
})
rotaAba('disparo', 'disparo', lerDisparo)
rotaAba('trafego', 'trafego', (ctx, p) => lerTrafego(ctx, p))
rotaAba('social', 'social', lerSocial)
rotaAba('inteligencia', 'inteligencia', lerInteligencia)
rotaAba('comercial', 'comercial', lerComercial, 'mes')
rotaAba('equipe', 'equipe', (ctx, p) => lerEquipe(ctx, p), 'mes')
rotaAba('estoque', 'estoque', (ctx, p) => lerEstoque(ctx, p))
rotaAba('relatorios', 'relatorios', (ctx, p) => lerRelatorios(ctx, p))
rotaAba('configuracoes', 'configuracoes', ctx => lerConfiguracoes(ctx))

// Leituras legadas (mesmos caminhos e formato de antes, sem exigir escopo;
// supervisor agora lê a equipe/pessoa conforme o papel).
function rotaLegada(caminho: string, leitor: (ctx: CtxPonte, req: Request) => Promise<unknown>) {
  router.get(`/muse-pessoal/${caminho}`, ...basePonte, exigeAba('inteligencia'), async (req: Request, res: Response) => {
    const dados = await leitor(req.musePessoal!, req)
    if (dados && typeof dados === 'object' && (dados as { erro?: string }).erro === 'NAO_ENCONTRADO') {
      res.status(404).json({ error: 'Não encontrado no seu acesso.' }); return
    }
    res.json(mascararProfundo(dados))
  })
}
rotaLegada('briefing', (ctx, req) => lerBriefing(ctx, pessoaIdDe(req)))
rotaLegada('indicadores', (ctx, req) => lerIndicadores(ctx, pessoaIdDe(req)))
rotaLegada('gargalos', (ctx, req) => lerGargalos(ctx, pessoaIdDe(req)))
rotaLegada('playbook', (ctx, req) => lerPlaybook(ctx, pessoaIdDe(req)))
rotaLegada('evolucao', (ctx, req) => lerEvolucao(ctx, req.query.dias, pessoaIdDe(req)))
router.get('/muse-pessoal/funil', ...basePonte, exigeAba('crm'), async (req: Request, res: Response) => {
  const dados = await lerFunil(req.musePessoal!, pessoaIdDe(req))
  if ('erro' in dados) { res.status(404).json({ error: 'Não encontrado no seu acesso.' }); return }
  res.json(mascararProfundo(dados))
})
router.get('/muse-pessoal/anotacoes', ...basePonte, exigeAba('inteligencia'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  const dados = await lerAnotacoes(req.musePessoal!, p, pessoaIdDe(req))
  if ('erro' in dados) { res.status(404).json({ error: 'Não encontrado no seu acesso.' }); return }
  res.json(mascararProfundo(dados))
})
router.get('/muse-pessoal/estudos', ...basePonte, exigeAba('inteligencia'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  const dados = await lerEstudos(req.musePessoal!, p, pessoaIdDe(req))
  if ('erro' in dados) { res.status(404).json({ error: 'Não encontrado no seu acesso.' }); return }
  res.json(mascararProfundo(dados))
})

router.all('/muse-pessoal/*splat', ...basePonte, (_req: Request, res: Response) => {
  res.status(405).json({ error: 'A ponte do Muse pessoal é somente leitura: use GET nas abas do catálogo (/pro-labore/muse-pessoal/catalogo).' })
})

export default router
