// Fila de pensamento (IA sem custo novo, etapa 2).
// Lado da pessoa (login): pedir, ver os próprios pedidos e, na gestão, a medição.
// Lado do agente (Ultron/Claude pelo canal): chave de serviço FILA_PENSAMENTO_CHAVE na Vercel,
// enviada em "x-fila-chave" ou "Authorization: Bearer". Sem a chave configurada, o lado do
// agente fica fechado (503). Nenhuma rota daqui envia mensagem a ninguém.
import crypto from 'crypto'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { baseSessao } from './proLaboreMusePessoal'
import { pessoaDe } from './proLaboreHoje'
import { prisma } from '../lib/prisma'
import { ACOES_AGENTE, FAIXAS, consensosAbertos, faixaDaAcao, proporConsenso, registrarPosicao, reverterConsenso, previaCompensou } from '../lib/autonomiaAgentes'
import { APROVAVEIS_NO_CEREBRO, ErroCerebro, destinoAnotacao } from '../lib/cerebroMemoria'
import { lerAnotacoesAgente, nomeDestinoAnotacao } from '../lib/cerebroAnotacoes'
import { mascararSensivel } from '../lib/mascarar'
import { ensinarAgente } from '../lib/cerebroNervos'
import { cartasEmRascunho, lerEstrutura } from '../lib/cerebroEstrutura'
import { lerLaboratorio } from '../lib/cerebroPD'
import { lerVitrine } from '../lib/cerebroOfertas'
import { lerAquisicao } from '../lib/cerebroMarketing'
import { lerComercial } from '../lib/cerebroComercial'
import { lerRetencao } from '../lib/cerebroRetencao'
import { lerOperacao } from '../lib/cerebroProcessos'
import { lerControladoria } from '../lib/cerebroControladoria'
import { lerPessoas } from '../lib/cerebroPessoas'
import { lerTecnologia } from '../lib/cerebroTecnologia'
import { lerDados } from '../lib/cerebroDados'
import { lerGovernanca } from '../lib/cerebroGovernanca'
import { cartas, norteSugerido } from '../lib/cerebroCartas'
import { confirmarBigMeta, contasParaMetas, criarMicrometa, lerMetas, proporBigMeta, registrarBigMetaDoJoao, registrarMicrometaDoJoao } from '../lib/cerebroMetas'
import { enviarRelatorio, rascunhoDoRelatorio } from '../lib/cerebroRelatorio'
import { metricasDeEfeito } from '../lib/cerebroCompensou'
import { abrirQuestionamento, aceitarAcordo, falarQuestionamento, lerQuestionamentos, metricasDaMesa } from '../lib/cerebroQuestionamento'
import { ErroFila, TIPOS_PEDIDO, agenteValido, assumirPedido, medirFila, meusPedidos, pedidosAbertos, pedirPensamento, responderPedido, type TipoPedido } from '../lib/filaPensamento'

const router = Router()
const GESTAO = new Set(['DONO', 'SUPERVISOR'])

const falha = (res: Response, e: unknown) => {
  if (e instanceof ErroFila || e instanceof ErroCerebro) { res.status(e.status).json({ error: e.message }); return }
  throw e
}

// ---------- Pessoa ----------

router.post('/fila-pensamento', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const tipo = String(req.body?.tipo ?? 'PERGUNTA').toUpperCase()
  if (!(TIPOS_PEDIDO as readonly string[]).includes(tipo)) { res.status(400).json({ error: 'Tipo deve ser PERGUNTA, LEITURA ou LACUNA' }); return }
  if (tipo !== 'PERGUNTA' && !GESTAO.has(c.papel)) { res.status(403).json({ error: 'Leitura e lacuna são pedidos da gestão.' }); return }
  // Os fatos do pacote vêm sempre do servidor (etapa 3); a tela manda só o texto do pedido.
  try { res.status(201).json(await pedirPensamento({ usuarioId: c.usuarioId, pedidoPor: c.pessoa, papel: c.papel, tipo: tipo as TipoPedido, pedido: String(req.body?.pedido ?? ''), origem: typeof req.body?.origem === 'string' ? req.body.origem : 'tela' })) }
  catch (e) { falha(res, e) }
})

// Pergunte ao ARIES: a resposta saiu pela regra e a pessoa pede que o ARIES pense (Ultron ou Claude, pela fila).
// O pacote vem da própria conversa guardada no servidor: a pergunta, a resposta pela regra e os números
// que ela mostrou (sem os de dinheiro).
interface NumeroGuardado { nome?: string; unidade?: string; valor?: number | null; periodoTexto?: string; escopo?: string; faixa?: string | null; comparacao?: { valor?: number | null; variacao?: number | null } | null }
router.post('/fila-pensamento/pergunte/:id', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const conversa = await prisma.pergunteConversa.findFirst({ where: { id: String(req.params.id), usuarioId: c.usuarioId, pessoaId: pessoaDe(req).id } })
  if (!conversa) { res.status(404).json({ error: 'Pergunta não encontrada' }); return }
  const numeros = (Array.isArray(conversa.valores) ? conversa.valores as NumeroGuardado[] : [])
    .filter(n => n && n.unidade !== 'BRL')
    .map(n => ({ metrica: n.nome, unidade: n.unidade, numero: n.valor ?? null, anterior: n.comparacao?.valor ?? null, variacaoPct: n.comparacao?.variacao ?? null, periodo: n.periodoTexto, sobre: n.escopo, situacao: n.faixa ?? null }))
  try {
    res.status(201).json(await pedirPensamento({
      usuarioId: c.usuarioId, pedidoPor: c.pessoa, papel: c.papel, tipo: 'PERGUNTA', origem: `pergunte:${conversa.id}`,
      pedido: conversa.pergunta, numerosDe: conversa.criadoEm,
      fatos: { pergunta: conversa.pergunta, respostaPelaRegra: conversa.resposta, naoSoube: conversa.naoSabe, numeros, consultas: conversa.consultas ?? [] },
    }))
  } catch (e) { falha(res, e) }
})

router.get('/fila-pensamento/minhas', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  res.json({ itens: await meusPedidos(c.usuarioId, c.pessoa) })
})

router.get('/fila-pensamento/medicao', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (!GESTAO.has(c.papel)) { res.status(403).json({ error: 'A medição da fila é vista pela gestão.' }); return }
  res.json(await medirFila(c.usuarioId))
})

// ---------- Agente (chave de serviço) ----------

export function chaveFilaValida(apresentada: string | null | undefined, esperada = process.env.FILA_PENSAMENTO_CHAVE): boolean {
  const e = esperada?.trim()
  if (!e || e.length < 24 || !apresentada) return false
  const a = Buffer.from(apresentada.trim()), b = Buffer.from(e)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function servico(req: Request, res: Response, next: NextFunction) {
  if ((process.env.FILA_PENSAMENTO_CHAVE?.trim().length ?? 0) < 24) { res.status(503).json({ error: 'Chave de serviço da fila não configurada (FILA_PENSAMENTO_CHAVE).' }); return }
  const bearer = /^Bearer (.+)$/.exec(req.header('authorization') ?? '')?.[1]
  if (!chaveFilaValida(req.header('x-fila-chave') ?? bearer)) { res.status(401).json({ error: 'Chave de serviço inválida' }); return }
  next()
}

router.get('/fila-pensamento/servico/abertos', servico, async (req: Request, res: Response) => {
  res.json({ itens: await pedidosAbertos(new Date(), Number(req.query.limite) || 20) })
})

router.post('/fila-pensamento/servico/:id/assumir', servico, async (req: Request, res: Response) => {
  try { res.json(await assumirPedido(String(req.params.id), agenteValido(req.body?.agente))) } catch (e) { falha(res, e) }
})

router.post('/fila-pensamento/servico/:id/responder', servico, async (req: Request, res: Response) => {
  try { res.json(await responderPedido(String(req.params.id), agenteValido(req.body?.agente), req.body?.resposta)) } catch (e) { falha(res, e) }
})

// ---------- Autonomia dos agentes (Etapa 1, 25/12) ----------
// Faixas: LIVRE (sem chamar o João), CONSENSO (Ultron + Claude com prova, teste e reversão; o João recebe o
// relatório) e JOAO (só ele). O que não está no catálogo é do João. Nada aqui apaga, gasta ou manda mensagem.

router.get('/fila-pensamento/servico/autonomia', servico, (req: Request, res: Response) => {
  const acao = typeof req.query.acao === 'string' ? req.query.acao : null
  res.json({ ...(acao ? { acao: acao.toUpperCase(), faixa: faixaDaAcao(acao) } : {}), faixas: FAIXAS.map(f => ({ faixa: f, acoes: ACOES_AGENTE.filter(a => a.faixa === f) })) })
})

// Fichas esperando aprovação que podem entrar por consenso (todas as contas; sem nome de conta nem de pessoa).
// Anotação do João ligada a departamento entra aqui também (só ela, não ensinamento comum), mascarada.
router.get('/fila-pensamento/servico/fichas-esperando', servico, async (req: Request, res: Response) => {
  const limite = Math.max(1, Math.min(100, Number(req.query.limite) || 30))
  const origem = typeof req.query.origem === 'string' ? req.query.origem : null
  const destino = typeof req.query.destino === 'string' ? req.query.destino.trim().toUpperCase() : null
  if (origem && !APROVAVEIS_NO_CEREBRO.includes(origem) && origem !== 'cerebro_ensinamentos') { res.status(400).json({ error: `origem deve ser uma de: ${[...APROVAVEIS_NO_CEREBRO, 'cerebro_ensinamentos'].join(', ')}` }); return }
  if (destino && !/^(0[1-9]|1[0-2]|N1)$/.test(destino)) { res.status(400).json({ error: 'destino deve ser 01 a 12 ou N1.' }); return }
  const anotacoes = { origemTabela: 'cerebro_ensinamentos', origemId: { startsWith: destino ? `anotacao-${destino}-` : 'anotacao-' } }
  const itens = await prisma.cerebroAfirmacao.findMany({
    where: {
      estado: { in: ['RECEBIDA', 'INVESTIGADA'] },
      ...(destino ? anotacoes : origem === 'cerebro_ensinamentos' ? anotacoes : origem ? { origemTabela: origem } : { OR: [{ origemTabela: { in: APROVAVEIS_NO_CEREBRO } }, anotacoes] }),
    },
    select: { id: true, enunciado: true, explicacao: true, tipo: true, estado: true, origemTabela: true, origemId: true, nucleo: true, criadoEm: true, autor: true },
    orderBy: { criadoEm: 'asc' }, take: limite,
  })
  // Cada ficha vem com o norte sugerido (a carta que ela serve); o agente pode citar outro.
  res.json({ itens: itens.map(i => {
    const d = destinoAnotacao(i.origemTabela, i.origemId)
    return {
      ...i, enunciado: mascararSensivel(i.enunciado), explicacao: i.explicacao ? mascararSensivel(i.explicacao) : null,
      anotacao: !!d, destino: d, destinoNome: d ? nomeDestinoAnotacao(d) : null,
      norteSugerido: norteSugerido(i.origemTabela, i.origemId),
    }
  }) })
})

// Anotações do João esperando absorção, pelo departamento (caminho do agente; texto mascarado, P1).
router.get('/fila-pensamento/servico/cerebro/anotacoes', servico, async (req: Request, res: Response) => {
  try { res.json(await lerAnotacoesAgente(String(req.query.usuarioId ?? ''), typeof req.query.destino === 'string' ? req.query.destino : null, Number(req.query.limite) || 30)) }
  catch (e) { falha(res, e) }
})

// As cartas (missão, visão, valores, objetivo, norte acima): o norte de toda melhoria.
router.get('/fila-pensamento/servico/cartas', servico, (_req: Request, res: Response) => {
  res.json({ itens: cartas() })
})

router.get('/fila-pensamento/servico/consensos', servico, async (req: Request, res: Response) => {
  res.json({ itens: await consensosAbertos(Number(req.query.limite) || 30) })
})

router.post('/fila-pensamento/servico/consensos', servico, async (req: Request, res: Response) => {
  try { res.status(201).json(await proporConsenso(agenteValido(req.body?.agente), req.body ?? {})) } catch (e) { falha(res, e) }
})

router.post('/fila-pensamento/servico/consensos/:id/posicao', servico, async (req: Request, res: Response) => {
  try { res.json(await registrarPosicao(agenteValido(req.body?.agente), String(req.params.id), req.body ?? {})) } catch (e) { falha(res, e) }
})

// Reverter só com cálculo (Etapa 5): o agente reverte só o que o antes × depois da métrica de efeito diz que não
// compensou; o que compensou, ou sem número, é do João. Volta a ficha ao estado anterior, com versão, motivo e cálculo.
router.post('/fila-pensamento/servico/consensos/:id/reverter', servico, async (req: Request, res: Response) => {
  try {
    const agente = agenteValido(req.body?.agente)
    res.json(await reverterConsenso(String(req.params.id), { tipo: 'AGENTE', nome: agente === 'ULTRON' ? 'Ultron' : 'Claude' }, null, { motivo: req.body?.motivo, metrica: req.body?.metrica }))
  } catch (e) { falha(res, e) }
})

// Etapa 5: as métricas de efeito e a prévia do cálculo antes × depois (cruzar número é livre).
router.get('/fila-pensamento/servico/consensos/metricas-efeito', servico, (_req: Request, res: Response) => {
  res.json({ metricas: metricasDeEfeito() })
})
router.get('/fila-pensamento/servico/consensos/:id/compensou', servico, async (req: Request, res: Response) => {
  try { res.json(await previaCompensou(String(req.params.id), req.query.metrica)) } catch (e) { falha(res, e) }
})

// ---------- Sistemas nervosos (Etapa 6, 25/12) ----------
// Ensinar os agentes: antes de agir, o agente estuda o tema no cérebro e recebe só o que já é verdade (com as lições do
// resultado real e o que não repetir). Fica registrado; sem resposta, o tema vira lacuna na pauta da pesquisa.
router.post('/fila-pensamento/servico/cerebro/ensinar', servico, async (req: Request, res: Response) => {
  try { res.json(await ensinarAgente(agenteValido(req.body?.agente), req.body ?? {})) } catch (e) { falha(res, e) }
})

// Estrutura dos 12 (28/12): o agente lê os departamentos, o estado e o indicador; valor em R$ sai nulo (P1).
// Validação dos 12 (29/12): vem junto, uma a uma, as cartas da conta que esperam o OK do João.
router.get('/fila-pensamento/servico/cerebro/estrutura', servico, async (req: Request, res: Response) => {
  const usuarioId = String(req.query.usuarioId ?? '')
  try {
    const estrutura = await lerEstrutura(usuarioId, 'AGENTE', new Date(), false)
    res.json({ ...estrutura, cartasEmRascunho: await cartasEmRascunho(usuarioId) })
  } catch (e) { falha(res, e) }
})

// Departamento 02 · P&D (28/12): o agente do laboratório lê o que está em teste e cobra o que falta (texto mascarado).
router.get('/fila-pensamento/servico/pd/laboratorio', servico, async (req: Request, res: Response) => {
  try { res.json(await lerLaboratorio(String(req.query.usuarioId ?? ''), 'AGENTE', new Date(), true)) } catch (e) { falha(res, e) }
})

// Departamento 03 · Ofertas (28/12): o agente da vitrine lê o estoque e as propostas e cobra o que falta (sem R$).
router.get('/fila-pensamento/servico/ofertas/vitrine', servico, async (req: Request, res: Response) => {
  try { res.json(await lerVitrine(String(req.query.usuarioId ?? ''), 'AGENTE')) } catch (e) { falha(res, e) }
})

// Departamento 04 · Marketing (28/12): o agente do 04 lê a aquisição e cobra lead sem origem (custo em R$ sai nulo).
router.get('/fila-pensamento/servico/marketing/aquisicao', servico, async (req: Request, res: Response) => {
  try { res.json(await lerAquisicao(String(req.query.usuarioId ?? ''), 'AGENTE', new Date(), false)) } catch (e) { falha(res, e) }
})

// Departamento 05 · Comercial e Vendas (28/12): os agentes do 05 e do CRM leem o funil (sem R$, sem nome de cliente).
router.get('/fila-pensamento/servico/comercial/funil', servico, async (req: Request, res: Response) => {
  try { res.json(await lerComercial(String(req.query.usuarioId ?? ''), 'AGENTE')) } catch (e) { falha(res, e) }
})

// Departamento 06 · Retenção (28/12): o agente de retenção lê o pós-venda e cobra o atrasado (não fala com o cliente).
router.get('/fila-pensamento/servico/retencao/pos-venda', servico, async (req: Request, res: Response) => {
  try { res.json(await lerRetencao(String(req.query.usuarioId ?? ''), 'AGENTE')) } catch (e) { falha(res, e) }
})

// Departamento 07 · Operações (28/12): o agente de operação lê o processo e cobra o que travou (sem placa, sem cliente).
router.get('/fila-pensamento/servico/operacao/processo', servico, async (req: Request, res: Response) => {
  try { res.json(await lerOperacao(String(req.query.usuarioId ?? ''), 'AGENTE')) } catch (e) { falha(res, e) }
})

// Departamento 08 · Controladoria (28/12): o agente confere comissão e pagamento sem nunca ver R$ (P1).
router.get('/fila-pensamento/servico/financeiro/controladoria', servico, async (req: Request, res: Response) => {
  try { res.json(await lerControladoria(String(req.query.usuarioId ?? ''), 'AGENTE', new Date(), false)) } catch (e) { falha(res, e) }
})

// Departamento 09 · Pessoas (28/12): o agente vê o ritmo da meta em %, nunca meta nem faturamento em R$ (P1).
router.get('/fila-pensamento/servico/pessoas/ritmo', servico, async (req: Request, res: Response) => {
  try { res.json(await lerPessoas(String(req.query.usuarioId ?? ''), 'AGENTE', new Date(), false)) } catch (e) { falha(res, e) }
})

// Departamento 10 · Tecnologia (28/12): o agente vê contagens e classes de erro, nunca telefone nem mensagem.
router.get('/fila-pensamento/servico/tecnologia/saude', servico, async (req: Request, res: Response) => {
  try { res.json(await lerTecnologia(String(req.query.usuarioId ?? ''), 'AGENTE')) } catch (e) { falha(res, e) }
})

// Departamento 11 · Dados (28/12): o agente vê contagens e o erro em %, nunca valor em R$ (P1).
router.get('/fila-pensamento/servico/dados/fonte-unica', servico, async (req: Request, res: Response) => {
  try { res.json(await lerDados(String(req.query.usuarioId ?? ''), 'AGENTE', new Date(), false)) } catch (e) { falha(res, e) }
})

// Departamento 12 · Governança (29/12): o agente vê contagens e nomes de tabela, nunca telefone nem mensagem.
router.get('/fila-pensamento/servico/governanca/travas', servico, async (req: Request, res: Response) => {
  try { res.json(await lerGovernanca(String(req.query.usuarioId ?? ''), 'AGENTE')) } catch (e) { falha(res, e) }
})

// ---------- Relatório dos agentes pelo Ultron (Etapa 5, 25/12) ----------
// O servidor junta o que os agentes fizeram desde o último relatório; o Ultron explica cada item e envia ao João.
router.get('/fila-pensamento/servico/relatorios/rascunho', servico, async (req: Request, res: Response) => {
  try { res.json(await rascunhoDoRelatorio(String(req.query.usuarioId ?? ''))) } catch (e) { falha(res, e) }
})
router.post('/fila-pensamento/servico/relatorios/:id/enviar', servico, async (req: Request, res: Response) => {
  try { res.json(await enviarRelatorio(agenteValido(req.body?.agente), String(req.params.id), req.body ?? {})) } catch (e) { falha(res, e) }
})

// ---------- Big Meta e micrometas (Etapa 3, 25/12) ----------
// Big Meta: um agente propõe (vendas no mês, servindo uma carta que é verdade), o outro confirma. Micrometa: desce
// pela jornada abaixo de uma meta ativa e só entra se a conta fecha com a conversão real (a do Funil).
router.get('/fila-pensamento/servico/metas/contas', servico, async (_req: Request, res: Response) => {
  res.json(await contasParaMetas())
})
router.get('/fila-pensamento/servico/metas/conta/:usuarioId', servico, async (req: Request, res: Response) => {
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: String(req.params.usuarioId) }, select: { id: true } })
  if (!u) { res.status(404).json({ error: 'Conta não encontrada' }); return }
  res.json(await lerMetas(u.id))
})
router.post('/fila-pensamento/servico/metas/big', servico, async (req: Request, res: Response) => {
  try { res.status(201).json(await proporBigMeta(agenteValido(req.body?.agente), req.body ?? {})) } catch (e) { falha(res, e) }
})
router.post('/fila-pensamento/servico/metas/:id/confirmar', servico, async (req: Request, res: Response) => {
  try { res.json(await confirmarBigMeta(agenteValido(req.body?.agente), String(req.params.id), req.body ?? {})) } catch (e) { falha(res, e) }
})
router.post('/fila-pensamento/servico/metas/micro', servico, async (req: Request, res: Response) => {
  try { res.status(201).json(await criarMicrometa(agenteValido(req.body?.agente), req.body ?? {})) } catch (e) { falha(res, e) }
})
// Metas decididas pelo João (29/12): o agente registra citando a ordem (texto e hora); entram ATIVAS, valem todo mês
// e só o João muda ou rejeita. Por conversão, o alvo sai da conversão real (o agente não informa número).
router.post('/fila-pensamento/servico/metas/big-do-joao', servico, async (req: Request, res: Response) => {
  try { res.status(201).json(await registrarBigMetaDoJoao(agenteValido(req.body?.agente), req.body ?? {})) } catch (e) { falha(res, e) }
})
router.post('/fila-pensamento/servico/metas/micro-do-joao', servico, async (req: Request, res: Response) => {
  try { res.status(201).json(await registrarMicrometaDoJoao(agenteValido(req.body?.agente), req.body ?? {})) } catch (e) { falha(res, e) }
})

// ---------- Questionamento entre departamentos com número (Etapa 4, 25/12) ----------
// Toda fala traz uma métrica do dicionário (sem R$) que o servidor calcula; resolvem entre si (acordo aceito pelo
// outro lado) ou o cérebro anota onde o número não fecha e o João decide.
router.get('/fila-pensamento/servico/questionamentos/metricas', servico, (_req: Request, res: Response) => {
  res.json({ metricas: metricasDaMesa() })
})
router.get('/fila-pensamento/servico/questionamentos/conta/:usuarioId', servico, async (req: Request, res: Response) => {
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: String(req.params.usuarioId) }, select: { id: true } })
  if (!u) { res.status(404).json({ error: 'Conta não encontrada' }); return }
  res.json(await lerQuestionamentos(u.id))
})
router.post('/fila-pensamento/servico/questionamentos', servico, async (req: Request, res: Response) => {
  try { res.status(201).json(await abrirQuestionamento(agenteValido(req.body?.agente), req.body ?? {})) } catch (e) { falha(res, e) }
})
router.post('/fila-pensamento/servico/questionamentos/:id/falar', servico, async (req: Request, res: Response) => {
  try { res.json(await falarQuestionamento(agenteValido(req.body?.agente), String(req.params.id), req.body ?? {})) } catch (e) { falha(res, e) }
})
router.post('/fila-pensamento/servico/questionamentos/:id/aceitar', servico, async (req: Request, res: Response) => {
  try { res.json(await aceitarAcordo(agenteValido(req.body?.agente), String(req.params.id), req.body ?? {})) } catch (e) { falha(res, e) }
})

router.get('/fila-pensamento/servico/medicao', servico, async (_req: Request, res: Response) => {
  res.json(await medirFila(null))
})

export default router
