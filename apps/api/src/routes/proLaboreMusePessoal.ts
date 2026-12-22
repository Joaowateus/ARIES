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
import { Router, Request, Response, NextFunction, urlencoded } from 'express'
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
  ABAS_MUSE, acessoAbaMuse, decodificarCursorMuse, limiteMuse, mascararNome, pessoaIdPermitido, resolverPeriodoMuse,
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
  CATEGORIAS_APRENDIZADO, JANELA_ANTI_REPETICAO_MINUTOS, LIMITE_APRENDIZADOS_DIA,
  LIMITE_GRUPOS_MENSAGEM_AGENTE_HORA, LIMITE_MENSAGENS_AGENTE_HORA, TIPOS_MENSAGEM_AGENTE,
  VISIBILIDADES_APRENDIZADO, opcoesAlvoMensagem, podeAprovarAprendizado, podeVerAprendizado,
  validarAprendizadoAgente, podeArquivarVencida, CARENCIA_ARQUIVAR_VENCIDA_HORAS, type EntradaAprendizadoAgente,
} from '../lib/centralUltron'
import { randomUUID } from 'node:crypto'
import { falarComoAgente, falasNovas, marcarEscuta, pendentesDoUltron, ultimasDaSala } from '../lib/salaAoVivo'
import { REGRA_SALA, TIPO_SALA, agenteValido, podeUsarSala, salaLigada, validarTextoSala } from '../lib/salaAoVivoRegras'
import { exigeSalaLigada } from './proLaboreSala'
import { openApiPonteMuse } from '../lib/musePessoalOpenApi'
import { abrirPreviaMidia, aplicarCadenciaAgente, controlarDisparoAgente, corrigirPendenciasCrmAgente, criarDisparoAgente, criarLeadHistoricoCrmAgente, sanearWhatsappAgente, aprovarEnvioWhatsappAgente, enviarWhatsappAgente, listarMidiasAgente, moverEtapaCrmAgente, vincularVendaCrmAgente, ativarTodosRespostaAutomaticaAgente, definirPoliticaRespostaAutomaticaAgente, killSwitchRespostaAutomaticaAgente, responderAutomaticoWhatsappAgente, statusRespostaAutomaticaAgente, registrarMotorRespostaAutomaticaAgente, concluirMotorRespostaAutomaticaAgente, type ResultadoAcao } from '../lib/musePessoalAcoes'
import { anoVendasValido } from '../lib/musePessoalCrm'
import { assumirFilaVendedorAgente, listarFilaVendedorAgente, registrarLeadMotorAgente, resolverFilaVendedorAgente } from '../lib/leadCrmMotor'
import { carregarPermissoes, vendedorDoMembro } from '../lib/smAcesso'
import {
  agendarPautaSocialAgente, criarPautaSocialAgente, lerAtendimentoSocial, lerCalendarioSocial,
  lerConversaSocial, lerDesempenhoSocial, lerPautaSocial, lerPautasSocial, lerReferenciasSocial,
  lerSocialApp, atualizarPautaSocialAgente, moverPautaSocialAgente, niveisPonteSM, responderConversaSocialAgente,
} from '../lib/musePessoalSocial'
import { intervaloPrevia } from '../lib/musePessoalPreviaMidia'
import { abrirPreviaConversa, decodificarCursorHistorico, lerEventosPonte } from '../lib/ponteEventos'
import {
  lerConhecimento, lerConhecimentoBusca, lerConhecimentoIndicador,
  lerConhecimentoIndicadores, lerConhecimentoVerbeteVersoes,
} from '../lib/musePessoalConhecimento'
import {
  atualizarStatusTwilioSinal, consultarLigacaoSinal, definirKillSwitchLigacaoSinal,
  depsLigacaoSinalPadrao, dispararLigacaoSinal, reivindicarLigacaoMotor,
  heartbeatLigacaoMotor, reportarLigacaoMotor, statusLigacaoSinal,
} from '../lib/ligacaoSinal'
import {
  TWIML_LIGACAO_SINAL, assinaturaTwilioValida, configTwilio, tokenWebhookValido,
} from '../lib/ligacaoSinalRegras'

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
      arquivadas: d.destinatarios.filter(x => x.status === 'ARQUIVADA').length,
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
    select: { id: true, status: true, recebidaEm: true, concluidaEm: true, diretiva: { select: { canceladaEm: true, prazoEm: true } } },
  })
  if (!linha) return { ok: false as const, status: 404, erro: 'Diretiva não encontrada para você.' }
  if (linha.diretiva.canceladaEm) return { ok: false as const, status: 409, erro: 'Esta diretiva foi cancelada.' }
  const novo = transicaoConfirmacao(linha.status, String(acao ?? ''))
  if (!novo) return { ok: false as const, status: 409, erro: 'Confirmação inválida para o status atual (use RECEBIDA ou CONCLUIDA).' }
  const agora = new Date()
  // Idempotente: repetir confirmação devolve o estado/timestamps originais.
  if (novo === linha.status) {
    return { ok: true as const, resultado: {
      diretivaId, status: statusEfetivoDiretiva(linha.status, linha.diretiva.prazoEm, null, agora),
      recebidaEm: linha.recebidaEm, concluidaEm: linha.concluidaEm, idempotente: true,
    } }
  }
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
        usuarioId: c.usuarioId, tipo: { not: TIPO_SALA }, // a sala ao vivo tem tela própria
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
  const [agentesDestinatarios, aprendizados] = await Promise.all([
    listarAgentesDestinatarios(c.usuarioId, c.pessoa, c.papel),
    listarAprendizados(c.usuarioId, c.papel, c.pessoa, { limite: 100 }),
  ])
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
    agentes: agentesDestinatarios.agentes,
    opcoesAlvoMensagem: agentesDestinatarios.opcoesAlvo,
    tiposMensagem: agentesDestinatarios.tiposMensagem,
    aprendizados: aprendizados.map(a => dtoAprendizado(a, nomes, c.papel, c.pessoa)),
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
  id: true, grupoId: true, conversaId: true, remetentePessoa: true, remetentePapel: true, destinatarioPessoa: true,
  alvoTipo: true, tipo: true, assunto: true, mensagem: true, prioridade: true, emRespostaAId: true,
  aprendizadoId: true, status: true, recebidaEm: true, concluidaEm: true, criadoEm: true,
} as const
type MensagemLinha = {
  id: string; grupoId: string; conversaId: string | null; remetentePessoa: string; remetentePapel: string; destinatarioPessoa: string
  alvoTipo: string; tipo: string; assunto: string; mensagem: string; prioridade: string; emRespostaAId: string | null
  aprendizadoId: string | null; status: string; recebidaEm: Date | null; concluidaEm: Date | null; criadoEm: Date
}
const NOMES_SALA: Record<string, string> = { JOAO: 'João (sala ao vivo)', CLAUDE: 'Claude (sala ao vivo)', ULTRON: 'Ultron (sala ao vivo)', [TIPO_SALA]: 'Sala ao vivo' }
const dtoMensagem = (m: MensagemLinha, nomes: Map<string, string>) => ({
  ...m,
  conversaId: m.conversaId ?? m.grupoId,
  remetenteNome: m.remetentePessoa === 'EQUIPE' ? 'Agente do dono (Ultron)' : nomes.get(m.remetentePessoa) ?? NOMES_SALA[m.remetentePessoa] ?? 'Agente da equipe',
  destinatarioNome: m.destinatarioPessoa === 'EQUIPE' ? 'Agente do dono (Ultron)' : nomes.get(m.destinatarioPessoa) ?? NOMES_SALA[m.destinatarioPessoa] ?? 'Agente da equipe',
  responderEm: `/pro-labore/muse-pessoal/mensagens/${m.id}/responder`,
  confirmarEm: `/pro-labore/muse-pessoal/mensagens/${m.id}/confirmar`,
  conversaEm: `/pro-labore/muse-pessoal/mensagens/conversas/${m.conversaId ?? m.grupoId}`,
})

const selectAprendizado = {
  id: true, autorPessoa: true, autorPapel: true, categoria: true, titulo: true, conteudo: true,
  palavrasChave: true, visibilidade: true, status: true, fonteMensagemId: true, conversaId: true,
  optIn: true, semPii: true, aprovadoPorPessoa: true, aprovadoPorPapel: true, aprovadoEm: true,
  criadoEm: true, atualizadoEm: true,
} as const
type AprendizadoLinha = {
  id: string; autorPessoa: string; autorPapel: string; categoria: string; titulo: string; conteudo: string
  palavrasChave: string[]; visibilidade: string; status: string; fonteMensagemId: string | null; conversaId: string | null
  optIn: boolean; semPii: boolean; aprovadoPorPessoa: string | null; aprovadoPorPapel: string | null; aprovadoEm: Date | null
  criadoEm: Date; atualizadoEm: Date
}
const dtoAprendizado = (a: AprendizadoLinha, nomes: Map<string, string>, papel: string, pessoa: string) => ({
  ...a,
  autorNome: a.autorPessoa === 'EQUIPE' ? 'Agente do dono (Ultron)' : nomes.get(a.autorPessoa) ?? 'Agente da equipe',
  podeAprovar: podeAprovarAprendizado(papel, pessoa, a),
  aprovarEm: `/pro-labore/muse-pessoal/aprendizados/${a.id}/aprovar`,
})

async function nomesEquipe(usuarioId: string) {
  const pessoas = await prisma.vendedor.findMany({ where: { usuarioId }, select: { id: true, nome: true } })
  return new Map(pessoas.map(p => [p.id, p.nome]))
}

/**
 * Destinatários/opções do canal (v13): quem tem agente na operação, papel,
 * se está conectado (chave ativa), versão da Doutrina confirmada e o que o
 * papel de quem pergunta pode enviar. Nome mascarado na ponte (P1); na tela
 * da Central, nome completo da própria equipe.
 */
async function listarAgentesDestinatarios(
  usuarioId: string, euPessoa: string, euPapel: string,
  opcoes: { mascararNomes?: boolean; somenteConectados?: boolean; papelFiltro?: string | null } = {},
) {
  const agora = new Date()
  const [equipe, tokens, confirmacoes, sm, doutrina] = await Promise.all([
    prisma.vendedor.findMany({
      where: { usuarioId, ativo: true },
      select: { id: true, nome: true, papel: true, funcao: true }, orderBy: { nome: 'asc' },
    }),
    prisma.musePessoalToken.findMany({
      where: { usuarioId, revogadoEm: null, expiraEm: { gt: agora } },
      select: { pessoa: true, papel: true, ultimoUsoEm: true },
    }),
    prisma.ultronDoutrinaConfirmacao.findMany({
      where: { usuarioId }, select: { pessoa: true, versao: true, confirmadaEm: true },
    }),
    prisma.smMembro.findFirst({ where: { usuarioId, ativo: true }, select: { vendedorId: true } }).catch(() => null),
    lerDoutrinaAtual(usuarioId, euPessoa),
  ])
  const conectados = new Set(tokens.map(t => t.pessoa))
  const papelToken = new Map(tokens.map(t => [t.pessoa, t.papel]))
  const ultimoUso = new Map<string, Date | null>()
  for (const t of tokens) {
    const atual = ultimoUso.get(t.pessoa)
    if (!atual || (t.ultimoUsoEm && t.ultimoUsoEm > atual)) ultimoUso.set(t.pessoa, t.ultimoUsoEm)
  }
  const confirmada = new Map(confirmacoes.map(c => [c.pessoa, c]))
  const nome = (n: string) => (opcoes.mascararNomes ? mascararNome(n) ?? 'Agente da equipe' : n)
  const montar = (pessoaId: string, nomePessoa: string, papel: string, funcao: string | null) => {
    const conf = confirmada.get(pessoaId)
    const ehEu = pessoaId === euPessoa
    return {
      pessoaId, id: pessoaId, nome: nome(nomePessoa), papel, funcao,
      ehEu, conectado: conectados.has(pessoaId), ultimoUsoEm: ultimoUso.get(pessoaId) ?? null,
      doutrinaVersaoConfirmada: conf?.versao ?? null,
      doutrinaDesatualizada: doutrinaDesatualizada(conf?.versao, doutrina.versao),
      podeReceber: !ehEu,
      enviarPara: ehEu ? null : { alvoTipo: 'PESSOA', pessoaId },
    }
  }
  let agentes = [
    montar('EQUIPE', 'Agente do dono (Ultron)', 'DONO', null),
    ...equipe.map(v => montar(
      v.id, v.nome,
      sm?.vendedorId === v.id || papelToken.get(v.id) === 'SOCIAL_MEDIA' ? 'SOCIAL_MEDIA' : v.papel,
      v.funcao,
    )),
  ]
  if (opcoes.somenteConectados) agentes = agentes.filter(a => a.conectado || a.ehEu)
  if (opcoes.papelFiltro) agentes = agentes.filter(a => a.papel === opcoes.papelFiltro)
  return {
    eu: { pessoaId: euPessoa, papel: euPapel },
    doutrinaVersaoAtual: doutrina.versao,
    opcoesAlvo: opcoesAlvoMensagem(euPapel),
    tiposMensagem: [...TIPOS_MENSAGEM_AGENTE],
    categoriasAprendizado: [...CATEGORIAS_APRENDIZADO],
    visibilidadesAprendizado: [...VISIBILIDADES_APRENDIZADO],
    comoEnviar: 'Escolha um agente e POST /pro-labore/muse-pessoal/mensagens com {assunto, mensagem, tipo, alvoTipo:"PESSOA", pessoaId}. Equipe/todos só supervisor/dono. Resposta: POST /mensagens/:id/responder mantém a conversaId.',
    resumo: {
      total: agentes.length,
      conectados: agentes.filter(a => a.conectado).length,
      desatualizados: agentes.filter(a => a.doutrinaDesatualizada).length,
    },
    agentes,
  }
}

/** Aprendizado opt-in sem PII (v13): nasce PARA_REVISAR, com teto diário e anti-duplicado. */
async function registrarAprendizadoAgente(
  usuarioId: string, autorPessoa: string, autorPapel: string,
  dados: EntradaAprendizadoAgente, cliente: typeof prisma = prisma,
): Promise<{ ok: true; aprendizado: AprendizadoLinha } | { ok: false; status: number; erro: string }> {
  let conversaId = dados.conversaId
  if (dados.fonteMensagemId) {
    const fonte = await cliente.ultronMensagemAgente.findFirst({
      where: { id: dados.fonteMensagemId, usuarioId }, select: selectMensagem,
    })
    if (!fonte) return { ok: false, status: 404, erro: 'Mensagem fonte do aprendizado não encontrada nesta loja.' }
    if (autorPapel !== 'DONO' && fonte.remetentePessoa !== autorPessoa && fonte.destinatarioPessoa !== autorPessoa) {
      return { ok: false, status: 403, erro: 'Você só registra aprendizado a partir de conversa do seu agente.' }
    }
    conversaId = conversaId ?? fonte.conversaId ?? fonte.grupoId
  }
  const desde = new Date(Date.now() - DIA)
  const [hoje, duplicado] = await Promise.all([
    cliente.ultronAprendizadoAgente.count({ where: { usuarioId, autorPessoa, criadoEm: { gte: desde } } }),
    cliente.ultronAprendizadoAgente.findFirst({
      where: { usuarioId, autorPessoa, titulo: dados.titulo, conteudo: dados.conteudo, criadoEm: { gte: desde } },
      select: { id: true },
    }),
  ])
  if (hoje >= LIMITE_APRENDIZADOS_DIA) return { ok: false, status: 429, erro: `Limite de ${LIMITE_APRENDIZADOS_DIA} aprendizados por dia atingido. Revise os pendentes antes de registrar mais.` }
  if (duplicado) return { ok: false, status: 409, erro: 'Este aprendizado já foi registrado nas últimas 24h.' }
  const aprendizado = await cliente.ultronAprendizadoAgente.create({
    data: {
      usuarioId, autorPessoa, autorPapel, categoria: dados.categoria, titulo: dados.titulo,
      conteudo: dados.conteudo, palavrasChave: dados.palavrasChave, visibilidade: dados.visibilidade,
      status: 'PARA_REVISAR', fonteMensagemId: dados.fonteMensagemId, conversaId, optIn: true, semPii: true,
    },
    select: selectAprendizado,
  })
  return { ok: true, aprendizado }
}

async function enviarMensagemAgente(
  usuarioId: string, remetentePessoa: string, remetentePapel: string, corpo: unknown,
): Promise<{ ok: true; grupoId: string; conversaId: string; mensagens: MensagemLinha[]; aprendizado: AprendizadoLinha | null } | { ok: false; status: number; erro: string }> {
  const v = validarMensagemAgente(corpo)
  if (!v.ok) return { ok: false, status: 400, erro: v.erro }
  if (!podeEnviarMensagemAgente(remetentePapel, v.dados.alvoTipo)) {
    return { ok: false, status: 403, erro: 'Seu papel envia mensagem de agente só para uma pessoa. Equipe/todos é supervisor ou dono. Veja GET /agentes/destinatarios.' }
  }
  // Resposta amarrada: só responde conversa do próprio agente (dono audita
  // tudo), sempre para a outra ponta e herdando a conversaId original.
  let conversaId = v.dados.conversaId
  let pessoaId = v.dados.pessoaId
  if (v.dados.emRespostaAId) {
    const original = await prisma.ultronMensagemAgente.findFirst({
      where: { id: v.dados.emRespostaAId, usuarioId }, select: selectMensagem,
    })
    if (!original) return { ok: false, status: 404, erro: 'Mensagem original não encontrada nesta loja.' }
    const envolvido = original.remetentePessoa === remetentePessoa || original.destinatarioPessoa === remetentePessoa
    if (!envolvido && remetentePapel !== 'DONO') return { ok: false, status: 403, erro: 'Você só responde mensagem do seu agente.' }
    if (v.dados.alvoTipo !== 'PESSOA') return { ok: false, status: 400, erro: 'Resposta vai para uma pessoa: alvoTipo deve ser PESSOA.' }
    const outraPonta = original.destinatarioPessoa === remetentePessoa ? original.remetentePessoa
      : original.remetentePessoa === remetentePessoa ? original.destinatarioPessoa
      : original.remetentePessoa
    if (pessoaId && pessoaId !== outraPonta) return { ok: false, status: 400, erro: 'Resposta deve ir para a outra ponta da conversa original.' }
    pessoaId = outraPonta
    conversaId = original.conversaId ?? original.grupoId
  } else if (conversaId) {
    const existente = await prisma.ultronMensagemAgente.findFirst({
      where: { usuarioId, OR: [{ conversaId }, { grupoId: conversaId }] },
      orderBy: { criadoEm: 'asc' }, select: selectMensagem,
    })
    if (!existente) return { ok: false, status: 404, erro: 'Conversa não encontrada nesta loja.' }
    const envolvido = existente.remetentePessoa === remetentePessoa || existente.destinatarioPessoa === remetentePessoa
    if (!envolvido && remetentePapel !== 'DONO') return { ok: false, status: 403, erro: 'Você só continua conversa do seu agente.' }
    conversaId = existente.conversaId ?? existente.grupoId
  }
  const equipe = await prisma.vendedor.findMany({ where: { usuarioId, ativo: true }, select: { id: true } })
  const pessoas = destinatariosDoAlvo(v.dados.alvoTipo, pessoaId, equipe.map(x => x.id))
    .filter(pessoa => pessoa !== remetentePessoa)
  if (v.dados.alvoTipo === 'PESSOA' && pessoaId !== 'EQUIPE' && !equipe.some(x => x.id === pessoaId)) {
    return { ok: false, status: 404, erro: 'Pessoa não encontrada na equipe ativa desta loja. Liste opções em GET /agentes/destinatarios.' }
  }
  if (!pessoas.length) return { ok: false, status: 400, erro: 'Nenhum destinatário válido (não dá para mandar para o próprio agente).' }
  // Anti-spam: teto por remetente/hora (gestão tem teto maior) e mesma
  // mensagem para o mesmo destinatário dentro da janela é repetição.
  const agora = new Date()
  const desdeHora = new Date(agora.getTime() - 3600e3)
  const fator = remetentePapel === 'DONO' ? 4 : remetentePapel === 'SUPERVISOR' ? 2 : 1
  const [recentes, repetida] = await Promise.all([
    prisma.ultronMensagemAgente.findMany({
      where: { usuarioId, remetentePessoa, criadoEm: { gte: desdeHora } }, select: { grupoId: true },
    }),
    prisma.ultronMensagemAgente.findFirst({
      where: {
        usuarioId, remetentePessoa, destinatarioPessoa: { in: pessoas },
        assunto: v.dados.assunto, mensagem: v.dados.mensagem, tipo: v.dados.tipo,
        criadoEm: { gte: new Date(agora.getTime() - JANELA_ANTI_REPETICAO_MINUTOS * 60e3) },
      },
      select: { id: true },
    }),
  ])
  if (recentes.length + pessoas.length > LIMITE_MENSAGENS_AGENTE_HORA * fator
    || new Set(recentes.map(r => r.grupoId)).size >= LIMITE_GRUPOS_MENSAGEM_AGENTE_HORA * fator) {
    return { ok: false, status: 429, erro: 'Limite anti-spam do canal entre agentes atingido nesta hora. Aguarde e priorize o que importa.' }
  }
  if (repetida) return { ok: false, status: 409, erro: `Mesma mensagem já enviada a esse destinatário há menos de ${JANELA_ANTI_REPETICAO_MINUTOS} minutos (anti-repetição).` }
  const grupoId = randomUUID()
  conversaId = conversaId ?? grupoId
  const resultado = await prisma.$transaction(async tx => {
    let aprendizado: AprendizadoLinha | null = null
    if (v.dados.aprendizado) {
      const r = await registrarAprendizadoAgente(
        usuarioId, remetentePessoa, remetentePapel,
        { ...v.dados.aprendizado, conversaId: v.dados.aprendizado.conversaId ?? conversaId },
        tx as unknown as typeof prisma,
      )
      if (!r.ok) throw Object.assign(new Error(r.erro), { statusHttp: r.status })
      aprendizado = r.aprendizado
    }
    await tx.ultronMensagemAgente.createMany({
      data: pessoas.map(destinatarioPessoa => ({
        grupoId, conversaId, usuarioId, remetentePessoa, remetentePapel, destinatarioPessoa,
        alvoTipo: v.dados.alvoTipo, tipo: v.dados.tipo, assunto: v.dados.assunto, mensagem: v.dados.mensagem,
        prioridade: v.dados.prioridade, emRespostaAId: v.dados.emRespostaAId,
        aprendizadoId: aprendizado?.id ?? null,
      })),
    })
    const mensagens = await tx.ultronMensagemAgente.findMany({
      where: { grupoId, usuarioId }, orderBy: { criadoEm: 'asc' }, select: selectMensagem,
    })
    return { mensagens, aprendizado }
  }).catch((e: unknown) => {
    const status = (e as { statusHttp?: number })?.statusHttp
    if (status) return { erro: e instanceof Error ? e.message : 'Aprendizado recusado.', status }
    throw e
  })
  if ('erro' in resultado) return { ok: false, status: resultado.status, erro: resultado.erro }
  return { ok: true, grupoId, conversaId, mensagens: resultado.mensagens, aprendizado: resultado.aprendizado }
}

async function confirmarMensagemAgente(usuarioId: string, pessoa: string, mensagemId: string, acao: unknown) {
  const linha = await prisma.ultronMensagemAgente.findFirst({
    where: { id: mensagemId, usuarioId, destinatarioPessoa: pessoa },
    select: { id: true, status: true, recebidaEm: true, concluidaEm: true, conversaId: true, grupoId: true },
  })
  if (!linha) return { ok: false as const, status: 404, erro: 'Mensagem não encontrada para o seu agente.' }
  const novo = transicaoConfirmacao(linha.status, String(acao ?? ''))
  if (!novo) return { ok: false as const, status: 409, erro: 'Confirmação inválida para o status atual (use RECEBIDA ou CONCLUIDA).' }
  const agora = new Date()
  if (novo === linha.status) {
    return { ok: true as const, resultado: {
      id: linha.id, status: linha.status, recebidaEm: linha.recebidaEm, concluidaEm: linha.concluidaEm,
      conversaId: linha.conversaId ?? linha.grupoId, grupoId: linha.grupoId, idempotente: true,
    } }
  }
  const atualizada = await prisma.ultronMensagemAgente.update({
    where: { id: linha.id },
    data: novo === 'RECEBIDA' ? { status: novo, recebidaEm: agora } : { status: novo, concluidaEm: agora, recebidaEm: linha.status === 'PENDENTE' ? agora : undefined },
    select: { id: true, status: true, recebidaEm: true, concluidaEm: true, conversaId: true, grupoId: true },
  })
  return { ok: true as const, resultado: { ...atualizada, conversaId: atualizada.conversaId ?? atualizada.grupoId } }
}

async function listarAprendizados(
  usuarioId: string, papel: string, pessoa: string,
  filtros: { status?: string | null; categoria?: string | null; q?: string | null; limite: number },
) {
  const linhas = await prisma.ultronAprendizadoAgente.findMany({
    where: {
      usuarioId,
      ...(filtros.status && filtros.status !== 'todas' ? { status: filtros.status } : {}),
      ...(filtros.categoria ? { categoria: filtros.categoria } : {}),
      ...(filtros.q ? {
        OR: [
          { titulo: { contains: filtros.q, mode: 'insensitive' as const } },
          { conteudo: { contains: filtros.q, mode: 'insensitive' as const } },
          { palavrasChave: { has: filtros.q.toLowerCase() } },
        ],
      } : {}),
    },
    orderBy: { criadoEm: 'desc' }, take: 300, select: selectAprendizado,
  })
  return linhas.filter(a => podeVerAprendizado(papel, pessoa, a)).slice(0, filtros.limite)
}

async function decidirAprendizado(
  usuarioId: string, papel: string, pessoa: string, id: string, acao: 'APROVAR' | 'ARQUIVAR',
) {
  const atual = await prisma.ultronAprendizadoAgente.findFirst({
    where: { id, usuarioId }, select: selectAprendizado,
  })
  if (!atual) return { ok: false as const, status: 404, erro: 'Aprendizado não encontrado.' }
  if (acao === 'APROVAR') {
    if (!podeAprovarAprendizado(papel, pessoa, atual)) {
      return { ok: false as const, status: 403, erro: 'Aprovar aprendizado é da gestão (dono/supervisor) e só de item PARA_REVISAR; autor não aprova o próprio.' }
    }
    const aprovado = await prisma.ultronAprendizadoAgente.update({
      where: { id: atual.id },
      data: { status: 'APROVADO', aprovadoPorPessoa: pessoa, aprovadoPorPapel: papel, aprovadoEm: new Date() },
      select: selectAprendizado,
    })
    return { ok: true as const, aprendizado: aprovado }
  }
  if (papel !== 'DONO' && papel !== 'SUPERVISOR' && atual.autorPessoa !== pessoa) {
    return { ok: false as const, status: 403, erro: 'Você só arquiva aprendizado seu; gestão arquiva qualquer um.' }
  }
  const arquivado = await prisma.ultronAprendizadoAgente.update({
    where: { id: atual.id }, data: { status: 'ARQUIVADO' }, select: selectAprendizado,
  })
  return { ok: true as const, aprendizado: arquivado }
}

/** Resposta clara (v13): assunto/tipo padrão, mesma conversa, outra ponta. */
async function responderMensagemAgente(usuarioId: string, pessoa: string, papel: string, mensagemId: string, corpo: unknown) {
  const original = await prisma.ultronMensagemAgente.findFirst({
    where: { id: mensagemId, usuarioId }, select: selectMensagem,
  })
  if (!original) return { ok: false as const, status: 404, erro: 'Mensagem original não encontrada nesta loja.' }
  const b = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>
  const outraPonta = original.destinatarioPessoa === pessoa ? original.remetentePessoa
    : original.remetentePessoa === pessoa ? original.destinatarioPessoa
    : original.remetentePessoa
  const assuntoBase = typeof b.assunto === 'string' && b.assunto.trim() ? b.assunto.trim() : `Re: ${original.assunto}`
  return enviarMensagemAgente(usuarioId, pessoa, papel, {
    ...b,
    assunto: assuntoBase.slice(0, 140),
    tipo: typeof b.tipo === 'string' && b.tipo.trim() ? b.tipo : 'RESPOSTA',
    alvoTipo: 'PESSOA', pessoaId: outraPonta, emRespostaAId: original.id,
    conversaId: original.conversaId ?? original.grupoId,
  })
}

// Sessão: enviar ao agente de pessoa/equipe e confirmar as recebidas. A
// lista/auditoria vai no GET /central-ultron (dono vê todas; demais, as suas).
router.post(['/central-ultron/mensagens', '/sm/central-ultron/mensagens'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await enviarMensagemAgente(c.usuarioId, c.pessoa, c.papel, req.body ?? {})
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  const nomes = await nomesEquipe(c.usuarioId)
  res.status(201).json({
    grupoId: r.grupoId, conversaId: r.conversaId,
    mensagens: r.mensagens.map(m => dtoMensagem(m, nomes)),
    aprendizado: r.aprendizado ? dtoAprendizado(r.aprendizado, nomes, c.papel, c.pessoa) : null,
  })
})

router.post(['/central-ultron/mensagens/:id/responder', '/sm/central-ultron/mensagens/:id/responder'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await responderMensagemAgente(c.usuarioId, c.pessoa, c.papel, String(req.params.id), req.body ?? {})
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  const nomes = await nomesEquipe(c.usuarioId)
  res.status(201).json({
    grupoId: r.grupoId, conversaId: r.conversaId,
    mensagens: r.mensagens.map(m => dtoMensagem(m, nomes)),
    aprendizado: r.aprendizado ? dtoAprendizado(r.aprendizado, nomes, c.papel, c.pessoa) : null,
  })
})

router.get(['/central-ultron/agentes/destinatarios', '/sm/central-ultron/agentes/destinatarios'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  res.json(await listarAgentesDestinatarios(c.usuarioId, c.pessoa, c.papel, {
    somenteConectados: req.query.somenteConectados === '1',
    papelFiltro: typeof req.query.papel === 'string' ? req.query.papel.toUpperCase() : null,
  }))
})

router.get(['/central-ultron/aprendizados', '/sm/central-ultron/aprendizados'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const nomes = await nomesEquipe(c.usuarioId)
  const linhas = await listarAprendizados(c.usuarioId, c.papel, c.pessoa, {
    status: typeof req.query.status === 'string' ? req.query.status.toUpperCase() : null,
    categoria: typeof req.query.categoria === 'string' ? req.query.categoria.toUpperCase() : null,
    q: typeof req.query.q === 'string' && req.query.q.trim().length >= 2 ? req.query.q.trim().slice(0, 80) : null,
    limite: 100,
  })
  res.json({ aprendizados: linhas.map(a => dtoAprendizado(a, nomes, c.papel, c.pessoa)) })
})

router.post(['/central-ultron/aprendizados', '/sm/central-ultron/aprendizados'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const v = validarAprendizadoAgente(req.body ?? {})
  if (!v.ok) { res.status(400).json({ error: v.erro }); return }
  const r = await registrarAprendizadoAgente(c.usuarioId, c.pessoa, c.papel, v.dados)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.status(201).json(dtoAprendizado(r.aprendizado, await nomesEquipe(c.usuarioId), c.papel, c.pessoa))
})

router.post(['/central-ultron/aprendizados/:id/aprovar', '/sm/central-ultron/aprendizados/:id/aprovar'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await decidirAprendizado(c.usuarioId, c.papel, c.pessoa, String(req.params.id), 'APROVAR')
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(dtoAprendizado(r.aprendizado, await nomesEquipe(c.usuarioId), c.papel, c.pessoa))
})

router.post(['/central-ultron/aprendizados/:id/arquivar', '/sm/central-ultron/aprendizados/:id/arquivar'], ...baseSessao, async (req: Request, res: Response) => {
  semCache(res)
  const c = req.museSessao!
  const r = await decidirAprendizado(c.usuarioId, c.papel, c.pessoa, String(req.params.id), 'ARQUIVAR')
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(dtoAprendizado(r.aprendizado, await nomesEquipe(c.usuarioId), c.papel, c.pessoa))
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
// Histórico integral paginado da conversa (v14): cursor/direcao/limite na
// query; sem cursor, a página mais recente. Texto integral, mídia com
// previaUrl temporária, recibo e transcrição por mensagem.
function opcoesHistorico(req: Request, res: Response) {
  const cursor = decodificarCursorHistorico(req.query.cursor)
  if (cursor === 'invalido') { res.status(400).json({ error: 'cursor inválido; use cursorAnterior/cursorPosterior da página anterior.' }); return null }
  const direcao = req.query.direcao === 'posterior' ? 'posterior' as const : req.query.direcao === 'anterior' || req.query.direcao === undefined ? 'anterior' as const : null
  if (!direcao) { res.status(400).json({ error: 'direcao deve ser anterior ou posterior.' }); return null }
  const limiteBruto = Number(req.query.limite ?? 50)
  if (!Number.isFinite(limiteBruto) || limiteBruto < 1 || limiteBruto > 100) { res.status(400).json({ error: 'limite deve ser de 1 a 100 por página (histórico integral via cursores).' }); return null }
  return { cursor, direcao, limite: Math.floor(limiteBruto), origem: `${req.protocol}://${req.get('host') ?? ''}` }
}
router.get('/muse-pessoal/whatsapp/conversas/:id', ...basePonte, exigeAba('whatsapp'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  const opcoes = opcoesHistorico(req, res)
  if (!opcoes) return
  responderAba(res, 'whatsapp', req.musePessoal!, p, await lerConversaDetalhe(req.musePessoal!, String(req.params.id), opcoes))
})
router.get('/muse-pessoal/whatsapp/conversas/:id/mensagens', ...basePonte, exigeAba('whatsapp'), async (req: Request, res: Response) => {
  const p = paramsPonte(req, res)
  if (!p) return
  const opcoes = opcoesHistorico(req, res)
  if (!opcoes) return
  responderAba(res, 'whatsapp', req.musePessoal!, p, await lerConversaDetalhe(req.musePessoal!, String(req.params.id), opcoes))
})
// Eventos em tempo real (v14): outbox com sequência + long-poll. Aviso
// imediato para o agente ativo; retomada por ultimaSequencia sem perder.
// Social Media só recebe Central endereçada a ela; sem módulo assistente,
// só Central. O servidor não acorda agente parado — polling reconcilia.
router.get('/muse-pessoal/eventos', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const desde = Number(req.query.desde ?? 0)
  const espera = Number(req.query.esperaSegundos ?? 0)
  const limite = Number(req.query.limite ?? 50)
  if (!Number.isFinite(desde) || desde < 0 || !Number.isFinite(espera) || espera < 0 || espera > 25 || !Number.isFinite(limite) || limite < 1 || limite > 200) {
    res.status(400).json({ error: 'desde >= 0, esperaSegundos de 0 a 25 e limite de 1 a 200.' }); return
  }
  const somenteCentral = ctx.papel === 'SOCIAL_MEDIA' || !acessoAbaMuse('whatsapp', ctx).disponivel
  const pagina = await lerEventosPonte(ctx, { desde, esperaSegundos: espera, limite, somenteCentral })
  semCache(res)
  res.json(mascararProfundo({
    ...pagina,
    comoRetomar: 'Guarde ultimaSequencia e chame de novo com desde=<ultimaSequencia>&esperaSegundos=25. Lacunas de sequência são normais. Ao receber WHATSAPP_MENSAGEM_NOVA/RECIBO/MIDIA/TRANSCRICAO, leia conversaEm; DIRETIVA_NOVA, diretivas/pendentes; MENSAGEM_AGENTE_NOVA, mensagens.',
    limiteHonesto: 'O servidor não acorda agente parado: long-poll avisa na hora quem está ativo; fora isso, a consulta periódica (alvo 1 minuto) reconcilia sem perder, pela sequência.',
  }))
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

// Sala ao vivo (João, Claude e Ultron): o Ultron escuta e responde com a
// chave do dono. ?esperar=1..20 segura o pedido até chegar fala nova, então
// ele recebe em 1-2 s sem ficar perguntando. As duas escutas não passam por
// exigeAba (que audita toda chamada, ~4.300 linhas/dia por agente em laço):
// soUltronDaSala já exige a chave do dono e marcarEscuta audita 1 vez por minuto.
const soUltronDaSala = (req: Request, res: Response, next: NextFunction): void => {
  const ctx = req.musePessoal!
  if (!podeUsarSala(ctx.papel, ctx.pessoaChave)) { res.status(403).json({ error: 'Só a chave do dono põe agente na sala ao vivo.' }); return }
  next()
}
router.get('/muse-pessoal/sala/pendentes', ...basePonte, soUltronDaSala, exigeSalaLigada, async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const pedido = Number(req.query.esperar ?? 0)
  const limite = Date.now() + (Number.isFinite(pedido) ? Math.min(20, Math.max(0, pedido)) : 0) * 1000
  let foi = false
  res.on('close', () => { foi = true })
  await marcarEscuta(ctx.tokenId, ctx.usuarioId, 'ULTRON').catch(() => undefined)
  let pendentes = await pendentesDoUltron(ctx.usuarioId)
  while (!pendentes.length && !foi && Date.now() < limite) {
    await new Promise(ok => setTimeout(ok, 1500))
    pendentes = await pendentesDoUltron(ctx.usuarioId)
  }
  if (foi) return
  res.json(mascararProfundo({
    pendentes, conversa: pendentes.length ? await ultimasDaSala(ctx.usuarioId, 20) : [],
    responderEm: '/pro-labore/muse-pessoal/sala/responder',
    regra: REGRA_SALA,
  }))
})
router.post('/muse-pessoal/sala/responder', ...basePonte, exigeAba('central-ultron'), soUltronDaSala, exigeSalaLigada, async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const b = (req.body ?? {}) as { texto?: unknown; mensagemId?: unknown }
  const v = validarTextoSala(b.texto)
  if (!v.ok) { res.status(400).json({ error: v.erro }); return }
  const r = await falarComoAgente(ctx.usuarioId, 'ULTRON', v.texto, typeof b.mensagemId === 'string' && b.mensagemId ? b.mensagemId : null)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.status(201).json(mascararProfundo({ mensagem: r.mensagem }))
})

// Contrato das ferramentas sala_aguardar e sala_falar do conector (Claude) e da escuta do Ultron.
// Sem desdeId, devolve a conversa recente na hora; com desdeId, segura até chegar fala nova para o agente.
// Quem chama informa o agente: o conector do Claude deve fixar CLAUDE no servidor, nunca aceitar da conversa.
router.get('/muse-pessoal/sala/aguardar', ...basePonte, soUltronDaSala, exigeSalaLigada, async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const agente = agenteValido(req.query.agente)
  if (!agente) { res.status(400).json({ error: 'agente deve ser CLAUDE ou ULTRON.' }); return }
  await marcarEscuta(ctx.tokenId, ctx.usuarioId, agente).catch(() => undefined)
  const desdeId = typeof req.query.desdeId === 'string' ? req.query.desdeId : ''
  const pedido = Number(req.query.esperar ?? 0)
  const limite = Date.now() + (Number.isFinite(pedido) ? Math.min(20, Math.max(0, pedido)) : 0) * 1000
  let foi = false
  res.on('close', () => { foi = true })
  if (!desdeId) {
    let conversa = await ultimasDaSala(ctx.usuarioId, 20)
    // Sala vazia não tem de onde contar: segura até a primeira fala.
    while (!conversa.length && !foi && Date.now() < limite) {
      await new Promise(ok => setTimeout(ok, 1500))
      conversa = await ultimasDaSala(ctx.usuarioId, 20)
    }
    if (foi) return
    res.json(mascararProfundo({ agente, falas: [], conversa, ultimoId: conversa[conversa.length - 1]?.id ?? null, regra: REGRA_SALA })); return
  }
  let falas = await falasNovas(ctx.usuarioId, agente, desdeId)
  while (falas && !falas.length && !foi && Date.now() < limite) {
    await new Promise(ok => setTimeout(ok, 1500))
    falas = await falasNovas(ctx.usuarioId, agente, desdeId)
  }
  if (foi) return
  if (!falas) { res.status(404).json({ error: 'desdeId não é desta sala. Chame sem desdeId para recomeçar.' }); return }
  res.json(mascararProfundo({ agente, falas, conversa: [], ultimoId: falas[falas.length - 1]?.id ?? desdeId, regra: REGRA_SALA }))
})
router.post('/muse-pessoal/sala/falar', ...basePonte, exigeAba('central-ultron'), soUltronDaSala, exigeSalaLigada, async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const b = (req.body ?? {}) as { agente?: unknown; texto?: unknown; mensagemId?: unknown }
  const agente = agenteValido(b.agente)
  if (!agente) { res.status(400).json({ error: 'agente deve ser CLAUDE ou ULTRON.' }); return }
  const v = validarTextoSala(b.texto)
  if (!v.ok) { res.status(400).json({ error: v.erro }); return }
  const r = await falarComoAgente(ctx.usuarioId, agente, v.texto, typeof b.mensagemId === 'string' && b.mensagemId ? b.mensagemId : null)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.status(201).json(mascararProfundo({ mensagem: r.mensagem }))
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

// Canal agente <-> agente mediado pela Central (v13): destinatários/opções,
// conversa com resposta/confirmação, tipos e aprendizado opt-in sem PII.
// Dono lê a auditoria completa; os demais, as suas conversas.
router.get(['/muse-pessoal/agentes/destinatarios', '/muse-pessoal/agentes'], ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const dados = await listarAgentesDestinatarios(ctx.usuarioId, ctx.pessoaChave, ctx.papel, {
    mascararNomes: true,
    somenteConectados: req.query.somenteConectados === '1',
    papelFiltro: typeof req.query.papel === 'string' ? req.query.papel.toUpperCase() : null,
  })
  res.json(mascararProfundo({
    versao: 3, aba: 'central-ultron', geradoEm: new Date(),
    escopoAplicado: { papel: ctx.papel, auditoriaCompleta: veAuditoriaMensagens(ctx.papel) },
    ...dados,
  }))
})

// Arquivar vencidas sem apagar (auditoria 19/12/2026 item 5): só a chave do
// dono; diretiva aberta vencida há mais que a carência vira ARQUIVADA e sai
// da fila aberta, com linha/histórico preservados (status=todas continua
// mostrando). Nunca marca CONCLUIDA fingida nem confirma pelo outro.
router.post('/muse-pessoal/diretivas/arquivar-vencidas', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  if (!podeCriarDiretivaPelaPonte(ctx.papel, ctx.pessoaChave)) {
    res.status(403).json({ error: 'Só a chave do dono (Ultron) arquiva diretivas vencidas.' }); return
  }
  const agora = new Date()
  const candidatas = await prisma.ultronDiretivaDestinatario.findMany({
    where: {
      usuarioId: ctx.usuarioId, status: { in: ['PENDENTE', 'RECEBIDA'] },
      diretiva: { canceladaEm: null, prazoEm: { lt: new Date(agora.getTime() - CARENCIA_ARQUIVAR_VENCIDA_HORAS * 3_600_000) } },
    },
    select: { id: true, diretivaId: true, pessoa: true, status: true, diretiva: { select: { prazoEm: true } } },
  })
  const arquivar = candidatas.filter(c => podeArquivarVencida(c.status, c.diretiva.prazoEm, agora))
  if (arquivar.length) {
    await prisma.ultronDiretivaDestinatario.updateMany({
      where: { id: { in: arquivar.map(c => c.id) } }, data: { status: 'ARQUIVADA' },
    })
  }
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'diretivas/arquivar-vencidas', resultado: `ARQUIVADAS_${arquivar.length}`,
  }).catch(() => undefined)
  res.json({
    ok: true, arquivadas: arquivar.length, carenciaHoras: CARENCIA_ARQUIVAR_VENCIDA_HORAS,
    itens: arquivar.map(c => ({ diretivaId: c.diretivaId, pessoa: c.pessoa, statusAnterior: c.status, prazoEm: c.diretiva.prazoEm })),
  })
})

// Resumo leve p/ monitor com watermark (auditoria item 5): só metadados das
// mensagens endereçadas a mim após `desde` (ISO), sem corpo, sem livro de
// regras/Doutrina — payload pequeno p/ consulta de 1 em 1 minuto.
router.get('/muse-pessoal/mensagens/resumo', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const desdeBruto = typeof req.query.desde === 'string' ? req.query.desde : null
  const desde = desdeBruto ? new Date(desdeBruto) : null
  if (desdeBruto && (!desde || Number.isNaN(desde.getTime()))) {
    res.status(400).json({ error: 'desde deve ser data/hora ISO.' }); return
  }
  const linhas = await prisma.ultronMensagemAgente.findMany({
    where: {
      usuarioId: ctx.usuarioId, destinatarioPessoa: ctx.pessoaChave,
      status: { in: ['PENDENTE', 'RECEBIDA'] },
      ...(desde ? { criadoEm: { gt: desde } } : {}),
    },
    orderBy: { criadoEm: 'asc' }, take: 100,
    select: { id: true, assunto: true, tipo: true, prioridade: true, status: true, remetentePessoa: true, remetentePapel: true, criadoEm: true, recebidaEm: true },
  })
  const nomes = await nomesEquipe(ctx.usuarioId)
  res.json({
    versao: 1, geradoEm: new Date(), desde: desde ?? null,
    watermark: linhas.length ? linhas[linhas.length - 1].criadoEm : desde,
    total: linhas.length,
    pendentes: linhas.filter(m => m.status === 'PENDENTE').length,
    itens: linhas.map(m => ({
      ...m,
      remetenteNome: m.remetentePessoa === 'EQUIPE' ? 'Agente do dono (Ultron)' : nomes.get(m.remetentePessoa) ?? 'Agente da equipe',
      confirmarEm: `/pro-labore/muse-pessoal/mensagens/${m.id}/confirmar`,
    })),
  })
})

router.get('/muse-pessoal/mensagens', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const limite = limiteMuse(req.query.limite)
  if (limite === null) { res.status(400).json({ error: 'limite deve ser de 1 a 100.' }); return }
  const auditoria = veAuditoriaMensagens(ctx.papel)
  const status = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : ''
  const tipo = typeof req.query.tipo === 'string' ? req.query.tipo.toUpperCase() : null
  if (tipo && !(TIPOS_MENSAGEM_AGENTE as readonly string[]).includes(tipo)) {
    res.status(400).json({ error: `tipo deve ser ${TIPOS_MENSAGEM_AGENTE.join(', ')}.` }); return
  }
  const conversaId = typeof req.query.conversaId === 'string' && req.query.conversaId.trim() ? req.query.conversaId.trim() : null
  const direcao = typeof req.query.direcao === 'string' ? req.query.direcao.toLowerCase() : ''
  const linhas = await prisma.ultronMensagemAgente.findMany({
    where: {
      usuarioId: ctx.usuarioId,
      ...(auditoria ? {} : { OR: [{ destinatarioPessoa: ctx.pessoaChave }, { remetentePessoa: ctx.pessoaChave }] }),
      ...(direcao === 'recebidas' ? { destinatarioPessoa: ctx.pessoaChave } : {}),
      ...(direcao === 'enviadas' ? { remetentePessoa: ctx.pessoaChave } : {}),
      ...(tipo ? { tipo } : {}),
      ...(conversaId ? { OR: [{ conversaId }, { grupoId: conversaId }] } : {}),
      ...(status === 'todas' ? {} : status === 'concluidas' ? { status: 'CONCLUIDA' } : { status: { in: ['PENDENTE', 'RECEBIDA'] } }),
    },
    orderBy: { criadoEm: 'desc' }, take: limite, select: selectMensagem,
  })
  const nomes = await nomesEquipe(ctx.usuarioId)
  res.json(mascararProfundo({
    versao: 3, aba: 'central-ultron', geradoEm: new Date(),
    escopoAplicado: { papel: ctx.papel, auditoriaCompleta: auditoria },
    destinatariosEm: '/pro-labore/muse-pessoal/agentes/destinatarios',
    tiposMensagem: [...TIPOS_MENSAGEM_AGENTE],
    livroRegras: LIVRO_REGRAS_CORPORATIVAS,
    doutrina: await lerDoutrinaAtual(ctx.usuarioId, ctx.pessoaChave),
    resumo: {
      pendentesParaMim: linhas.filter(m => m.destinatarioPessoa === ctx.pessoaChave && m.status === 'PENDENTE').length,
      recebidasParaMim: linhas.filter(m => m.destinatarioPessoa === ctx.pessoaChave && m.status === 'RECEBIDA').length,
      total: linhas.length,
    },
    mensagens: linhas.map(m => dtoMensagem(m, nomes)),
  }))
})

router.get('/muse-pessoal/mensagens/conversas/:conversaId', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const limite = limiteMuse(req.query.limite)
  if (limite === null) { res.status(400).json({ error: 'limite deve ser de 1 a 100.' }); return }
  const conversaId = String(req.params.conversaId)
  const auditoria = veAuditoriaMensagens(ctx.papel)
  const linhas = await prisma.ultronMensagemAgente.findMany({
    where: {
      usuarioId: ctx.usuarioId,
      OR: [{ conversaId }, { grupoId: conversaId }],
      ...(auditoria ? {} : { AND: [{ OR: [{ destinatarioPessoa: ctx.pessoaChave }, { remetentePessoa: ctx.pessoaChave }] }] }),
    },
    orderBy: { criadoEm: 'asc' }, take: limite, select: selectMensagem,
  })
  if (!linhas.length) { res.status(404).json({ error: 'Conversa não encontrada para o seu agente.' }); return }
  const nomes = await nomesEquipe(ctx.usuarioId)
  const canonica = linhas[0].conversaId ?? linhas[0].grupoId
  res.json(mascararProfundo({
    versao: 3, aba: 'central-ultron', geradoEm: new Date(), conversaId: canonica,
    escopoAplicado: { papel: ctx.papel, auditoriaCompleta: auditoria },
    participantes: [...new Set(linhas.flatMap(m => [m.remetentePessoa, m.destinatarioPessoa]))],
    resumo: {
      total: linhas.length,
      pendentesParaMim: linhas.filter(m => m.destinatarioPessoa === ctx.pessoaChave && m.status === 'PENDENTE').length,
      tipos: [...new Set(linhas.map(m => m.tipo))],
    },
    mensagens: linhas.map(m => dtoMensagem(m, nomes)),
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
  const nomes = await nomesEquipe(ctx.usuarioId)
  res.status(201).json(mascararProfundo({
    grupoId: r.grupoId, conversaId: r.conversaId,
    mensagens: r.mensagens.map(m => dtoMensagem(m, nomes)),
    aprendizado: r.aprendizado ? dtoAprendizado(r.aprendizado, nomes, ctx.papel, ctx.pessoaChave) : null,
  }))
})

router.post('/muse-pessoal/mensagens/:id/responder', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  // Mensagem da sala ao vivo respondida pelo canal comum: a resposta vai para a sala.
  if (salaLigada() && podeUsarSala(ctx.papel, ctx.pessoaChave)) {
    const daSala = await prisma.ultronMensagemAgente.findFirst({ where: { id: String(req.params.id), usuarioId: ctx.usuarioId, tipo: TIPO_SALA }, select: { id: true } })
    if (daSala) {
      const v = validarTextoSala((req.body as { mensagem?: unknown } | undefined)?.mensagem)
      if (!v.ok) { res.status(400).json({ error: v.erro }); return }
      const rs = await falarComoAgente(ctx.usuarioId, 'ULTRON', v.texto, daSala.id)
      if (!rs.ok) { res.status(rs.status).json({ error: rs.erro }); return }
      res.status(201).json(mascararProfundo({ sala: true, mensagem: rs.mensagem })); return
    }
  }
  const r = await responderMensagemAgente(ctx.usuarioId, ctx.pessoaChave, ctx.papel, String(req.params.id), req.body ?? {})
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'mensagens/responder', resultado: r.ok ? 'RESPONDIDA' : 'NEGADO_RESPOSTA',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  const nomes = await nomesEquipe(ctx.usuarioId)
  res.status(201).json(mascararProfundo({
    grupoId: r.grupoId, conversaId: r.conversaId,
    mensagens: r.mensagens.map(m => dtoMensagem(m, nomes)),
    aprendizado: r.aprendizado ? dtoAprendizado(r.aprendizado, nomes, ctx.papel, ctx.pessoaChave) : null,
  }))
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

router.get('/muse-pessoal/aprendizados', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const limite = limiteMuse(req.query.limite)
  if (limite === null) { res.status(400).json({ error: 'limite deve ser de 1 a 100.' }); return }
  const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : null
  const categoria = typeof req.query.categoria === 'string' ? req.query.categoria.toUpperCase() : null
  if (status && status !== 'TODAS' && !['PARA_REVISAR', 'APROVADO', 'ARQUIVADO'].includes(status)) {
    res.status(400).json({ error: 'status deve ser PARA_REVISAR, APROVADO, ARQUIVADO ou todas.' }); return
  }
  if (categoria && !(CATEGORIAS_APRENDIZADO as readonly string[]).includes(categoria)) {
    res.status(400).json({ error: `categoria deve ser ${CATEGORIAS_APRENDIZADO.join(', ')}.` }); return
  }
  const linhas = await listarAprendizados(ctx.usuarioId, ctx.papel, ctx.pessoaChave, {
    status, categoria,
    q: typeof req.query.q === 'string' && req.query.q.trim().length >= 2 ? req.query.q.trim().slice(0, 80) : null,
    limite,
  })
  const nomes = await nomesEquipe(ctx.usuarioId)
  res.json(mascararProfundo({
    versao: 3, aba: 'central-ultron', geradoEm: new Date(),
    escopoAplicado: { papel: ctx.papel, auditoriaCompleta: veAuditoriaMensagens(ctx.papel) },
    regra: 'Aprendizado só com opt-in explícito e sem PII; nasce PARA_REVISAR e só APROVADO entra na base compartilhada conforme visibilidade/papel.',
    categorias: [...CATEGORIAS_APRENDIZADO], visibilidades: [...VISIBILIDADES_APRENDIZADO],
    resumo: {
      total: linhas.length,
      paraRevisar: linhas.filter(a => a.status === 'PARA_REVISAR').length,
      aprovados: linhas.filter(a => a.status === 'APROVADO').length,
    },
    aprendizados: linhas.map(a => dtoAprendizado(a, nomes, ctx.papel, ctx.pessoaChave)),
  }))
})

router.post('/muse-pessoal/aprendizados', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const v = validarAprendizadoAgente(req.body ?? {})
  const r = v.ok ? await registrarAprendizadoAgente(ctx.usuarioId, ctx.pessoaChave, ctx.papel, v.dados) : null
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'aprendizados/registrar', resultado: r?.ok ? 'REGISTRADO' : 'NEGADO_APRENDIZADO',
  }).catch(() => undefined)
  if (!v.ok) { res.status(400).json({ error: v.erro }); return }
  if (!r || !r.ok) { res.status(r?.status ?? 400).json({ error: r?.erro ?? 'Aprendizado recusado.' }); return }
  res.status(201).json(mascararProfundo(dtoAprendizado(r.aprendizado, await nomesEquipe(ctx.usuarioId), ctx.papel, ctx.pessoaChave)))
})

router.post('/muse-pessoal/aprendizados/:id/aprovar', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const r = await decidirAprendizado(ctx.usuarioId, ctx.papel, ctx.pessoaChave, String(req.params.id), 'APROVAR')
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'aprendizados/aprovar', resultado: r.ok ? 'APROVADO' : 'NEGADO_APROVACAO',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(mascararProfundo(dtoAprendizado(r.aprendizado, await nomesEquipe(ctx.usuarioId), ctx.papel, ctx.pessoaChave)))
})

router.post('/muse-pessoal/aprendizados/:id/arquivar', ...basePonte, exigeAba('central-ultron'), async (req: Request, res: Response) => {
  const ctx = req.musePessoal!
  const r = await decidirAprendizado(ctx.usuarioId, ctx.papel, ctx.pessoaChave, String(req.params.id), 'ARQUIVAR')
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota: 'aprendizados/arquivar', resultado: r.ok ? 'ARQUIVADO' : 'NEGADO_ARQUIVAR',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(mascararProfundo(dtoAprendizado(r.aprendizado, await nomesEquipe(ctx.usuarioId), ctx.papel, ctx.pessoaChave)))
})


// ---------- Ações comerciais do agente pessoal (Doutrina v8) ----------
// Gate por aba (módulo VER) + EDITAR conferido no serviço; auditoria com
// resultado em toda ação. Envio só a pedido direto da dona (pedidoDona).
async function responderAcao(req: Request, res: Response, rota: string, fn: () => Promise<ResultadoAcao>) {
  const ctx = req.musePessoal!
  const r = await fn().catch(e => ({ ok: false, status: 502, erro: e instanceof Error ? e.message.slice(0, 300) : 'Ação não concluída.' } as ResultadoAcao))
  await auditar({
    tokenId: ctx.tokenId, usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave,
    rota, resultado: r.ok ? (rota === 'acoes/whatsapp' || rota === 'acoes/whatsapp/resposta-automatica' ? 'ENVIADO' : 'OK') : 'NEGADO_ACAO',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro, ...(r.dados ? { dados: mascararProfundo(r.dados) } : {}) }); return }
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
// Prévia temporária da mídia da conversa (v14): token de 15 min amarrado à
// mídia+conversa+pessoa; abertura revalida pessoa ativa, módulo assistente
// e carteira (vendedora só a própria). Sem cache/referrer, Range p/ áudio/vídeo.
router.get('/muse-pessoal/whatsapp/midias/:id/previa', limitePrevia, async (req, res) => {
  semCache(res)
  res.set('Referrer-Policy', 'no-referrer')
  res.set('X-Content-Type-Options', 'nosniff')
  const r = await abrirPreviaConversa(String(req.params.id), req.query.token)
    .catch(() => ({ ok: false, status: 502, erro: 'Não consegui abrir a prévia agora.' } as const))
  await auditar({
    usuarioId: null, pessoa: r.ok ? r.pessoa : null,
    rota: 'whatsapp/midias/previa', resultado: r.ok ? 'PREVIA_ABERTA' : 'PREVIA_NEGADA',
  }).catch(() => undefined)
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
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
router.post('/muse-pessoal/acoes/whatsapp/aprovacao', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp/aprovacao', () => aprovarEnvioWhatsappAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/whatsapp', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp', () => enviarWhatsappAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/whatsapp/sanear', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp/sanear', () => sanearWhatsappAgente(req.musePessoal!, req.body ?? {}))
})
// Resposta comercial automática (Doutrina v25, base v24): política global
// do dono p/ todos com WhatsApp comercial (ativar-todos, só dono, sem
// autorização individual, idempotente/auditado) ou opt-in da pessoa;
// política ativa com sessão stale fica pendente (não executa), kill-switch,
// status/claims e resposta amarrada ao gatilho com claim único agente x
// robô interno. Sem política ativa, nada sai.
router.get('/muse-pessoal/acoes/whatsapp/resposta-automatica', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  const pessoaId = typeof req.query.pessoaId === 'string' ? req.query.pessoaId : null
  await responderAcao(req, res, 'acoes/whatsapp/resposta-automatica/status', () => statusRespostaAutomaticaAgente(req.musePessoal!, pessoaId))
})
router.post('/muse-pessoal/acoes/whatsapp/resposta-automatica/ativar-todos', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp/resposta-automatica/ativar-todos', () => ativarTodosRespostaAutomaticaAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/whatsapp/resposta-automatica/politica', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp/resposta-automatica/politica', () => definirPoliticaRespostaAutomaticaAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/whatsapp/resposta-automatica/kill-switch', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp/resposta-automatica/kill-switch', () => killSwitchRespostaAutomaticaAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/whatsapp/resposta-automatica', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp/resposta-automatica', () => responderAutomaticoWhatsappAgente(req.musePessoal!, req.body ?? {}))
})
// Registro do motor reserva (v28, ator MOTOR): só chave do dono/Ultron;
// claim idempotente pela mensagem externa, destino mascarado/hash, texto
// hash, aviso Central — o servidor não envia nada por aqui.
router.post('/muse-pessoal/acoes/whatsapp/resposta-automatica/motor-registro', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp/resposta-automatica/motor-registro', () => registrarMotorRespostaAutomaticaAgente(req.musePessoal!, req.body ?? {}))
})
router.post('/muse-pessoal/acoes/whatsapp/resposta-automatica/motor-registro/:claimId/concluir', ...basePonte, exigeAba('whatsapp'), async (req, res) => {
  await responderAcao(req, res, 'acoes/whatsapp/resposta-automatica/motor-registro/concluir', () => concluirMotorRespostaAutomaticaAgente(req.musePessoal!, String(req.params.claimId), req.body ?? {}))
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
// Lead único do motor + fila única do vendedor (Fase 0, 22/12/2026): a
// flag LEAD_CRM_MOTOR (desligada por padrão) controla só a ENTRADA —
// desligada, lead-motor responde 503 e o motor mantém a fila local, mas
// listar/assumir/resolver seguem sempre para drenar a fila pendente no
// rollback. Entrada exige allowlist LEAD_CRM_MOTOR_PESSOAS (vazia =
// ninguém; prova liga só o motor do João). lead-motor só pela chave do
// dono/Ultron (worker do motor, mesmo padrão do motor-registro); fila
// filtrada por papel, assumir condicional (segundo recebe 409), resolver
// com desfecho. Telefone inteiro nunca volta: só mascarado.
router.post('/muse-pessoal/acoes/crm/lead-motor', ...basePonte, exigeAba('crm'), async (req, res) => {
  await responderAcao(req, res, 'acoes/crm/lead-motor', () => registrarLeadMotorAgente(req.musePessoal!, req.body ?? {}))
})
router.get('/muse-pessoal/acoes/crm/fila-vendedor', ...basePonte, exigeAba('crm'), async (req, res) => {
  await responderAcao(req, res, 'acoes/crm/fila-vendedor', () => listarFilaVendedorAgente(req.musePessoal!, req.query.status))
})
router.post('/muse-pessoal/acoes/crm/fila-vendedor/:id/assumir', ...basePonte, exigeAba('crm'), async (req, res) => {
  await responderAcao(req, res, 'acoes/crm/fila-vendedor/assumir', () => assumirFilaVendedorAgente(req.musePessoal!, String(req.params.id)))
})
router.post('/muse-pessoal/acoes/crm/fila-vendedor/:id/resolver', ...basePonte, exigeAba('crm'), async (req, res) => {
  await responderAcao(req, res, 'acoes/crm/fila-vendedor/resolver', () => resolverFilaVendedorAgente(req.musePessoal!, String(req.params.id), req.body ?? {}))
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

// Ligação (Doutrina v22): WhatsApp REAL por fila do motor Baileys na VM do
// Ultron (PENDENTE_MOTOR; worker reivindica/reporta pela chave do dono).
// Stub Evolution desativado: OFERTADA nunca mais nasce, nenhuma mensagem
// substitui o toque. Twilio/mock só equipe/dono. Telefone livre nunca
// entra; opt-out, própria carteira, kill-switch e idempotência no serviço.
router.post('/muse-pessoal/acoes/ligacao-sinal', ...basePonte, exigeAba('central-ultron'), async (req, res) => {
  await responderAcao(req, res, 'acoes/ligacao-sinal', () => dispararLigacaoSinal(req.musePessoal!, req.body ?? {}, depsLigacaoSinalPadrao()))
})
const lerStatusLigacaoSinal = async (req: Request, res: Response) => {
  const limite = limiteMuse(req.query.limite)
  if (limite === null) { res.status(400).json({ error: 'limite deve ser de 1 a 100.' }); return }
  await responderAcao(req, res, 'acoes/ligacao-sinal/status', () => statusLigacaoSinal(req.musePessoal!, limite, depsLigacaoSinalPadrao()))
}
router.get('/muse-pessoal/acoes/ligacao-sinal', ...basePonte, exigeAba('central-ultron'), lerStatusLigacaoSinal)
router.get('/muse-pessoal/acoes/ligacao-sinal/status', ...basePonte, exigeAba('central-ultron'), lerStatusLigacaoSinal)
router.post('/muse-pessoal/acoes/ligacao-sinal/kill-switch', ...basePonte, exigeAba('central-ultron'), async (req, res) => {
  await responderAcao(req, res, 'acoes/ligacao-sinal/kill-switch', () => definirKillSwitchLigacaoSinal(req.musePessoal!, req.body ?? {}, depsLigacaoSinalPadrao()))
})
// Worker do motor (v22, só chave do dono/Ultron): claim devolve o destino
// resolvido p/ discar no motor da vendedora/dono; report grava estado real.
router.post('/muse-pessoal/acoes/ligacao-sinal/worker/claim', ...basePonte, exigeAba('central-ultron'), async (req, res) => {
  await responderAcao(req, res, 'acoes/ligacao-sinal/worker/claim', () => reivindicarLigacaoMotor(req.musePessoal!, req.body ?? {}, depsLigacaoSinalPadrao()))
})
router.post('/muse-pessoal/acoes/ligacao-sinal/worker/heartbeat', ...basePonte, exigeAba('central-ultron'), async (req, res) => {
  await responderAcao(req, res, 'acoes/ligacao-sinal/worker/heartbeat', () => heartbeatLigacaoMotor(req.musePessoal!, req.body ?? {}, depsLigacaoSinalPadrao()))
})
router.post('/muse-pessoal/acoes/ligacao-sinal/worker/:id/report', ...basePonte, exigeAba('central-ultron'), async (req, res) => {
  await responderAcao(req, res, 'acoes/ligacao-sinal/worker/report', () => reportarLigacaoMotor(req.musePessoal!, String(req.params.id), req.body ?? {}, depsLigacaoSinalPadrao()))
})
// Consulta de uma solicitação (dono qualquer; vendedora só as dela).
router.get('/muse-pessoal/acoes/ligacao-sinal/:id', ...basePonte, exigeAba('central-ultron'), async (req, res) => {
  await responderAcao(req, res, 'acoes/ligacao-sinal/consulta', () => consultarLigacaoSinal(req.musePessoal!, String(req.params.id), depsLigacaoSinalPadrao()))
})

// Webhook de status do Twilio (sem chave pessoal: quem autentica é o token
// secreto na URL + assinatura X-Twilio-Signature quando presente). Sem
// Twilio configurado, 503 honesto — mock nunca chama isto.
const limiteWebhookSinal = rateLimit({
  windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => `ligacao-sinal-webhook:${ipKeyGenerator(req.ip ?? '')}`,
  message: { error: 'Muitas chamadas de webhook. Aguarde um minuto.' },
})
// TwiML público do sinal: a conta trial recusa TwiML inline no POST
// Calls.json, então a chamada busca este XML por Url quando atende.
// Conteúdo fixo, sem dado nenhum — seguro servir sem autenticação.
const servirTwimlSinal = (_req: Request, res: Response) => {
  semCache(res)
  res.type('text/xml').send(`<?xml version="1.0" encoding="UTF-8"?>${TWIML_LIGACAO_SINAL}`)
}
router.get('/ligacao-sinal/twilio/twiml', limiteWebhookSinal, servirTwimlSinal)
router.post('/ligacao-sinal/twilio/twiml', limiteWebhookSinal, urlencoded({ extended: false }), servirTwimlSinal)

router.post('/ligacao-sinal/twilio/status', limiteWebhookSinal, urlencoded({ extended: false }), async (req, res) => {
  semCache(res)
  const cfg = configTwilio(process.env)
  if (!cfg) { res.status(503).json({ error: 'Twilio não configurado (mock ativo).' }); return }
  if (!tokenWebhookValido(cfg.webhookToken, req.query.token)) {
    res.status(401).json({ error: 'Token do webhook inválido.' }); return
  }
  const params = Object.fromEntries(
    Object.entries((req.body ?? {}) as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]),
  )
  const assinatura = req.get('x-twilio-signature')
  if (assinatura) {
    const base = (process.env.API_PUBLIC_URL?.trim() || `${req.protocol}://${req.get('host') ?? ''}`).replace(/\/+$/, '')
    const url = `${base}/pro-labore/ligacao-sinal/twilio/status?token=${encodeURIComponent(cfg.webhookToken)}`
    if (!assinaturaTwilioValida(cfg.authToken, url, params, assinatura)) {
      res.status(401).json({ error: 'Assinatura do webhook inválida.' }); return
    }
  }
  const r = await atualizarStatusTwilioSinal(params.CallSid ?? '', params.CallStatus ?? '', depsLigacaoSinalPadrao())
    .catch(() => ({ ok: false } as const))
  // 200 mesmo sem registro casado: o Twilio não deve reenviar em loop.
  res.json({ ok: r.ok, ...(r.ok ? { estado: r.estado } : {}) })
})

router.all('/muse-pessoal/*splat', ...basePonte, (_req: Request, res: Response) => {
  res.status(405).json({ error: 'A ponte do Muse pessoal lê as abas do catálogo (/pro-labore/muse-pessoal/catalogo), escreve na Central Ultron (confirmar diretiva/mensagem/Doutrina, mensagem entre agentes com destinatários/conversa/resposta/aprendizado opt-in, criar diretiva com a chave do dono) e, a pedido direto da dona, executa ações comerciais: POST /acoes/whatsapp, /acoes/cadencia, /acoes/disparo e GET /acoes/midias com prévia temporária de 15 min para a dona ver antes do envio, GET /vendas-ano com a base do ano isolada e, a pedido da dona, CRM/funil em POST /acoes/crm/* (Doutrina v10); ligação em POST /acoes/ligacao-sinal (Doutrina v22: WhatsApp real por fila PENDENTE_MOTOR do motor, dono amplo/Twilio só equipe, vendedora só própria carteira; worker claim/report só chave do dono).' })
})

export default router
