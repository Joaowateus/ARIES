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
// 3) Central Ultron (17/12/2026): o Ultron é o centro na relação com o
//    sistema. Diretivas (pessoa/equipe/todos) são criadas pelo dono na tela
//    ou pela chave pessoal do dono (o Ultron inserindo quando o João pede no
//    chat) e pelo supervisor na tela; cada destinatário lê/confirma as suas
//    (tela ou Muse pessoal dele). Únicas escritas da ponte: confirmar
//    recebimento/conclusão da própria diretiva e, só com a chave do dono,
//    criar diretiva. Nunca chama IA paga e nunca manda WhatsApp para a
//    equipe ou clientes nesta etapa: a entrega é sistema + agente lendo.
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
import {
  HIERARQUIA_ULTRON, compararDiretivas, destinatariosDoAlvo, diretivaAberta, podeCancelarDiretiva,
  podeCriarDiretiva, podeCriarDiretivaPelaPonte, statusEfetivoDiretiva, transicaoConfirmacao,
  validarEntradaDiretiva, veCentralInteira,
} from '../lib/centralUltron'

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

// ---------- Central Ultron: diretivas (sessão) ----------

const selectDiretiva = {
  id: true, titulo: true, instrucao: true, prioridade: true, prazoEm: true, alvoTipo: true,
  criadoPorPessoa: true, criadoPorPapel: true, origem: true, canceladaEm: true, criadoEm: true,
  destinatarios: {
    select: { id: true, pessoa: true, status: true, recebidaEm: true, concluidaEm: true, canceladaEm: true },
    orderBy: { criadoEm: 'asc' as const },
  },
} as const

type DiretivaLinha = {
  id: string; titulo: string; instrucao: string; prioridade: string; prazoEm: Date | null; alvoTipo: string
  criadoPorPessoa: string; criadoPorPapel: string; origem: string; canceladaEm: Date | null; criadoEm: Date
  destinatarios: Array<{ id: string; pessoa: string; status: string; recebidaEm: Date | null; concluidaEm: Date | null; canceladaEm: Date | null }>
}

/** DTO da tela: gestão vê destinatários todos; vendedor só a linha dele. */
function dtoDiretivaSessao(d: DiretivaLinha, nomes: Map<string, string>, pessoaSessao: string, papel: string, agora = new Date()) {
  const inteira = veCentralInteira(papel)
  const linhas = inteira ? d.destinatarios : d.destinatarios.filter(x => x.pessoa === pessoaSessao)
  const destinatarios = linhas.map(x => ({
    pessoa: x.pessoa,
    nome: x.pessoa === 'EQUIPE' ? 'Dono (Ultron/João)' : nomes.get(x.pessoa) ?? 'Pessoa da equipe',
    status: statusEfetivoDiretiva(x.status, d.prazoEm, d.canceladaEm ?? x.canceladaEm, agora),
    recebidaEm: x.recebidaEm, concluidaEm: x.concluidaEm,
  }))
  const minha = d.destinatarios.find(x => x.pessoa === pessoaSessao)
  return {
    id: d.id, titulo: d.titulo, instrucao: d.instrucao, prioridade: d.prioridade, prazoEm: d.prazoEm,
    alvoTipo: d.alvoTipo, origem: d.origem, criadoPorPapel: d.criadoPorPapel, criadoEm: d.criadoEm,
    canceladaEm: d.canceladaEm,
    meuStatus: minha ? statusEfetivoDiretiva(minha.status, d.prazoEm, d.canceladaEm ?? minha.canceladaEm, agora) : null,
    podeCancelar: podeCancelarDiretiva(papel, pessoaSessao, d),
    destinatarios,
    resumo: {
      total: d.destinatarios.length,
      pendentes: d.destinatarios.filter(x => statusEfetivoDiretiva(x.status, d.prazoEm, d.canceladaEm ?? x.canceladaEm, agora) === 'PENDENTE').length,
      recebidas: d.destinatarios.filter(x => statusEfetivoDiretiva(x.status, d.prazoEm, d.canceladaEm ?? x.canceladaEm, agora) === 'RECEBIDA').length,
      concluidas: d.destinatarios.filter(x => x.status === 'CONCLUIDA').length,
      vencidas: d.destinatarios.filter(x => statusEfetivoDiretiva(x.status, d.prazoEm, d.canceladaEm ?? x.canceladaEm, agora) === 'VENCIDA').length,
      canceladas: d.destinatarios.filter(x => statusEfetivoDiretiva(x.status, d.prazoEm, d.canceladaEm ?? x.canceladaEm, agora) === 'CANCELADA').length,
    },
  }
}

async function criarDiretivaCentral(
  usuarioId: string, criadoPorPessoa: string, criadoPorPapel: string, origem: 'CENTRAL' | 'ULTRON', corpo: unknown,
): Promise<{ ok: true; diretiva: DiretivaLinha } | { ok: false; status: number; erro: string }> {
  const v = validarEntradaDiretiva(corpo)
  if (!v.ok) return { ok: false, status: 400, erro: v.erro }
  const equipe = await prisma.vendedor.findMany({
    where: { usuarioId, ativo: true }, select: { id: true }, orderBy: { nome: 'asc' },
  })
  const pessoas = destinatariosDoAlvo(v.dados.alvoTipo, v.dados.pessoaId, equipe.map(x => x.id))
  if (v.dados.alvoTipo === 'PESSOA' && v.dados.pessoaId !== 'EQUIPE' && !equipe.some(x => x.id === v.dados.pessoaId)) {
    return { ok: false, status: 404, erro: 'Pessoa não encontrada na equipe ativa desta loja.' }
  }
  if (!pessoas.length) return { ok: false, status: 400, erro: 'Nenhum destinatário ativo para este alvo.' }
  const diretiva = await prisma.ultronDiretiva.create({
    data: {
      usuarioId, titulo: v.dados.titulo, instrucao: v.dados.instrucao, prioridade: v.dados.prioridade,
      prazoEm: v.dados.prazoEm, alvoTipo: v.dados.alvoTipo, criadoPorPessoa, criadoPorPapel, origem,
      destinatarios: { create: pessoas.map(pessoa => ({ usuarioId, pessoa })) },
    },
    select: selectDiretiva,
  })
  return { ok: true, diretiva }
}

async function confirmarDiretivaCentral(usuarioId: string, pessoa: string, diretivaId: string, acao: unknown) {
  const linha = await prisma.ultronDiretivaDestinatario.findFirst({
    where: { diretivaId, usuarioId, pessoa },
    select: { id: true, status: true, diretiva: { select: { canceladaEm: true, prazoEm: true } } },
  })
  if (!linha) return { ok: false as const, status: 404, erro: 'Diretiva não encontrada para você.' }
  if (linha.diretiva.canceladaEm) return { ok: false as const, status: 409, erro: 'Esta diretiva foi cancelada.' }
  const novo = transicaoConfirmacao(linha.status, String(acao ?? ''))
  if (!novo) return { ok: false as const, status: 409, erro: 'Confirmação inválida para o status atual (use RECEBIDA ou CONCLUIDA).' }
  const agora = new Date()
  const atualizada = await prisma.ultronDiretivaDestinatario.update({
    where: { id: linha.id },
    data: novo === 'RECEBIDA' ? { status: novo, recebidaEm: agora } : { status: novo, concluidaEm: agora, recebidaEm: linha.status === 'PENDENTE' ? agora : undefined },
    select: { status: true, recebidaEm: true, concluidaEm: true },
  })
  return {
    ok: true as const,
    resultado: {
      diretivaId, status: statusEfetivoDiretiva(atualizada.status, linha.diretiva.prazoEm, null, agora),
      recebidaEm: atualizada.recebidaEm, concluidaEm: atualizada.concluidaEm,
    },
  }
}

router.get('/central-ultron', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const inteira = veCentralInteira(c.papel)
  const [diretivas, pessoas] = await Promise.all([
    prisma.ultronDiretiva.findMany({
      where: { usuarioId: c.usuarioId, ...(inteira ? {} : { destinatarios: { some: { pessoa: c.pessoa } } }) },
      orderBy: { criadoEm: 'desc' }, take: 100, select: selectDiretiva,
    }),
    inteira
      ? prisma.vendedor.findMany({ where: { usuarioId: c.usuarioId, ativo: true }, select: { id: true, nome: true, papel: true }, orderBy: { nome: 'asc' } })
      : Promise.resolve([] as Array<{ id: string; nome: string; papel: string }>),
  ])
  const nomes = new Map(pessoas.map(p => [p.id, p.nome]))
  if (!inteira) {
    const ids = [...new Set(diretivas.flatMap(d => d.destinatarios.map(x => x.pessoa)).filter(p => p !== 'EQUIPE'))]
    const vs = ids.length ? await prisma.vendedor.findMany({ where: { usuarioId: c.usuarioId, id: { in: ids } }, select: { id: true, nome: true } }) : []
    for (const v of vs) nomes.set(v.id, v.nome)
  }
  const agora = new Date()
  const itens = diretivas.map(d => dtoDiretivaSessao(d, nomes, c.pessoa, c.papel, agora))
  itens.sort((a, b) => compararDiretivas(
    { prioridade: a.prioridade, prazoEm: a.prazoEm, statusEfetivo: a.meuStatus ?? (a.resumo.pendentes + a.resumo.vencidas + a.resumo.recebidas > 0 ? 'PENDENTE' : 'CONCLUIDA'), criadoEm: a.criadoEm },
    { prioridade: b.prioridade, prazoEm: b.prazoEm, statusEfetivo: b.meuStatus ?? (b.resumo.pendentes + b.resumo.vencidas + b.resumo.recebidas > 0 ? 'PENDENTE' : 'CONCLUIDA'), criadoEm: b.criadoEm },
  ))
  res.json({
    papel: c.papel, pessoa: c.pessoa, podeCriar: podeCriarDiretiva(c.papel), veCentralInteira: inteira,
    hierarquia: HIERARQUIA_ULTRON,
    pessoas: pessoas.map(p => ({ id: p.id, nome: p.nome, papel: p.papel })),
    diretivas: itens,
    resumo: {
      minhasAbertas: itens.filter(d => d.meuStatus && diretivaAberta(d.meuStatus)).length,
      minhasVencidas: itens.filter(d => d.meuStatus === 'VENCIDA').length,
      total: itens.length,
    },
  })
})

router.post('/central-ultron/diretivas', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  if (!podeCriarDiretiva(c.papel)) { res.status(403).json({ error: 'Só o dono ou o supervisor cria diretiva na Central Ultron.' }); return }
  const r = await criarDiretivaCentral(c.usuarioId, c.pessoa, c.papel, 'CENTRAL', req.body ?? {})
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  const pessoas = await prisma.vendedor.findMany({ where: { usuarioId: c.usuarioId }, select: { id: true, nome: true } })
  res.status(201).json(dtoDiretivaSessao(r.diretiva, new Map(pessoas.map(p => [p.id, p.nome])), c.pessoa, c.papel))
})

router.post('/central-ultron/diretivas/:id/cancelar', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const d = await prisma.ultronDiretiva.findFirst({
    where: { id: String(req.params.id), usuarioId: c.usuarioId },
    select: { id: true, criadoPorPessoa: true, canceladaEm: true },
  })
  if (!d) { res.status(404).json({ error: 'Diretiva não encontrada.' }); return }
  if (!podeCancelarDiretiva(c.papel, c.pessoa, d)) { res.status(403).json({ error: 'Você não pode cancelar esta diretiva.' }); return }
  const agora = new Date()
  await prisma.$transaction([
    prisma.ultronDiretiva.update({ where: { id: d.id }, data: { canceladaEm: agora } }),
    prisma.ultronDiretivaDestinatario.updateMany({
      where: { diretivaId: d.id, status: { in: ['PENDENTE', 'RECEBIDA'] } },
      data: { status: 'CANCELADA', canceladaEm: agora },
    }),
  ])
  res.json({ ok: true, id: d.id, status: 'CANCELADA' })
})

router.post('/central-ultron/diretivas/:id/confirmar', ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await confirmarDiretivaCentral(c.usuarioId, c.pessoa, String(req.params.id), (req.body as { acao?: unknown } | undefined)?.acao)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(r.resultado)
})

// ---------- Chave pessoal: leitura do papel + diretivas da Central ----------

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

// Central Ultron pela ponte: o agente lê as diretivas, avisa a pessoa e
// confirma. Isolamento por pessoa: chave de vendedor/SDR só a linha dele;
// supervisor/dono podem pedir pessoaId ou ver a equipe; confirmar, porém, só
// a própria linha (ninguém confirma pelo outro). Criar, só a chave do dono.
router.get('/muse-pessoal/diretivas', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const limite = limiteMuse(req.query.limite)
  if (limite === null) { res.status(400).json({ error: 'limite deve ser de 1 a 100.' }); return }
  const todas = req.query.status === 'todas' || req.query.incluirConcluidas === '1'
  const pessoaPedida = pessoaIdDe(req)
  const pessoaFiltro = ctx.escopoDados === 'PROPRIO' ? ctx.vendedorId : (pessoaPedida && pessoaPedida !== 'EQUIPE' ? pessoaPedida : pessoaPedida === 'EQUIPE' ? 'EQUIPE' : null)
  const linhas = await prisma.ultronDiretivaDestinatario.findMany({
    where: {
      usuarioId: ctx.usuarioId,
      ...(pessoaFiltro ? { pessoa: pessoaFiltro } : {}),
      ...(todas ? {} : { status: { in: ['PENDENTE', 'RECEBIDA'] }, diretiva: { canceladaEm: null } }),
    },
    orderBy: { criadoEm: 'desc' }, take: 200,
    select: {
      pessoa: true, status: true, recebidaEm: true, concluidaEm: true, canceladaEm: true,
      diretiva: {
        select: {
          id: true, titulo: true, instrucao: true, prioridade: true, prazoEm: true, alvoTipo: true,
          criadoPorPapel: true, origem: true, canceladaEm: true, criadoEm: true,
        },
      },
    },
  })
  const agora = new Date()
  const itens = linhas.map(l => ({
    id: l.diretiva.id, titulo: l.diretiva.titulo, instrucao: l.diretiva.instrucao,
    prioridade: l.diretiva.prioridade, prazoEm: l.diretiva.prazoEm, alvoTipo: l.diretiva.alvoTipo,
    origem: l.diretiva.origem, criadoPorPapel: l.diretiva.criadoPorPapel, criadoEm: l.diretiva.criadoEm,
    pessoa: l.pessoa,
    status: statusEfetivoDiretiva(l.status, l.diretiva.prazoEm, l.diretiva.canceladaEm ?? l.canceladaEm, agora),
    recebidaEm: l.recebidaEm, concluidaEm: l.concluidaEm,
    confirmarEm: `/pro-labore/muse-pessoal/diretivas/${l.diretiva.id}/confirmar`,
  })).sort((a, b) => compararDiretivas({ ...a, statusEfetivo: a.status }, { ...b, statusEfetivo: b.status })).slice(0, limite)
  res.json(mascararProfundo({
    versao: 2, aba: 'central-ultron', geradoEm: agora,
    escopoAplicado: { papel: ctx.papel, escopoDados: ctx.escopoDados, pessoa: pessoaFiltro ?? 'EQUIPE' },
    hierarquia: HIERARQUIA_ULTRON,
    resumo: {
      abertas: itens.filter(i => diretivaAberta(i.status)).length,
      vencidas: itens.filter(i => i.status === 'VENCIDA').length,
      total: itens.length,
    },
    diretivas: itens,
  }))
})

router.post('/muse-pessoal/diretivas/:id/confirmar', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const r = await confirmarDiretivaCentral(ctx.usuarioId, ctx.pessoaChave, String(req.params.id), (req.body as { acao?: unknown } | undefined)?.acao)
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'diretivas/confirmar', resultado: r.ok ? 'CONFIRMADA' : 'NEGADO_CONFIRMACAO',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(r.resultado)
})

// Caminho do Ultron inserir diretiva quando o João pede no chat: a chave
// pessoal do dono (pessoa EQUIPE) cria; nenhuma outra chave cria pela ponte.
router.post('/muse-pessoal/diretivas', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  if (!podeCriarDiretivaPelaPonte(ctx.papel, ctx.pessoaChave)) {
    await auditar({ tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave, rota: 'diretivas/criar', resultado: 'NEGADO_CRIAR' }).catch(() => undefined)
    res.status(403).json({ error: 'Só a chave do dono (Ultron) cria diretiva pela ponte. Supervisor cria na aba Central Ultron.' }); return
  }
  const r = await criarDiretivaCentral(ctx.usuarioId, 'EQUIPE', 'DONO', 'ULTRON', req.body ?? {})
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'diretivas/criar', resultado: r.ok ? 'CRIADA' : 'NEGADO_CRIAR',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  const agora = new Date()
  res.status(201).json(mascararProfundo({
    id: r.diretiva.id, titulo: r.diretiva.titulo, prioridade: r.diretiva.prioridade,
    prazoEm: r.diretiva.prazoEm, alvoTipo: r.diretiva.alvoTipo, origem: r.diretiva.origem,
    criadoEm: r.diretiva.criadoEm,
    destinatarios: r.diretiva.destinatarios.map(x => ({
      pessoa: x.pessoa,
      status: statusEfetivoDiretiva(x.status, r.diretiva.prazoEm, r.diretiva.canceladaEm, agora),
    })),
  }))
})

router.all('/muse-pessoal/*splat', ...basePonte, (_req: Request, res: Response) => {
  res.status(405).json({ error: 'A ponte do Muse pessoal lê as abas do catálogo (/pro-labore/muse-pessoal/catalogo) e só escreve na Central Ultron: confirmar a própria diretiva e, com a chave do dono, criar diretiva.' })
})

export default router
