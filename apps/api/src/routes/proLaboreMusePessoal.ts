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
//    criar diretiva. Nunca chama IA paga.
// 4) Ações comerciais (Doutrina v8, 18/12/2026): trava de envio removida.
//    A pedido direto da dona (pedidoDona), o agente envia WhatsApp comercial
//    texto/mídia, liga cadência e cria/inicia disparo pelos serviços
//    existentes, no escopo do papel, com opt-out, anti-ban e auditoria.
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
  lerDoutrinaAtual, lerEu, lerEvolucao, lerFunil, lerGargalos, lerHome, lerIndicadores, lerInteligencia, lerLeadDetalhe,
  lerPainel, lerPendenciasVendasAno, lerPlaybook, lerRelatorios, lerResumo, lerSocial, lerTrafego, lerVendasAno, lerWhatsapp,
  type CtxPonte, type ParamsPonte,
} from '../lib/musePessoalLeituras'
import {
  CONSULTA_AUTOMATICA_DIRETIVAS, HIERARQUIA_ULTRON, proximaConsultaDiretivas, LIVRO_REGRAS_CORPORATIVAS, compararDiretivas, destinatariosDoAlvo, diretivaAberta,
  doutrinaDesatualizada, podeCancelarDiretiva, podeCriarDiretiva, podeCriarDiretivaPelaPonte,
  podeEnviarMensagemAgente, proximaVersaoDoutrina, statusEfetivoDiretiva, transicaoConfirmacao,
  validarEntradaDiretiva, validarMensagemAgente, validarPublicacaoDoutrina,
  veAuditoriaMensagens, veCentralInteira, SUPER_PROMPT_AGENTE_ARIES, DOUTRINA_ARIES_BASE,
} from '../lib/centralUltron'
import { randomUUID } from 'node:crypto'
import { openApiPonteMuse } from '../lib/musePessoalOpenApi'
import { abrirPreviaMidia, aplicarCadenciaAgente, controlarDisparoAgente, corrigirPendenciasCrmAgente, criarDisparoAgente, criarLeadHistoricoCrmAgente, enviarWhatsappAgente, listarMidiasAgente, moverEtapaCrmAgente, vincularVendaCrmAgente, type ResultadoAcao } from '../lib/musePessoalAcoes'
import { anoVendasValido } from '../lib/musePessoalCrm'
import { carregarPermissoes, vendedorDoMembro } from '../lib/smAcesso'
import {
  agendarPautaSocialAgente, criarPautaSocialAgente, lerAtendimentoSocial, lerCalendarioSocial,
  lerConversaSocial, lerDesempenhoSocial, lerPautaSocial, lerPautasSocial, lerReferenciasSocial,
  lerSocialApp, atualizarPautaSocialAgente, moverPautaSocialAgente, niveisPonteSM, responderConversaSocialAgente,
} from '../lib/musePessoalSocial'
import { intervaloPrevia } from '../lib/musePessoalPreviaMidia'
import {
  lerConhecimento, lerConhecimentoBusca, lerConhecimentoIndicador,
  lerConhecimentoIndicadores, lerConhecimentoVerbeteVersoes,
} from '../lib/musePessoalConhecimento'

const router = Router()
const DIA = 24 * 3600e3

interface CtxSessao { usuarioId: string; pessoa: string; papel: string }
declare global { namespace Express { interface Request { musePessoal?: CtxPonte; museSessao?: CtxSessao } } }

const semCache = (res: Response) => { res.set('Cache-Control', 'no-store'); res.set('Pragma', 'no-cache') }

// ---------- Sessão: gerar / listar / revogar a própria chave ----------

async function contextoSessao(req: Request, res: Response, next: NextFunction): Promise<void> {
  const u = req.proLaboreUser!
  // Social Media: a pessoa da chave é o cadastro dele na equipe (não vende),
  // criado/vinculado na hora se ainda não existir; membro relido do banco.
  if (u.papel === 'SOCIAL_MEDIA') {
    if (!u.smMembroId) { res.status(401).json({ error: 'Não autorizado' }); return }
    const membro = await prisma.smMembro.findUnique({
      where: { id: u.smMembroId }, select: { usuarioId: true, ativo: true, senhaHash: true },
    })
    if (!membro || !membro.ativo || !membro.senhaHash || membro.usuarioId !== u.sub) {
      res.status(401).json({ error: 'Acesso do Social Media suspenso. Fale com o gestor.' }); return
    }
    const pessoa = await vendedorDoMembro(u.smMembroId)
    if (!pessoa) { res.status(403).json({ error: 'Seu acesso não tem uma pessoa vinculada para gerar a chave pessoal.' }); return }
    req.museSessao = { usuarioId: u.sub, pessoa, papel: 'SOCIAL_MEDIA' }
    next(); return
  }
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

router.get(['/copiloto/pergunte/muse-tokens', '/sm/agente-pessoal/muse-tokens'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const tokens = await prisma.musePessoalToken.findMany({
    where: { usuarioId: c.usuarioId, pessoa: c.pessoa }, orderBy: { criadoEm: 'desc' }, take: 20, select: selectToken,
  })
  const social = c.papel === 'SOCIAL_MEDIA'
  const permissoes = c.papel === 'DONO' ? TUDO : (req.acessos ?? permissoesEfetivas(c.papel, null))
  const escopoDados = c.papel === 'DONO' || c.papel === 'SUPERVISOR' ? 'EQUIPE' as const : social ? 'SOCIAL' as const : 'PROPRIO' as const
  const smNiveis = social ? niveisPonteSM((await carregarPermissoes(c.usuarioId)).niveis) : undefined
  res.json({
    tokens: tokens.map(dtoToken), maxAtivos: MAX_TOKENS_ATIVOS_MUSE, host: 'api.ariessalessystems.app',
    superPrompt: SUPER_PROMPT_AGENTE_ARIES, doutrinaVersao: DOUTRINA_ARIES_BASE.versao,
    acesso: social ? 'SOCIAL_MEDIA_SOMENTE' : 'TUDO_QUE_O_PAPEL_ACESSA',
    abasDisponiveis: ABAS_MUSE.filter(a => acessoAbaMuse(a.chave, { papel: c.papel, escopoDados, permissoes, smNiveis }).disponivel)
      .map(a => ({ chave: a.chave, rotulo: a.rotulo })),
    modulos: social
      ? Object.entries(smNiveis ?? {}).map(([chave, nivel]) => ({ chave, rotulo: chave, nivel }))
      : MODULOS.map(m => ({ chave: m.chave, rotulo: m.rotulo, nivel: permissoes[m.chave] ?? 'NENHUM' })),
  })
})

const gerarSchema = z.object({
  nome: z.string().trim().max(60).optional(),
  // Legado: clientes antigos mandavam escopos; são aceitos e ignorados.
  escopos: z.array(z.string()).max(64).optional(),
  diasValidade: z.number().int().optional(),
})
router.post(['/copiloto/pergunte/muse-tokens', '/sm/agente-pessoal/muse-tokens'], ...baseSessao, async (req: Request, res: Response) => {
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

router.delete(['/copiloto/pergunte/muse-tokens/:id', '/sm/agente-pessoal/muse-tokens/:id'], ...baseSessao, async (req: Request, res: Response) => {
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

router.get(['/central-ultron', '/sm/central-ultron'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const inteira = veCentralInteira(c.papel)
  const auditoria = veAuditoriaMensagens(c.papel)
  const [diretivas, pessoas, mensagens, doutrina, confirmacoesDoutrina] = await Promise.all([
    prisma.ultronDiretiva.findMany({
      where: { usuarioId: c.usuarioId, ...(inteira ? {} : { destinatarios: { some: { pessoa: c.pessoa } } }) },
      orderBy: { criadoEm: 'desc' }, take: 100, select: selectDiretiva,
    }),
    // Nomes/ids da equipe ativa: todo mundo precisa escolher destinatário
    // de mensagem entre agentes; dado de produção continua por papel.
    prisma.vendedor.findMany({ where: { usuarioId: c.usuarioId, ativo: true }, select: { id: true, nome: true, papel: true }, orderBy: { nome: 'asc' } }),
    prisma.ultronMensagemAgente.findMany({
      where: {
        usuarioId: c.usuarioId,
        ...(auditoria ? {} : { OR: [{ destinatarioPessoa: c.pessoa }, { remetentePessoa: c.pessoa }] }),
      },
      orderBy: { criadoEm: 'desc' }, take: 100, select: selectMensagem,
    }),
    lerDoutrinaAtual(c.usuarioId, c.pessoa),
    inteira
      ? prisma.ultronDoutrinaConfirmacao.findMany({ where: { usuarioId: c.usuarioId }, select: { pessoa: true, versao: true, confirmadaEm: true } })
      : Promise.resolve([] as Array<{ pessoa: string; versao: number; confirmadaEm: Date }>),
  ])
  const nomes = new Map(pessoas.map(p => [p.id, p.nome]))
  if (!inteira) {
    const ids = [...new Set([
      ...diretivas.flatMap(d => d.destinatarios.map(x => x.pessoa)),
      ...mensagens.flatMap(m => [m.remetentePessoa, m.destinatarioPessoa]),
    ].filter(p => p !== 'EQUIPE'))]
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
    livroRegras: LIVRO_REGRAS_CORPORATIVAS,
    veAuditoriaMensagens: auditoria,
    podeEnviarMensagemEquipe: podeEnviarMensagemAgente(c.papel, 'EQUIPE'),
    pessoas: pessoas.map(p => ({ id: p.id, nome: p.nome, papel: p.papel })),
    diretivas: itens,
    mensagens: mensagens.map(m => dtoMensagem(m, nomes)),
    doutrina,
    podePublicarDoutrina: c.papel === 'DONO',
    agentesDoutrina: inteira ? [
      { pessoa: 'EQUIPE', nome: 'Agente do dono (Ultron)', versaoConfirmada: confirmacoesDoutrina.find(x => x.pessoa === 'EQUIPE')?.versao ?? null, desatualizado: doutrinaDesatualizada(confirmacoesDoutrina.find(x => x.pessoa === 'EQUIPE')?.versao, doutrina.versao) },
      ...pessoas.map(pessoa => ({
        pessoa: pessoa.id, nome: pessoa.nome,
        versaoConfirmada: confirmacoesDoutrina.find(x => x.pessoa === pessoa.id)?.versao ?? null,
        desatualizado: doutrinaDesatualizada(confirmacoesDoutrina.find(x => x.pessoa === pessoa.id)?.versao, doutrina.versao),
      })),
    ] : [],
    consultaAutomatica: CONSULTA_AUTOMATICA_DIRETIVAS,
    // Alerta ao dono/gestão: diretiva vencida sem confirmação do agente.
    alertaVencidas: inteira ? itens.flatMap(d => d.destinatarios
      .filter(x => x.status === 'VENCIDA')
      .map(x => ({ diretivaId: d.id, titulo: d.titulo, prioridade: d.prioridade, prazoEm: d.prazoEm, pessoa: x.pessoa, nome: x.nome }))) : [],
    resumo: {
      minhasAbertas: itens.filter(d => d.meuStatus && diretivaAberta(d.meuStatus)).length,
      minhasVencidas: itens.filter(d => d.meuStatus === 'VENCIDA').length,
      vencidasEquipe: inteira ? itens.reduce((n, d) => n + d.resumo.vencidas, 0) : 0,
      mensagensPendentes: mensagens.filter(m => m.destinatarioPessoa === c.pessoa && (m.status === 'PENDENTE' || m.status === 'RECEBIDA')).length,
      total: itens.length,
    },
  })
})

router.post(['/central-ultron/diretivas', '/sm/central-ultron/diretivas'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  if (!podeCriarDiretiva(c.papel)) { res.status(403).json({ error: 'Só o dono ou o supervisor cria diretiva na Central Ultron.' }); return }
  const r = await criarDiretivaCentral(c.usuarioId, c.pessoa, c.papel, 'CENTRAL', req.body ?? {})
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  const pessoas = await prisma.vendedor.findMany({ where: { usuarioId: c.usuarioId }, select: { id: true, nome: true } })
  res.status(201).json(dtoDiretivaSessao(r.diretiva, new Map(pessoas.map(p => [p.id, p.nome])), c.pessoa, c.papel))
})

router.post(['/central-ultron/diretivas/:id/cancelar', '/sm/central-ultron/diretivas/:id/cancelar'], ...baseSessao, async (req: Request, res: Response) => {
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

router.post(['/central-ultron/diretivas/:id/confirmar', '/sm/central-ultron/diretivas/:id/confirmar'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await confirmarDiretivaCentral(c.usuarioId, c.pessoa, String(req.params.id), (req.body as { acao?: unknown } | undefined)?.acao)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(r.resultado)
})

// ---------- Central Ultron: mensagens agente <-> agente ----------

const selectMensagem = {
  id: true, grupoId: true, remetentePessoa: true, remetentePapel: true, destinatarioPessoa: true,
  alvoTipo: true, assunto: true, mensagem: true, prioridade: true, emRespostaAId: true,
  status: true, recebidaEm: true, concluidaEm: true, criadoEm: true,
} as const
type MensagemLinha = {
  id: string; grupoId: string; remetentePessoa: string; remetentePapel: string; destinatarioPessoa: string
  alvoTipo: string; assunto: string; mensagem: string; prioridade: string; emRespostaAId: string | null
  status: string; recebidaEm: Date | null; concluidaEm: Date | null; criadoEm: Date
}
const dtoMensagem = (m: MensagemLinha, nomes: Map<string, string>) => ({
  ...m,
  remetenteNome: m.remetentePessoa === 'EQUIPE' ? 'Agente do dono (Ultron)' : nomes.get(m.remetentePessoa) ?? 'Agente da equipe',
  destinatarioNome: m.destinatarioPessoa === 'EQUIPE' ? 'Agente do dono (Ultron)' : nomes.get(m.destinatarioPessoa) ?? 'Agente da equipe',
})

async function enviarMensagemAgente(
  usuarioId: string, remetentePessoa: string, remetentePapel: string, corpo: unknown,
): Promise<{ ok: true; grupoId: string; mensagens: MensagemLinha[] } | { ok: false; status: number; erro: string }> {
  const v = validarMensagemAgente(corpo)
  if (!v.ok) return { ok: false, status: 400, erro: v.erro }
  if (!podeEnviarMensagemAgente(remetentePapel, v.dados.alvoTipo)) {
    return { ok: false, status: 403, erro: 'Seu papel envia mensagem de agente só para uma pessoa. Equipe/todos é supervisor ou dono.' }
  }
  const equipe = await prisma.vendedor.findMany({ where: { usuarioId, ativo: true }, select: { id: true } })
  const pessoas = destinatariosDoAlvo(v.dados.alvoTipo, v.dados.pessoaId, equipe.map(x => x.id))
    .filter(pessoa => pessoa !== remetentePessoa)
  if (v.dados.alvoTipo === 'PESSOA' && v.dados.pessoaId !== 'EQUIPE' && !equipe.some(x => x.id === v.dados.pessoaId)) {
    return { ok: false, status: 404, erro: 'Pessoa não encontrada na equipe ativa desta loja.' }
  }
  if (!pessoas.length) return { ok: false, status: 400, erro: 'Nenhum destinatário válido (não dá para mandar para o próprio agente).' }
  if (v.dados.emRespostaAId) {
    const original = await prisma.ultronMensagemAgente.findFirst({
      where: { id: v.dados.emRespostaAId, usuarioId }, select: { id: true },
    })
    if (!original) return { ok: false, status: 404, erro: 'Mensagem original não encontrada nesta loja.' }
  }
  const grupoId = randomUUID()
  await prisma.ultronMensagemAgente.createMany({
    data: pessoas.map(destinatarioPessoa => ({
      grupoId, usuarioId, remetentePessoa, remetentePapel, destinatarioPessoa,
      alvoTipo: v.dados.alvoTipo, assunto: v.dados.assunto, mensagem: v.dados.mensagem,
      prioridade: v.dados.prioridade, emRespostaAId: v.dados.emRespostaAId,
    })),
  })
  const mensagens = await prisma.ultronMensagemAgente.findMany({
    where: { grupoId, usuarioId }, orderBy: { criadoEm: 'asc' }, select: selectMensagem,
  })
  return { ok: true, grupoId, mensagens }
}

async function confirmarMensagemAgente(usuarioId: string, pessoa: string, mensagemId: string, acao: unknown) {
  const linha = await prisma.ultronMensagemAgente.findFirst({
    where: { id: mensagemId, usuarioId, destinatarioPessoa: pessoa },
    select: { id: true, status: true },
  })
  if (!linha) return { ok: false as const, status: 404, erro: 'Mensagem não encontrada para o seu agente.' }
  const novo = transicaoConfirmacao(linha.status, String(acao ?? ''))
  if (!novo) return { ok: false as const, status: 409, erro: 'Confirmação inválida para o status atual (use RECEBIDA ou CONCLUIDA).' }
  const agora = new Date()
  const atualizada = await prisma.ultronMensagemAgente.update({
    where: { id: linha.id },
    data: novo === 'RECEBIDA' ? { status: novo, recebidaEm: agora } : { status: novo, concluidaEm: agora, recebidaEm: linha.status === 'PENDENTE' ? agora : undefined },
    select: { id: true, status: true, recebidaEm: true, concluidaEm: true },
  })
  return { ok: true as const, resultado: atualizada }
}

// Sessão: enviar ao agente de pessoa/equipe e confirmar as recebidas. A
// lista/auditoria vai no GET /central-ultron (dono vê todas; demais, as suas).
router.post(['/central-ultron/mensagens', '/sm/central-ultron/mensagens'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await enviarMensagemAgente(c.usuarioId, c.pessoa, c.papel, req.body ?? {})
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  const pessoas = await prisma.vendedor.findMany({ where: { usuarioId: c.usuarioId }, select: { id: true, nome: true } })
  const nomes = new Map(pessoas.map(p => [p.id, p.nome]))
  res.status(201).json({ grupoId: r.grupoId, mensagens: r.mensagens.map(m => dtoMensagem(m, nomes)) })
})

router.post(['/central-ultron/mensagens/:id/confirmar', '/sm/central-ultron/mensagens/:id/confirmar'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await confirmarMensagemAgente(c.usuarioId, c.pessoa, String(req.params.id), (req.body as { acao?: unknown } | undefined)?.acao)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(r.resultado)
})

// ---------- Doutrina ARIES: publicar (dono) e confirmar versão ----------

async function confirmarDoutrina(usuarioId: string, pessoa: string, versaoBruta: unknown) {
  const atual = await lerDoutrinaAtual(usuarioId, pessoa)
  const versao = Number(versaoBruta)
  if (!Number.isInteger(versao) || versao < 1) return { ok: false as const, status: 400, erro: 'Informe a versão da Doutrina ARIES lida.' }
  if (versao !== atual.versao) {
    return {
      ok: false as const, status: 409,
      erro: versao < atual.versao
        ? `Agente desatualizado: a Doutrina ARIES vigente é a v${atual.versao}. Releia e confirme a v${atual.versao}.`
        : `Versão inexistente: a Doutrina ARIES vigente é a v${atual.versao}.`,
      versaoAtual: atual.versao,
    }
  }
  const agora = new Date()
  await prisma.ultronDoutrinaConfirmacao.upsert({
    where: { usuarioId_pessoa: { usuarioId, pessoa } },
    create: { usuarioId, pessoa, versao, confirmadaEm: agora },
    update: { versao, confirmadaEm: agora },
  })
  return { ok: true as const, resultado: { pessoa, versaoConfirmada: versao, versaoAtual: atual.versao, desatualizado: false, confirmadaEm: agora } }
}

router.post(['/central-ultron/doutrina', '/sm/central-ultron/doutrina'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  if (c.papel !== 'DONO') { res.status(403).json({ error: 'Só o dono publica nova versão da Doutrina ARIES.' }); return }
  const v = validarPublicacaoDoutrina(req.body ?? {})
  if (!v.ok) { res.status(400).json({ error: v.erro }); return }
  const maior = await prisma.ultronDoutrinaVersao.aggregate({ where: { usuarioId: c.usuarioId }, _max: { versao: true } })
  const versao = proximaVersaoDoutrina(maior._max.versao)
  await prisma.$transaction([
    prisma.ultronDoutrinaVersao.updateMany({ where: { usuarioId: c.usuarioId, ativa: true }, data: { ativa: false } }),
    prisma.ultronDoutrinaVersao.create({
      data: {
        usuarioId: c.usuarioId, versao, titulo: v.dados.titulo, regras: v.dados.regras,
        diretrizes: v.dados.diretrizes, informacoes: v.dados.informacoes,
        publicadaPorPessoa: c.pessoa, publicadaPorPapel: c.papel,
      },
    }),
  ])
  res.status(201).json(await lerDoutrinaAtual(c.usuarioId, c.pessoa))
})

router.post(['/central-ultron/doutrina/confirmar', '/sm/central-ultron/doutrina/confirmar'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await confirmarDoutrina(c.usuarioId, c.pessoa, (req.body as { versao?: unknown } | undefined)?.versao)
  if (!r.ok) { res.status(r.status).json({ error: r.erro, versaoAtual: r.versaoAtual }); return }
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
  if (registro.papel === 'SOCIAL_MEDIA') {
    // Membro e permissões relidos a cada pedido: suspender o membro, tirar a
    // senha ou baixar um módulo fecha a aba na requisição seguinte.
    const membro = await prisma.smMembro.findFirst({
      where: { usuarioId: registro.usuarioId, vendedorId: registro.pessoa },
      select: { id: true, ativo: true, senhaHash: true },
    })
    if (!membro || !membro.ativo || !membro.senhaHash) {
      await auditar({ tokenId: registro.id, usuarioId: registro.usuarioId, pessoa: registro.pessoa, rota, resultado: 'NEGADO_ACESSO' }).catch(() => undefined)
      res.status(401).json({ error: 'Chave pessoal inválida, expirada ou revogada.' }); return
    }
    const permissoesSM = await carregarPermissoes(registro.usuarioId)
    ctx = {
      tokenId: registro.id, usuarioId: registro.usuarioId, pessoaChave: registro.pessoa, vendedorId: registro.pessoa,
      papel: 'SOCIAL_MEDIA', sdr: false, funcao: null, escopoDados: 'SOCIAL',
      permissoes: Object.fromEntries(MODULOS.map(m => [m.chave, 'NENHUM'])) as CtxPonte['permissoes'],
      smMembroId: membro.id, smNiveis: niveisPonteSM(permissoesSM.niveis),
      smRegras: { aprovacaoGestor: permissoesSM.regras.aprovacaoGestor, mostrarValores: false },
      expiraEm: registro.expiraEm,
    }
  } else if (registro.pessoa === 'EQUIPE') {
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

/** Gate por qualquer uma das abas (biblioteca: disparo OU assistente). */
function exigeAbaQualquer(abas: string[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const c = req.musePessoal!
    if (abas.some(aba => acessoAbaMuse(aba, c).disponivel)) { next(); return }
    await auditar({ tokenId: c.tokenId, usuarioId: c.usuarioId, pessoa: c.pessoaChave, rota: abas.join('|'), resultado: 'NEGADO_MODULO' }).catch(() => undefined)
    res.status(403).json({ error: 'Seu acesso não inclui a biblioteca comercial. Peça ao gestor para liberar Disparo ou Assistente.', catalogo: '/pro-labore/muse-pessoal/catalogo' })
  }
}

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
  for (const chave of ['etapa', 'estagio', 'origem', 'temperatura', 'modelo', 'status', 'situacao', 'competencia', 'aba', 'mes', 'inicio', 'fim']) {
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
  if (dados && typeof dados === 'object' && (dados as { erro?: string }).erro === 'SEM_MODULO') {
    res.status(403).json({ error: 'Seu acesso Social Media não inclui este módulo.', aba, catalogo: '/pro-labore/muse-pessoal/catalogo' }); return
  }
  res.json(mascararProfundo({
    versao: 3, aba, geradoEm: new Date(), somenteLeitura: false, dadosSomenteLeitura: true, openapi: '/pro-labore/muse-pessoal/openapi.json',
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
router.get('/muse-pessoal/eu', ...basePonte, exigeAba('eu'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  res.json(mascararProfundo({
    ...(await lerEu(ctx)),
    leituras: ABAS_MUSE.filter(a => acessoAbaMuse(a.chave, ctx).disponivel).flatMap(a => a.endpoints),
  }))
})
router.get('/muse-pessoal/openapi.json', ...basePonte, exigeAba('catalogo'), async (req: Request, res: Response) => { res.json(openApiPonteMuse(req.musePessoal!.papel)) })
router.get('/muse-pessoal/openapi', ...basePonte, exigeAba('catalogo'), async (req: Request, res: Response) => { res.json(openApiPonteMuse(req.musePessoal!.papel)) })
rotaAba('catalogo', 'catalogo', async ctx => lerCatalogo(ctx))
rotaAba('capacidades', 'catalogo', async ctx => lerCatalogo(ctx))
rotaAba('definicoes', 'catalogo', async (ctx, p) => lerDefinicoes(p, ctx))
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
// Aplicativo Social Media (v11): só chave SOCIAL_MEDIA/dono (gate da aba).
rotaAba('social-app', 'social-app', (ctx, p) => lerSocialApp(ctx, p))
rotaAba('social-app/pautas', 'social-app', (ctx, p) => lerPautasSocial(ctx, p))
router.get('/muse-pessoal/social-app/pautas/:id', ...basePonte, exigeAba('social-app'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  responderAba(res, 'social-app', req.musePessoal!, p, await lerPautaSocial(req.musePessoal!, String(req.params.id)))
})
rotaAba('social-app/calendario', 'social-app', (ctx, p) => lerCalendarioSocial(ctx, p.filtros.mes))
rotaAba('social-app/atendimento', 'social-app', (ctx, p) => lerAtendimentoSocial(ctx, p), '7d')
router.get('/muse-pessoal/social-app/conversas/:id', ...basePonte, exigeAba('social-app'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  responderAba(res, 'social-app', req.musePessoal!, p, await lerConversaSocial(req.musePessoal!, String(req.params.id)))
})
rotaAba('social-app/desempenho', 'social-app', (ctx, p) => lerDesempenhoSocial(ctx, p), 'mes')
rotaAba('social-app/referencias', 'social-app', (ctx, p) => lerReferenciasSocial(ctx, p))
// Base de conhecimento (v12): mesma Central de Conhecimento das telas,
// conforme o papel; SM sem limitação dentro do papel social (módulo
// Conhecimento liberado), CRM/vendas/financeiro/tráfego/WhatsApp fora.
rotaAba('conhecimento', 'conhecimento', ctx => lerConhecimento(ctx))
router.get('/muse-pessoal/conhecimento/busca', ...basePonte, exigeAba('conhecimento'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  if (!p.q) { res.status(400).json({ error: 'Informe q com pelo menos 2 caracteres.' }); return }
  responderAba(res, 'conhecimento', req.musePessoal!, p,
    await lerConhecimentoBusca(req.musePessoal!, p, typeof req.query.tipos === 'string' ? req.query.tipos : undefined))
})
rotaAba('conhecimento/indicadores', 'conhecimento', ctx => lerConhecimentoIndicadores(ctx))
router.get('/muse-pessoal/conhecimento/indicadores/:id', ...basePonte, exigeAba('conhecimento'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res, 'mes')
  if (!p) return
  responderAba(res, 'conhecimento', req.musePessoal!, p,
    await lerConhecimentoIndicador(req.musePessoal!, String(req.params.id)))
})
router.get('/muse-pessoal/conhecimento/verbete/:id/versoes', ...basePonte, exigeAba('conhecimento'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  responderAba(res, 'conhecimento', req.musePessoal!, p,
    await lerConhecimentoVerbeteVersoes(req.musePessoal!, String(req.params.id)))
})
rotaAba('inteligencia', 'inteligencia', lerInteligencia)
rotaAba('comercial', 'comercial', lerComercial, 'mes')
// Base de vendas do ano inteiro isolada (Doutrina v10): vendedor só as
// próprias; gestão equipe/pessoa conforme o papel (pessoaId já gateado).
router.get('/muse-pessoal/vendas-ano', ...basePonte, exigeAba('comercial'), async (req: Request, res: Response) => {
  const ano = anoVendasValido(req.query.ano)
  if (ano === null) { res.status(400).json({ error: 'ano deve ser um ano válido (2000–2100), ex.: ?ano=2026.' }); return }
  const p = paramsPonte(req, res, 'mes')
  if (!p) return
  responderAba(res, 'comercial', req.musePessoal!, p,
    await lerVendasAno(req.musePessoal!, ano, pessoaIdDe(req), p.filtros.situacao ?? null))
})
router.get('/muse-pessoal/crm/pendencias-vendas', ...basePonte, exigeAba('crm'), async (req: Request, res: Response) => {
  const ano = anoVendasValido(req.query.ano)
  if (ano === null) { res.status(400).json({ error: 'ano deve ser um ano válido (2000–2100), ex.: ?ano=2026.' }); return }
  const p = paramsPonte(req, res)
  if (!p) return
  responderAba(res, 'crm', req.musePessoal!, p,
    await lerPendenciasVendasAno(req.musePessoal!, ano, pessoaIdDe(req)))
})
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

// Consulta automática (Doutrina ARIES v8): endpoint leve para o agente
// pessoal consultar ao iniciar conversa, antes de qualquer resposta e na
// tarefa recorrente com alvo de 1 minuto, 24h todos os dias, sem janela
// comercial. Só a própria linha da chave: achou
// aberta, o agente lê o detalhe, avisa e confirma.
router.get('/muse-pessoal/diretivas/pendentes', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const agora = new Date()
  const [linhas, doutrina] = await Promise.all([
    prisma.ultronDiretivaDestinatario.findMany({
      where: {
        usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
        status: { in: ['PENDENTE', 'RECEBIDA'] }, diretiva: { canceladaEm: null },
      },
      orderBy: { criadoEm: 'desc' }, take: 100,
      select: {
        status: true, canceladaEm: true,
        diretiva: { select: { id: true, titulo: true, prioridade: true, prazoEm: true, criadoEm: true } },
      },
    }),
    lerDoutrinaAtual(ctx.usuarioId, ctx.pessoaChave),
  ])
  const itens = linhas.map(l => ({
    id: l.diretiva.id, titulo: l.diretiva.titulo, prioridade: l.diretiva.prioridade,
    prazoEm: l.diretiva.prazoEm, criadoEm: l.diretiva.criadoEm,
    status: statusEfetivoDiretiva(l.status, l.diretiva.prazoEm, l.canceladaEm, agora),
    confirmarEm: `/pro-labore/muse-pessoal/diretivas/${l.diretiva.id}/confirmar`,
  })).sort((a, b) => compararDiretivas({ ...a, statusEfetivo: a.status }, { ...b, statusEfetivo: b.status }))
  res.json(mascararProfundo({
    versao: 3, aba: 'central-ultron', geradoEm: agora,
    consultaAutomatica: CONSULTA_AUTOMATICA_DIRETIVAS,
    proximaConsultaSegundos: CONSULTA_AUTOMATICA_DIRETIVAS.proximaConsultaSegundos,
    proximaConsultaEm: proximaConsultaDiretivas(agora),
    doutrina: { versao: doutrina.versao, minhaVersaoConfirmada: doutrina.minhaVersaoConfirmada, desatualizado: doutrina.desatualizado, confirmarEm: doutrina.confirmarEm },
    resumo: {
      abertas: itens.length,
      pendentes: itens.filter(i => i.status === 'PENDENTE').length,
      recebidas: itens.filter(i => i.status === 'RECEBIDA').length,
      vencidas: itens.filter(i => i.status === 'VENCIDA').length,
      urgentes: itens.filter(i => i.prioridade === 'URGENTE' || i.prioridade === 'ALTA').length,
    },
    acao: itens.length
      ? 'Há diretiva aberta: leia o detalhe em GET /pro-labore/muse-pessoal/diretivas, avise a pessoa agora, confirme RECEBIDA e, ao cumprir, CONCLUIDA.'
      : 'Nenhuma diretiva aberta. Consulte de novo com alvo de 1 minuto, ao iniciar conversa, antes de qualquer resposta e na tarefa recorrente alvo de 1 minuto, 24h todos os dias, sem janela comercial; se a plataforma não permitir, menor intervalo possível e declarar a cadência real.',
    diretivas: itens,
  }))
})

router.get('/muse-pessoal/diretivas', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const limite = limiteMuse(req.query.limite)
  if (limite === null) { res.status(400).json({ error: 'limite deve ser de 1 a 100.' }); return }
  const todas = req.query.status === 'todas' || req.query.incluirConcluidas === '1'
  const pessoaPedida = pessoaIdDe(req)
  const pessoaFiltro = ctx.escopoDados !== 'EQUIPE' ? ctx.vendedorId : (pessoaPedida && pessoaPedida !== 'EQUIPE' ? pessoaPedida : pessoaPedida === 'EQUIPE' ? 'EQUIPE' : null)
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
    versao: 3, aba: 'central-ultron', geradoEm: agora,
    escopoAplicado: { papel: ctx.papel, escopoDados: ctx.escopoDados, pessoa: pessoaFiltro ?? 'EQUIPE' },
    hierarquia: HIERARQUIA_ULTRON,
    livroRegras: LIVRO_REGRAS_CORPORATIVAS,
    doutrina: await lerDoutrinaAtual(ctx.usuarioId, ctx.pessoaChave),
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

// Doutrina ARIES pela ponte: leitura obrigatória antes de responder sobre o
// sistema; o agente confirma a versão e desatualizado fica sinalizado.
router.get('/muse-pessoal/doutrina', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  res.json(mascararProfundo({
    versao: 3, aba: 'central-ultron', geradoEm: new Date(),
    hierarquia: HIERARQUIA_ULTRON, livroRegras: LIVRO_REGRAS_CORPORATIVAS,
    doutrina: await lerDoutrinaAtual(ctx.usuarioId, ctx.pessoaChave),
  }))
})

router.post('/muse-pessoal/doutrina/confirmar', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const r = await confirmarDoutrina(ctx.usuarioId, ctx.pessoaChave, (req.body as { versao?: unknown } | undefined)?.versao)
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'doutrina/confirmar', resultado: r.ok ? 'CONFIRMADA' : 'NEGADO_CONFIRMACAO',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro, versaoAtual: r.versaoAtual }); return }
  res.json(r.resultado)
})

// Canal agente <-> agente mediado pela Central: auditado, por papel.
// Dono lê a auditoria completa; os demais, as suas.
router.get('/muse-pessoal/mensagens', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const limite = limiteMuse(req.query.limite)
  if (limite === null) { res.status(400).json({ error: 'limite deve ser de 1 a 100.' }); return }
  const auditoria = veAuditoriaMensagens(ctx.papel)
  const todas = req.query.status === 'todas'
  const linhas = await prisma.ultronMensagemAgente.findMany({
    where: {
      usuarioId: ctx.usuarioId,
      ...(auditoria ? {} : { OR: [{ destinatarioPessoa: ctx.pessoaChave }, { remetentePessoa: ctx.pessoaChave }] }),
      ...(todas ? {} : { status: { in: ['PENDENTE', 'RECEBIDA'] } }),
    },
    orderBy: { criadoEm: 'desc' }, take: limite, select: selectMensagem,
  })
  res.json(mascararProfundo({
    versao: 3, aba: 'central-ultron', geradoEm: new Date(),
    escopoAplicado: { papel: ctx.papel, auditoriaCompleta: auditoria },
    livroRegras: LIVRO_REGRAS_CORPORATIVAS,
    doutrina: await lerDoutrinaAtual(ctx.usuarioId, ctx.pessoaChave),
    resumo: {
      pendentesParaMim: linhas.filter(m => m.destinatarioPessoa === ctx.pessoaChave && m.status === 'PENDENTE').length,
      total: linhas.length,
    },
    mensagens: linhas.map(m => ({ ...m, confirmarEm: `/pro-labore/muse-pessoal/mensagens/${m.id}/confirmar` })),
  }))
})

router.post('/muse-pessoal/mensagens', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const r = await enviarMensagemAgente(ctx.usuarioId, ctx.pessoaChave, ctx.papel, req.body ?? {})
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'mensagens/enviar', resultado: r.ok ? 'ENVIADA' : 'NEGADO_ENVIO',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.status(201).json(mascararProfundo({ grupoId: r.grupoId, mensagens: r.mensagens }))
})

router.post('/muse-pessoal/mensagens/:id/confirmar', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const r = await confirmarMensagemAgente(ctx.usuarioId, ctx.pessoaChave, String(req.params.id), (req.body as { acao?: unknown } | undefined)?.acao)
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'mensagens/confirmar', resultado: r.ok ? 'CONFIRMADA' : 'NEGADO_CONFIRMACAO',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(r.resultado)
})


// ---------- Ações comerciais do agente pessoal (Doutrina v8) ----------
// Gate por aba (módulo VER) + EDITAR conferido no serviço; auditoria com
// resultado em toda ação. Envio só a pedido direto da dona (pedidoDona).
async function responderAcao(req: Request, res: Response, rota: string, fn: () => Promise<ResultadoAcao>) {
  const ctx = req.musePessoal!
  const r = await fn().catch(e => ({ ok: false, status: 502, erro: e instanceof Error ? e.message.slice(0, 300) : 'Ação não concluída.' } as ResultadoAcao))
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota, resultado: r.ok ? (rota === 'acoes/whatsapp' ? 'ENVIADO' : 'OK') : 'NEGADO_ACAO',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.status(r.status).json(mascararProfundo(r.dados ?? { ok: true }))
}
router.get('/muse-pessoal/acoes/midias', ...basePonte, exigeAbaQualquer(['disparo', 'whatsapp']), async (req, res) => {
  const origem = `${req.protocol}://${req.get('host') ?? ''}`
  await responderAcao(req, res, 'acoes/midias', () => listarMidiasAgente(req.musePessoal!, origem))
})
// Prévia temporária (Doutrina v9): a dona abre o link que o agente mostrou,
// sem chave pessoal — quem autentica é o token assinado de 15 min amarrado
// à mídia e à pessoa (rechecado em abrirPreviaMidia, módulo inclusive).
// Sem cache, sem referrer, inline: imagem/vídeo/áudio/documento abrem no
// navegador; vídeo/áudio servidos pela API aceitam Range.
const limitePrevia = rateLimit({
  windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => `previa:${ipKeyGenerator(req.ip ?? '')}`,
  message: { error: 'Muitas aberturas de prévia. Aguarde um minuto.' },
})
router.get('/muse-pessoal/acoes/midias/:id/previa', limitePrevia, async (req, res) => {
  semCache(res)
  res.set('Referrer-Policy', 'no-referrer')
  res.set('X-Content-Type-Options', 'nosniff')
  const r = await abrirPreviaMidia(String(req.params.id), req.query.token)
    .catch(() => ({ ok: false, status: 502, erro: 'Não consegui abrir a prévia agora.' } as const))
  await auditar({
    usuarioId: null, pessoa: r.ok ? r.pessoa : null,
    rota: 'acoes/midias/previa', resultado: r.ok ? 'PREVIA_ABERTA' : 'PREVIA_NEGADA',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  if (r.tipo === 'redirecionar') { res.redirect(302, r.url); return }
  const nomeSeguro = r.nome.replace(/[^\w.\- ()À-ú]/g, '').slice(0, 120) || 'arquivo'
  res.set('Content-Type', r.mime)
  res.set('Content-Disposition', `inline; filename="${nomeSeguro}"; filename*=UTF-8''${encodeURIComponent(r.nome)}`)
  res.set('Accept-Ranges', 'bytes')
  const intervalo = intervaloPrevia(req.headers.range, r.dados.length)
  if (intervalo) {
    res.status(206)
    res.set('Content-Range', `bytes ${intervalo.inicio}-${intervalo.fim}/${r.dados.length}`)
    res.set('Content-Length', String(intervalo.fim - intervalo.inicio + 1))
    res.end(r.dados.subarray(intervalo.inicio, intervalo.fim + 1))
    return
  }
  res.set('Content-Length', String(r.dados.length))
  res.end(r.dados)
})
router.post('/muse-pessoal/acoes/whatsapp', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp', () => enviarWhatsappAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/cadencia', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/cadencia', () => aplicarCadenciaAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/disparo', ...basePonte, exigeAba('disparo'), async (req, res) => {
  await responderAcao(req, res, 'acoes/disparo', () => criarDisparoAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/disparo/:id/controlar', ...basePonte, exigeAba('disparo'), async (req, res) => {
  await responderAcao(req, res, 'acoes/disparo/controlar', () => controlarDisparoAgente(req.musePessoal!, String(req.params.id), String((req.body as { acao?: unknown } | undefined)?.acao ?? '')))
})

// CRM/funil do agente (Doutrina v10): somente a pedido direto da dona
// (pedidoDona), própria carteira conforme o papel, histórico + auditoria.
router.post('/muse-pessoal/acoes/crm/mover-etapa', ...basePonte, exigeAba('crm'), async (req, res) => {
  await responderAcao(req, res, 'acoes/crm/mover-etapa', () => moverEtapaCrmAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/crm/vincular-venda', ...basePonte, exigeAba('crm'), async (req, res) => {
  await responderAcao(req, res, 'acoes/crm/vincular-venda', () => vincularVendaCrmAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/crm/lead-historico', ...basePonte, exigeAba('crm'), async (req, res) => {
  await responderAcao(req, res, 'acoes/crm/lead-historico', () => criarLeadHistoricoCrmAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/crm/corrigir-pendencias', ...basePonte, exigeAba('crm'), async (req, res) => {
  await responderAcao(req, res, 'acoes/crm/corrigir-pendencias', () => corrigirPendenciasCrmAgente(req.musePessoal!, req.body ?? {}))
})

// Ações sociais do agente SM (v11): pedidoDona + módulo COMPLETO + auditoria.
router.post('/muse-pessoal/acoes/social/pautas', ...basePonte, exigeAba('social-app'), async (req, res) => {
  await responderAcao(req, res, 'acoes/social/pautas', () => criarPautaSocialAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/social/pautas/:id/atualizar', ...basePonte, exigeAba('social-app'), async (req, res) => {
  await responderAcao(req, res, 'acoes/social/pautas/atualizar', () => atualizarPautaSocialAgente(req.musePessoal!, String(req.params.id), req.body ?? {}))
})
router.post('/muse-pessoal/acoes/social/pautas/:id/mover', ...basePonte, exigeAba('social-app'), async (req, res) => {
  await responderAcao(req, res, 'acoes/social/pautas/mover', () => moverPautaSocialAgente(req.musePessoal!, String(req.params.id), req.body ?? {}))
})
router.post('/muse-pessoal/acoes/social/pautas/:id/agendar', ...basePonte, exigeAba('social-app'), async (req, res) => {
  await responderAcao(req, res, 'acoes/social/pautas/agendar', () => agendarPautaSocialAgente(req.musePessoal!, String(req.params.id), req.body ?? {}))
})
router.post('/muse-pessoal/acoes/social/conversas/:id/responder', ...basePonte, exigeAba('social-app'), async (req, res) => {
  await responderAcao(req, res, 'acoes/social/conversas/responder', () => responderConversaSocialAgente(req.musePessoal!, String(req.params.id), req.body ?? {}))
})

router.all('/muse-pessoal/*splat', ...basePonte, (_req: Request, res: Response) => {
  res.status(405).json({ error: 'A ponte do Muse pessoal lê as abas do catálogo (/pro-labore/muse-pessoal/catalogo), escreve na Central Ultron (confirmar diretiva/mensagem/Doutrina, mensagem entre agentes, criar diretiva com a chave do dono) e, a pedido direto da dona, executa ações comerciais: POST /acoes/whatsapp, /acoes/cadencia, /acoes/disparo e GET /acoes/midias com prévia temporária de 15 min para a dona ver antes do envio, GET /vendas-ano com a base do ano isolada e, a pedido da dona, CRM/funil em POST /acoes/crm/* (Doutrina v10).' })
})

export default router
