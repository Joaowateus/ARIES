import { perfilClienteSchema } from '../lib/perfilCliente'
import { situacaoDoRobo } from '../lib/assistenteCadenciaCrm'
import { faltaParaSimular } from '../lib/assistentePreVenda'
import { ErroJornada, leadDaJornada, moverEtapa, registrarPerda } from '../lib/jornadaRegras'
import { motivoNovo } from '../lib/migracaoJornada'
import type { Etapa } from '../lib/etapasJornada'
import { temperaturaDoLead } from '../lib/temperaturaLead'
import { Router, Request, Response, NextFunction } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { aplicarCadenciasDoLeadNovo, cancelarLigacoesDoLead } from '../lib/ligacoes'
import { recalcularPagamentoComissao } from '../lib/comissoes'
import { Prisma } from '@prisma/client'
import { papelDoUsuario } from '../lib/papelHoje'
import { signProLaboreToken } from '../lib/jwtProLabore'
import { requireProLaboreAuth, requireDono, requireDonoOuSupervisor } from '../middleware/authProLabore'
import { requireModulo, requireAlgumModulo, requireEscopoEquipe, permissoesEfetivas, escopoDoPapel, TUDO } from '../lib/acessos'
import { acessosPessoaisSM, vendedorDoMembro } from '../lib/smAcesso'
import { normalizarDocumento } from '../lib/documento'
import { trocarPorTokenLongo, trocarCodigoPorTokenCurto, buscarContaInstagram, comApiDaEmpresa } from '../lib/instagramGraph'
import { sincronizarContaSocialMedia, rodarJobSocialMedia, diaBrasilia, inicioDoDiaBrasilia } from '../lib/socialMediaSync'
import { analisarContaSocialMedia } from '../lib/socialMediaResumo'
import { gerarPlanoDeCrescimento, MetasCrescimento, MetricasNegocio } from '../lib/planoCrescimento'
import { randomBytes } from 'crypto'
import { logger } from '../lib/logger'
import { origemPorCodigo } from '../lib/smAtribuicao'
import { ErroRegraVenda, alterarFechamento, darBaixaNaMoto, devolverMotoAoEstoque, exigirMesAberto, exigirSemRepetida, fechamentosDoAno, motoDaVenda, resolverPlaca } from '../lib/regrasVenda'
import { normalizarModelo } from '../lib/vendasCrmQualidade'
import { emitirPerdaDinheiro, emitirVendaDinheiro, invalidarPerdaDinheiro, invalidarVendaDinheiro } from '../lib/dinheiroMinimo'

/** Responde os erros das regras de venda (placa, repetida, mês fechado); devolve true se respondeu. */
function responderRegraVenda(res: Response, e: unknown) {
  if (!(e instanceof ErroRegraVenda)) return false
  res.status(e.status).json({ error: e.message, codigo: e.codigo, ...(e.dados ?? {}) })
  return true
}
import {
  ErroWhatsapp, evolutionConfigurada, estadoInstancia as estadoInstanciaWhatsapp, prepararConexao as prepararConexaoWhatsapp,
  listarInstancias as listarInstanciasWhatsapp,
  sessaoViva as sessaoVivaWhatsapp,
  configurarWebhook as configurarWebhookWhatsapp, reiniciarInstancia as reiniciarInstanciaWhatsapp, enviarTexto as enviarTextoWhatsapp,
} from '../lib/whatsappEvolution'
import { repararConexao, novaSessao as novaSessaoWhatsapp, limparSobras as limparSobrasWhatsapp, apagarInstancia as apagarInstanciaWhatsapp } from '../lib/assistenteReparo'
import { explicarQueda, resumoEventos, textoDoMotivo, type EventoConexao } from '../lib/whatsappConexao'
import { diagnosticarAssistentes } from '../lib/assistenteDiagnostico'
import { processarWebhookAssistente, marcarConectado as marcarAssistenteConectado, vincularOuCriarLead as vincularOuCriarLeadAssistente, enviarFotoNaConversa, avaliarJornada, atualizarNota } from '../lib/assistenteMotor'
import {
  CAMPOS_LEAD as CAMPOS_LEAD_ASSISTENTE, CONFIG_PADRAO as CONFIG_ASSISTENTE_PADRAO, lerConfig as lerConfigAssistente,
  linhasResumo as linhasResumoAssistente, iniciarRoteiro as iniciarRoteiroAssistente, avancarRoteiro as avancarRoteiroAssistente,
  casaGatilho as casaGatilhoAssistente, primeiroNome as primeiroNomeAssistente, respostaDoCampo as respostaDoCampoAssistente,
} from '../lib/assistenteRoteiro'
import { montarResumoAssistente } from '../lib/assistenteResumo'
import { ResultadoSimulacao, lerValor, resumoSimulacao } from '../lib/assistenteSimulacao'
import { mascararDadosPessoais } from '../lib/assistenteCaptura'
import { baseParaRobo, montarSimulacao, motoComPreco, registrarUso, respostasAtivas, respostasDaLojaParaIA, respostasParaIA, sugestoesDaBase, textoParaIA, ultimasDoCliente, vitrineDaLoja, SELECT_MOTO_VITRINE, paraVitrine } from '../lib/assistenteRespostas'
import { acharMotos, fichaParaIA, fichaTexto, nomeDaMoto } from '../lib/assistenteVitrine'
import { faixaNota } from '../lib/assistenteNota'
import { iaLigada as copilotoIaLigada, sugerirResposta, type SugestaoIA } from '../lib/copilotoIA'
import { sugestaoModelo } from '../lib/copilotoModelos'
import { memoriaParaIA } from '../lib/copiloto'
import { estagioAtingiu, funilDoMesDashboard, inicioMesBrasilia, mesBrasilia } from '../lib/jornada'
import { gastoDoMes, gastosDoPeriodo, type GastoDoMes } from '../lib/gastoAnuncios'
import { MOTIVOS_PERDA, TEMPERATURAS, leadWhereBase, leadsPassadosDoSdr } from '../lib/escopoLead'
import { SITUACOES_VISIVEIS } from '../lib/vendaConfirmada'
import { ehMascarado } from '../lib/dadoSensivel'
import { criarPosVenda } from '../lib/jornadaAtividades'
import { clienteNovoSchema, dadosLeadClienteNovo, validarClienteDaVenda } from '../lib/vendaCliente'

const router = Router()

const TETO_PRO_LABORE_PADRAO = 900

const MESES_LABEL = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

const VENDEDOR_SELECT = { id: true, nome: true, ativo: true, email: true, papel: true, vende: true, documento: true, tetoComissaoPorVenda: true, metaMensal: true, criadoEm: true, atualizadoEm: true } as const

// Pró-labore é sempre do dono — sacado de qualquer venda da operação,
// independente de quem vendeu. O teto é um único valor por conta, exceto
// quando o lead que originou a venda está classificado como "R"
// (renegociação) — aí usa o teto reduzido da conta, também configurável.
async function resolverTetoProLabore(usuarioId: string, tipoNegociacao?: string | null): Promise<number> {
  const parametro = await prisma.parametroLiquidez.upsert({
    where: { usuarioId },
    update: {},
    create: { usuarioId, tetoProLaborePorVenda: TETO_PRO_LABORE_PADRAO },
  })
  if (tipoNegociacao === 'R') return parametro.tetoProLaboreRenegociacao
  return parametro.tetoProLaborePorVenda
}

// Comissão é o que se paga ao vendedor daquela venda — usa o teto
// individual do vendedor quando definido, senão cai pro padrão da conta.
// Cada vendedor pode ter uma comissão diferente; sem isso, o teto era um
// valor único compartilhado por toda a operação. Numa negociação "R"
// (renegociação), o teto reduzido da conta vale sempre, mesmo se o
// vendedor tiver um teto individual definido — é uma regra da negociação,
// não do vendedor.
async function resolverTetoComissao(usuarioId: string, vendedorId?: string | null, tipoNegociacao?: string | null): Promise<number> {
  const parametro = await prisma.parametroLiquidez.upsert({
    where: { usuarioId },
    update: {},
    create: { usuarioId, tetoComissaoPadrao: TETO_PRO_LABORE_PADRAO },
  })
  if (tipoNegociacao === 'R') return parametro.tetoComissaoRenegociacao
  if (vendedorId) {
    const vendedor = await prisma.vendedor.findUnique({ where: { id: vendedorId }, select: { tetoComissaoPorVenda: true } })
    if (vendedor?.tetoComissaoPorVenda != null) return vendedor.tetoComissaoPorVenda
  }
  return parametro.tetoComissaoPadrao
}

// Datas de venda/mês de referência são conceitos de calendário puro (sem
// horário nem fuso) — por isso todo o agrupamento por mês/ano usa os
// getters/construtores UTC, nunca os locais. `new Date(y, m, d)` e
// `.getMonth()` dependem do fuso do processo que roda o código; se o
// servidor não estiver exatamente em UTC, uma venda no primeiro dia do
// mês/ano pode cair no mês anterior ou sumir do total do ano. Usando UTC
// em ponta a ponta (criação, filtro e agrupamento), o resultado é sempre
// o mesmo não importa o fuso do processo.
function primeiroDiaDoMesUTC(data: Date): Date {
  return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), 1))
}

function inicioDoAnoUTC(ano: number): Date {
  return new Date(Date.UTC(ano, 0, 1))
}

function fimDoAnoUTC(ano: number): Date {
  return new Date(Date.UTC(ano, 11, 31, 23, 59, 59, 999))
}

// A conta ProLaboreUsuario (DONO) é o "tenant": toda tabela é particionada
// por usuarioId, inclusive as vendas/leads de vendedores com login próprio.
// Um vendedor autenticado usa o mesmo usuarioId do dono (pra reaproveitar
// todo o particionamento existente) mais o vendedorId, que restringe as
// consultas só aos próprios registros.
// `vendedorIdFiltro` é o filtro universal de dashboard (dono/supervisor
// inspecionando a produção de um vendedor específico) — só tem efeito pra
// quem já enxerga a equipe inteira; um VENDEDOR autenticado continua preso
// à própria produção independente do que vier nesse parâmetro.
function vendaWhereBase(req: Request, vendedorIdFiltro?: string): { usuarioId: string; vendedorId?: string } {
  const usuarioId = req.proLaboreUser!.sub
  if (req.proLaboreUser!.papel === 'VENDEDOR') {
    return { usuarioId, vendedorId: req.proLaboreUser!.vendedorId! }
  }
  if (vendedorIdFiltro) return { usuarioId, vendedorId: vendedorIdFiltro }
  return { usuarioId }
}

// --- Autenticação (usuário único/multiusuário, independente do login multi-tenant do ARIES) ---

router.get('/auth/status', async (_req: Request, res: Response) => {
  const total = await prisma.proLaboreUsuario.count()
  res.json({ existeUsuario: total > 0 })
})

const setupSchema = z.object({
  nome: z.string().min(2, 'Nome muito curto'),
  email: z.string().email('Email inválido'),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
})

router.post('/auth/setup', async (req: Request, res: Response) => {
  const parse = setupSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const jaExiste = await prisma.proLaboreUsuario.count()
  if (jaExiste > 0) {
    res.status(409).json({ error: 'Usuário já configurado. Faça login.' })
    return
  }

  const { nome, email, senha } = parse.data
  const senhaHash = await bcrypt.hash(senha, 10)

  const usuario = await prisma.proLaboreUsuario.create({
    data: {
      nome,
      email,
      senhaHash,
      parametro: { create: { tetoProLaborePorVenda: TETO_PRO_LABORE_PADRAO } },
    },
  })

  const token = signProLaboreToken({ sub: usuario.id, email: usuario.email, nome: usuario.nome, papel: 'DONO' })
  res.status(201).json({ token, usuario: { id: usuario.id, nome: usuario.nome, email: usuario.email, papel: 'DONO' } })
})

const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  senha: z.string().min(1, 'Senha obrigatória'),
})

// Login único pra dono e vendedor: primeiro tenta como dono da operação,
// depois como vendedor com acesso concedido. As duas contas nunca
// compartilham email (checado na concessão de acesso), então não há
// ambiguidade em qual delas autentica.
router.post('/auth/login', async (req: Request, res: Response) => {
  const parse = loginSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const { email, senha } = parse.data

  const usuario = await prisma.proLaboreUsuario.findUnique({ where: { email } })
  if (usuario && (await bcrypt.compare(senha, usuario.senhaHash))) {
    const token = signProLaboreToken({ sub: usuario.id, email: usuario.email, nome: usuario.nome, papel: 'DONO' })
    res.json({ token, usuario: { id: usuario.id, nome: usuario.nome, email: usuario.email, papel: 'DONO', acessos: TUDO } })
    return
  }

  // E-mail sem diferença de maiúsculas: os acessos novos são salvos em minúsculas.
  const vendedor = await prisma.vendedor.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })
  if (vendedor?.senhaHash && vendedor.email && vendedor.ativo && (await bcrypt.compare(senha, vendedor.senhaHash))) {
    const papelVendedor = vendedor.papel === 'SUPERVISOR' ? 'SUPERVISOR' : 'VENDEDOR'
    const token = signProLaboreToken({
      sub: vendedor.usuarioId,
      email: vendedor.email,
      nome: vendedor.nome,
      papel: papelVendedor,
      vendedorId: vendedor.id,
    })
    res.json({ token, usuario: { id: vendedor.id, nome: vendedor.nome, email: vendedor.email, papel: papelVendedor, metaMensal: vendedor.metaMensal, tetoComissaoPorVenda: vendedor.tetoComissaoPorVenda, acessos: permissoesEfetivas(papelVendedor, vendedor.permissoes), escopo: escopoDoPapel(papelVendedor) } })
    return
  }

  // Responsável pelo Social Media (convite da tela 07). O token só abre o
  // espaço do papel: ver guardaPapelSocialMedia em lib/smAcesso.ts.
  const membroSm = await prisma.smMembro.findUnique({ where: { email: email.toLowerCase() } })
  if (membroSm?.senhaHash && membroSm.ativo && (await bcrypt.compare(senha, membroSm.senhaHash))) {
    await prisma.smMembro.update({ where: { id: membroSm.id }, data: { ultimoAcessoEm: new Date() } })
    const token = signProLaboreToken({ sub: membroSm.usuarioId, email: membroSm.email, nome: membroSm.nome, papel: 'SOCIAL_MEDIA', smMembroId: membroSm.id })
    const acessosSm = await acessosPessoaisSM(membroSm.usuarioId)
    res.json({ token, usuario: { id: membroSm.id, nome: membroSm.nome, email: membroSm.email, papel: 'SOCIAL_MEDIA', acessos: acessosSm, vendedorId: await vendedorPessoalSM(membroSm.id, acessosSm) } })
    return
  }

  res.status(401).json({ error: 'Email ou senha incorretos' })
})

/** Social Media com Agenda, Reuniões ou Anotações liberadas: o cadastro dele na equipe. */
async function vendedorPessoalSM(membroId: string, acessos: Record<string, string>): Promise<string | null> {
  return Object.values(acessos).some(n => n !== 'NENHUM') ? vendedorDoMembro(membroId) : null
}

router.get('/auth/me', requireProLaboreAuth, async (req: Request, res: Response) => {
  const { papel, vendedorId, sub, smMembroId } = req.proLaboreUser!

  if (papel === 'SOCIAL_MEDIA') {
    const membro = await prisma.smMembro.findUnique({ where: { id: smMembroId }, select: { id: true, nome: true, email: true } })
    if (!membro) {
      res.status(404).json({ error: 'Acesso não encontrado' })
      return
    }
    // Agenda, Reuniões e Anotações que o gestor liberou para o papel.
    const acessos = await acessosPessoaisSM(sub)
    // Cadastro dela na equipe: é com ele que a Agenda reconhece as tarefas passadas para ela.
    res.json({ ...membro, papel, acessos, vendedorId: await vendedorPessoalSM(membro.id, acessos) })
    return
  }

  if (papel === 'VENDEDOR' || papel === 'SUPERVISOR') {
    const vendedor = await prisma.vendedor.findUnique({
      where: { id: vendedorId },
      select: { id: true, nome: true, email: true, metaMensal: true, tetoComissaoPorVenda: true },
    })
    if (!vendedor || !vendedor.email) {
      res.status(404).json({ error: 'Vendedor não encontrado' })
      return
    }
    // Papel e permissões vêm do banco a cada pedido (requireProLaboreAuth),
    // então a tela mostra exatamente o que as rotas estão aplicando agora.
    res.json({ id: vendedor.id, nome: vendedor.nome, email: vendedor.email, papel, metaMensal: vendedor.metaMensal, tetoComissaoPorVenda: vendedor.tetoComissaoPorVenda, acessos: req.acessos, escopo: escopoDoPapel(papel) })
    return
  }

  const usuario = await prisma.proLaboreUsuario.findUnique({
    where: { id: sub },
    select: { id: true, nome: true, email: true },
  })
  if (!usuario) {
    res.status(404).json({ error: 'Usuário não encontrado' })
    return
  }
  res.json({ ...usuario, papel: 'DONO', acessos: TUDO })
})

const recuperarSchema = z.object({
  codigo: z.string().min(1, 'Código de recuperação obrigatório'),
  email: z.string().email('Email inválido'),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
  nome: z.string().min(2).optional(),
})

// Recuperação de acesso do dono — não precisa do email/senha antigos, só do
// código definido em PRO_LABORE_RECOVERY_SECRET (variável de ambiente do
// servidor, que só quem administra o deploy consegue ver/definir). Atualiza
// a conta existente em vez de recriar, então nenhum dado (vendas,
// vendedores etc.) é perdido.
router.post('/auth/recuperar', async (req: Request, res: Response) => {
  const segredo = process.env.PRO_LABORE_RECOVERY_SECRET
  if (!segredo) {
    res.status(503).json({ error: 'Recuperação não configurada neste servidor. Defina PRO_LABORE_RECOVERY_SECRET no ambiente e tente novamente.' })
    return
  }

  const parse = recuperarSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  if (parse.data.codigo !== segredo) {
    res.status(401).json({ error: 'Código de recuperação inválido' })
    return
  }

  const usuario = await prisma.proLaboreUsuario.findFirst()
  if (!usuario) {
    res.status(404).json({ error: 'Nenhuma conta encontrada. Use a tela de configuração inicial para criar uma.' })
    return
  }

  const senhaHash = await bcrypt.hash(parse.data.senha, 10)
  const atualizado = await prisma.proLaboreUsuario.update({
    where: { id: usuario.id },
    data: { email: parse.data.email, senhaHash, ...(parse.data.nome ? { nome: parse.data.nome } : {}) },
  })

  res.json({ ok: true, email: atualizado.email })
})

// --- Parâmetros de liquidez ---

router.get('/parametros', requireProLaboreAuth, async (req: Request, res: Response) => {
  const parametro = await prisma.parametroLiquidez.upsert({
    where: { usuarioId: req.proLaboreUser!.sub },
    update: {},
    create: { usuarioId: req.proLaboreUser!.sub, tetoProLaborePorVenda: TETO_PRO_LABORE_PADRAO },
  })
  // Social Media (ferramenta pessoal Agenda): só os parâmetros da agenda.
  // Tetos, metas financeiras e custos da operação não vazam para o papel.
  if (req.proLaboreUser!.smMembroId) {
    const { agendaLimiarBomPct, agendaLimiarAtencaoPct, agendaLimiarEfetividadeAltaPct, agendaLimiarOscilacaoPct, agendaAlertaAderenciaPct, agendaAlertaDiasConsecutivos, agendaAlertaQuedaEfetividadePct, agendaReconhecimentoSemanas, metaPostagensSemanais, fraseMotivacional } = parametro as Record<string, unknown>
    res.json({ agendaLimiarBomPct, agendaLimiarAtencaoPct, agendaLimiarEfetividadeAltaPct, agendaLimiarOscilacaoPct, agendaAlertaAderenciaPct, agendaAlertaDiasConsecutivos, agendaAlertaQuedaEfetividadePct, agendaReconhecimentoSemanas, metaPostagensSemanais, fraseMotivacional })
    return
  }
  res.json(parametro)
})

const parametrosSchema = z.object({
  tetoProLaborePorVenda: z.number().positive('Teto deve ser positivo').optional(),
  tetoComissaoPadrao: z.number().positive('Teto deve ser positivo').optional(),
  tetoProLaboreRenegociacao: z.number().nonnegative('Teto deve ser positivo ou zero').optional(),
  tetoComissaoRenegociacao: z.number().nonnegative('Teto deve ser positivo ou zero').optional(),
  metaFaturamentoAnual: z.number().positive('Meta deve ser positiva').optional(),
  metaMensalPadrao: z.number().positive('Meta deve ser positiva').optional(),
  custoPorLeadTopo: z.number().nonnegative('Custo deve ser positivo ou zero').optional(),
  diasLeadParado: z.number().int().min(1, 'Mínimo de 1 dia').max(90, 'Máximo de 90 dias').optional(),
  fraseMotivacional: z.string().max(280, 'Frase muito longa').optional(),
  agendaLimiarBomPct: z.number().min(0).max(100).optional(),
  agendaLimiarAtencaoPct: z.number().min(0).max(100).optional(),
  agendaLimiarEfetividadeAltaPct: z.number().min(0).max(100).optional(),
  agendaLimiarOscilacaoPct: z.number().min(0).max(100).optional(),
  agendaAlertaAderenciaPct: z.number().min(0).max(100).optional(),
  agendaAlertaDiasConsecutivos: z.number().int().positive().optional(),
  agendaAlertaQuedaEfetividadePct: z.number().min(0).max(100).optional(),
  agendaReconhecimentoSemanas: z.number().int().positive().optional(),
  motivosOcorrenciaCsv: z.string().optional(),
  metaPostagensSemanais: z.number().int().positive('Meta deve ser positiva').optional(),
  planoRoasMinimo: z.number().nonnegative('Meta deve ser positiva ou zero').optional(),
  planoRoasSaudavel: z.number().nonnegative('Meta deve ser positiva ou zero').optional(),
  planoConversaoMinimaPct: z.number().min(0).max(100).optional(),
  planoConversaoConsolidadaPct: z.number().min(0).max(100).optional(),
  planoEngajamentoMinimoPct: z.number().min(0).max(100).optional(),
  planoLeadsOrganicosMinimo: z.number().int().nonnegative('Meta deve ser positiva ou zero').optional(),
  planoConcentracaoMaximaLiderPct: z.number().min(0).max(100).optional(),
})

router.put('/parametros', requireProLaboreAuth, requireModulo('configuracoes', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = parametrosSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const parametro = await prisma.parametroLiquidez.upsert({
    where: { usuarioId: req.proLaboreUser!.sub },
    update: parse.data,
    create: { usuarioId: req.proLaboreUser!.sub, ...parse.data },
  })
  res.json(parametro)
})

// --- Metas por etapa da jornada de compra (mesmo conceito de MetaFunilEtapa
// do CRM principal: conversão mínima, perda máxima ou custo máximo, cada
// etapa com só um tipo ativo por vez) ---

const ETAPAS_FUNIL_PL = ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA', 'FECHADO'] as const

router.get('/funil-metas', requireProLaboreAuth, async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const existentes = await prisma.metaFunilProLabore.findMany({ where: { usuarioId } })
  const porEtapa = new Map(existentes.map(m => [m.etapa, m]))

  const faltando = ETAPAS_FUNIL_PL.filter(etapa => !porEtapa.has(etapa))
  if (faltando.length) {
    await prisma.$transaction(
      faltando.map(etapa =>
        prisma.metaFunilProLabore.upsert({
          where: { usuarioId_etapa: { usuarioId, etapa } },
          update: {},
          create: { usuarioId, etapa },
        })
      )
    )
    res.json(await prisma.metaFunilProLabore.findMany({ where: { usuarioId } }))
    return
  }
  res.json(existentes)
})

const metaFunilProLaboreSchema = z.object({
  metaPct: z.number().min(0).max(1).optional(),
  metaCusto: z.number().nonnegative().optional(),
  tipoMeta: z.enum(['MINIMO', 'MAXIMO_PERDA', 'MAXIMO_CUSTO']).optional(),
})

router.put('/funil-metas/:etapa', requireProLaboreAuth, requireModulo('configuracoes', 'EDITAR'), async (req: Request, res: Response) => {
  const etapa = String(req.params.etapa)
  if (!(ETAPAS_FUNIL_PL as readonly string[]).includes(etapa)) {
    res.status(400).json({ error: 'Etapa inválida' })
    return
  }
  const parse = metaFunilProLaboreSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const usuarioId = req.proLaboreUser!.sub
  const meta = await prisma.metaFunilProLabore.upsert({
    where: { usuarioId_etapa: { usuarioId, etapa } },
    update: parse.data,
    create: { usuarioId, etapa, ...parse.data },
  })
  res.json(meta)
})

// --- Vendedores (leitura: quem vê a equipe ou escolhe pessoas; gestão: módulo Vendedores; login: só o dono) ---

// A lista da equipe aparece em filtros e seletores (CRM, vendas, agenda,
// ocorrências). Quem vê só os próprios dados não precisa dela, a não ser
// que um módulo liberado peça para escolher pessoas.
function requireListaDaEquipe(req: Request, res: Response, next: NextFunction): void {
  const { papel } = req.proLaboreUser!
  const a = req.acessos ?? {}
  if (papel === 'DONO' || papel === 'SUPERVISOR' || ['vendedores', 'vendas', 'ocorrencias'].some(c => a[c] && a[c] !== 'NENHUM') || a.agenda === 'EDITAR') { next(); return }
  res.status(403).json({ error: 'Seu acesso mostra só os seus dados.' })
}

router.get('/vendedores', requireProLaboreAuth, requireListaDaEquipe, async (req: Request, res: Response) => {
  const vendedores = await prisma.vendedor.findMany({
    where: { usuarioId: req.proLaboreUser!.sub },
    select: VENDEDOR_SELECT,
    orderBy: { nome: 'asc' },
  })
  // Quem só precisa da lista para escolher um nome (agenda, passagem) vê dos
  // colegas só nome e papel: e-mail, documento, teto de comissão e meta ficam
  // com o dono, o supervisor e quem tem acesso à aba Equipe.
  const { papel, vendedorId } = req.proLaboreUser!
  const verTudo = papel === 'DONO' || papel === 'SUPERVISOR' || (req.acessos?.vendedores ?? 'NENHUM') !== 'NENHUM'
  res.json(verTudo ? vendedores : vendedores.map(v => (v.id === vendedorId ? v : { id: v.id, nome: v.nome, ativo: v.ativo, papel: v.papel, vende: v.vende, email: null, documento: null, tetoComissaoPorVenda: null, metaMensal: null, criadoEm: v.criadoEm, atualizadoEm: v.atualizadoEm })))
})

const criarVendedorSchema = z.object({
  nome: z.string().min(2, 'Nome muito curto'),
  documento: z.string().max(30).nullable().optional(), // CPF ou CNPJ
})

router.post('/vendedores', requireProLaboreAuth, requireModulo('vendedores', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = criarVendedorSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const doc = normalizarDocumento(parse.data.documento)
  if (!doc.ok) { res.status(400).json({ error: doc.erro }); return }
  const vendedor = await prisma.vendedor.create({
    data: { usuarioId: req.proLaboreUser!.sub, nome: parse.data.nome, documento: doc.valor },
    select: VENDEDOR_SELECT,
  })
  res.status(201).json(vendedor)
})

const editarVendedorSchema = z.object({
  nome: z.string().min(2).optional(),
  ativo: z.boolean().optional(),
  papel: z.enum(['VENDEDOR', 'SUPERVISOR']).optional(),
  tetoComissaoPorVenda: z.number().positive('Teto deve ser positivo').nullable().optional(),
  metaMensal: z.number().positive('Meta deve ser positiva').nullable().optional(),
  documento: z.string().max(30).nullable().optional(), // CPF ou CNPJ
})

router.patch('/vendedores/:id', requireProLaboreAuth, requireModulo('vendedores', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = editarVendedorSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.vendedor.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Vendedor não encontrado' })
    return
  }
  if (req.proLaboreUser!.papel !== 'DONO' && (atual.id === req.proLaboreUser!.vendedorId || parse.data.papel !== undefined)) {
    res.status(403).json({ error: atual.id === req.proLaboreUser!.vendedorId ? 'O seu próprio cadastro (meta e teto) só o gestor muda.' : 'Só o gestor muda o acesso de alguém.' })
    return
  }
  let documento: string | null | undefined
  if (parse.data.documento !== undefined) {
    const doc = normalizarDocumento(parse.data.documento)
    if (!doc.ok) { res.status(400).json({ error: doc.erro }); return }
    documento = doc.valor
  }
  const vendedor = await prisma.vendedor.update({ where: { id: atual.id }, data: { ...parse.data, documento }, select: VENDEDOR_SELECT })
  res.json(vendedor)
})

router.delete('/vendedores/:id', requireProLaboreAuth, requireModulo('vendedores', 'EDITAR'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.vendedor.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Vendedor não encontrado' })
    return
  }
  if (req.proLaboreUser!.papel !== 'DONO' && atual.email) {
    res.status(403).json({ error: 'Essa pessoa tem login no sistema: só o gestor pode excluir.' })
    return
  }
  const [comprovantes, recibos] = await Promise.all([
    prisma.pagamentoComissao.count({ where: { vendedorId: atual.id } }),
    prisma.lancamentoFinanceiro.count({ where: { vendedorId: atual.id } }),
  ])
  if (recibos > 0) {
    res.status(409).json({ error: `Essa pessoa tem ${recibos} recibo${recibos > 1 ? 's' : ''} no Financeiro (ajuda de custo, vale…). Desative em vez de excluir, pra não perder o histórico.` })
    return
  }
  if (comprovantes > 0) {
    res.status(409).json({ error: `Esse vendedor tem ${comprovantes} comprovante${comprovantes > 1 ? 's' : ''} de comissão registrado${comprovantes > 1 ? 's' : ''}. Desative o vendedor em vez de excluir, pra não perder o histórico.` })
    return
  }
  await prisma.vendedor.delete({ where: { id: atual.id } })
  res.json({ ok: true })
})

const concederAcessoSchema = z.object({
  email: z.string().email('Email inválido'),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
})

// Concede login individual a um vendedor já cadastrado. O email precisa ser
// único entre a conta do dono e todos os vendedores — é ele que decide, no
// login, qual das duas contas está autenticando.
router.post('/vendedores/:id/acesso', requireProLaboreAuth, requireDono, async (req: Request, res: Response) => {
  const parse = concederAcessoSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.vendedor.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Vendedor não encontrado' })
    return
  }

  const { email, senha } = parse.data
  const [emailDoDono, emailDeOutroVendedor, emailDoSocialMedia] = await Promise.all([
    prisma.proLaboreUsuario.findUnique({ where: { email } }),
    prisma.vendedor.findFirst({ where: { email, NOT: { id: atual.id } } }),
    prisma.smMembro.findUnique({ where: { email: email.toLowerCase() } }),
  ])
  if (emailDoDono || emailDeOutroVendedor || emailDoSocialMedia) {
    res.status(409).json({ error: 'Este email já está em uso' })
    return
  }

  const senhaHash = await bcrypt.hash(senha, 10)
  const vendedor = await prisma.vendedor.update({
    where: { id: atual.id },
    data: { email, senhaHash },
    select: VENDEDOR_SELECT,
  })
  res.json(vendedor)
})

router.delete('/vendedores/:id/acesso', requireProLaboreAuth, requireDono, async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.vendedor.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Vendedor não encontrado' })
    return
  }
  const vendedor = await prisma.vendedor.update({
    where: { id: atual.id },
    data: { email: null, senhaHash: null },
    select: VENDEDOR_SELECT,
  })
  res.json(vendedor)
})

// --- Vendas (cadastro exclusivo do dono — vendedor não registra a própria venda) ---

const VENDA_INCLUDE = {
  vendedor: { select: { id: true, nome: true } },
  lead: { select: { id: true, nomeCliente: true } },
  pagamentoComissao: { select: { id: true, numero: true, pagoEm: true } },
  pagamentoProLabore: { select: { id: true, numero: true, pagoEm: true } },
} satisfies Prisma.VendaInclude

router.get('/vendas', requireProLaboreAuth, requireModulo('vendas', 'VER'), async (req: Request, res: Response) => {
  const { ano } = req.query
  const where: { usuarioId: string; vendedorId?: string; data?: { gte: Date; lte: Date } } = vendaWhereBase(req)
  if (typeof ano === 'string' && /^\d{4}$/.test(ano)) {
    where.data = { gte: inicioDoAnoUTC(Number(ano)), lte: fimDoAnoUTC(Number(ano)) }
  }

  // A lista mostra também as que aguardam a confirmação do dono (com o selo).
  const vendas = await prisma.venda.findMany({
    where: { ...where, ...SITUACOES_VISIVEIS },
    include: VENDA_INCLUDE,
    orderBy: { data: 'desc' },
  })
  res.json(vendas)
})

const criarVendaSchema = z.object({
  data: z.string().min(1, 'Data obrigatória'),
  valorVenda: z.number().positive('Valor da venda deve ser positivo'),
  valorProLabore: z.number().positive('Valor de pró-labore deve ser positivo'),
  vendedorId: z.string().optional(),
  valorComissao: z.number().min(0, 'Comissão não pode ser negativa').optional(),
  observacao: z.string().optional(),
  placa: z.string().optional(),
  motoId: z.string().optional(),
  // Item 6 auditoria: modelo vendido e cidade (ausente = pendência visível).
  modelo: z.string().trim().min(2).max(60).optional(),
  cidade: z.string().trim().min(2).max(80).optional(),
  confirmarRepetida: z.boolean().optional(),
  // Origem→venda: cliente obrigatório (lead do CRM ou cliente novo).
  leadId: z.string().optional(),
  clienteNovo: clienteNovoSchema.optional(),
  importacaoHistorica: z.boolean().optional(),
})

// Motos do estoque que ainda podem ser vendidas (para escolher no lançamento da venda).
router.get('/vendas/estoque', requireProLaboreAuth, requireModulo('vendas', 'VER'), async (req: Request, res: Response) => {
  const motos = await prisma.smMotoEstoque.findMany({
    where: { usuarioId: req.proLaboreUser!.sub, situacao: { not: 'VENDIDA' } },
    select: { id: true, modelo: true, marca: true, ano: true, cor: true, versao: true, placa: true, preco: true, situacao: true },
    orderBy: [{ situacao: 'asc' }, { modelo: 'asc' }],
  })
  res.json(motos)
})

// Fechamento do mês (só o dono): o mês conferido não aceita venda nova, edição nem exclusão.
router.get('/vendas/fechamentos', requireProLaboreAuth, requireModulo('vendas', 'VER'), async (req: Request, res: Response) => {
  const ano = Number(req.query.ano) || new Date().getUTCFullYear()
  res.json(await fechamentosDoAno(req.proLaboreUser!.sub, ano))
})
router.post('/vendas/fechamentos', requireProLaboreAuth, requireDono, async (req: Request, res: Response) => {
  const acao = req.body?.acao === 'reabrir' ? 'reabrir' : 'fechar'
  try {
    const usuario = await prisma.proLaboreUsuario.findUnique({ where: { id: req.proLaboreUser!.sub }, select: { nome: true, email: true } })
    await alterarFechamento(req.proLaboreUser!.sub, String(req.body?.mes ?? ''), acao, usuario?.nome ?? usuario?.email ?? null)
    res.json(await fechamentosDoAno(req.proLaboreUser!.sub, Number(String(req.body.mes).slice(0, 4))))
  } catch (e) { if (!responderRegraVenda(res, e)) throw e }
})

router.post('/vendas', requireProLaboreAuth, requireModulo('vendas', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = criarVendaSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const usuarioId = req.proLaboreUser!.sub
  const { valorVenda, valorProLabore } = parse.data
  const clienteVenda = validarClienteDaVenda(parse.data, req.proLaboreUser!.papel)
  if (!clienteVenda.ok) {
    res.status(clienteVenda.status).json({ error: clienteVenda.erro })
    return
  }
  // Lead do CRM: a venda herda vendedor e origem dele.
  const leadExistente = parse.data.leadId
    ? await prisma.lead.findFirst({ where: { id: parse.data.leadId, usuarioId } })
    : null
  if (parse.data.leadId && !leadExistente) {
    res.status(404).json({ error: 'Lead não encontrado' })
    return
  }
  if (leadExistente?.vendaId) {
    res.status(409).json({ error: 'Lead já convertido em venda' })
    return
  }
  // Acesso "só os próprios dados": a venda é sempre de quem registra.
  const vendedorId = req.proLaboreUser!.papel === 'VENDEDOR'
    ? req.proLaboreUser!.vendedorId
    : parse.data.vendedorId ?? leadExistente?.vendedorId ?? undefined
  const valorComissao = vendedorId ? parse.data.valorComissao ?? 0 : undefined

  if (vendedorId) {
    const vendedor = await prisma.vendedor.findFirst({ where: { id: vendedorId, usuarioId } })
    if (!vendedor) {
      res.status(400).json({ error: 'Vendedor não encontrado' })
      return
    }
  }

  const tetoProLabore = await resolverTetoProLabore(usuarioId, leadExistente?.tipoNegociacao)
  if (valorProLabore > tetoProLabore) {
    res.status(400).json({ error: `O pró-labore não pode ultrapassar o teto configurado (${tetoProLabore})` })
    return
  }
  if (valorProLabore > valorVenda) {
    res.status(400).json({ error: 'O pró-labore não pode ser maior que o valor da venda' })
    return
  }

  if (valorComissao !== undefined) {
    const tetoComissao = await resolverTetoComissao(usuarioId, vendedorId, leadExistente?.tipoNegociacao)
    if (valorComissao > tetoComissao) {
      res.status(400).json({ error: `A comissão não pode ultrapassar o teto configurado (${tetoComissao})` })
      return
    }
    if (valorComissao > valorVenda) {
      res.status(400).json({ error: 'A comissão não pode ser maior que o valor da venda' })
      return
    }
  }

  const dataVenda = new Date(parse.data.data)
  let placa: string | null, motoId: string | null
  try {
    placa = resolverPlaca(parse.data.placa, parse.data.observacao)
    const moto = await motoDaVenda(usuarioId, parse.data.motoId, placa)
    motoId = moto.motoId; placa = placa ?? moto.placa
    await exigirMesAberto(usuarioId, dataVenda)
    await exigirSemRepetida(usuarioId, { placa, valorVenda, data: dataVenda, vendedorId }, parse.data.confirmarRepetida)
  } catch (e) { if (responderRegraVenda(res, e)) return; throw e }

  // Código do post colado na observação (#P-..., #BIO): a venda fica creditada ao post.
  // Com lead do CRM, a origem herdada é a do lead (campanha/post/canal).
  const origemPost = leadExistente
    ? { origem: leadExistente.origem, postCode: leadExistente.postCode, midiaId: leadExistente.midiaId, canalEntrada: leadExistente.canalEntrada }
    : await origemPorCodigo(usuarioId, parse.data.observacao)
  const agora = new Date()
  // Venda + vínculo com o cliente na mesma transação: nunca nasce venda
  // nova sem lead, nem lead fechado sem venda.
  const venda = await prisma.$transaction(async tx => {
    const criada = await tx.venda.create({
      data: {
        usuarioId,
        vendedorId,
        ...origemPost,
        placa,
        motoId,
        modelo: normalizarModelo(parse.data.modelo),
        cidade: parse.data.cidade?.trim() || null,
        data: dataVenda,
        valorVenda,
        valorProLabore,
        valorComissao,
        observacao: parse.data.observacao,
      },
    })
    if (leadExistente) {
      await tx.lead.update({
        where: { id: leadExistente.id },
        data: {
          estagio: 'FECHADO', fechadoEm: agora, vendaId: criada.id,
          ...(leadExistente.etapa ? { etapa: 'VENDA', fase: 'FECHAMENTO', entrouNaEtapaEm: agora, vendaSemVisita: leadExistente.etapa !== 'VISITA', revisarEtapa: false } : {}),
        },
      })
      await tx.leadEstagioHistorico.create({
        data: { leadId: leadExistente.id, estagioAnterior: leadExistente.etapa ?? leadExistente.estagio, estagioNovo: leadExistente.etapa ? 'VENDA' : 'FECHADO' },
      })
    } else if (parse.data.clienteNovo) {
      const leadNovo = await tx.lead.create({
        data: dadosLeadClienteNovo({ usuarioId, vendedorId, clienteNovo: parse.data.clienteNovo, valorVenda, vendaId: criada.id, agora }),
      })
      await tx.leadEstagioHistorico.create({
        data: { leadId: leadNovo.id, estagioAnterior: null, estagioNovo: 'FECHADO' },
      })
    }
    return tx.venda.findUniqueOrThrow({ where: { id: criada.id }, include: VENDA_INCLUDE })
  })
  await darBaixaNaMoto(motoId, dataVenda)
  if (leadExistente) {
    await cancelarLigacoesDoLead(prisma, leadExistente.id, 'Venda fechada')
    await prisma.leadFollow.updateMany({ where: { leadId: leadExistente.id, tipo: 'CREDITO', status: 'PENDENTE' }, data: { status: 'CANCELADO', resultado: 'Venda fechada' } })
    if (leadExistente.etapa && venda.situacao === 'CONFIRMADA') await criarPosVenda({ id: leadExistente.id, usuarioId, vendedorId: leadExistente.vendedorId }, agora)
  }
  await emitirVendaDinheiro(venda.id) // Dinheiro mínimo (flag DINHEIRO_MINIMO)
  res.status(201).json(venda)
})

const editarVendaSchema = z.object({
  valorVenda: z.number().positive().optional(),
  valorProLabore: z.number().positive().optional(),
  vendedorId: z.string().nullable().optional(),
  valorComissao: z.number().min(0, 'Comissão não pode ser negativa').nullable().optional(),
  observacao: z.string().optional(),
  placa: z.string().nullable().optional(),
  modelo: z.string().trim().min(2).max(60).nullable().optional(),
  cidade: z.string().trim().min(2).max(80).nullable().optional(),
  confirmarRepetida: z.boolean().optional(),
})

router.patch('/vendas/:id', requireProLaboreAuth, requireModulo('vendas', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = editarVendaSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.venda.findFirst({ where: { id: String(req.params.id), ...vendaWhereBase(req) } })
  if (!atual) {
    res.status(404).json({ error: 'Venda não encontrada' })
    return
  }
  if (req.proLaboreUser!.papel === 'VENDEDOR' && parse.data.vendedorId !== undefined && parse.data.vendedorId !== req.proLaboreUser!.vendedorId) {
    res.status(403).json({ error: 'Seu acesso registra só as suas vendas.' })
    return
  }
  let placaNova = atual.placa
  try {
    await exigirMesAberto(usuarioId, atual.data)
    if (parse.data.placa !== undefined) placaNova = resolverPlaca(parse.data.placa ?? '', parse.data.observacao ?? atual.observacao)
    else if (!atual.placa && parse.data.observacao !== undefined) placaNova = resolverPlaca(null, parse.data.observacao)
    if (placaNova && placaNova !== atual.placa) await exigirSemRepetida(usuarioId, { placa: placaNova, valorVenda: atual.valorVenda, data: atual.data, ignorarId: atual.id }, parse.data.confirmarRepetida)
  } catch (e) { if (responderRegraVenda(res, e)) return; throw e }
  // Placa nova numa venda sem moto: se a moto está no estoque, liga e dá baixa.
  const motoNova = !atual.motoId && placaNova && placaNova !== atual.placa ? (await motoDaVenda(usuarioId, null, placaNova)).motoId : null

  if (parse.data.vendedorId) {
    const vendedor = await prisma.vendedor.findFirst({ where: { id: parse.data.vendedorId, usuarioId } })
    if (!vendedor) {
      res.status(400).json({ error: 'Vendedor não encontrado' })
      return
    }
  }

  const valorVenda = parse.data.valorVenda ?? atual.valorVenda
  const valorProLabore = parse.data.valorProLabore ?? atual.valorProLabore
  const vendedorIdEfetivo = parse.data.vendedorId === undefined ? atual.vendedorId : parse.data.vendedorId
  const valorComissaoEfetivo = vendedorIdEfetivo == null
    ? undefined
    : parse.data.valorComissao === undefined ? atual.valorComissao ?? 0 : parse.data.valorComissao ?? 0

  // Comissão já paga fica travada: o comprovante impresso tem esse valor e
  // esse vendedor. Pra corrigir, desmarca o pagamento antes.
  if (atual.pagamentoComissaoId && (vendedorIdEfetivo !== atual.vendedorId || (valorComissaoEfetivo ?? null) !== atual.valorComissao)) {
    const pg = await prisma.pagamentoComissao.findUnique({ where: { id: atual.pagamentoComissaoId }, select: { numero: true } })
    res.status(409).json({ error: `A comissão dessa venda já foi paga (comprovante nº ${pg?.numero ?? '?'}). Desmarque o pagamento na coluna "Comissão paga" antes de mudar o vendedor ou o valor da comissão.` })
    return
  }
  // Pró-labore já pago: o dono pode corrigir o valor (20/11, fim do teto de R$ 900); o recibo
  // é recalculado com o novo total logo abaixo e a mudança fica na auditoria. Os demais perfis
  // continuam travados.
  const proLaborePagoMudou = !!atual.pagamentoProLaboreId && valorProLabore !== atual.valorProLabore
  if (proLaborePagoMudou && req.proLaboreUser!.papel !== 'DONO') {
    const pg = await prisma.pagamentoComissao.findUnique({ where: { id: atual.pagamentoProLaboreId! }, select: { numero: true } })
    res.status(409).json({ error: `O pró-labore dessa venda já foi pago (recibo nº ${pg?.numero ?? '?'}). Só o dono corrige o valor de um pró-labore já pago.` })
    return
  }

  const tetoProLabore = await resolverTetoProLabore(usuarioId)
  if (valorProLabore > tetoProLabore) {
    res.status(400).json({ error: `O pró-labore não pode ultrapassar o teto configurado (${tetoProLabore})` })
    return
  }
  if (valorProLabore > valorVenda) {
    res.status(400).json({ error: 'O pró-labore não pode ser maior que o valor da venda' })
    return
  }

  if (valorComissaoEfetivo !== undefined) {
    const tetoComissao = await resolverTetoComissao(usuarioId, vendedorIdEfetivo)
    if (valorComissaoEfetivo > tetoComissao) {
      res.status(400).json({ error: `A comissão não pode ultrapassar o teto configurado (${tetoComissao})` })
      return
    }
    if (valorComissaoEfetivo > valorVenda) {
      res.status(400).json({ error: 'A comissão não pode ser maior que o valor da venda' })
      return
    }
  }

  const venda = await prisma.venda.update({
    where: { id: atual.id },
    data: {
      valorVenda,
      valorProLabore,
      vendedorId: parse.data.vendedorId === undefined ? atual.vendedorId : parse.data.vendedorId,
      valorComissao: valorComissaoEfetivo ?? null,
      observacao: parse.data.observacao ?? atual.observacao,
      placa: placaNova,
      ...(parse.data.modelo !== undefined ? { modelo: normalizarModelo(parse.data.modelo) } : {}),
      ...(parse.data.cidade !== undefined ? { cidade: parse.data.cidade?.trim() || null } : {}),
      ...(motoNova ? { motoId: motoNova } : {}),
    },
    include: VENDA_INCLUDE,
  })
  if (motoNova) await darBaixaNaMoto(motoNova, atual.data)
  // Recibo do pró-labore já emitido: passa a ter o total novo (as vendas dele somadas de novo).
  if (proLaborePagoMudou) await recalcularPagamentoComissao(prisma, atual.pagamentoProLaboreId!)
  await emitirVendaDinheiro(atual.id) // Dinheiro mínimo: reemissão atualiza valor (flag)
  res.json(proLaborePagoMudou ? await prisma.venda.findUnique({ where: { id: atual.id }, include: VENDA_INCLUDE }) : venda)
})

router.delete('/vendas/:id', requireProLaboreAuth, requireModulo('vendas', 'EDITAR'), async (req: Request, res: Response) => {
  const atual = await prisma.venda.findFirst({ where: { id: String(req.params.id), ...vendaWhereBase(req) } })
  if (!atual) {
    res.status(404).json({ error: 'Venda não encontrada' })
    return
  }
  try { await exigirMesAberto(atual.usuarioId, atual.data) } catch (e) { if (responderRegraVenda(res, e)) return; throw e }
  await invalidarVendaDinheiro(atual.usuarioId, atual.id, 'EXCLUIDO') // Dinheiro mínimo (flag)
  await prisma.venda.delete({ where: { id: atual.id } })
  await devolverMotoAoEstoque(atual.motoId)
  // A venda saiu dos comprovantes: refaz o total (ou cancela o comprovante vazio).
  if (atual.pagamentoComissaoId) await recalcularPagamentoComissao(prisma, atual.pagamentoComissaoId)
  if (atual.pagamentoProLaboreId) await recalcularPagamentoComissao(prisma, atual.pagamentoProLaboreId)
  res.json({ ok: true })
})

// --- Leads / funil de vendas (esteira comercial) ---

const ESTAGIOS_LEAD = ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA', 'FECHADO', 'PERDIDO'] as const
const TIPOS_LEAD = ['TRAFEGO', 'ORGANICO'] as const
// P = pagamento integral (tetos normais da conta) | R = renegociação (tetos
// reduzidos, ver ParametroLiquidez.tetoProLaboreRenegociacao/tetoComissaoRenegociacao).
const TIPOS_NEGOCIACAO = ['P', 'R'] as const

// `historico` vai junto pro cliente poder saber QUANDO um lead alcançou
// cada etapa (não só em que etapa ele está agora) — necessário pra filtrar
// o funil por período corretamente (ver dataAlcancouEtapa no frontend):
// sem isso, "abordados essa semana" só dava pra aproximar por `criadoEm`
// do lead, o que sub-contava qualquer lead que avançou de etapa depois de
// ter sido criado fora do período filtrado.
const LEAD_INCLUDE = {
  vendedor: { select: { id: true, nome: true } },
  historico: { select: { estagioNovo: true, criadoEm: true, origem: true, motivo: true }, orderBy: { criadoEm: 'asc' } },
  // Os follows pendentes, o mais próximo primeiro (botão Follow do card). A
  // nova análise de crédito convive com o follow comum.
  follows: { where: { status: 'PENDENTE' }, orderBy: { agendadoPara: 'asc' }, take: 10, select: { id: true, agendadoPara: true, canal: true, nota: true, tipo: true, contexto: true } },
  // Quantas notas da negociação o lead tem (selo no card; o texto abre no painel).
  _count: { select: { notas: true } },
  // A próxima ligação pendente (selo do card e painel do lead).
  ligacoes: { where: { status: 'PENDENTE' }, orderBy: { agendadaPara: 'asc' }, take: 1, select: { id: true, agendadaPara: true, passo: true, totalPassos: true } },
} as const


router.get('/leads', requireProLaboreAuth, requireModulo('crm', 'VER'), async (req: Request, res: Response) => {
  const { estagio, tipoLead } = req.query
  const where: { usuarioId: string; vendedorId?: string; estagio?: string; tipoLead?: string } = leadWhereBase(req)
  if (typeof estagio === 'string' && (ESTAGIOS_LEAD as readonly string[]).includes(estagio)) {
    where.estagio = estagio
  }
  if (typeof tipoLead === 'string' && (TIPOS_LEAD as readonly string[]).includes(tipoLead)) {
    where.tipoLead = tipoLead
  }
  const leads = await prisma.lead.findMany({
    where, orderBy: { criadoEm: 'desc' },
    include: {
      ...LEAD_INCLUDE,
      // Painel do lead: a última conversa do WhatsApp e a última mensagem.
      assistenteConversas: {
        orderBy: { ultimaMensagemEm: 'desc' }, take: 1,
        select: { id: true, status: true, ultimaMensagemEm: true, robo: true, pausadoEm: true, prontoEm: true, resultado: true, etapaRoteiro: true, cadencia: true, mensagens: { orderBy: { criadoEm: 'desc' }, take: 1, select: { remetente: true, texto: true, criadoEm: true } } },
      },
    },
  })
  const agora = new Date()
  res.json(leads.map(({ assistenteConversas, ...l }) => {
    const c = assistenteConversas[0]
    const m = c?.mensagens[0]
    return {
      ...l,
      // Quem merece atenção primeiro (frio, morno, quente), com o porquê.
      // Pré-venda do robô (Ajuste 3): o que ele está fazendo e a cadência de follow escolhida.
      preVenda: situacaoDoRobo(c, faltaParaSimular({ modeloInteresse: l.modeloInteresse, motoId: ((l.levantamento ?? {}) as { motoId?: string }).motoId ?? null, formaPagamento: l.formaPagamento as 'A_VISTA' | 'FINANCIADO' | null, temEntrada: l.temEntrada, situacaoCnh: l.situacaoCnh as never, troca: null, entradaValor: null, parcelaDesejada: null, prazoMeses: null, cidade: null, melhorHorario: null })),
      calor: temperaturaDoLead({ ...l, ultimoContatoEm: c?.ultimaMensagemEm ?? null, followAtrasado: l.follows.some(f => f.agendadoPara < agora) }, agora),
      // CPF, nascimento e e-mail que o cliente escreveu não aparecem na tela do CRM.
      conversa: c ? { id: c.id, status: c.status, ultimaMensagemEm: c.ultimaMensagemEm, ultima: m ? { ...m, texto: mascararDadosPessoais(m.texto).slice(0, 400) } : null } : null,
    }
  }).concat(await leadsPassadosDoSdr(req) as never[]))
})

// Faixa do CRM: o WhatsApp de quem já está conectado (leads entram sozinhos)
// e quantos entraram hoje por ele.
router.get('/leads/captura-whatsapp', requireProLaboreAuth, requireModulo('crm', 'VER'), async (req: Request, res: Response) => {
  const { papel, vendedorId } = req.proLaboreUser!
  const usuarioId = req.proLaboreUser!.sub
  const verEquipe = papel === 'DONO' || papel === 'SUPERVISOR'
  const vendedores = await prisma.vendedor.findMany({
    where: verEquipe ? { usuarioId, ativo: true, vende: true } : { id: vendedorId ?? '-', usuarioId },
    select: { id: true, nome: true, assistenteComercial: { select: { status: true, cadastroAutomatico: true, varreduraEm: true } } },
    orderBy: { nome: 'asc' },
  })
  const [cadastradosHoje, foraDoCrm] = await Promise.all([
    prisma.lead.count({ where: { ...leadWhereBase(req), origemCadastro: 'WHATSAPP', criadoEm: { gte: inicioDoDiaBrasilia(diaBrasilia(new Date())) } } }),
    // Quem escreveu e não virou lead nos últimos 14 dias (para revisar).
    prisma.assistenteContatoForaCrm.count({ where: { ultimaEm: { gte: new Date(Date.now() - 14 * 86_400_000) }, assistente: { vendedorId: { in: vendedores.map(v => v.id) } } } }),
  ])
  const varreduras = vendedores.map(v => v.assistenteComercial?.varreduraEm?.getTime() ?? 0).filter(Boolean)
  res.json({
    servidorConfigurado: evolutionConfigurada(),
    cadastradosHoje,
    foraDoCrm,
    ultimaVarreduraEm: varreduras.length ? new Date(Math.min(...varreduras)) : null,
    vendedores: vendedores.map(v => ({
      id: v.id, nome: v.nome, proprio: v.id === vendedorId,
      conectado: v.assistenteComercial?.status === 'CONECTADO',
      cadastroAutomatico: v.assistenteComercial?.cadastroAutomatico ?? true,
    })),
  })
})

const criarLeadSchema = z.object({
  nomeCliente: z.string().min(2, 'Nome muito curto'),
  telefone: z.string().optional(),
  email: z.string().email('E-mail inválido').optional(),
  cpf: z.string().optional(),
  endereco: z.string().optional(),
  modeloInteresse: z.string().optional(),
  observacao: z.string().optional(),
  vendedorId: z.string().optional(),
  tipoLead: z.enum(TIPOS_LEAD).optional(),
  // Origem da lista fechada (PDF 02, 4.5) quando não foi capturada sozinha.
  origemLista: z.enum(['INDICACAO', 'LOJA_FISICA', 'RETORNO_ESPONTANEO']).optional(),
  tipoNegociacao: z.enum(TIPOS_NEGOCIACAO).optional(),
  valorNegociacao: z.number().positive('Valor da negociação deve ser maior que zero'),
  // Cadastra mesmo havendo lead aberto com o mesmo telefone (o vendedor confirmou).
  forcarDuplicado: z.boolean().optional(),
})

router.post('/leads', requireProLaboreAuth, requireModulo('crm', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = criarLeadSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const usuarioId = req.proLaboreUser!.sub
  // Jornada nova: todo lead novo tem origem (anúncio, Instagram ou a lista fechada).
  if (!parse.data.origemLista && !parse.data.tipoLead) {
    const p = await prisma.parametroLiquidez.findUnique({ where: { usuarioId }, select: { jornadaAtivaEm: true } })
    if (p?.jornadaAtivaEm) { res.status(400).json({ error: 'Escolha a origem do lead' }); return }
  }
  const papel = req.proLaboreUser!.papel
  let vendedorId = parse.data.vendedorId

  if (papel === 'VENDEDOR') {
    vendedorId = req.proLaboreUser!.vendedorId!
  } else if (vendedorId) {
    const vendedor = await prisma.vendedor.findFirst({ where: { id: vendedorId, usuarioId } })
    if (!vendedor) {
      res.status(400).json({ error: 'Vendedor não encontrado' })
      return
    }
  }

  // Com o cadastro automático pelo WhatsApp o lead costuma já estar no CRM:
  // avisa antes de duplicar.
  const final8 = (parse.data.telefone ?? '').replace(/\D/g, '').slice(-8)
  if (final8.length === 8 && !parse.data.forcarDuplicado) {
    const [existente] = await prisma.$queryRaw<Array<{ id: string; nomeCliente: string; estagio: string; vendedorId: string | null; vendedor: string | null; origemCadastro: string | null }>>`
      SELECT l.id, l."nomeCliente", l.estagio, l."vendedorId", v.nome AS vendedor, l."origemCadastro" FROM "pro_labore_leads" l
      LEFT JOIN "pro_labore_vendedores" v ON v.id = l."vendedorId"
      WHERE l."usuarioId" = ${usuarioId} AND l.estagio NOT IN ('FECHADO', 'PERDIDO')
        AND right(regexp_replace(coalesce(l."telefone", ''), '\\D', '', 'g'), 8) = ${final8}
      ORDER BY l."criadoEm" DESC LIMIT 1`
    if (existente) {
      // Vendedor não vê os leads dos colegas: diz só com quem está.
      const deOutro = papel !== 'DONO' && existente.vendedorId !== req.proLaboreUser!.vendedorId
      res.status(409).json({
        error: deOutro
          ? `Já existe um lead aberto com esse telefone${existente.vendedor ? `, com ${existente.vendedor}` : ''}.`
          : `Já existe um lead aberto com esse telefone: ${existente.nomeCliente.replace(/\.+$/, '')}${existente.vendedor ? ` (${existente.vendedor})` : ''}.`,
        duplicado: deOutro ? { vendedor: existente.vendedor } : { id: existente.id, nomeCliente: existente.nomeCliente, estagio: existente.estagio, vendedor: existente.vendedor, origemCadastro: existente.origemCadastro },
      })
      return
    }
  }

  // O consultor cola o código do post (#P-..., #BIO) em qualquer campo e o
  // lead fica ligado ao post (decisão P9).
  const d = parse.data
  const origemPost = await origemPorCodigo(usuarioId, d.observacao, d.modeloInteresse, d.nomeCliente, d.telefone, d.email, d.endereco, d.cpf)
  const lead = await prisma.lead.create({
    data: {
      usuarioId,
      vendedorId,
      ...origemPost,
      nomeCliente: parse.data.nomeCliente,
      telefone: parse.data.telefone,
      email: parse.data.email,
      // CPF que voltou mascarado da tela não sobrescreve o verdadeiro.
    ...(ehMascarado(parse.data.cpf) ? {} : { cpf: parse.data.cpf }),
      endereco: parse.data.endereco,
      modeloInteresse: parse.data.modeloInteresse,
      observacao: parse.data.observacao,
      origemLista: parse.data.origemLista,
      tipoLead: parse.data.tipoLead ?? (origemPost ? 'ORGANICO' : undefined),
      tipoNegociacao: parse.data.tipoNegociacao,
      valorNegociacao: parse.data.valorNegociacao,
    },
    include: LEAD_INCLUDE,
  })
  await prisma.leadEstagioHistorico.create({ data: { leadId: lead.id, estagioAnterior: null, estagioNovo: 'LEAD' } })
  // Cadência de ligações com gatilho de lead novo: os lembretes já nascem com o lead.
  const ligacoes = await aplicarCadenciasDoLeadNovo(prisma, { id: lead.id, usuarioId, vendedorId: lead.vendedorId, tipoLead: lead.tipoLead, origemCadastro: null })
    .catch(e => { logger.warn({ err: e }, 'ligações: falha ao aplicar cadência no lead novo'); return 0 })
  res.status(201).json(ligacoes ? await prisma.lead.findUnique({ where: { id: lead.id }, include: LEAD_INCLUDE }) : lead)
})

const editarLeadSchema = z.object({
  nomeCliente: z.string().min(2).optional(),
  telefone: z.string().optional(),
  email: z.string().email('E-mail inválido').optional(),
  cpf: z.string().optional(),
  endereco: z.string().optional(),
  modeloInteresse: z.string().optional(),
  observacao: z.string().optional(),
  vendedorId: z.string().nullable().optional(),
  tipoLead: z.enum(TIPOS_LEAD).nullable().optional(),
  tipoNegociacao: z.enum(TIPOS_NEGOCIACAO).nullable().optional(),
  valorNegociacao: z.number().positive('Valor da negociação deve ser maior que zero').optional(),
  perfilCliente: perfilClienteSchema,
})

router.patch('/leads/:id', requireProLaboreAuth, requireModulo('crm', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = editarLeadSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const usuarioId = req.proLaboreUser!.sub
  const papel = req.proLaboreUser!.papel
  const atual = await prisma.lead.findFirst({ where: { id: String(req.params.id), ...leadWhereBase(req) } })
  if (!atual) {
    res.status(404).json({ error: 'Lead não encontrado' })
    return
  }

  const data: {
    nomeCliente?: string; telefone?: string; email?: string; cpf?: string; endereco?: string
    modeloInteresse?: string; observacao?: string; vendedorId?: string | null; tipoLead?: string | null
    tipoNegociacao?: string | null; valorNegociacao?: number; perfilCliente?: string | null
    origem?: string; postCode?: string; midiaId?: string | null; canalEntrada?: string
  } = {
    nomeCliente: parse.data.nomeCliente,
    telefone: parse.data.telefone,
    email: parse.data.email,
    // CPF que voltou mascarado da tela não sobrescreve o verdadeiro.
    ...(ehMascarado(parse.data.cpf) ? {} : { cpf: parse.data.cpf }),
    endereco: parse.data.endereco,
    modeloInteresse: parse.data.modeloInteresse,
    observacao: parse.data.observacao,
    tipoLead: parse.data.tipoLead,
    tipoNegociacao: parse.data.tipoNegociacao,
    valorNegociacao: parse.data.valorNegociacao,
    perfilCliente: parse.data.perfilCliente,
  }
  // Dono e supervisor podem reatribuir um lead a outro vendedor.
  if ((papel === 'DONO' || papel === 'SUPERVISOR') && parse.data.vendedorId !== undefined) {
    if (parse.data.vendedorId) {
      const vendedor = await prisma.vendedor.findFirst({ where: { id: parse.data.vendedorId, usuarioId } })
      if (!vendedor) {
        res.status(400).json({ error: 'Vendedor não encontrado' })
        return
      }
    }
    data.vendedorId = parse.data.vendedorId
  }

  // Código colado depois (o lead ainda sem post): liga ao post agora.
  if (!atual.postCode) {
    const d = parse.data
    const origemPost = await origemPorCodigo(usuarioId, d.observacao, d.modeloInteresse, d.nomeCliente, d.telefone, d.email, d.endereco, d.cpf)
    if (origemPost) {
      Object.assign(data, origemPost)
      if (!atual.tipoLead && d.tipoLead === undefined) data.tipoLead = 'ORGANICO'
    }
  }

  const lead = await prisma.lead.update({ where: { id: atual.id }, data, include: LEAD_INCLUDE })
  if (data.postCode && atual.vendaId) {
    await prisma.venda.update({ where: { id: atual.vendaId }, data: { origem: data.origem, postCode: data.postCode, midiaId: data.midiaId, canalEntrada: data.canalEntrada } })
  }
  res.json(lead)
})

const estagioLeadSchema = z.object({
  estagio: z.enum(ESTAGIOS_LEAD),
  // Ao marcar como perdido: por quê e quão perto o cliente está de voltar.
  motivoPerda: z.enum(MOTIVOS_PERDA).optional(),
  notaPerda: z.string().trim().max(2000).optional(),
  temperatura: z.enum(TEMPERATURAS).optional(),
})

router.post('/leads/:id/estagio', requireProLaboreAuth, requireModulo('crm', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = estagioLeadSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const atual = await prisma.lead.findFirst({ where: { id: String(req.params.id), ...leadWhereBase(req) } })
  if (!atual) {
    res.status(404).json({ error: 'Lead não encontrado' })
    return
  }
  if (atual.estagio === parse.data.estagio) {
    res.json(atual)
    return
  }
  // Lead da jornada de 10 etapas (CRM livre): as telas antigas (Marcar como perdido, menu "mover")
  // continuam funcionando, passando pelas regras novas; nada é recusado, só o que falta fica como pendência.
  if (atual.etapa && !(atual.estagio === 'PERDIDO' && parse.data.estagio !== 'PERDIDO')) {
    try {
      const l = await leadDaJornada(atual.usuarioId, atual.id)
      if (parse.data.estagio === 'PERDIDO') {
        if (!parse.data.motivoPerda) { res.status(400).json({ error: 'Escolha o motivo da perda' }); return }
        if (parse.data.motivoPerda === 'OUTRO' && !parse.data.notaPerda) { res.status(400).json({ error: 'Com o motivo "Outro", explique em uma frase o que aconteceu' }); return }
        await registrarPerda(l, parse.data.motivoPerda === 'OUTRO' ? 'OUTRO' : motivoNovo(parse.data.motivoPerda, (atual.etapa ?? 'LEAD') as Etapa), parse.data.notaPerda || null)
        await prisma.lead.update({ where: { id: atual.id }, data: { temperatura: parse.data.temperatura ?? null } })
        await cancelarLigacoesDoLead(prisma, atual.id, 'Lead perdido')
      } else if (parse.data.estagio === 'FECHADO') {
        res.status(409).json({ error: 'Para fechar, use "Registrar venda" no card (o dono confirma depois).', codigo: 'JORNADA_10' }); return
      } else {
        await moverEtapa(l, ({ LEAD: 'LEAD', ABORDADO: 'ABORDADO', NEGOCIACAO: 'NEGOCIACAO', PROPOSTA: 'PROPOSTA' } as Record<string, Etapa>)[parse.data.estagio] ?? 'LEAD', { forcar: true })
      }
      res.json(await prisma.lead.findUnique({ where: { id: atual.id }, include: LEAD_INCLUDE }))
    } catch (e) {
      if (e instanceof ErroJornada) { res.status(e.status).json({ error: e.message, faltando: e.faltando }); return }
      throw e
    }
    return
  }
  // Sem o motivo, a perda não ensina nada: é ele que mostra onde e por que o funil perde.
  if (parse.data.estagio === 'PERDIDO' && !parse.data.motivoPerda) {
    res.status(400).json({ error: 'Escolha o motivo da perda' })
    return
  }
  if (parse.data.estagio === 'PERDIDO' && parse.data.motivoPerda === 'OUTRO' && !parse.data.notaPerda) {
    res.status(400).json({ error: 'Com o motivo "Outro", explique em uma frase o que aconteceu' })
    return
  }

  const fechadoEm = parse.data.estagio === 'FECHADO' || parse.data.estagio === 'PERDIDO' ? new Date() : null
  // Perdido sai do funil para a Reativação; voltar de lá conta como reativação.
  const perda = parse.data.estagio === 'PERDIDO'
    ? { perdidoEm: new Date(), motivoPerda: parse.data.motivoPerda ?? null, estagioPerda: atual.estagio, notaPerda: parse.data.notaPerda || null, temperatura: parse.data.temperatura ?? null }
    : atual.estagio === 'PERDIDO' ? { reativadoEm: new Date(), reativacoes: { increment: 1 } } : {}
  // Saiu do funil (fechou ou perdeu): as ligações pendentes param.
  if (parse.data.estagio === 'FECHADO' || parse.data.estagio === 'PERDIDO') {
    await cancelarLigacoesDoLead(prisma, atual.id, parse.data.estagio === 'FECHADO' ? 'Venda fechada' : 'Lead perdido')
  }
  // Vendeu: a nova análise de crédito marcada perde o sentido (perdido continua: é o caso dela).
  if (parse.data.estagio === 'FECHADO') await prisma.leadFollow.updateMany({ where: { leadId: atual.id, tipo: 'CREDITO', status: 'PENDENTE' }, data: { status: 'CANCELADO', resultado: 'Venda fechada' } })
  const lead = await prisma.lead.update({
    where: { id: atual.id },
    data: { estagio: parse.data.estagio, fechadoEm, ...perda },
    include: LEAD_INCLUDE,
  })
  await prisma.leadEstagioHistorico.create({
    data: { leadId: atual.id, estagioAnterior: atual.estagio, estagioNovo: parse.data.estagio },
  })
  // Dinheiro mínimo (flag): perda legada emite; reativação invalida a perda.
  if (parse.data.estagio === 'PERDIDO') await emitirPerdaDinheiro(atual.id)
  else if (atual.estagio === 'PERDIDO') await invalidarPerdaDinheiro(atual.usuarioId, atual.id)
  res.json(lead)
})

// "Desfazer" do card: volta o último avanço automático do Assistente (se
// o lead ainda está na etapa para onde ele foi) e o assistente não tenta
// aquela etapa de novo nesse lead.
router.post('/leads/:id/desfazer-avanco', requireProLaboreAuth, requireModulo('crm', 'EDITAR'), async (req: Request, res: Response) => {
  const lead = await prisma.lead.findFirst({ where: { id: String(req.params.id), ...leadWhereBase(req) }, select: { id: true, estagio: true } })
  if (!lead) {
    res.status(404).json({ error: 'Lead não encontrado' })
    return
  }
  const ultimo = await prisma.leadEstagioHistorico.findFirst({ where: { leadId: lead.id }, orderBy: { criadoEm: 'desc' } })
  if (!ultimo || ultimo.origem !== 'ASSISTENTE' || ultimo.estagioNovo !== lead.estagio || !ultimo.estagioAnterior) {
    res.status(409).json({ error: 'Esse lead não tem avanço automático para desfazer' })
    return
  }
  // O registro do avanço sai do histórico: o funil não conta uma etapa que o lead não alcançou.
  await prisma.$transaction([
    prisma.lead.update({ where: { id: lead.id }, data: { estagio: ultimo.estagioAnterior, avancosDesfeitos: { push: ultimo.estagioNovo } } }),
    prisma.leadEstagioHistorico.delete({ where: { id: ultimo.id } }),
  ])
  res.json(await prisma.lead.findUnique({ where: { id: lead.id }, include: LEAD_INCLUDE }))
})

const converterLeadSchema = z.object({
  data: z.string().min(1, 'Data obrigatória'),
  valorVenda: z.number().positive('Valor da venda deve ser positivo'),
  valorProLabore: z.number().positive('Valor de pró-labore deve ser positivo'),
  valorComissao: z.number().min(0, 'Comissão não pode ser negativa').optional(),
  observacao: z.string().optional(),
  placa: z.string().optional(),
  motoId: z.string().optional(),
  modelo: z.string().trim().min(2).max(60).optional(),
  cidade: z.string().trim().min(2).max(80).optional(),
  confirmarRepetida: z.boolean().optional(),
})

// Fecha um lead gerando a venda correspondente — é a única forma "oficial"
// de fechamento, pra manter o vínculo lead→venda e não deixar o funil e as
// vendas divergirem. Marcar o estágio como FECHADO manualmente ainda é
// possível (ex: negócio fechado fora da esteira), só não cria a venda.
// Exclusivo do dono — é ele quem registra vendas e paga comissão.
// Jornada de 10 etapas: o vendedor registra a venda (fica aguardando a
// confirmação do dono); fora dela, continua exigindo o acesso a Vendas.
const vendasOuJornada = async (req: Request, res: Response, next: NextFunction) => {
  const l = await prisma.lead.findFirst({ where: { id: String(req.params.id), usuarioId: req.proLaboreUser!.sub }, select: { etapa: true } })
  if (l?.etapa) { next(); return }
  return requireModulo('vendas', 'EDITAR')(req, res, next)
}
router.post('/leads/:id/converter', requireProLaboreAuth, requireModulo('crm', 'EDITAR'), vendasOuJornada, async (req: Request, res: Response) => {
  const parse = converterLeadSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.lead.findFirst({ where: { id: String(req.params.id), ...leadWhereBase(req) } })
  if (!atual) {
    res.status(404).json({ error: 'Lead não encontrado' })
    return
  }
  if (atual.vendaId) {
    res.status(409).json({ error: 'Lead já convertido em venda' })
    return
  }

  const { valorVenda, valorProLabore } = parse.data
  const valorComissao = atual.vendedorId ? parse.data.valorComissao ?? 0 : undefined

  const tetoProLabore = await resolverTetoProLabore(usuarioId, atual.tipoNegociacao)
  if (valorProLabore > tetoProLabore) {
    res.status(400).json({ error: `O pró-labore não pode ultrapassar o teto configurado (${tetoProLabore})` })
    return
  }
  if (valorProLabore > valorVenda) {
    res.status(400).json({ error: 'O pró-labore não pode ser maior que o valor da venda' })
    return
  }

  if (valorComissao !== undefined) {
    const tetoComissao = await resolverTetoComissao(usuarioId, atual.vendedorId, atual.tipoNegociacao)
    if (valorComissao > tetoComissao) {
      res.status(400).json({ error: `A comissão não pode ultrapassar o teto configurado (${tetoComissao})` })
      return
    }
    if (valorComissao > valorVenda) {
      res.status(400).json({ error: 'A comissão não pode ser maior que o valor da venda' })
      return
    }
  }

  const dataVenda = new Date(parse.data.data)
  let placa: string | null, motoId: string | null
  try {
    placa = resolverPlaca(parse.data.placa, parse.data.observacao ?? atual.modeloInteresse)
    const moto = await motoDaVenda(usuarioId, parse.data.motoId, placa)
    motoId = moto.motoId; placa = placa ?? moto.placa
    await exigirMesAberto(usuarioId, dataVenda)
    await exigirSemRepetida(usuarioId, { placa, valorVenda, data: dataVenda, vendedorId: atual.vendedorId }, parse.data.confirmarRepetida)
  } catch (e) { if (responderRegraVenda(res, e)) return; throw e }

  const venda = await prisma.venda.create({
    data: {
      usuarioId,
      vendedorId: atual.vendedorId,
      placa,
      motoId,
      modelo: normalizarModelo(parse.data.modelo),
      cidade: parse.data.cidade?.trim() || null,
      // A venda herda a origem do lead (seção 3.5).
      origem: atual.origem, postCode: atual.postCode, midiaId: atual.midiaId, canalEntrada: atual.canalEntrada,
      data: dataVenda,
      valorVenda,
      valorProLabore,
      valorComissao,
      observacao: parse.data.observacao ?? `Convertido do lead: ${atual.nomeCliente}`,
      // Jornada de 10 etapas: o vendedor registra e o dono confirma (o dono registrando já confirma).
      ...(atual.etapa && req.proLaboreUser!.papel !== 'DONO' ? { situacao: 'AGUARDANDO_CONFIRMACAO', confirmadaEm: null } : { confirmadaEm: new Date(), confirmadaPor: req.proLaboreUser!.nome ?? null }),
    },
    include: VENDA_INCLUDE,
  })

  await darBaixaNaMoto(motoId, dataVenda)
  await cancelarLigacoesDoLead(prisma, atual.id, 'Venda fechada')
  await prisma.leadFollow.updateMany({ where: { leadId: atual.id, tipo: 'CREDITO', status: 'PENDENTE' }, data: { status: 'CANCELADO', resultado: 'Venda fechada' } })
  const lead = await prisma.lead.update({
    where: { id: atual.id },
    data: {
      estagio: 'FECHADO', fechadoEm: new Date(), vendaId: venda.id,
      // Jornada de 10 etapas: entra em Venda; sem ter passado pela visita, marca "venda sem visita".
      ...(atual.etapa ? { etapa: 'VENDA', fase: 'FECHAMENTO', entrouNaEtapaEm: new Date(), vendaSemVisita: atual.etapa !== 'VISITA', revisarEtapa: false } : {}),
    },
    include: LEAD_INCLUDE,
  })
  await prisma.leadEstagioHistorico.create({
    data: { leadId: atual.id, estagioAnterior: atual.etapa ?? atual.estagio, estagioNovo: atual.etapa ? 'VENDA' : 'FECHADO' },
  })
  // Venda da jornada registrada pelo dono já nasce confirmada: o Pós-venda começa agora.
  if (atual.etapa && venda.situacao === 'CONFIRMADA') await criarPosVenda({ id: atual.id, usuarioId, vendedorId: atual.vendedorId }, new Date())
  await emitirVendaDinheiro(venda.id) // Dinheiro mínimo: aguardando confirmação não conta (flag)

  res.status(201).json({ lead, venda })
})

router.delete('/leads/:id', requireProLaboreAuth, requireModulo('crm', 'EDITAR'), async (req: Request, res: Response) => {
  const atual = await prisma.lead.findFirst({ where: { id: String(req.params.id), ...leadWhereBase(req) } })
  if (!atual) {
    res.status(404).json({ error: 'Lead não encontrado' })
    return
  }
  if (atual.vendaId) {
    res.status(409).json({ error: 'Lead já convertido em venda não pode ser excluído. Exclua a venda primeiro, se necessário.' })
    return
  }
  await prisma.leadEstagioHistorico.deleteMany({ where: { leadId: atual.id } })
  await prisma.lead.delete({ where: { id: atual.id } })
  // Lead que entrou sozinho pelo WhatsApp e foi excluído = não era lead
  // (amigo, fornecedor...): o número não volta a ser cadastrado.
  const numero = (atual.telefone ?? '').replace(/\D/g, '')
  if (atual.origemCadastro === 'WHATSAPP' && atual.vendedorId && numero.length >= 8) {
    const assistente = await prisma.assistenteComercial.findUnique({ where: { vendedorId: atual.vendedorId }, select: { id: true } })
    if (assistente) {
      await prisma.assistenteContatoIgnorado.upsert({
        where: { assistenteId_numero: { assistenteId: assistente.id, numero } },
        update: { motivo: 'NAO_E_LEAD' },
        create: { assistenteId: assistente.id, numero, motivo: 'NAO_E_LEAD' },
      })
    }
  }
  res.json({ ok: true })
})

// --- Funil comercial mensal (cadastro manual, mantido pro histórico anterior aos Leads) ---

router.get('/funil', requireProLaboreAuth, requireModulo('indicadores', 'VER'), async (req: Request, res: Response) => {
  const { ano } = req.query
  const usuarioId = req.proLaboreUser!.sub
  const anoNum = typeof ano === 'string' && /^\d{4}$/.test(ano) ? Number(ano) : new Date().getUTCFullYear()
  const registros = await prisma.funilMensal.findMany({
    where: { usuarioId, mesReferencia: { gte: inicioDoAnoUTC(anoNum), lte: fimDoAnoUTC(anoNum) } },
    orderBy: { mesReferencia: 'asc' },
  })
  res.json(registros)
})

const funilSchema = z.object({
  mesReferencia: z.string().min(1, 'Mês de referência obrigatório'),
  leads: z.number().int().min(0),
  abordados: z.number().int().min(0),
  negociacao: z.number().int().min(0),
  proposta: z.number().int().min(0),
})

router.put('/funil', requireProLaboreAuth, requireModulo('indicadores', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = funilSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const usuarioId = req.proLaboreUser!.sub
  const mesReferencia = primeiroDiaDoMesUTC(new Date(parse.data.mesReferencia))
  const { leads, abordados, negociacao, proposta } = parse.data

  const registro = await prisma.funilMensal.upsert({
    where: { usuarioId_mesReferencia: { usuarioId, mesReferencia } },
    update: { leads, abordados, negociacao, proposta },
    create: { usuarioId, mesReferencia, leads, abordados, negociacao, proposta },
  })
  res.json(registro)
})

// --- Gasto com anúncios mensal (cadastro manual, exclusivo do dono) ---

router.get('/gastos-anuncios', requireProLaboreAuth, requireModulo('indicadores', 'VER'), async (req: Request, res: Response) => {
  const { ano } = req.query
  const usuarioId = req.proLaboreUser!.sub
  const anoNum = typeof ano === 'string' && /^\d{4}$/.test(ano) ? Number(ano) : new Date().getUTCFullYear()
  const registros = await prisma.gastoAnuncioMensal.findMany({
    where: { usuarioId, mesReferencia: { gte: inicioDoAnoUTC(anoNum), lte: fimDoAnoUTC(anoNum) } },
    orderBy: { mesReferencia: 'asc' },
  })
  res.json(registros)
})

// Gasto de cada mês do ano com a fonte: Tráfego (automático) ou digitado.
router.get('/gastos-anuncios/resumo', requireProLaboreAuth, requireModulo('indicadores', 'VER'), async (req: Request, res: Response) => {
  const anoNum = typeof req.query.ano === 'string' && /^\d{4}$/.test(req.query.ano) ? Number(req.query.ano) : new Date().getUTCFullYear()
  res.json([...(await gastosDoPeriodo(req.proLaboreUser!.sub, `${anoNum}-01`, `${anoNum}-12`)).values()])
})

const gastoAnuncioSchema = z.object({
  mesReferencia: z.string().min(1, 'Mês de referência obrigatório'),
  valor: z.number().min(0),
})

router.put('/gastos-anuncios', requireProLaboreAuth, requireModulo('indicadores', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = gastoAnuncioSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const usuarioId = req.proLaboreUser!.sub
  const mesReferencia = primeiroDiaDoMesUTC(new Date(parse.data.mesReferencia))
  const { valor } = parse.data

  const registro = await prisma.gastoAnuncioMensal.upsert({
    where: { usuarioId_mesReferencia: { usuarioId, mesReferencia } },
    update: { valor },
    create: { usuarioId, mesReferencia, valor },
  })
  res.json(registro)
})

// --- Painel: série mensal completa (KPIs, funil, ROAS, ranking de vendedores) ---

router.get('/painel', requireProLaboreAuth, requireModulo('painel', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const papel = req.proLaboreUser!.papel
  const agora = new Date()
  const { ano, vendedorId } = req.query
  const anoNum = typeof ano === 'string' && /^\d{4}$/.test(ano) ? Number(ano) : agora.getUTCFullYear()
  const ultimoMes = anoNum === agora.getUTCFullYear() ? agora.getUTCMonth() : 11

  const inicioAno = inicioDoAnoUTC(anoNum)
  const fimAno = fimDoAnoUTC(anoNum)

  // Gasto com anúncio e pró-labore são cifras pessoais do dono — nem
  // vendedor nem supervisor enxergam. Ranking por vendedor e funil manual
  // histórico já são visão de equipe: dono E supervisor veem, só o
  // vendedor comum fica restrito à própria produção (vendaWhereBase/
  // leadWhereBase já cuidam disso pra vendas e leads).
  const vejaEquipe = papel === 'DONO' || papel === 'SUPERVISOR'
  // Filtro universal (dono/supervisor inspecionando um vendedor específico
  // em todo o painel) — só existe pra quem já vê a equipe inteira; pra um
  // VENDEDOR autenticado, vendaWhereBase/leadWhereBase ignoram esse valor.
  const vendedorIdFiltro = vejaEquipe && typeof vendedorId === 'string' && vendedorId ? vendedorId : undefined

  const [vendasTodas, funilRegistros, gastosRegistros, vendedores, leadsTodos] = await Promise.all([
    prisma.venda.findMany({
      where: { ...vendaWhereBase(req), data: { gte: inicioAno, lte: fimAno } },
      include: { vendedor: { select: { id: true, nome: true } } },
    }),
    vejaEquipe
      ? prisma.funilMensal.findMany({ where: { usuarioId, mesReferencia: { gte: inicioAno, lte: fimAno } } })
      : Promise.resolve([]),
    papel === 'DONO'
      ? gastosDoPeriodo(usuarioId, `${anoNum}-01`, `${anoNum}-12`)
      : Promise.resolve(new Map<string, GastoDoMes>()),
    vejaEquipe ? prisma.vendedor.findMany({ where: { usuarioId, vende: true } }) : Promise.resolve([]),
    // Leads têm hora: o ano e o mês fecham à meia-noite de Brasília (a mesma janela da ficha oficial de Leads novos).
    prisma.lead.findMany({ where: { ...leadWhereBase(req), criadoEm: { gte: inicioMesBrasilia(anoNum, 0), lt: inicioMesBrasilia(anoNum, 12) } }, include: { historico: { select: { estagioNovo: true } } } }),
  ])
  // Perdas do ano pela data em que o lead foi perdido: em que etapa estava e por quê.
  const perdidosAno = await prisma.lead.findMany({ where: { ...leadWhereBase(req), perdidoEm: { gte: inicioMesBrasilia(anoNum, 0), lt: inicioMesBrasilia(anoNum, 12) } }, select: { perdidoEm: true, motivoPerda: true, estagioPerda: true, vendedorId: true } })

  // `vendasTodas`/`leadsTodos` já vêm restritos ao próprio vendedor quando
  // quem pede é um VENDEDOR (vendaWhereBase/leadWhereBase cuidam disso). O
  // filtro universal só entra aqui, recortando esse conjunto pros números
  // "principais" do mês — ranking, ROAS e CAC continuam usando o total da
  // equipe (`vendasTodas`) mesmo com o filtro ativo, porque gasto com
  // anúncios é da operação inteira, não dá pra atribuir a um vendedor só.
  const vendas = vendedorIdFiltro ? vendasTodas.filter(v => v.vendedorId === vendedorIdFiltro) : vendasTodas
  const leads = vendedorIdFiltro ? leadsTodos.filter(l => l.vendedorId === vendedorIdFiltro) : leadsTodos

  const vendedorPorId = new Map(vendedores.map(v => [v.id, v]))

  const meses = MESES_LABEL.slice(0, ultimoMes + 1).map((label, mes) => {
    const vendasDoMes = vendas.filter(v => v.data.getUTCMonth() === mes)
    const receita = vendasDoMes.reduce((s, v) => s + v.valorVenda, 0)
    // Pró-labore é sempre do dono — não faz sentido pra um vendedor ver o
    // quanto o dono sacou de cada venda, então some da resposta pra ele.
    const proLaboreSacado = papel === 'DONO' ? vendasDoMes.reduce((s, v) => s + v.valorProLabore, 0) : 0
    const comissaoPaga = vendasDoMes.reduce((s, v) => s + (v.valorComissao ?? 0), 0)
    const quantidadeVendas = vendasDoMes.length
    const ticketMedio = quantidadeVendas > 0 ? receita / quantidadeVendas : 0

    // ROAS/CAC usam sempre o total da equipe (vendasTodasDoMes), nunca o
    // recorte do filtro — ver comentário acima sobre `vendas`.
    const vendasTodasDoMes = vendasTodas.filter(v => v.data.getUTCMonth() === mes)
    // Gasto real das campanhas (Tráfego) quando sincronizado; senão o digitado (lib/gastoAnuncios.ts).
    const gastoMes = gastosRegistros.get(`${anoNum}-${String(mes + 1).padStart(2, '0')}`)
    const gastoAnuncios = papel === 'DONO' ? gastoMes?.valor ?? 0 : 0
    const gastoFonte = papel === 'DONO' ? gastoMes?.fonte ?? 'NENHUM' : 'NENHUM'
    const roas = gastoAnuncios > 0 ? vendasTodasDoMes.reduce((s, v) => s + v.valorVenda, 0) / gastoAnuncios : 0
    const cac = gastoAnuncios > 0 && vendasTodasDoMes.length > 0 ? gastoAnuncios / vendasTodasDoMes.length : 0

    // Prefere o funil real (Leads) quando existe dado no mês; cai pro
    // cadastro manual (FunilMensal) só em meses anteriores à funcionalidade
    // de Leads, e só pro dono, sem filtro de vendedor ativo — o cadastro
    // manual não guarda o vendedor, então não dá pra atribuir a um só.
    const leadsDoMes = leads.filter(l => mesBrasilia(l.criadoEm) === mes)
    const funilRegistro = vendedorIdFiltro ? undefined : funilRegistros.find(f => f.mesReferencia.getUTCMonth() === mes)
    // Regra oficial da Jornada de compra (lib/jornada.ts), a mesma que o Assistente Comercial usa.
    const { fonte: _fonte, ...funil } = funilDoMesDashboard(leadsDoMes, quantidadeVendas, funilRegistro)
    const conversaoLeadVenda = funil.leads > 0 ? (quantidadeVendas / funil.leads) * 100 : 0
    // Custo por lead (ficha do dicionário, PDF 02): gasto do mês ÷ leads novos de tráfego pago.
    const leadsTrafego = leadsDoMes.filter(l => l.origemTipo === 'ANUNCIO' || l.tipoLead === 'TRAFEGO').length
    const custoPorLead = gastoAnuncios > 0 && leadsTrafego > 0 ? gastoAnuncios / leadsTrafego : null
    // Lead qualificado: chegou a Negociação (houve conversa de compra), mesmo que depois tenha sido perdido.
    // Separa quem só mandou mensagem de quem de fato negociou — o topo do funil conta os dois.
    const leadsQualificados = leadsDoMes.filter(l => !!l.vendaId || estagioAtingiu(l.estagio, 'NEGOCIACAO') || l.historico.some(h => ['NEGOCIACAO', 'PROPOSTA', 'FECHADO'].includes(h.estagioNovo))).length
    const perdasDoMes = new Map<string, { etapa: string; motivo: string; n: number }>()
    for (const l of perdidosAno) {
      if (mesBrasilia(l.perdidoEm!) !== mes || (vendedorIdFiltro && l.vendedorId !== vendedorIdFiltro)) continue
      const k = `${l.estagioPerda ?? 'DESCONHECIDA'}|${l.motivoPerda ?? 'SEM_MOTIVO'}`
      const atual = perdasDoMes.get(k) ?? { etapa: l.estagioPerda ?? 'DESCONHECIDA', motivo: l.motivoPerda ?? 'SEM_MOTIVO', n: 0 }
      atual.n++; perdasDoMes.set(k, atual)
    }
    const perdas = [...perdasDoMes.values()].sort((a, b) => b.n - a.n)
    const conversaoQualificadoVenda = leadsQualificados > 0 ? (quantidadeVendas / leadsQualificados) * 100 : 0
    const custoPorLeadQualificado = gastoAnuncios > 0 && leadsQualificados > 0 ? gastoAnuncios / leadsQualificados : null

    // Ranking sempre da equipe inteira (vendasTodasDoMes) — comparar
    // vendedores é o próprio propósito do card, então o filtro universal
    // não o recorta, só destaca outras métricas do painel.
    const rankingVendedores: { id: string; nome: string; quantidadeVendas: number; receita: number; comissaoPaga: number }[] = []
    if (vejaEquipe) {
      const porVendedor = new Map<string, { id: string; nome: string; quantidadeVendas: number; receita: number; comissaoPaga: number }>()
      for (const v of vendasTodasDoMes) {
        if (!v.vendedorId) continue
        const nome = vendedorPorId.get(v.vendedorId)?.nome ?? v.vendedor?.nome ?? 'Sem nome'
        const atual = porVendedor.get(v.vendedorId) ?? { id: v.vendedorId, nome, quantidadeVendas: 0, receita: 0, comissaoPaga: 0 }
        atual.quantidadeVendas += 1
        atual.receita += v.valorVenda
        atual.comissaoPaga += v.valorComissao ?? 0
        porVendedor.set(v.vendedorId, atual)
      }
      rankingVendedores.push(...[...porVendedor.values()].sort((a, b) => b.receita - a.receita))
    }

    return {
      mes, label, ano: anoNum,
      receita, proLaboreSacado, comissaoPaga, quantidadeVendas, ticketMedio,
      gastoAnuncios, gastoFonte, gastoAtualizadoEm: papel === 'DONO' ? gastoMes?.atualizadoEm ?? null : null, roas, cac, custoPorLead,
      funil, conversaoLeadVenda,
      leadsQualificados, conversaoQualificadoVenda, perdas, custoPorLeadQualificado: papel === 'DONO' ? custoPorLeadQualificado : null,
      vendedores: rankingVendedores,
    }
  })

  res.json({ meses })
})

// --- Receita detalhada por período curto (hoje / 7·15·30 dias, ou personalizado) ---

const PERIODOS_RECEITA = ['hoje', '7'] as const
const MAX_DIAS_PERIODO_CUSTOM = 366

function inicioDoDiaUTC(data: Date): Date {
  return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate()))
}

// Fuso fixo (América/São Paulo, UTC-3, sem horário de verão desde 2019) só
// pra rotular a distribuição por hora de "hoje" — o app é de uma operação
// brasileira única e não guarda fuso configurável em nenhum outro lugar.
function horaBrasilia(data: Date): number {
  return (data.getUTCHours() + 21) % 24 // (UTCHours - 3 + 24) % 24
}

// Agrega vendas dia a dia entre [inicio, inicio + dias). Compartilhado pelos
// presets de dias (7/15/30) e pelo período personalizado (data início/fim),
// que só diferem em como "inicio"/"dias" são calculados.
async function agregarReceitaPorDia(req: Request, inicio: Date, dias: number, vendedorIdFiltro?: string) {
  const fim = new Date(inicio.getTime() + dias * 24 * 60 * 60 * 1000 - 1)
  const vendas = await prisma.venda.findMany({ where: { ...vendaWhereBase(req, vendedorIdFiltro), data: { gte: inicio, lte: fim } } })

  const porDia = new Map<string, { receita: number; proLabore: number; vendas: number }>()
  for (let i = 0; i < dias; i++) {
    const d = new Date(inicio.getTime() + i * 24 * 60 * 60 * 1000)
    porDia.set(d.toISOString().slice(0, 10), { receita: 0, proLabore: 0, vendas: 0 })
  }
  for (const v of vendas) {
    const chave = v.data.toISOString().slice(0, 10)
    const atual = porDia.get(chave)
    if (atual) {
      atual.receita += v.valorVenda
      atual.proLabore += v.valorProLabore
      atual.vendas += 1
    }
  }
  return {
    totalReceita: vendas.reduce((s, v) => s + v.valorVenda, 0),
    totalProLabore: vendas.reduce((s, v) => s + v.valorProLabore, 0),
    totalVendas: vendas.length,
    pontos: [...porDia.entries()].map(([iso, p]) => {
      const [, mes, dia] = iso.split('-')
      return { label: `${dia}/${mes}`, ...p }
    }),
  }
}

// Inclui valorProLabore por período — cifra pessoal do dono (sacada de
// qualquer venda) — então, diferente da maioria das rotas de leitura desse
// módulo, essa é requireDono estrito (vendedor/supervisor não acessam).
router.get('/receitas-periodo', requireProLaboreAuth, requireDono, async (req: Request, res: Response) => {
  const { periodo, inicio, fim, vendedorId } = req.query
  // Rota exclusiva do dono (requireDono acima) — ele sempre "vê a equipe",
  // então o filtro universal (vendedor específico) vale sem checagem extra
  // de papel, igual ao /painel.
  const vendedorIdFiltro = typeof vendedorId === 'string' && vendedorId ? vendedorId : undefined

  // Período personalizado (data início/fim escolhidas no calendário) tem
  // prioridade sobre os presets — mesma granularidade diária deles, só que
  // com o intervalo escolhido em vez de fixo.
  if (typeof inicio === 'string' && typeof fim === 'string') {
    const inicioData = new Date(`${inicio}T00:00:00.000Z`)
    const fimData = new Date(`${fim}T00:00:00.000Z`)
    if (!Number.isNaN(inicioData.getTime()) && !Number.isNaN(fimData.getTime()) && fimData >= inicioData) {
      const dias = Math.min(MAX_DIAS_PERIODO_CUSTOM, Math.round((fimData.getTime() - inicioData.getTime()) / (24 * 60 * 60 * 1000)) + 1)
      res.json(await agregarReceitaPorDia(req, inicioData, dias, vendedorIdFiltro))
      return
    }
  }

  const periodoEfetivo: (typeof PERIODOS_RECEITA)[number] =
    (PERIODOS_RECEITA as readonly string[]).includes(String(periodo)) ? (periodo as (typeof PERIODOS_RECEITA)[number]) : 'hoje'

  const hojeInicio = inicioDoDiaUTC(new Date())
  const hojeFim = new Date(hojeInicio.getTime() + 24 * 60 * 60 * 1000 - 1)

  if (periodoEfetivo === 'hoje') {
    const vendas = await prisma.venda.findMany({ where: { ...vendaWhereBase(req, vendedorIdFiltro), data: { gte: hojeInicio, lte: hojeFim } } })
    // A venda só guarda a data (sem horário) — o detalhe por hora usa
    // quando ela foi CADASTRADA (criadoEm) como aproximação de quando foi
    // vendida, já que não existe outro campo com horário real.
    const porHora = Array.from({ length: 24 }, () => ({ receita: 0, proLabore: 0, vendas: 0 }))
    for (const v of vendas) {
      const h = horaBrasilia(v.criadoEm)
      porHora[h].receita += v.valorVenda
      porHora[h].proLabore += v.valorProLabore
      porHora[h].vendas += 1
    }
    res.json({
      totalReceita: vendas.reduce((s, v) => s + v.valorVenda, 0),
      totalProLabore: vendas.reduce((s, v) => s + v.valorProLabore, 0),
      totalVendas: vendas.length,
      pontos: porHora.map((p, h) => ({ label: `${String(h).padStart(2, '0')}h`, ...p })),
    })
    return
  }

  const dias = Number(periodoEfetivo)
  const inicioPreset = new Date(hojeInicio.getTime() - (dias - 1) * 24 * 60 * 60 * 1000)
  res.json(await agregarReceitaPorDia(req, inicioPreset, dias, vendedorIdFiltro))
})

// --- Agenda de trabalho (calendário, metas diárias, processos, auditorias, protocolos) ---
// Cadastrada pelo dono/supervisor pra toda a equipe seguir. Um item é único
// (uma data) ou recorrente (dias da semana, com início/fim opcionais) — a
// ocorrência de cada dia é resolvida no CLIENTE a partir dessas regras (a
// quantidade de itens é pequena, então não vale a pena materializar uma
// linha por dia no banco). O servidor só guarda as regras e as conclusões.

const AGENDA_CATEGORIAS = ['META', 'PROCESSO', 'AUDITORIA', 'PROTOCOLO', 'OUTRO', 'REUNIAO'] as const
const AGENDA_TIPOS = ['UNICO', 'RECORRENTE'] as const

// "Quem sou eu" pra fins de completude da agenda — supervisor e vendedor
// comum são ambos um registro de Vendedor (usam o vendedorId do token); o
// dono não tem Vendedor, então usa o próprio usuarioId como identificador.
function autorIdAtual(req: Request): string {
  return req.proLaboreUser!.vendedorId ?? req.proLaboreUser!.sub
}

function parseDataDiaUTC(valor: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null
  const data = new Date(`${valor}T00:00:00.000Z`)
  return Number.isNaN(data.getTime()) ? null : data
}

const HORARIO_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/

router.get('/agenda-itens', requireProLaboreAuth, requireModulo('agenda', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const papel = req.proLaboreUser!.papel
  const vejaEquipe = papel === 'DONO' || papel === 'SUPERVISOR'

  const itens = await prisma.agendaItem.findMany({
    where: { usuarioId, ...(vejaEquipe ? {} : { ativo: true }) },
    orderBy: { criadoEm: 'desc' },
  })

  if (vejaEquipe) {
    res.json(itens)
    return
  }
  // Filtro de "é meu" feito em memória, não em SQL — vendedorIds é uma
  // lista em CSV, e um "contains" no banco arriscaria falso positivo por
  // substring entre ids parecidos. A lista de itens é pequena, então o
  // custo disso é irrelevante.
  const meuVendedorId = req.proLaboreUser!.vendedorId ?? null
  const meus = itens.filter(item => {
    const alvos = (item.vendedorIds ?? '').split(',').filter(Boolean)
    const temAlvo = alvos.length > 0 || item.incluiDono
    return !temAlvo || (meuVendedorId != null && alvos.includes(meuVendedorId))
  })
  res.json(meus)
})

const agendaItemSchema = z
  .object({
    titulo: z.string().min(2, 'Título muito curto'),
    descricao: z.string().max(2000).optional(),
    categoria: z.enum(AGENDA_CATEGORIAS),
    tipo: z.enum(AGENDA_TIPOS),
    data: z.string().optional(),
    diasSemana: z.array(z.number().int().min(0).max(6)).optional(),
    dataInicio: z.string().optional(),
    dataFim: z.string().optional(),
    horario: z.string().regex(HORARIO_REGEX, 'Horário inválido (use HH:mm)').optional(),
    // Sem nenhum dos dois = toda a equipe. Os dois são independentes entre
    // si (dá pra escolher vendedores específicos E o dono ao mesmo tempo).
    vendedorIds: z.array(z.string()).optional(),
    incluiDono: z.boolean().optional(),
    exigeLocalizacao: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.tipo === 'UNICO' && (!val.data || !parseDataDiaUTC(val.data))) {
      ctx.addIssue({ code: 'custom', path: ['data'], message: 'Data obrigatória pra um item único' })
    }
    if (val.tipo === 'RECORRENTE' && (!val.diasSemana || val.diasSemana.length === 0)) {
      ctx.addIssue({ code: 'custom', path: ['diasSemana'], message: 'Selecione ao menos um dia da semana' })
    }
  })

router.post('/agenda-itens', requireProLaboreAuth, requireModulo('agenda', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = agendaItemSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const usuarioId = req.proLaboreUser!.sub
  const { titulo, descricao, categoria, tipo, data, diasSemana, dataInicio, dataFim, horario, vendedorIds, incluiDono, exigeLocalizacao } = parse.data

  const idsUnicos = [...new Set(vendedorIds ?? [])]
  if (idsUnicos.length > 0) {
    const encontrados = await prisma.vendedor.count({ where: { id: { in: idsUnicos }, usuarioId } })
    if (encontrados !== idsUnicos.length) {
      res.status(404).json({ error: 'Um ou mais vendedores selecionados não foram encontrados' })
      return
    }
  }

  const item = await prisma.agendaItem.create({
    data: {
      usuarioId,
      titulo,
      descricao: descricao || undefined,
      categoria,
      tipo,
      data: tipo === 'UNICO' ? parseDataDiaUTC(data!) : undefined,
      diasSemana: tipo === 'RECORRENTE' ? diasSemana!.join(',') : undefined,
      dataInicio: dataInicio ? parseDataDiaUTC(dataInicio) ?? undefined : undefined,
      dataFim: dataFim ? parseDataDiaUTC(dataFim) ?? undefined : undefined,
      horario: horario || undefined,
      vendedorIds: idsUnicos.length > 0 ? idsUnicos.join(',') : undefined,
      incluiDono: !!incluiDono,
      exigeLocalizacao: !!exigeLocalizacao,
    },
  })
  res.status(201).json(item)
})

const agendaItemEditSchema = z.object({
  titulo: z.string().min(2, 'Título muito curto').optional(),
  descricao: z.string().max(2000).nullable().optional(),
  categoria: z.enum(AGENDA_CATEGORIAS).optional(),
  tipo: z.enum(AGENDA_TIPOS).optional(),
  data: z.string().nullable().optional(),
  diasSemana: z.array(z.number().int().min(0).max(6)).nullable().optional(),
  dataInicio: z.string().nullable().optional(),
  dataFim: z.string().nullable().optional(),
  horario: z.string().regex(HORARIO_REGEX, 'Horário inválido (use HH:mm)').nullable().optional(),
  vendedorIds: z.array(z.string()).nullable().optional(),
  incluiDono: z.boolean().optional(),
  exigeLocalizacao: z.boolean().optional(),
  ativo: z.boolean().optional(),
})

router.patch('/agenda-itens/:id', requireProLaboreAuth, requireModulo('agenda', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = agendaItemEditSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.agendaItem.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Item de agenda não encontrado' })
    return
  }
  const { data, diasSemana, dataInicio, dataFim, horario, vendedorIds, ...resto } = parse.data

  const idsUnicos = vendedorIds ? [...new Set(vendedorIds)] : null
  if (idsUnicos && idsUnicos.length > 0) {
    const encontrados = await prisma.vendedor.count({ where: { id: { in: idsUnicos }, usuarioId } })
    if (encontrados !== idsUnicos.length) {
      res.status(404).json({ error: 'Um ou mais vendedores selecionados não foram encontrados' })
      return
    }
  }

  const item = await prisma.agendaItem.update({
    where: { id: atual.id },
    data: {
      ...resto,
      ...(data !== undefined ? { data: data ? parseDataDiaUTC(data) : null } : {}),
      ...(diasSemana !== undefined ? { diasSemana: diasSemana ? diasSemana.join(',') : null } : {}),
      ...(dataInicio !== undefined ? { dataInicio: dataInicio ? parseDataDiaUTC(dataInicio) : null } : {}),
      ...(dataFim !== undefined ? { dataFim: dataFim ? parseDataDiaUTC(dataFim) : null } : {}),
      ...(horario !== undefined ? { horario: horario || null } : {}),
      ...(vendedorIds !== undefined ? { vendedorIds: idsUnicos && idsUnicos.length > 0 ? idsUnicos.join(',') : null } : {}),
    },
  })
  res.json(item)
})

router.delete('/agenda-itens/:id', requireProLaboreAuth, requireModulo('agenda', 'EDITAR'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.agendaItem.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Item de agenda não encontrado' })
    return
  }
  await prisma.agendaConclusao.deleteMany({ where: { agendaItemId: atual.id } })
  await prisma.agendaItem.delete({ where: { id: atual.id } })
  res.json({ ok: true })
})

// Conclusões no intervalo pedido — vendedor só vê as próprias; dono/
// supervisor vê de todo mundo (é a base do indicador de aderência da
// equipe). Sempre filtrado por item.usuarioId, pra nunca vazar entre contas.
router.get('/agenda-conclusoes', requireProLaboreAuth, requireModulo('agenda', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const papel = req.proLaboreUser!.papel
  const vejaEquipe = papel === 'DONO' || papel === 'SUPERVISOR'
  const { inicio, fim } = req.query

  const inicioData = typeof inicio === 'string' ? parseDataDiaUTC(inicio) : null
  const fimData = typeof fim === 'string' ? parseDataDiaUTC(fim) : null
  if (!inicioData || !fimData) {
    res.status(400).json({ error: 'Período inválido' })
    return
  }

  // PDF 02: a ATV decide quais ocorrências estão feitas (chave item|pessoa|dia); o selo e a hora vêm da conclusão.
  const feitas = await prisma.atividade.findMany({
    where: {
      usuarioId, registroTabela: 'pro_labore_agenda_conclusoes', status: 'EXECUTADA',
      prazo: { gte: new Date(inicioData.getTime() + 3 * 3600e3), lt: new Date(fimData.getTime() + 27 * 3600e3) },
      ...(vejaEquipe ? {} : { responsavelId: autorIdAtual(req) }),
    },
    select: { registroId: true },
    orderBy: { prazo: 'asc' },
  })
  const chaves = feitas.map(f => { const [agendaItemId, autorId, dia] = f.registroId.split('|'); return { agendaItemId, autorId, dataReferencia: new Date(`${dia}T00:00:00.000Z`) } })
  const conclusoes = chaves.length
    ? await prisma.agendaConclusao.findMany({ where: { OR: chaves, dataReferencia: { gte: inicioData, lte: fimData }, item: { usuarioId } } })
    : []
  res.json(conclusoes)
})

// latitude/longitude são opcionais e só fazem sentido em /concluir (não em
// /iniciar) — reaproveitar o mesmo schema nos dois é seguro porque campo
// extra opcional não quebra nada, e evita duplicar validação.
const concluirSchema = z.object({
  data: z.string(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
})

// Busca o item (escopado à conta) e confirma que quem chamou é alvo dele —
// compartilhado entre /concluir e /iniciar, que têm exatamente a mesma
// regra de autorização (só mexe na própria marca, nunca na de outra
// pessoa, mesmo sendo dono/supervisor).
async function itemEAutorizacao(req: Request, itemId: string): Promise<{ item: NonNullable<Awaited<ReturnType<typeof prisma.agendaItem.findFirst>>> } | { erro: number; mensagem: string }> {
  const usuarioId = req.proLaboreUser!.sub
  const item = await prisma.agendaItem.findFirst({ where: { id: itemId, usuarioId } })
  if (!item) return { erro: 404, mensagem: 'Item de agenda não encontrado' }
  const meuVendedorId = req.proLaboreUser!.vendedorId ?? null
  const alvos = (item.vendedorIds ?? '').split(',').filter(Boolean)
  const temAlvoEspecifico = alvos.length > 0 || item.incluiDono
  if (temAlvoEspecifico) {
    const souAlvo = (item.incluiDono && req.proLaboreUser!.papel === 'DONO') || (meuVendedorId != null && alvos.includes(meuVendedorId))
    if (!souAlvo) return { erro: 403, mensagem: 'Este item é de outra pessoa' }
  }
  return { item }
}

// Marca/desmarca (alterna) a conclusão do item pra HOJE-do-ponto-de-vista-de
// quem pede, na data informada — cada pessoa só mexe na própria conclusão,
// nunca na de outra (mesmo dono/supervisor não marcam "no lugar de"
// ninguém: o valor da visão deles é acompanhar a aderência, não simulá-la).
router.post('/agenda-itens/:id/concluir', requireProLaboreAuth, requireModulo('agenda', 'VER'), async (req: Request, res: Response) => {
  const parse = concluirSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const dataReferencia = parseDataDiaUTC(parse.data.data)
  if (!dataReferencia) {
    res.status(400).json({ error: 'Data inválida' })
    return
  }

  const auth = await itemEAutorizacao(req, String(req.params.id))
  if ('erro' in auth) {
    res.status(auth.erro).json({ error: auth.mensagem })
    return
  }

  const autorId = autorIdAtual(req)
  const existente = await prisma.agendaConclusao.findUnique({
    where: { agendaItemId_autorId_dataReferencia: { agendaItemId: auth.item.id, autorId, dataReferencia } },
  })

  if (existente) {
    await prisma.agendaConclusao.delete({ where: { id: existente.id } })
    res.json({ concluido: false })
    return
  }
  const { latitude, longitude } = parse.data
  const criada = await prisma.agendaConclusao.create({
    data: {
      agendaItemId: auth.item.id,
      autorId,
      dataReferencia,
      // Só grava o selo se o item realmente exige — coordenadas mandadas
      // pra um item sem exigeLocalizacao são ignoradas, não persistidas.
      ...(auth.item.exigeLocalizacao && latitude != null && longitude != null ? { latitude, longitude } : {}),
    },
  })
  res.json({ concluido: true, concluidoEm: criada.concluidoEm, latitude: criada.latitude, longitude: criada.longitude })
})

// Início da atividade — sinal independente da conclusão (ver comentário do
// model AgendaInicio), pra medir em que etapa a rotina "fura": previstas →
// iniciadas → concluídas no prazo.
router.post('/agenda-itens/:id/iniciar', requireProLaboreAuth, requireModulo('agenda', 'VER'), async (req: Request, res: Response) => {
  const parse = concluirSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const dataReferencia = parseDataDiaUTC(parse.data.data)
  if (!dataReferencia) {
    res.status(400).json({ error: 'Data inválida' })
    return
  }

  const auth = await itemEAutorizacao(req, String(req.params.id))
  if ('erro' in auth) {
    res.status(auth.erro).json({ error: auth.mensagem })
    return
  }

  const autorId = autorIdAtual(req)
  const existente = await prisma.agendaInicio.findUnique({
    where: { agendaItemId_autorId_dataReferencia: { agendaItemId: auth.item.id, autorId, dataReferencia } },
  })

  if (existente) {
    await prisma.agendaInicio.delete({ where: { id: existente.id } })
    res.json({ iniciado: false })
    return
  }
  const criado = await prisma.agendaInicio.create({
    data: { agendaItemId: auth.item.id, autorId, dataReferencia },
  })
  res.json({ iniciado: true, iniciadoEm: criado.iniciadoEm })
})

// Inícios no intervalo pedido — mesma regra de visibilidade de
// /agenda-conclusoes (vendedor só vê o próprio, dono/supervisor vê a
// equipe), pra alimentar o funil de aderência.
router.get('/agenda-inicios', requireProLaboreAuth, requireModulo('agenda', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const papel = req.proLaboreUser!.papel
  const vejaEquipe = papel === 'DONO' || papel === 'SUPERVISOR'
  const { inicio, fim } = req.query

  const inicioData = typeof inicio === 'string' ? parseDataDiaUTC(inicio) : null
  const fimData = typeof fim === 'string' ? parseDataDiaUTC(fim) : null
  if (!inicioData || !fimData) {
    res.status(400).json({ error: 'Período inválido' })
    return
  }

  const inicios = await prisma.agendaInicio.findMany({
    where: {
      dataReferencia: { gte: inicioData, lte: fimData },
      item: { usuarioId },
      ...(vejaEquipe ? {} : { autorId: autorIdAtual(req) }),
    },
  })
  res.json(inicios)
})

// Efetividade comercial por vendedor no período: conversão real do funil de
// Leads (abordado → fechado), não o quanto ele cumpriu a rotina da Agenda —
// as duas métricas juntas é que diferenciam quem cumpre agenda mas não
// converte de quem cumpre e converte. Não cria tabela nova: deriva de
// LeadEstagioHistorico, que já registra cada transição de estágio.
router.get('/agenda/efetividade', requireProLaboreAuth, requireModulo('agenda', 'VER'), requireEscopoEquipe, async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const { inicio, fim } = req.query
  const inicioData = typeof inicio === 'string' ? parseDataDiaUTC(inicio) : null
  const fimData = typeof fim === 'string' ? parseDataDiaUTC(fim) : null
  if (!inicioData || !fimData) {
    res.status(400).json({ error: 'Período inválido' })
    return
  }
  const fimExclusivo = new Date(fimData.getTime() + 24 * 60 * 60 * 1000)

  const transicoes = await prisma.leadEstagioHistorico.findMany({
    where: {
      criadoEm: { gte: inicioData, lt: fimExclusivo },
      estagioNovo: { in: ['ABORDADO', 'FECHADO'] },
      lead: { usuarioId },
    },
    select: { leadId: true, estagioNovo: true, lead: { select: { vendedorId: true } } },
  })

  const porVendedor = new Map<string, { abordados: Set<string>; fechados: Set<string> }>()
  for (const t of transicoes) {
    const vendedorId = t.lead.vendedorId
    if (!vendedorId) continue
    if (!porVendedor.has(vendedorId)) porVendedor.set(vendedorId, { abordados: new Set(), fechados: new Set() })
    const bucket = porVendedor.get(vendedorId)!
    if (t.estagioNovo === 'ABORDADO') bucket.abordados.add(t.leadId)
    else bucket.fechados.add(t.leadId)
  }

  res.json(
    Array.from(porVendedor.entries()).map(([vendedorId, b]) => ({
      vendedorId,
      leadsAbordados: b.abordados.size,
      leadsFechados: b.fechados.size,
      efetividadePct: b.abordados.size > 0 ? (b.fechados.size / b.abordados.size) * 100 : 0,
    }))
  )
})

// --- Ocorrências (registro disciplinar/feedback da equipe comercial) ---

const TIPOS_OCORRENCIA = ['DISCIPLINAR', 'INEFICIENCIA_PRODUCAO', 'FEEDBACK_MELHORIA', 'FEEDBACK_POSITIVO', 'OUTROS'] as const
const GRAVIDADES_OCORRENCIA = ['LEVE', 'MODERADA', 'GRAVE', 'GRAVISSIMA'] as const
const STATUS_OCORRENCIA = ['ABERTA', 'EM_PRAZO', 'EM_VERIFICACAO', 'RESOLVIDA', 'REINCIDENTE', 'ESCALONADA', 'ENCERRADA'] as const
const MEDIDAS_DISCIPLINARES = ['NENHUMA', 'ADVERTENCIA_VERBAL', 'ADVERTENCIA_ESCRITA', 'SUSPENSAO', 'DESLIGAMENTO'] as const

const OCORRENCIA_INCLUDE = {
  vendedor: { select: { id: true, nome: true, documento: true } },
  historico: { orderBy: { criadoEm: 'asc' as const } },
}

// Protocolo sequencial por conta e por ano civil (reinicia toda virada de
// ano), no formato OC-{ano}-{sequencial de 4 dígitos}. É gerado uma única
// vez na criação e nunca pode ser editado depois — é a referência que liga
// a tela ao documento assinado em papel.
async function gerarProtocoloOcorrencia(usuarioId: string): Promise<string> {
  const ano = new Date().getUTCFullYear()
  const total = await prisma.ocorrencia.count({ where: { usuarioId, protocolo: { startsWith: `OC-${ano}-` } } })
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const protocolo = `OC-${ano}-${String(total + 1 + tentativa).padStart(4, '0')}`
    const jaExiste = await prisma.ocorrencia.findUnique({ where: { protocolo } })
    if (!jaExiste) return protocolo
  }
  throw new Error('Não foi possível gerar um protocolo único para a ocorrência')
}

// Motivo digitado que ainda não está na lista da conta é adicionado
// automaticamente — assim dá pra "criar um motivo" só digitando um novo no
// formulário, sem precisar de uma tela de cadastro separada, e ele já
// aparece como sugestão da próxima vez (mesma lista usada em Configurações).
async function garantirMotivoNaLista(usuarioId: string, motivo: string): Promise<void> {
  const motivoNormalizado = motivo.trim()
  if (!motivoNormalizado) return
  const parametro = await prisma.parametroLiquidez.upsert({
    where: { usuarioId },
    update: {},
    create: { usuarioId, tetoProLaborePorVenda: TETO_PRO_LABORE_PADRAO },
  })
  const existentes = parametro.motivosOcorrenciaCsv.split(',').map(m => m.trim()).filter(Boolean)
  const jaExiste = existentes.some(m => m.toLowerCase() === motivoNormalizado.toLowerCase())
  if (jaExiste) return
  await prisma.parametroLiquidez.update({
    where: { usuarioId },
    data: { motivosOcorrenciaCsv: [...existentes, motivoNormalizado].join(',') },
  })
}

router.get('/ocorrencias', requireProLaboreAuth, requireModulo('ocorrencias', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const { vendedorId, tipo, gravidade, status, inicio, fim } = req.query

  const where: {
    usuarioId: string; vendedorId?: string; tipo?: string; gravidade?: string; status?: string
    dataOcorrencia?: { gte?: Date; lt?: Date }
  } = { usuarioId }

  if (typeof vendedorId === 'string' && vendedorId) where.vendedorId = vendedorId
  if (typeof tipo === 'string' && (TIPOS_OCORRENCIA as readonly string[]).includes(tipo)) where.tipo = tipo
  if (typeof gravidade === 'string' && (GRAVIDADES_OCORRENCIA as readonly string[]).includes(gravidade)) where.gravidade = gravidade
  if (typeof status === 'string' && (STATUS_OCORRENCIA as readonly string[]).includes(status)) where.status = status

  const inicioData = typeof inicio === 'string' ? parseDataDiaUTC(inicio) : null
  const fimData = typeof fim === 'string' ? parseDataDiaUTC(fim) : null
  if (inicioData || fimData) {
    where.dataOcorrencia = {}
    if (inicioData) where.dataOcorrencia.gte = inicioData
    if (fimData) where.dataOcorrencia.lt = new Date(fimData.getTime() + 24 * 60 * 60 * 1000)
  }

  const ocorrencias = await prisma.ocorrencia.findMany({ where, include: OCORRENCIA_INCLUDE, orderBy: { dataRegistro: 'desc' } })
  res.json(ocorrencias)
})

// Minhas ocorrências: cada pessoa da equipe vê as próprias (só leitura),
// com os dados dela, mesmo sem acesso ao módulo de gestão. Vem antes de
// '/:id' pra não ser lida como um id.
router.get('/ocorrencias/minhas', requireProLaboreAuth, async (req: Request, res: Response) => {
  const { sub: usuarioId, vendedorId } = req.proLaboreUser!
  if (!vendedorId) {
    res.status(403).json({ error: 'Minhas ocorrências é para quem faz parte da equipe.' })
    return
  }
  const [pessoa, ocorrencias] = await Promise.all([
    prisma.vendedor.findFirst({
      where: { id: vendedorId, usuarioId },
      select: { id: true, nome: true, email: true, papel: true, documento: true, ativo: true, criadoEm: true },
    }),
    prisma.ocorrencia.findMany({
      where: { usuarioId, vendedorId },
      include: {
        ...OCORRENCIA_INCLUDE,
        ocorrenciaAnterior: { select: { id: true, protocolo: true, status: true, dataOcorrencia: true } },
      },
      orderBy: { dataOcorrencia: 'desc' },
    }),
  ])
  if (!pessoa) {
    res.status(404).json({ error: 'Cadastro não encontrado' })
    return
  }
  const emAberto = ['ABERTA', 'EM_PRAZO', 'EM_VERIFICACAO', 'REINCIDENTE', 'ESCALONADA']
  res.json({
    pessoa,
    resumo: {
      total: ocorrencias.length,
      emAberto: ocorrencias.filter(o => emAberto.includes(o.status)).length,
      resolvidas: ocorrencias.filter(o => o.status === 'RESOLVIDA' || o.status === 'ENCERRADA').length,
      positivas: ocorrencias.filter(o => o.tipo === 'FEEDBACK_POSITIVO').length,
      comMedida: ocorrencias.filter(o => o.medidaAplicada !== 'NENHUMA').length,
      prazoMaisProximo: ocorrencias
        .filter(o => o.prazoCorrecao && emAberto.includes(o.status))
        .map(o => o.prazoCorrecao!.toISOString())
        .sort()[0] ?? null,
    },
    ocorrencias,
  })
})

// Cards de resumo do topo da tela — calculados à parte da listagem pra não
// dependerem dos filtros ativos na tabela. Precisa vir antes de '/:id' pra
// não ser interpretada como um id de ocorrência.
router.get('/ocorrencias/resumo', requireProLaboreAuth, requireModulo('ocorrencias', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const agora = new Date()
  const daqui7Dias = new Date(agora.getTime() + 7 * 24 * 60 * 60 * 1000)
  const inicioDoMes = primeiroDiaDoMesUTC(agora)

  const [abertas, prazosVencendo, reincidenciasAtivas, resolvidasNoMes] = await Promise.all([
    prisma.ocorrencia.count({ where: { usuarioId, status: { in: ['ABERTA', 'EM_PRAZO', 'EM_VERIFICACAO'] } } }),
    prisma.ocorrencia.count({
      where: { usuarioId, status: { in: ['ABERTA', 'EM_PRAZO'] }, prazoCorrecao: { not: null, lte: daqui7Dias } },
    }),
    prisma.ocorrencia.count({ where: { usuarioId, status: { in: ['REINCIDENTE', 'ESCALONADA'] } } }),
    prisma.ocorrencia.count({ where: { usuarioId, status: 'RESOLVIDA', atualizadoEm: { gte: inicioDoMes } } }),
  ])

  res.json({ abertas, prazosVencendo, reincidenciasAtivas, resolvidasNoMes })
})

// Só ocorrências desses tipos entram na régua disciplinar — feedback
// positivo e "outros" são só registro histórico, não escalonam medida.
function categoriaRegua(tipo: string): 'DISCIPLINAR' | 'DESEMPENHO' | null {
  if (tipo === 'DISCIPLINAR') return 'DISCIPLINAR'
  if (tipo === 'INEFICIENCIA_PRODUCAO') return 'DESEMPENHO'
  return null
}

// Régua sugerida (1ª leve→feedback verbal registrado, 2ª→advertência verbal,
// 3ª→advertência escrita, 4ª→suspensão, 5ª em diante→desligamento),
// separada por categoria (Disciplinar x Desempenho). O sistema só SUGERE a
// próxima medida a partir do histórico do vendedor — a decisão final de
// aplicar (ou não) é sempre manual do gestor.
const REGUA_DISCIPLINAR = ['NENHUMA', 'ADVERTENCIA_VERBAL', 'ADVERTENCIA_ESCRITA', 'SUSPENSAO', 'DESLIGAMENTO'] as const
const REGUA_DISCIPLINAR_LABEL: Record<(typeof REGUA_DISCIPLINAR)[number], string> = {
  NENHUMA: 'Feedback verbal registrado',
  ADVERTENCIA_VERBAL: 'Advertência verbal formal',
  ADVERTENCIA_ESCRITA: 'Advertência escrita',
  SUSPENSAO: 'Suspensão',
  DESLIGAMENTO: 'Desligamento',
}

// Precisa vir antes de '/:id' pra não ser interpretada como um id de ocorrência.
router.get('/ocorrencias/sugestao-medida', requireProLaboreAuth, requireModulo('ocorrencias', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const { vendedorId, tipo } = req.query
  if (typeof vendedorId !== 'string' || !vendedorId || typeof tipo !== 'string' || !tipo) {
    res.status(400).json({ error: 'vendedorId e tipo são obrigatórios' })
    return
  }

  const categoria = categoriaRegua(tipo)
  if (!categoria) {
    res.json({ aplicavel: false })
    return
  }

  const totalAnteriores = await prisma.ocorrencia.count({ where: { usuarioId, vendedorId, tipo } })
  const ordinal = totalAnteriores + 1
  const medidaSugerida = REGUA_DISCIPLINAR[Math.min(ordinal, REGUA_DISCIPLINAR.length) - 1]
  res.json({
    aplicavel: true,
    categoria,
    ordinal,
    medidaSugerida,
    descricaoSugerida: REGUA_DISCIPLINAR_LABEL[medidaSugerida],
  })
})

const criarOcorrenciaSchema = z.object({
  vendedorId: z.string().min(1, 'Vendedor obrigatório'),
  tipo: z.enum(TIPOS_OCORRENCIA),
  motivo: z.string().min(1, 'Motivo obrigatório'),
  gravidade: z.enum(GRAVIDADES_OCORRENCIA),
  descricao: z.string().min(1, 'Descrição obrigatória'),
  anexosCsv: z.string().optional(),
  dataOcorrencia: z.string().min(1, 'Data da ocorrência obrigatória'),
  registradoPor: z.string().min(1, 'Responsável pelo registro obrigatório'),
  planoDeCorrecao: z.string().optional(),
  prazoCorrecao: z.string().optional(),
  ocorrenciaAnteriorId: z.string().optional(),
})

router.post('/ocorrencias', requireProLaboreAuth, requireModulo('ocorrencias', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = criarOcorrenciaSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const usuarioId = req.proLaboreUser!.sub

  const vendedor = await prisma.vendedor.findFirst({ where: { id: parse.data.vendedorId, usuarioId } })
  if (!vendedor) {
    res.status(400).json({ error: 'Vendedor não encontrado' })
    return
  }

  const dataOcorrencia = parseDataDiaUTC(parse.data.dataOcorrencia)
  if (!dataOcorrencia) {
    res.status(400).json({ error: 'Data da ocorrência inválida' })
    return
  }

  const prazoCorrecao = parse.data.prazoCorrecao ? parseDataDiaUTC(parse.data.prazoCorrecao) : null
  if (parse.data.prazoCorrecao && !prazoCorrecao) {
    res.status(400).json({ error: 'Prazo de correção inválido' })
    return
  }

  if (parse.data.ocorrenciaAnteriorId) {
    const anterior = await prisma.ocorrencia.findFirst({ where: { id: parse.data.ocorrenciaAnteriorId, usuarioId } })
    if (!anterior) {
      res.status(400).json({ error: 'Ocorrência anterior (para reincidência) não encontrada' })
      return
    }
  }

  const protocolo = await gerarProtocoloOcorrencia(usuarioId)
  await garantirMotivoNaLista(usuarioId, parse.data.motivo)

  const ocorrencia = await prisma.ocorrencia.create({
    data: {
      usuarioId,
      protocolo,
      vendedorId: parse.data.vendedorId,
      tipo: parse.data.tipo,
      motivo: parse.data.motivo,
      gravidade: parse.data.gravidade,
      descricao: parse.data.descricao,
      anexosCsv: parse.data.anexosCsv,
      dataOcorrencia,
      registradoPor: parse.data.registradoPor,
      planoDeCorrecao: parse.data.planoDeCorrecao,
      prazoCorrecao,
      ocorrenciaAnteriorId: parse.data.ocorrenciaAnteriorId,
    },
  })

  await prisma.ocorrenciaHistorico.create({
    data: {
      ocorrenciaId: ocorrencia.id,
      autor: req.proLaboreUser!.nome,
      acao: `Ocorrência registrada (protocolo ${protocolo})`,
      statusAnterior: null,
      statusNovo: ocorrencia.status,
    },
  })

  const comHistorico = await prisma.ocorrencia.findUnique({ where: { id: ocorrencia.id }, include: OCORRENCIA_INCLUDE })
  res.status(201).json(comHistorico)
})

router.get('/ocorrencias/:id', requireProLaboreAuth, requireModulo('ocorrencias', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const ocorrencia = await prisma.ocorrencia.findFirst({
    where: { id: String(req.params.id), usuarioId },
    include: {
      ...OCORRENCIA_INCLUDE,
      ocorrenciaAnterior: { select: { id: true, protocolo: true, status: true, dataOcorrencia: true } },
      reincidencias: { select: { id: true, protocolo: true, status: true, dataOcorrencia: true } },
    },
  })
  if (!ocorrencia) {
    res.status(404).json({ error: 'Ocorrência não encontrada' })
    return
  }
  res.json(ocorrencia)
})

const editarOcorrenciaSchema = z.object({
  tipo: z.enum(TIPOS_OCORRENCIA).optional(),
  motivo: z.string().min(1).optional(),
  gravidade: z.enum(GRAVIDADES_OCORRENCIA).optional(),
  descricao: z.string().min(1).optional(),
  anexosCsv: z.string().nullable().optional(),
  dataOcorrencia: z.string().min(1).optional(),
  planoDeCorrecao: z.string().nullable().optional(),
  prazoCorrecao: z.string().nullable().optional(),
  status: z.enum(STATUS_OCORRENCIA).optional(),
  medidaAplicada: z.enum(MEDIDAS_DISCIPLINARES).optional(),
})

// Toda alteração pós-criação passa por aqui e cada campo relevante que
// mudar gera uma entrada em historico[] — o registro original nunca é
// sobrescrito silenciosamente, preservando o rastro de auditoria exigido
// pelo processo disciplinar. protocolo, vendedorId e dataRegistro nunca são
// editáveis (por isso nem entram no schema acima).
router.patch('/ocorrencias/:id', requireProLaboreAuth, requireModulo('ocorrencias', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = editarOcorrenciaSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.ocorrencia.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Ocorrência não encontrada' })
    return
  }

  const data: {
    tipo?: string; motivo?: string; gravidade?: string; descricao?: string; anexosCsv?: string | null
    dataOcorrencia?: Date; planoDeCorrecao?: string | null; prazoCorrecao?: Date | null
    status?: string; medidaAplicada?: string
  } = {}
  const autor = req.proLaboreUser!.nome
  const eventos: { autor: string; acao: string; statusAnterior?: string | null; statusNovo?: string | null }[] = []

  if (parse.data.tipo !== undefined && parse.data.tipo !== atual.tipo) {
    data.tipo = parse.data.tipo
    eventos.push({ autor, acao: `Tipo alterado de "${atual.tipo}" para "${parse.data.tipo}"` })
  }
  if (parse.data.motivo !== undefined && parse.data.motivo !== atual.motivo) {
    data.motivo = parse.data.motivo
    eventos.push({ autor, acao: `Motivo alterado de "${atual.motivo}" para "${parse.data.motivo}"` })
    await garantirMotivoNaLista(usuarioId, parse.data.motivo)
  }
  if (parse.data.gravidade !== undefined && parse.data.gravidade !== atual.gravidade) {
    data.gravidade = parse.data.gravidade
    eventos.push({ autor, acao: `Gravidade alterada de "${atual.gravidade}" para "${parse.data.gravidade}"` })
  }
  if (parse.data.descricao !== undefined && parse.data.descricao !== atual.descricao) {
    data.descricao = parse.data.descricao
    eventos.push({ autor, acao: 'Descrição da ocorrência editada' })
  }
  if (parse.data.anexosCsv !== undefined && parse.data.anexosCsv !== atual.anexosCsv) {
    data.anexosCsv = parse.data.anexosCsv
    eventos.push({ autor, acao: 'Anexos atualizados' })
  }
  if (parse.data.planoDeCorrecao !== undefined && parse.data.planoDeCorrecao !== atual.planoDeCorrecao) {
    data.planoDeCorrecao = parse.data.planoDeCorrecao
    eventos.push({ autor, acao: 'Plano de correção atualizado' })
  }
  if (parse.data.medidaAplicada !== undefined && parse.data.medidaAplicada !== atual.medidaAplicada) {
    data.medidaAplicada = parse.data.medidaAplicada
    eventos.push({ autor, acao: `Medida aplicada definida como "${parse.data.medidaAplicada}"` })
  }

  if (parse.data.dataOcorrencia !== undefined) {
    const dataOcorrencia = parseDataDiaUTC(parse.data.dataOcorrencia)
    if (!dataOcorrencia) {
      res.status(400).json({ error: 'Data da ocorrência inválida' })
      return
    }
    if (dataOcorrencia.getTime() !== atual.dataOcorrencia.getTime()) {
      data.dataOcorrencia = dataOcorrencia
      eventos.push({ autor, acao: 'Data da ocorrência corrigida' })
    }
  }

  if (parse.data.prazoCorrecao !== undefined) {
    const prazoCorrecao = parse.data.prazoCorrecao ? parseDataDiaUTC(parse.data.prazoCorrecao) : null
    if (parse.data.prazoCorrecao && !prazoCorrecao) {
      res.status(400).json({ error: 'Prazo de correção inválido' })
      return
    }
    if (prazoCorrecao?.getTime() !== atual.prazoCorrecao?.getTime()) {
      data.prazoCorrecao = prazoCorrecao
      eventos.push({ autor, acao: prazoCorrecao ? 'Prazo de correção definido/alterado' : 'Prazo de correção removido' })
    }
  }

  if (parse.data.status !== undefined && parse.data.status !== atual.status) {
    data.status = parse.data.status
    eventos.push({ autor, acao: 'Status alterado', statusAnterior: atual.status, statusNovo: parse.data.status })
  }

  if (Object.keys(data).length > 0) {
    await prisma.ocorrencia.update({ where: { id: atual.id }, data })
  }
  if (eventos.length > 0) {
    await prisma.ocorrenciaHistorico.createMany({
      data: eventos.map(e => ({
        ocorrenciaId: atual.id,
        autor: e.autor,
        acao: e.acao,
        statusAnterior: e.statusAnterior ?? null,
        statusNovo: e.statusNovo ?? null,
      })),
    })
  }

  const ocorrencia = await prisma.ocorrencia.findUnique({ where: { id: atual.id }, include: OCORRENCIA_INCLUDE })
  res.json(ocorrencia)
})

const desfechoOcorrenciaSchema = z.object({
  resultado: z.enum(['CORRIGIDO', 'NAO_CORRIGIDO']),
  encaminhamento: z.enum(['REINCIDENTE', 'ESCALONADA']).optional(),
  medidaAplicada: z.enum(MEDIDAS_DISCIPLINARES).optional(),
  observacao: z.string().optional(),
})

// Registra o desfecho da verificação de prazo: "Corrigido" fecha como
// Resolvida; "Não corrigido" exige dizer se vira Reincidente ou é
// Escalonada, junto da medida que o gestor decidiu aplicar (a régua sugerida
// em /sugestao-medida é só uma sugestão — a decisão final é sempre manual).
// Se o gestor quiser abrir uma nova ocorrência vinculada (reincidência),
// isso é feito num POST /ocorrencias normal passando ocorrenciaAnteriorId.
router.post('/ocorrencias/:id/desfecho', requireProLaboreAuth, requireModulo('ocorrencias', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = desfechoOcorrenciaSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  if (parse.data.resultado === 'NAO_CORRIGIDO' && !parse.data.encaminhamento) {
    res.status(400).json({ error: 'Informe se a ocorrência vira Reincidente ou é Escalonada' })
    return
  }

  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.ocorrencia.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Ocorrência não encontrada' })
    return
  }

  const novoStatus = parse.data.resultado === 'CORRIGIDO' ? 'RESOLVIDA' : parse.data.encaminhamento!
  const data: { status: string; medidaAplicada?: string } = { status: novoStatus }
  if (parse.data.medidaAplicada) data.medidaAplicada = parse.data.medidaAplicada
  await prisma.ocorrencia.update({ where: { id: atual.id }, data })

  const acaoBase = parse.data.resultado === 'CORRIGIDO'
    ? 'Desfecho registrado: plano de correção cumprido'
    : `Desfecho registrado: plano não cumprido (${parse.data.encaminhamento === 'REINCIDENTE' ? 'reincidência' : 'escalonada'})`
  await prisma.ocorrenciaHistorico.create({
    data: {
      ocorrenciaId: atual.id,
      autor: req.proLaboreUser!.nome,
      acao: parse.data.observacao ? `${acaoBase} — ${parse.data.observacao}` : acaoBase,
      statusAnterior: atual.status,
      statusNovo: novoStatus,
    },
  })

  const ocorrencia = await prisma.ocorrencia.findUnique({ where: { id: atual.id }, include: OCORRENCIA_INCLUDE })
  res.json(ocorrencia)
})

// O PDF em si é montado no cliente (não existe infra de storage de arquivo
// nesse repo) — esse endpoint só registra que o documento foi gerado
// (carimbo pra auditoria) e, se já tinha prazo de correção definido,
// avança o status de Aberta pra "Em prazo de correção", como no fluxo
// descrito: o prazo só passa a valer depois que o documento é emitido.
router.post('/ocorrencias/:id/documento', requireProLaboreAuth, requireModulo('ocorrencias', 'EDITAR'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.ocorrencia.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Ocorrência não encontrada' })
    return
  }

  const agora = new Date()
  const novoStatus = atual.status === 'ABERTA' && atual.prazoCorrecao ? 'EM_PRAZO' : atual.status

  await prisma.ocorrencia.update({
    where: { id: atual.id },
    data: { documentoGeradoEm: agora, status: novoStatus },
  })

  await prisma.ocorrenciaHistorico.create({
    data: {
      ocorrenciaId: atual.id,
      autor: req.proLaboreUser!.nome,
      acao: 'Documento de ocorrência gerado',
      statusAnterior: novoStatus !== atual.status ? atual.status : null,
      statusNovo: novoStatus !== atual.status ? novoStatus : null,
    },
  })

  const ocorrencia = await prisma.ocorrencia.findUnique({ where: { id: atual.id }, include: OCORRENCIA_INCLUDE })
  res.json(ocorrencia)
})

const assinaturaOcorrenciaSchema = z.object({
  parte: z.enum(['VENDEDOR', 'GESTOR']),
  assinado: z.boolean(),
})

// A assinatura em si acontece no papel — aqui só se registra que ela
// aconteceu (checkbox + data), mantendo o sistema como fonte da verdade
// mesmo sem armazenar o documento físico.
router.post('/ocorrencias/:id/assinatura', requireProLaboreAuth, requireModulo('ocorrencias', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = assinaturaOcorrenciaSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }

  const usuarioId = req.proLaboreUser!.sub
  const atual = await prisma.ocorrencia.findFirst({ where: { id: String(req.params.id), usuarioId } })
  if (!atual) {
    res.status(404).json({ error: 'Ocorrência não encontrada' })
    return
  }

  const agora = parse.data.assinado ? new Date() : null
  const data = parse.data.parte === 'VENDEDOR'
    ? { assinaturaVendedorOk: parse.data.assinado, assinaturaVendedorData: agora }
    : { assinaturaGestorOk: parse.data.assinado, assinaturaGestorData: agora }

  await prisma.ocorrencia.update({ where: { id: atual.id }, data })
  await prisma.ocorrenciaHistorico.create({
    data: {
      ocorrenciaId: atual.id,
      autor: req.proLaboreUser!.nome,
      acao: `Assinatura do ${parse.data.parte === 'VENDEDOR' ? 'colaborador' : 'gestor'} ${parse.data.assinado ? 'confirmada' : 'desfeita'}`,
    },
  })

  const ocorrencia = await prisma.ocorrencia.findUnique({ where: { id: atual.id }, include: OCORRENCIA_INCLUDE })
  res.json(ocorrencia)
})

// ===================== Social Media (integração real com Instagram) =====================
// Auditoria da produção da equipe a partir de dados reais puxados da
// Instagram Graph API — nada aqui é lançado manualmente.

const SOCIAL_MEDIA_SELECT = {
  id: true, instagramUserId: true, nomeUsuario: true, nomeExibicao: true, fotoUrl: true,
  biografia: true, site: true, tipoConta: true,
  seguidores: true, seguindo: true, publicacoesTotal: true, conectadoEm: true, atualizadoEm: true,
  tokenExpiraEm: true, ultimaSincronizacaoEm: true, ultimoErroSync: true,
  tipoConexao: true, paginaNome: true, falhasSeguidas: true, proximaTentativaEm: true,
} as const

// Cada pessoa tem a própria conta: o dono e cada vendedor/supervisor
// conectam o próprio Instagram e só enxergam o que é deles.
function titularSocialMedia(req: Request): { titular: string; vendedorId: string | null } {
  const { papel, sub, vendedorId } = req.proLaboreUser!
  if (papel === 'DONO' || !vendedorId) return { titular: `dono:${sub}`, vendedorId: null }
  return { titular: `vendedor:${vendedorId}`, vendedorId }
}

router.get('/social-media/conta', requireProLaboreAuth, requireModulo('socialMedia', 'VER'), async (req: Request, res: Response) => {
  const conta = await prisma.socialMediaConta.findUnique({
    where: { titular: titularSocialMedia(req).titular },
    select: SOCIAL_MEDIA_SELECT,
  })
  res.json(conta)
})

// Troca um token (curto OU longo — a API não distingue) pela conta do
// Instagram vinculada e grava/atualiza o SocialMediaConta de quem está
// logado (dono ou vendedor/supervisor) — usado
// tanto pelo login OAuth (`/conectar-oauth`) quanto pelo caminho manual de
// colar um token gerado direto no painel da Meta (`/conectar`).
async function conectarContaInstagram(req: Request, tokenInicial: string, appSecret: string) {
  const usuarioId = req.proLaboreUser!.sub
  const { titular, vendedorId } = titularSocialMedia(req)
  const tokenLongo = await trocarPorTokenLongo(appSecret, tokenInicial)
  const infoConta = await buscarContaInstagram(tokenLongo.accessToken)

  // Um Instagram só pode estar ligado a uma pessoa — impede alguém da
  // equipe de conectar a conta do dono (ou de um colega) e ver os dados.
  const jaLigada = await prisma.socialMediaConta.findUnique({ where: { instagramUserId: infoConta.instagramUserId }, select: { titular: true } })
  if (jaLigada && jaLigada.titular !== titular) {
    throw new Error(`O Instagram @${infoConta.nomeUsuario} já está conectado por outra pessoa da equipe. Entre com o seu próprio Instagram (se o navegador abriu logado em outra conta, saia dela no instagram.com e tente de novo).`)
  }

  // Trocou de Instagram: o histórico sincronizado era da conta anterior.
  const atual = await prisma.socialMediaConta.findUnique({ where: { titular } })
  if (atual && atual.instagramUserId !== infoConta.instagramUserId) {
    await prisma.$transaction([
      prisma.socialMediaMidia.deleteMany({ where: { contaId: atual.id } }),
      prisma.socialMediaSnapshotDiario.deleteMany({ where: { contaId: atual.id } }),
      prisma.socialMediaConta.update({
        where: { id: atual.id },
        data: { ultimaSincronizacaoEm: null, ultimoErroSync: null, demografia: Prisma.DbNull, seguidoresOnline: Prisma.DbNull, distribuicaoAlcance: Prisma.DbNull, conectadoEm: new Date() },
      }),
    ])
  }
  return prisma.socialMediaConta.upsert({
    where: { titular },
    // Reconectar pelo login do Instagram faz a conta voltar a ser pessoal
    // (o token passa a ser o do Instagram, não o do usuário do sistema).
    update: { ...infoConta, accessToken: tokenLongo.accessToken, tokenExpiraEm: tokenLongo.expiraEm, tipoConexao: 'PESSOAL', paginaId: null, paginaNome: null },
    create: { ...infoConta, usuarioId, titular, vendedorId, accessToken: tokenLongo.accessToken, tokenExpiraEm: tokenLongo.expiraEm },
    select: SOCIAL_MEDIA_SELECT,
  })
}

// URL de redirect do login OAuth — precisa ser EXATAMENTE a mesma usada pra
// montar o link de autorização (no frontend) e cadastrada nas configurações
// do app na Meta, senão a troca do código por token é recusada.
function redirectUriSocialMediaOAuth(): string {
  return `${process.env.FRONTEND_URL}/pro-labore/social-media/callback`
}

router.post('/social-media/conectar-oauth', requireProLaboreAuth, requireModulo('socialMedia', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = z.object({ code: z.string().min(1, 'Código de autorização inválido') }).safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const appId = process.env.INSTAGRAM_APP_ID
  const appSecret = process.env.INSTAGRAM_APP_SECRET
  if (!appId || !appSecret) {
    res.status(500).json({ error: 'Integração do Instagram não configurada no servidor.' })
    return
  }
  try {
    const tokenCurto = await trocarCodigoPorTokenCurto(appId, appSecret, parse.data.code, redirectUriSocialMediaOAuth())
    const conta = await conectarContaInstagram(req, tokenCurto, appSecret)
    res.status(201).json(conta)
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : 'Falha ao conectar com o Instagram' })
  }
})

const conectarSocialMediaSchema = z.object({ accessToken: z.string().min(20, 'Token inválido') })

router.post('/social-media/conectar', requireProLaboreAuth, requireModulo('socialMedia', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = conectarSocialMediaSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const appSecret = process.env.INSTAGRAM_APP_SECRET
  if (!appSecret) {
    res.status(500).json({ error: 'Integração do Instagram não configurada no servidor.' })
    return
  }

  try {
    const conta = await conectarContaInstagram(req, parse.data.accessToken, appSecret)
    res.status(201).json(conta)
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : 'Falha ao conectar com o Instagram' })
  }
})

router.delete('/social-media/conta', requireProLaboreAuth, requireModulo('socialMedia', 'EDITAR'), async (req: Request, res: Response) => {
  const conta = await prisma.socialMediaConta.findUnique({ where: { titular: titularSocialMedia(req).titular } })
  if (!conta) {
    res.status(404).json({ error: 'Nenhuma conta conectada' })
    return
  }
  await prisma.socialMediaMidia.deleteMany({ where: { contaId: conta.id } })
  await prisma.socialMediaSnapshotDiario.deleteMany({ where: { contaId: conta.id } })
  await prisma.socialMediaConta.delete({ where: { id: conta.id } })
  res.status(204).end()
})

// Sincronização completa (posts, reels, stories, insights, métricas diárias
// da conta e demografia) — ver lib/socialMediaSync.ts. Devolve a conta
// atualizada + um resumo do que foi sincronizado, pra tela avisar quando
// ainda ficaram posts sem insight (o sync tem um teto de tempo e completa
// o resto na próxima rodada).
router.post('/social-media/sincronizar', requireProLaboreAuth, requireModulo('socialMedia', 'EDITAR'), async (req: Request, res: Response) => {
  const conta = await prisma.socialMediaConta.findUnique({ where: { titular: titularSocialMedia(req).titular } })
  if (!conta) {
    res.status(404).json({ error: 'Nenhuma conta do Instagram conectada' })
    return
  }
  try {
    const resultado = await sincronizarContaSocialMedia(conta)
    const atualizado = await prisma.socialMediaConta.findUnique({ where: { id: conta.id }, select: SOCIAL_MEDIA_SELECT })
    res.json({ conta: atualizado, resultado })
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : 'Falha ao sincronizar com o Instagram' })
  }
})

// Chamado pelo cron externo (mesmo cron-job.org do keep-alive da API) a
// cada poucas horas — autenticado por segredo compartilhado, não por login,
// já que quem chama é um serviço externo sem sessão de usuário.
// Mantida pelo cron antigo: equivale ao job de hora em hora
// (POST /pro-labore/sm/cron/hora).
router.post('/social-media/sincronizar-cron', async (req: Request, res: Response) => {
  const segredo = req.header('x-cron-secret')
  if (!process.env.SOCIAL_MEDIA_CRON_SECRET || segredo !== process.env.SOCIAL_MEDIA_CRON_SECRET) {
    res.status(401).json({ error: 'Não autorizado' })
    return
  }
  res.json(await rodarJobSocialMedia('HORA'))
})

router.get('/social-media/resumo', requireProLaboreAuth, requireModulo('socialMedia', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const { titular, vendedorId: vendedorTitular } = titularSocialMedia(req)
  const conta = await prisma.socialMediaConta.findUnique({ where: { titular } })
  if (!conta) {
    res.json({ conectado: false })
    return
  }
  res.json(await analisarContaSocialMedia({
    usuarioId, conta, vendedorTitular,
    inicio: typeof req.query.inicio === 'string' ? req.query.inicio : null,
    fim: typeof req.query.fim === 'string' ? req.query.fim : null,
    origem: typeof req.query.origem === 'string' ? req.query.origem : null,
  }))
})

// --- Plano de Crescimento: diagnóstico + plano de ação por regras, cruzando
// funil, vendas, ROAS e redes sociais num único retrato do momento da
// operação. Ver `lib/planoCrescimento.ts` pro motor de regras em si — esta
// rota só busca e agrega os números reais. Exclusiva do dono, porque cruza
// dado de anúncio/ROAS (já restrito a ele em qualquer outra rota).
router.get('/plano-crescimento', requireProLaboreAuth, requireModulo('planoCrescimento', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const agora = new Date()
  const inicioMesAtual = primeiroDiaDoMesUTC(agora)
  const inicioMesAnterior = primeiroDiaDoMesUTC(new Date(Date.UTC(inicioMesAtual.getUTCFullYear(), inicioMesAtual.getUTCMonth() - 1, 1)))

  const [vendas, leadsMesAtual, vendedores, gastosRegistros, conta, parametro] = await Promise.all([
    prisma.venda.findMany({ where: { ...vendaWhereBase(req), data: { gte: inicioMesAnterior } } }),
    prisma.lead.findMany({ where: { ...leadWhereBase(req), criadoEm: { gte: inicioMesAtual } } }),
    prisma.vendedor.findMany({ where: { usuarioId } }),
    gastoDoMes(usuarioId, inicioMesAtual.toISOString().slice(0, 7)),
    prisma.socialMediaConta.findUnique({ where: { titular: `dono:${usuarioId}` } }),
    prisma.parametroLiquidez.upsert({ where: { usuarioId }, update: {}, create: { usuarioId } }),
  ])

  const vendasMesAtual = vendas.filter(v => v.data >= inicioMesAtual)
  const vendasMesAnterior = vendas.filter(v => v.data >= inicioMesAnterior && v.data < inicioMesAtual)
  const receitaAtual = vendasMesAtual.reduce((s, v) => s + v.valorVenda, 0)
  const receitaAnterior = vendasMesAnterior.reduce((s, v) => s + v.valorVenda, 0)

  const gastoAtual = gastosRegistros.valor
  const roas = gastoAtual > 0 ? receitaAtual / gastoAtual : 0

  // Concentração de receita no vendedor líder: sinal de risco de depender
  // de uma única pessoa — mesmo cálculo de base do ranking do Dashboard,
  // só que aqui reduzido a "quem é o líder e quanto ele pesa no total".
  const receitaPorVendedor = new Map<string, number>()
  for (const v of vendasMesAtual) {
    if (!v.vendedorId) continue
    receitaPorVendedor.set(v.vendedorId, (receitaPorVendedor.get(v.vendedorId) ?? 0) + v.valorVenda)
  }
  const maiorReceitaVendedor = receitaPorVendedor.size > 0 ? Math.max(...receitaPorVendedor.values()) : 0
  const concentracaoMaiorVendedorPct = receitaAtual > 0 ? (maiorReceitaVendedor / receitaAtual) * 100 : 0

  const periodoDias = 30
  let socialConectado = false
  let publicacoesPeriodo = 0
  let metaPostagensPeriodo = 0
  let taxaEngajamento = 0
  let novosSeguidoresPeriodo = 0
  let leadsOrganicosPeriodo = 0

  if (conta) {
    socialConectado = true
    const fimExclusivo = new Date(inicioDoDiaUTC(agora).getTime() + 24 * 60 * 60 * 1000)
    const inicioPeriodo = new Date(fimExclusivo.getTime() - periodoDias * 24 * 60 * 60 * 1000)
    const [midias, snapshots, leadsOrganicos] = await Promise.all([
      prisma.socialMediaMidia.findMany({ where: { contaId: conta.id, publicadoEm: { gte: inicioPeriodo, lt: fimExclusivo } } }),
      prisma.socialMediaSnapshotDiario.findMany({ where: { contaId: conta.id, data: { gte: inicioPeriodo, lt: fimExclusivo } } }),
      prisma.lead.findMany({ where: { usuarioId, tipoLead: 'ORGANICO', criadoEm: { gte: inicioPeriodo, lt: fimExclusivo } }, select: { id: true } }),
    ])
    const semanasNoPeriodo = Math.max(1, Math.ceil(periodoDias / 7))
    publicacoesPeriodo = midias.length
    metaPostagensPeriodo = parametro.metaPostagensSemanais * semanasNoPeriodo
    const somaAlcance = midias.reduce((s, m) => s + m.alcance, 0)
    const engajamentoTotal = midias.reduce((s, m) => s + m.curtidas + m.comentarios + m.salvamentos + m.compartilhamentos, 0)
    taxaEngajamento = somaAlcance > 0 ? engajamentoTotal / somaAlcance : 0
    novosSeguidoresPeriodo = snapshots.reduce((s, sn) => s + sn.novosSeguidoresDia, 0)
    leadsOrganicosPeriodo = leadsOrganicos.length
  }

  const metricas: MetricasNegocio = {
    periodoDias,
    socialConectado, publicacoesPeriodo, metaPostagensPeriodo, taxaEngajamento, novosSeguidoresPeriodo, leadsOrganicosPeriodo,
    leadsAtual: leadsMesAtual.length,
    conversaoLeadVenda: leadsMesAtual.length > 0 ? (vendasMesAtual.length / leadsMesAtual.length) * 100 : 0,
    ticketMedioAtual: vendasMesAtual.length > 0 ? receitaAtual / vendasMesAtual.length : 0,
    ticketMedioAnterior: vendasMesAnterior.length > 0 ? receitaAnterior / vendasMesAnterior.length : 0,
    quantidadeVendasAtual: vendasMesAtual.length,
    quantidadeVendasAnterior: vendasMesAnterior.length,
    quantidadeVendedoresAtivos: vendedores.filter(v => v.ativo).length,
    quantidadeVendedoresComVenda: receitaPorVendedor.size,
    concentracaoMaiorVendedorPct,
    roas,
    receitaAtual,
    receitaAnterior,
  }

  const metas: MetasCrescimento = {
    roasMinimo: parametro.planoRoasMinimo,
    roasSaudavel: parametro.planoRoasSaudavel,
    conversaoMinimaPct: parametro.planoConversaoMinimaPct,
    conversaoConsolidadaPct: parametro.planoConversaoConsolidadaPct,
    engajamentoMinimoPct: parametro.planoEngajamentoMinimoPct,
    leadsOrganicosMinimo: parametro.planoLeadsOrganicosMinimo,
    concentracaoMaximaLiderPct: parametro.planoConcentracaoMaximaLiderPct,
  }

  const plano = gerarPlanoDeCrescimento(metricas, metas)

  // Registra (upsert) o retrato do mês corrente — alimenta a grade de
  // evolução mensal. O mês atual fica sempre atualizado com o estágio mais
  // recente; meses passados congelam sozinhos assim que vira o mês, porque
  // o próximo upsert já mira outra chave (usuarioId + mesReferencia).
  const pilarPorChave = new Map(plano.pilares.map(p => [p.chave, p]))
  await prisma.planoCrescimentoSnapshot.upsert({
    where: { usuarioId_mesReferencia: { usuarioId, mesReferencia: inicioMesAtual } },
    update: {
      estagioGeral: plano.estagioGeral,
      estagioAquisicao: pilarPorChave.get('aquisicao')!.estagio,
      estagioConversao: pilarPorChave.get('conversao')!.estagio,
      estagioExecucao: pilarPorChave.get('execucao')!.estagio,
      estagioFinanceiro: pilarPorChave.get('financeiro')!.estagio,
    },
    create: {
      usuarioId, mesReferencia: inicioMesAtual,
      estagioGeral: plano.estagioGeral,
      estagioAquisicao: pilarPorChave.get('aquisicao')!.estagio,
      estagioConversao: pilarPorChave.get('conversao')!.estagio,
      estagioExecucao: pilarPorChave.get('execucao')!.estagio,
      estagioFinanceiro: pilarPorChave.get('financeiro')!.estagio,
    },
  })

  // As ações sugeridas pelo motor viram itens persistidos e marcáveis — ver
  // o comentário do modelo PlanoCrescimentoAcao pra entender a `chave`
  // estável por trás disso (pilar+estágio+índice, não o texto em si, que
  // pode ter números ao vivo interpolados).
  const acoesExistentes = await prisma.planoCrescimentoAcao.findMany({ where: { usuarioId } })
  const existentePorChave = new Map(acoesExistentes.filter(a => a.chave).map(a => [a.chave as string, a]))

  const operacoesSeed: ReturnType<typeof prisma.planoCrescimentoAcao.create>[] = []
  for (const pilar of plano.pilares) {
    pilar.acoes.forEach((texto, indice) => {
      const chave = `${pilar.chave}:${pilar.estagio}:${indice}`
      const existente = existentePorChave.get(chave)
      if (!existente) {
        operacoesSeed.push(prisma.planoCrescimentoAcao.create({ data: { usuarioId, pilar: pilar.chave, chave, texto, origem: 'SUGERIDA' } }))
      } else if (!existente.editadoManualmente && existente.texto !== texto) {
        operacoesSeed.push(prisma.planoCrescimentoAcao.update({ where: { id: existente.id }, data: { texto } }))
      }
    })
  }
  if (operacoesSeed.length > 0) await prisma.$transaction(operacoesSeed)

  const todasAcoes = await prisma.planoCrescimentoAcao.findMany({
    where: { usuarioId },
    orderBy: [{ concluida: 'asc' }, { criadoEm: 'asc' }],
  })

  const resposta = {
    estagioGeral: plano.estagioGeral,
    resumoGeral: plano.resumoGeral,
    gargalo: plano.gargalo,
    pilares: plano.pilares.map(pilar => ({
      chave: pilar.chave,
      nome: pilar.nome,
      estagio: pilar.estagio,
      resumo: pilar.resumo,
      metricas: pilar.metricas,
      gates: pilar.gates,
      ritmo: pilar.ritmo,
      // Sugestão só aparece se pertence ao estágio atual do pilar — de um
      // estágio anterior, some sozinha quando o pilar avança (ou volta).
      // Itens customizados (chave nula) aparecem sempre.
      itens: todasAcoes
        .filter(a => a.pilar === pilar.chave && (a.origem === 'CUSTOMIZADA' || a.chave?.startsWith(`${pilar.chave}:${pilar.estagio}:`)))
        .map(a => ({ id: a.id, texto: a.texto, concluida: a.concluida, origem: a.origem })),
    })),
  }

  res.json(resposta)
})

const acaoCrescimentoSchema = z.object({
  pilar: z.enum(['aquisicao', 'conversao', 'execucao', 'financeiro']),
  texto: z.string().trim().min(1, 'Texto não pode ser vazio').max(500, 'Texto muito longo'),
})

router.post('/plano-crescimento/acoes', requireProLaboreAuth, requireModulo('planoCrescimento', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = acaoCrescimentoSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const acao = await prisma.planoCrescimentoAcao.create({
    data: { usuarioId: req.proLaboreUser!.sub, pilar: parse.data.pilar, texto: parse.data.texto, origem: 'CUSTOMIZADA' },
  })
  res.status(201).json({ id: acao.id, texto: acao.texto, concluida: acao.concluida, origem: acao.origem })
})

const acaoCrescimentoUpdateSchema = z.object({
  concluida: z.boolean().optional(),
  texto: z.string().trim().min(1, 'Texto não pode ser vazio').max(500, 'Texto muito longo').optional(),
})

router.patch('/plano-crescimento/acoes/:id', requireProLaboreAuth, requireModulo('planoCrescimento', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = acaoCrescimentoUpdateSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const acao = await prisma.planoCrescimentoAcao.findFirst({ where: { id: String(req.params.id), usuarioId: req.proLaboreUser!.sub } })
  if (!acao) { res.status(404).json({ error: 'Ação não encontrada' }); return }

  const atualizada = await prisma.planoCrescimentoAcao.update({
    where: { id: acao.id },
    data: {
      concluida: parse.data.concluida,
      // Editar o texto de uma sugestão trava esse texto — o seeding do GET
      // /plano-crescimento não sobrescreve mais o que o dono escreveu.
      ...(parse.data.texto !== undefined ? { texto: parse.data.texto, editadoManualmente: true } : {}),
    },
  })
  res.json({ id: atualizada.id, texto: atualizada.texto, concluida: atualizada.concluida, origem: atualizada.origem })
})

router.delete('/plano-crescimento/acoes/:id', requireProLaboreAuth, requireModulo('planoCrescimento', 'EDITAR'), async (req: Request, res: Response) => {
  const acao = await prisma.planoCrescimentoAcao.findFirst({ where: { id: String(req.params.id), usuarioId: req.proLaboreUser!.sub } })
  if (!acao) { res.status(404).json({ error: 'Ação não encontrada' }); return }
  // Só item customizado pode ser apagado — uma sugestão apagada voltaria
  // sozinha no próximo carregamento (a chave continuaria "faltando"), então
  // o jeito de "descartar" uma sugestão é marcá-la como concluída.
  if (acao.origem !== 'CUSTOMIZADA') { res.status(400).json({ error: 'Só é possível excluir itens adicionados por você — marque a sugestão como concluída em vez de excluir' }); return }
  await prisma.planoCrescimentoAcao.delete({ where: { id: acao.id } })
  res.json({ ok: true })
})

// Evolução mensal: retrato do estágio de cada pilar mês a mês (ver upsert em
// GET /plano-crescimento) — alimenta a grade de histórico na tela.
router.get('/plano-crescimento/historico', requireProLaboreAuth, requireModulo('planoCrescimento', 'VER'), async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const mesesParam = Number(req.query.meses)
  const quantidadeMeses = Number.isInteger(mesesParam) && mesesParam >= 1 && mesesParam <= 24 ? mesesParam : 6

  const inicioMesAtual = primeiroDiaDoMesUTC(new Date())
  const inicioJanela = new Date(Date.UTC(inicioMesAtual.getUTCFullYear(), inicioMesAtual.getUTCMonth() - (quantidadeMeses - 1), 1))

  const snapshots = await prisma.planoCrescimentoSnapshot.findMany({
    where: { usuarioId, mesReferencia: { gte: inicioJanela } },
    orderBy: { mesReferencia: 'asc' },
  })

  res.json(snapshots.map(s => ({
    mes: s.mesReferencia.getUTCMonth(),
    ano: s.mesReferencia.getUTCFullYear(),
    label: MESES_LABEL[s.mesReferencia.getUTCMonth()],
    estagioGeral: s.estagioGeral,
    estagioAquisicao: s.estagioAquisicao,
    estagioConversao: s.estagioConversao,
    estagioExecucao: s.estagioExecucao,
    estagioFinanceiro: s.estagioFinanceiro,
  })))
})

// ============ ASSISTENTE COMERCIAL (WhatsApp) ============
// Um assistente por vendedor, ligado ao número que ele já usa através de
// uma sessão "aparelho conectado" num servidor Evolution API (QR Code ou
// código de pareamento — ver lib/whatsappEvolution.ts). O motor que
// responde os leads fica em lib/assistenteMotor.ts; o roteiro, em
// lib/assistenteRoteiro.ts (funções puras, também usadas pelo simulador).

const ASSISTENTE_SELECT = {
  id: true, vendedorId: true, numeroWhatsapp: true, nomeExibicao: true, status: true, criadoEm: true,
  fotoPerfilUrl: true, conectadoEm: true, ultimoEventoEm: true, atendimentoAutomatico: true, cadastroAutomatico: true, configuracao: true,
  motivoQueda: true, eventosConexao: true,
} as const

function assistenteParaResposta<T extends { configuracao: Prisma.JsonValue; motivoQueda?: string | null; eventosConexao?: Prisma.JsonValue }>(a: T | null) {
  if (!a) return null
  const eventos = (a.eventosConexao as unknown as EventoConexao[] | null | undefined) ?? []
  return { ...a, configuracao: lerConfigAssistente(a.configuracao), eventosConexao: eventos.slice(-8).reverse().map(e => ({ ...e, texto: e.estado === 'open' ? 'conectou' : e.estado === 'close' ? `caiu: ${textoDoMotivo(e.motivo)}` : e.estado })), explicacaoQueda: explicarQueda(a.motivoQueda), quedasUltimaHora: resumoEventos(eventos).quedas }
}

// VENDEDOR/SUPERVISOR só enxergam o próprio assistente (é pessoal, ligado
// ao número que ele mesmo usa) — só o DONO escolhe de quem quer ver via
// vendedorId, parecido com o filtro de vendedor usado no resto do painel.
function assistenteVendedorIdAlvo(req: Request, vendedorIdInformado?: unknown): string | null {
  const { papel, vendedorId } = req.proLaboreUser!
  if (papel === 'VENDEDOR' || papel === 'SUPERVISOR') return vendedorId!
  return typeof vendedorIdInformado === 'string' && vendedorIdInformado ? vendedorIdInformado : null
}

async function resolverVendedorDoAssistente(req: Request, res: Response, vendedorIdInformado?: unknown) {
  const vendedorIdAlvo = assistenteVendedorIdAlvo(req, vendedorIdInformado)
  if (!vendedorIdAlvo) {
    res.status(400).json({ error: 'Informe de qual vendedor é esse assistente' })
    return null
  }
  const vendedor = await prisma.vendedor.findFirst({ where: { id: vendedorIdAlvo, usuarioId: req.proLaboreUser!.sub }, select: { id: true, nome: true } })
  if (!vendedor) {
    res.status(404).json({ error: 'Vendedor não encontrado' })
    return null
  }
  return vendedor
}

function urlWebhookAssistente(req: Request, segredo: string): string {
  const base = (process.env.API_PUBLIC_URL ?? `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')
  return `${base}/pro-labore/assistente/webhook/${segredo}`
}

// Diagnóstico (só o dono): por que o lead não entrou no CRM ou o robô não abordou, número por número.
router.get('/assistente/diagnostico', requireProLaboreAuth, requireDono, async (req: Request, res: Response) => {
  res.json(await diagnosticarAssistentes(req.proLaboreUser!.sub, segredo => urlWebhookAssistente(req, segredo)))
})
// Desliga as conexões que sobraram no servidor com o mesmo número (uma derrubava a outra). Só apaga
// as sobras: nunca a do próprio vendedor, a de outro vendedor nem a do ARIES no WhatsApp.
router.post('/assistente/diagnostico/:assistenteId/duplicadas', requireProLaboreAuth, requireDono, async (req: Request, res: Response) => {
  const a = await prisma.assistenteComercial.findFirst({ where: { id: String(req.params.assistenteId), vendedor: { usuarioId: req.proLaboreUser!.sub } }, select: { id: true, instancia: true, numeroWhatsapp: true } })
  if (!a?.numeroWhatsapp) { res.status(404).json({ error: 'Assistente sem número conectado' }); return }
  try {
    const numero = a.numeroWhatsapp.replace(/\D/g, '').slice(-10)
    const [instancias, agentes, assistentes] = await Promise.all([
      listarInstanciasWhatsapp(),
      prisma.agenteWhatsapp.findMany({ select: { instancia: true } }),
      prisma.assistenteComercial.findMany({ where: { instancia: { not: null } }, select: { instancia: true } }),
    ])
    const protegidas = new Set([...agentes.map(x => x.instancia), ...assistentes.map(x => x.instancia!)])
    const sobras = instancias.filter(i => i.numero?.endsWith(numero) && i.nome !== a.instancia && !protegidas.has(i.nome))
    const desligadas: string[] = []
    const presas: string[] = []
    for (const i of sobras) {
      // Confere que sumiu; presa em "open" (sessão morta), reinicia e tenta de novo.
      let ok = await apagarInstanciaWhatsapp(i.nome, 4000)
      if (!ok) { await reiniciarInstanciaWhatsapp(i.nome).catch(() => undefined); await new Promise(r => setTimeout(r, 1500)); ok = await apagarInstanciaWhatsapp(i.nome, 4000) }
      ;(ok ? desligadas : presas).push(i.nome)
    }
    res.json({ desligadas, presas, mantidas: instancias.filter(i => i.numero?.endsWith(numero) && protegidas.has(i.nome) && i.nome !== a.instancia).map(i => i.nome) })
  } catch (e) {
    res.status(502).json({ error: mensagemErroWhatsapp(e) })
  }
})

// Reaponta o aviso de mensagens (webhook) do servidor do WhatsApp para esta API.
router.post('/assistente/diagnostico/:assistenteId/webhook', requireProLaboreAuth, requireDono, async (req: Request, res: Response) => {
  const a = await prisma.assistenteComercial.findFirst({ where: { id: String(req.params.assistenteId), vendedor: { usuarioId: req.proLaboreUser!.sub } }, select: { id: true, instancia: true, webhookSegredo: true } })
  if (!a) { res.status(404).json({ error: 'Assistente não encontrado' }); return }
  if (!a.instancia) { res.status(400).json({ error: 'Esse WhatsApp ainda não foi conectado: conecte em Conversas › Conexão.' }); return }
  const segredo = a.webhookSegredo ?? randomBytes(24).toString('hex')
  if (!a.webhookSegredo) await prisma.assistenteComercial.update({ where: { id: a.id }, data: { webhookSegredo: segredo } })
  try {
    await configurarWebhookWhatsapp(a.instancia, urlWebhookAssistente(req, segredo))
    res.json({ ok: true })
  } catch (e) {
    res.status(502).json({ error: mensagemErroWhatsapp(e) })
  }
})

function mensagemErroWhatsapp(e: unknown): string {
  return e instanceof ErroWhatsapp ? e.message : 'Falha inesperada ao falar com o servidor do WhatsApp'
}

router.get('/assistente/config', requireProLaboreAuth, requireModulo('assistente', 'VER'), async (req: Request, res: Response) => {
  const vendedorIdAlvo = assistenteVendedorIdAlvo(req, req.query.vendedorId)
  if (!vendedorIdAlvo) {
    res.json({ assistente: null, vendedor: null, servidorConfigurado: evolutionConfigurada(), configuracaoPadrao: CONFIG_ASSISTENTE_PADRAO })
    return
  }
  const vendedor = await resolverVendedorDoAssistente(req, res, vendedorIdAlvo)
  if (!vendedor) return
  const assistente = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id }, select: { ...ASSISTENTE_SELECT, _count: { select: { ignorados: true } } } })
  res.json({ assistente: assistenteParaResposta(assistente), vendedor, servidorConfigurado: evolutionConfigurada(), configuracaoPadrao: CONFIG_ASSISTENTE_PADRAO })
})

const perguntaRoteiroSchema = z.object({
  id: z.string().min(1).max(40),
  rotulo: z.string().min(1, 'Dê um nome curto pra cada pergunta').max(60),
  texto: z.string().min(3, 'Pergunta vazia').max(700),
  campo: z.enum(CAMPOS_LEAD_ASSISTENTE),
  opcoes: z.array(z.string().max(60)).max(9).optional(),
})

const configAssistenteSchema = z.object({
  nomeEmpresa: z.string().max(80),
  responderContatosNovos: z.boolean(),
  gatilhos: z.array(z.string().max(120)).max(30),
  mensagemBoasVindas: z.string().min(3).max(1000),
  perguntas: z.array(perguntaRoteiroSchema).max(10, 'No máximo 10 perguntas — roteiro longo faz o lead desistir'),
  mensagemEncerramento: z.string().min(3).max(1000),
  mensagemAtendente: z.string().min(3).max(1000),
  mensagemDespedida: z.string().min(3).max(1000),
  avisarVendedor: z.boolean(),
  criarLeadNoCrm: z.boolean(),
  atrasoSegundos: z.number().min(0).max(15),
  alertaEsperaMin: z.number().int().min(0).max(120).optional(),
  resumoManha: z.boolean().optional(),
})

const salvarAssistenteSchema = z.object({
  vendedorId: z.string().optional(),
  atendimentoAutomatico: z.boolean().optional(),
  cadastroAutomatico: z.boolean().optional(),
  configuracao: configAssistenteSchema.optional(),
})

router.put('/assistente/config', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = salvarAssistenteSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const vendedor = await resolverVendedorDoAssistente(req, res, parse.data.vendedorId)
  if (!vendedor) return
  const dados = {
    ...(parse.data.atendimentoAutomatico !== undefined && { atendimentoAutomatico: parse.data.atendimentoAutomatico }),
    ...(parse.data.cadastroAutomatico !== undefined && { cadastroAutomatico: parse.data.cadastroAutomatico }),
    ...(parse.data.configuracao && { configuracao: parse.data.configuracao as Prisma.InputJsonValue }),
  }
  const assistente = await prisma.assistenteComercial.upsert({
    where: { vendedorId: vendedor.id },
    update: dados,
    create: { vendedorId: vendedor.id, ...dados },
    select: ASSISTENTE_SELECT,
  })
  res.json(assistenteParaResposta(assistente))
})

const conectarAssistenteSchema = z.object({
  vendedorId: z.string().optional(),
  // Com número: devolve também um código de pareamento (pra quem está no
  // próprio celular e não tem como escanear o QR da tela).
  numeroPareamento: z.string().optional(),
})

router.post('/assistente/conectar', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = conectarAssistenteSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  if (!evolutionConfigurada()) {
    res.status(503).json({ error: 'O servidor do WhatsApp ainda não foi configurado (EVOLUTION_API_URL / EVOLUTION_API_KEY na Vercel).' })
    return
  }
  const vendedor = await resolverVendedorDoAssistente(req, res, parse.data.vendedorId)
  if (!vendedor) return
  const numeroPareamento = parse.data.numeroPareamento?.replace(/\D/g, '')
  if (numeroPareamento && (numeroPareamento.length < 10 || numeroPareamento.length > 15)) {
    res.status(400).json({ error: 'Número inválido — use DDI + DDD + número, ex.: 55 91 98888-7777' })
    return
  }

  const existente = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id } })
  const instancia = existente?.instancia ?? `aries-${vendedor.id}`
  const webhookSegredo = existente?.webhookSegredo ?? randomBytes(24).toString('hex')
  const assistente = await prisma.assistenteComercial.upsert({
    where: { vendedorId: vendedor.id },
    update: { instancia, webhookSegredo },
    create: { vendedorId: vendedor.id, instancia, webhookSegredo },
  })

  try {
    const estado = await estadoInstanciaWhatsapp(instancia)
    // "open" com a sessão morta por baixo (Connection Closed), ou marcada como caída: sessão nova com QR.
    // O servidor não deixa apagar a morta: novaSessao abre outra com outro nome se precisar.
    // Desconectada no ARIES mas "open" no servidor (sobra presa): só aproveita se o WhatsApp responder.
    const viva = estado === 'open' && existente?.status !== 'SESSAO_CAIDA' ? await sessaoVivaWhatsapp(instancia, existente?.numeroWhatsapp ?? null) : null
    const morta = estado === 'open' && (existente?.status === 'SESSAO_CAIDA' || viva === false || (existente?.status === 'NAO_CONECTADO' && viva !== true))
    if (morta || (estado !== 'open' && existente?.status === 'SESSAO_CAIDA')) {
      const r = await novaSessaoWhatsapp(assistente.id, s => urlWebhookAssistente(req, s), numeroPareamento)
      res.json({ status: 'AGUARDANDO_QR', qrBase64: r.qrBase64, pairingCode: r.pairingCode })
      return
    }
    if (estado === 'open') {
      await configurarWebhookWhatsapp(instancia, urlWebhookAssistente(req, webhookSegredo))
      await marcarAssistenteConectado(assistente)
      res.json({ status: 'CONECTADO', qrBase64: null, pairingCode: null })
      return
    }
    const codigo = await prepararConexaoWhatsapp(instancia, urlWebhookAssistente(req, webhookSegredo), numeroPareamento)
    await prisma.assistenteComercial.update({ where: { id: assistente.id }, data: { status: 'AGUARDANDO_QR' } })
    res.json({ status: 'AGUARDANDO_QR', ...codigo })
  } catch (e) {
    res.status(502).json({ error: mensagemErroWhatsapp(e) })
  }
})

// Consultado a cada poucos segundos enquanto o QR está na tela — é o que
// confirma a conexão mesmo se o webhook de conexão não chegar.
router.get('/assistente/conexao', requireProLaboreAuth, requireModulo('assistente', 'VER'), async (req: Request, res: Response) => {
  const vendedor = await resolverVendedorDoAssistente(req, res, req.query.vendedorId)
  if (!vendedor) return
  const assistente = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id } })
  if (!assistente?.instancia || !evolutionConfigurada()) {
    res.json({ status: assistente?.status ?? 'NAO_CONECTADO' })
    return
  }
  try {
    const estado = await estadoInstanciaWhatsapp(assistente.instancia)
    if (estado === 'open' && assistente.status === 'SESSAO_CAIDA') { res.json({ status: 'SESSAO_CAIDA' }); return }
    if (estado === 'open') {
      if (assistente.status !== 'CONECTADO' || !assistente.numeroWhatsapp) {
        // Só vira "conectado" se o WhatsApp responder de verdade (sessão morta também diz "open").
        if (assistente.status === 'AGUARDANDO_QR' && (await sessaoVivaWhatsapp(assistente.instancia, null)) === false) { res.json({ status: 'AGUARDANDO_QR' }); return }
        await marcarAssistenteConectado(assistente)
        // Acabou de conectar: apaga as sessões antigas deste número que tinham ficado presas no servidor.
        await limparSobrasWhatsapp(vendedor.id, assistente.instancia, 8000).catch(() => undefined)
      }
      res.json({ status: 'CONECTADO' })
      return
    }
    // "connecting" é o servidor religando (passageiro): não derruba o status nem faz a tela piscar.
    if (assistente.status === 'CONECTADO' && estado !== 'connecting') {
      await prisma.assistenteComercial.update({ where: { id: assistente.id }, data: { status: 'DESCONECTADO' } })
      res.json({ status: 'DESCONECTADO' })
      return
    }
    res.json({ status: assistente.status })
  } catch (e) {
    res.json({ status: assistente.status, aviso: mensagemErroWhatsapp(e) })
  }
})

// Reparar a conexão: testa de verdade, reinicia sem QR e, só se não voltar (e a pessoa pedir), gera QR novo.
router.post('/assistente/reparar', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const b = z.object({ vendedorId: z.string().optional(), gerarQr: z.boolean().optional(), numeroPareamento: z.string().optional() }).safeParse(req.body ?? {})
  if (!b.success) { res.status(400).json({ error: b.error.issues[0].message }); return }
  if (!evolutionConfigurada()) { res.status(503).json({ error: 'O servidor do WhatsApp não está configurado.' }); return }
  const vendedor = await resolverVendedorDoAssistente(req, res, b.data.vendedorId)
  if (!vendedor) return
  const a = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id }, select: { id: true, webhookSegredo: true } })
  if (!a) { res.status(404).json({ error: 'Este WhatsApp ainda não foi conectado.' }); return }
  // Envio recusado há pouco com "Connection Closed" (Disparo): reinicia mesmo que o teste passe.
  const recusouHaPouco = await prisma.disparoTentativa.count({ where: { inicio: { gte: new Date(Date.now() - 24 * 3600e3) }, erro: { contains: 'Connection Closed', mode: 'insensitive' }, mensagem: { assistenteId: a.id } } })
  const segredo = a.webhookSegredo ?? randomBytes(24).toString('hex')
  if (!a.webhookSegredo) await prisma.assistenteComercial.update({ where: { id: a.id }, data: { webhookSegredo: segredo } })
  try {
    res.json(await repararConexao(a.id, urlWebhookAssistente(req, segredo), { forcarReinicio: recusouHaPouco > 0, gerarQr: b.data.gerarQr, numeroPareamento: b.data.numeroPareamento?.replace(/\D/g, '') || undefined }))
  } catch (e) {
    res.status(502).json({ error: mensagemErroWhatsapp(e) })
  }
})
// Saúde de um conjunto de sessões: qualquer uma caída (SESSAO_CAIDA/DESCONECTADO com
// instância) = vermelha; todas conectadas e respondendo = verde; o resto (sem instância,
// aguardando QR, servidor não configurado, leitura inconclusiva) = sem leitura, nunca inventado.
async function saudeDasSessoes(sessoes: Array<{ instancia: string | null; numeroWhatsapp: string | null; status: string }>): Promise<boolean | null> {
  const comInstancia = sessoes.filter(a => a.instancia)
  if (!comInstancia.length) return null
  if (comInstancia.some(a => a.status === 'SESSAO_CAIDA' || a.status === 'DESCONECTADO')) return false
  if (comInstancia.some(a => a.status !== 'CONECTADO') || !evolutionConfigurada()) return null
  const leituras = await Promise.all(comInstancia.map(a => sessaoVivaWhatsapp(a.instancia!, a.numeroWhatsapp)))
  if (leituras.some(v => v === false)) return false
  return leituras.every(v => v === true) ? true : null
}

// A conexão funciona de verdade? (o card confere ao abrir; o servidor pode dizer "conectado" com a sessão morta)
// DONO sem vendedorId (semáforo da home): agrega as sessões da operação inteira.
router.get('/assistente/saude', requireProLaboreAuth, requireModulo('assistente', 'VER'), async (req: Request, res: Response) => {
  if (!assistenteVendedorIdAlvo(req, req.query.vendedorId) && req.proLaboreUser!.papel === 'DONO') {
    const sessoes = await prisma.assistenteComercial.findMany({
      where: { vendedor: { usuarioId: req.proLaboreUser!.sub, ativo: true } },
      select: { instancia: true, numeroWhatsapp: true, status: true },
    })
    res.json({ viva: await saudeDasSessoes(sessoes) })
    return
  }
  const vendedor = await resolverVendedorDoAssistente(req, res, req.query.vendedorId)
  if (!vendedor) return
  const a = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id }, select: { instancia: true, numeroWhatsapp: true, status: true } })
  res.json({ viva: await saudeDasSessoes(a ? [a] : []) })
})

router.delete('/assistente/config', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const vendedor = await resolverVendedorDoAssistente(req, res, req.query.vendedorId)
  if (!vendedor) return
  const assistente = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id } })
  if (!assistente) {
    res.json({ ok: true })
    return
  }
  if (assistente.instancia && evolutionConfigurada()) {
    // Desconectar de verdade: apaga a sessão no servidor e CONFERE que sumiu (senão o servidor religa
    // sozinho e a tela volta a mostrar "conectado").
    // Sessão morta presa em "open": o servidor recusa apagar. Desconecta do ARIES do mesmo jeito (o
    // segredo do aviso é trocado: o que ela mandar cai no vazio) e a sobra é apagada na próxima conexão.
    let presa = false
    try {
      presa = !(await apagarInstanciaWhatsapp(assistente.instancia))
      if (presa) { await reiniciarInstanciaWhatsapp(assistente.instancia).catch(() => undefined); await new Promise(ok => setTimeout(ok, 1500)); presa = !(await apagarInstanciaWhatsapp(assistente.instancia, 4000)) }
    } catch { presa = true }
    if (presa) {
      await prisma.assistenteComercial.update({ where: { id: assistente.id }, data: { status: 'NAO_CONECTADO', motivoQueda: null, numeroWhatsapp: null, fotoPerfilUrl: null, conectadoEm: null, webhookSegredo: randomBytes(24).toString('hex') } })
      res.json({ ok: true, aviso: 'Desconectado do ARIES. A sessão antiga ficou presa no servidor do WhatsApp e será apagada sozinha na próxima conexão. No celular deste número, em WhatsApp › Aparelhos conectados, remova o aparelho antigo.' })
      return
    }
  }
  // Desconecta sem apagar o histórico de conversas nem o roteiro. O segredo
  // do webhook é trocado — evento atrasado da sessão antiga cai no vazio.
  await prisma.assistenteComercial.update({
    where: { id: assistente.id },
    data: { status: 'NAO_CONECTADO', motivoQueda: null, numeroWhatsapp: null, fotoPerfilUrl: null, conectadoEm: null, webhookSegredo: randomBytes(24).toString('hex') },
  })
  res.json({ ok: true })
})

// Webhook público chamado pelo servidor Evolution. O segredo na URL é a
// autenticação (gerado por assistente, trocado a cada desconexão).
router.post('/assistente/webhook/:segredo', async (req: Request, res: Response) => {
  try {
    const status = await processarWebhookAssistente(String(req.params.segredo), req.body)
    res.status(status).json({ ok: status === 200 })
  } catch (e) {
    logger.error({ err: e }, 'assistente: erro no webhook')
    // 200 mesmo assim: reenvio em massa do mesmo evento não ajuda.
    res.json({ ok: false })
  }
})

async function carregarConversaAutorizada(req: Request, res: Response) {
  const conversa = await prisma.assistenteConversa.findUnique({
    where: { id: String(req.params.id) },
    include: { assistente: { include: { vendedor: { select: { id: true, nome: true, usuarioId: true } } } } },
  })
  const { sub: usuarioId, papel, vendedorId } = req.proLaboreUser!
  if (!conversa || conversa.assistente.vendedor.usuarioId !== usuarioId) {
    res.status(404).json({ error: 'Conversa não encontrada' })
    return null
  }
  if ((papel === 'VENDEDOR' || papel === 'SUPERVISOR') && conversa.assistente.vendedorId !== vendedorId) {
    res.status(403).json({ error: 'Acesso restrito' })
    return null
  }
  return conversa
}

const CONVERSA_LISTA_INCLUDE = {
  lead: { select: { id: true, nomeCliente: true, estagio: true, etiquetas: true } },
  mensagens: { orderBy: { criadoEm: 'desc' as const }, take: 1 },
  _count: { select: { mensagens: true } },
}

router.get('/assistente/conversas', requireProLaboreAuth, requireModulo('assistente', 'VER'), async (req: Request, res: Response) => {
  const vendedor = await resolverVendedorDoAssistente(req, res, req.query.vendedorId)
  if (!vendedor) return
  const assistente = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id } })
  if (!assistente) {
    res.json([])
    return
  }
  const { tipo, status, busca } = req.query
  const where: Prisma.AssistenteConversaWhereInput = { assistenteId: assistente.id }
  if (typeof tipo === 'string' && ['SUPORTE', 'LEAD'].includes(tipo)) where.tipo = tipo
  if (typeof status === 'string' && ['ATIVA', 'AGUARDANDO_VENDEDOR', 'ASSUMIDA', 'ENCERRADA'].includes(status)) where.status = status
  if (typeof busca === 'string' && busca.trim()) {
    const termo = busca.trim()
    const digitos = termo.replace(/\D/g, '')
    where.OR = [
      { nomeContato: { contains: termo, mode: 'insensitive' } },
      ...(digitos.length >= 3 ? [{ numeroContato: { contains: digitos } }] : []),
    ]
  }
  const conversas = await prisma.assistenteConversa.findMany({
    where,
    include: CONVERSA_LISTA_INCLUDE,
    orderBy: { ultimaMensagemEm: 'desc' },
    take: 200,
  })
  res.json(conversas)
})

router.get('/assistente/conversas/:id', requireProLaboreAuth, requireModulo('assistente', 'VER'), async (req: Request, res: Response) => {
  const conversa = await carregarConversaAutorizada(req, res)
  if (!conversa) return
  const completa = await prisma.assistenteConversa.findUnique({
    where: { id: conversa.id },
    include: {
      // Áudio/foto da mensagem (o arquivo vem por GET /assistente/midias/:mensagemId).
      mensagens: { orderBy: { criadoEm: 'asc' }, include: { midia: { select: { tipo: true, status: true, duracaoSeg: true } } } },
      lead: { select: { id: true, nomeCliente: true, estagio: true, etiquetas: true } },
    },
  })
  const cfg = lerConfigAssistente(conversa.assistente.configuracao)
  const respostas = (completa?.respostas ?? {}) as Record<string, string>
  res.json({
    ...completa,
    resumo: linhasResumoAssistente(cfg, respostas),
    simulacaoResumo: completa?.simulacao ? resumoSimulacao(completa.simulacao as unknown as ResultadoSimulacao) : null,
    totalPerguntas: cfg.perguntas.length,
  })
})

const enviarMensagemAssistenteSchema = z.object({ texto: z.string().trim().min(1, 'Mensagem vazia').max(4000), conhecimentoId: z.string().max(40).optional() })

// Vendedor/dono responde pela própria tela — sai pelo WhatsApp do vendedor
// e conta como "assumiu a conversa" (o assistente para de responder).
router.post('/assistente/conversas/:id/mensagens', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = enviarMensagemAssistenteSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const conversa = await carregarConversaAutorizada(req, res)
  if (!conversa) return
  const { assistente } = conversa
  if (!assistente.instancia || assistente.status !== 'CONECTADO') {
    res.status(409).json({ error: 'O WhatsApp desse vendedor não está conectado agora' })
    return
  }
  const destino = conversa.jid ?? conversa.numeroContato
  const registro = await prisma.assistenteMensagem.create({ data: { conversaId: conversa.id, remetente: conversa.tipo === 'SUPORTE' ? 'ASSISTENTE' : 'VENDEDOR', texto: parse.data.texto } })
  try {
    const providerId = await enviarTextoWhatsapp(assistente.instancia, destino, parse.data.texto)
    if (providerId) await prisma.assistenteMensagem.update({ where: { id: registro.id }, data: { providerId } }).catch(() => undefined)
  } catch (e) {
    await prisma.assistenteMensagem.delete({ where: { id: registro.id } })
    res.status(502).json({ error: mensagemErroWhatsapp(e) })
    return
  }
  const agora = new Date()
  await prisma.assistenteConversa.update({
    where: { id: conversa.id },
    data: {
      ultimaMensagemEm: agora,
      ...(conversa.tipo === 'LEAD' && (conversa.status === 'ATIVA' || conversa.status === 'AGUARDANDO_VENDEDOR') && { status: 'ASSUMIDA', assumidaEm: agora }),
    },
  })
  // Mandou uma sugestão da base (mesmo editada): entra no placar da resposta,
  // com a etapa de antes desta mensagem.
  const usuarioId = conversa.assistente.vendedor.usuarioId
  if (parse.data.conhecimentoId && conversa.tipo === 'LEAD' && await prisma.assistenteConhecimento.count({ where: { id: parse.data.conhecimentoId, usuarioId, status: 'ATIVO' } })) {
    await registrarUso({ usuarioId, conhecimentoId: parse.data.conhecimentoId, conversaId: conversa.id, leadId: conversa.leadId, canal: 'SUGESTAO' })
      .catch(e => logger.warn({ err: e }, 'assistente: falha ao registrar uso da sugestão'))
  }
  if (conversa.tipo === 'LEAD') await avaliarJornada(conversa.id).catch(e => logger.warn({ err: e }, 'assistente: falha na jornada do lead'))
  res.status(201).json(await prisma.assistenteMensagem.findUnique({ where: { id: registro.id } }))
})

// Botão "Simular financiamento": o vendedor refaz a conta com outros números
// (taxas da aba Simulação). Sem "enviar" é só a prévia; com "enviar" a
// simulação sai pelo WhatsApp dele e fica no lead.
const simularConversaSchema = z.object({
  motoId: z.string().max(40).nullable().optional(),
  valor: z.number().min(1).max(10_000_000).nullable().optional(),
  entrada: z.number().min(0).max(10_000_000).nullable().optional(),
  renda: z.number().min(0).max(10_000_000).nullable().optional(),
  enviar: z.boolean().optional(),
})
router.post('/assistente/conversas/:id/simulacao', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const p = simularConversaSchema.safeParse(req.body)
  if (!p.success) { res.status(400).json({ error: 'Valores inválidos' }); return }
  const conversa = await carregarConversaAutorizada(req, res)
  if (!conversa) return
  if (conversa.tipo !== 'LEAD') { res.status(400).json({ error: 'Só em conversas de lead' }); return }
  const { assistente } = conversa
  const usuarioId = assistente.vendedor.usuarioId
  const vitrine = await vitrineDaLoja(usuarioId)
  if (!vitrine.simulacao) { res.status(409).json({ error: 'A loja ainda não cadastrou as taxas. O dono ou o supervisor configura na aba Simulação do Assistente.' }); return }
  const cfg = lerConfigAssistente(assistente.configuracao)
  const respostas = (conversa.respostas ?? {}) as Record<string, string>
  const lead = conversa.leadId ? await prisma.lead.findUnique({ where: { id: conversa.leadId }, select: { modeloInteresse: true } }) : null
  const moto = p.data.motoId
    ? vitrine.motos.find(m => m.id === p.data.motoId) ?? null
    : motoComPreco(lead?.modeloInteresse ?? respostaDoCampoAssistente(cfg, respostas, 'modeloInteresse'), vitrine.motos)
  const valor = p.data.valor ?? moto?.preco ?? null
  if (!valor) { res.status(400).json({ error: 'Informe o valor da moto (ela não tem preço no estoque)' }); return }
  const entrada = p.data.entrada !== undefined ? p.data.entrada : lerValor(respostaDoCampoAssistente(cfg, respostas, 'valorEntrada') ?? '')
  const renda = p.data.renda !== undefined ? p.data.renda : respostas._renda ? lerValor(respostas._renda) : null
  const s = montarSimulacao({ valor, entrada, renda, moto, vitrine, vendedor: assistente.vendedor.nome, origem: 'VENDEDOR' })
  if (!s) { res.status(400).json({ error: 'A entrada cobre o valor: não há o que financiar' }); return }
  const resposta = { texto: s.texto, simulacao: s.dados, resumo: resumoSimulacao(s.dados), moto: moto ? { id: moto.id, nome: nomeDaMoto(moto), preco: moto.preco } : null }
  if (!p.data.enviar) { res.json(resposta); return }

  if (!assistente.instancia || assistente.status !== 'CONECTADO') { res.status(409).json({ error: 'O WhatsApp desse vendedor não está conectado agora' }); return }
  const destino = conversa.jid ?? conversa.numeroContato
  const registro = await prisma.assistenteMensagem.create({ data: { conversaId: conversa.id, remetente: 'VENDEDOR', texto: s.texto } })
  try {
    const providerId = await enviarTextoWhatsapp(assistente.instancia, destino, s.texto)
    if (providerId) await prisma.assistenteMensagem.update({ where: { id: registro.id }, data: { providerId } }).catch(() => undefined)
  } catch (e) {
    await prisma.assistenteMensagem.delete({ where: { id: registro.id } })
    res.status(502).json({ error: mensagemErroWhatsapp(e) })
    return
  }
  const agora = new Date()
  await prisma.assistenteConversa.update({
    where: { id: conversa.id },
    data: {
      ultimaMensagemEm: agora, simulacao: { ...s.dados, em: agora.toISOString() } as unknown as Prisma.InputJsonValue,
      ...((conversa.status === 'ATIVA' || conversa.status === 'AGUARDANDO_VENDEDOR') && { status: 'ASSUMIDA', assumidaEm: agora }),
    },
  })
  await atualizarNota(cfg, conversa.id).catch(e => logger.warn({ err: e }, 'assistente: falha na nota do lead'))
  await avaliarJornada(conversa.id).catch(e => logger.warn({ err: e }, 'assistente: falha na jornada do lead'))
  res.status(201).json({ ...resposta, enviada: true })
})

// Sugestões para o vendedor responder: o que a loja aprovou para as últimas
// mensagens do cliente e os argumentos da etapa do lead, mais a nota.
async function contextoDeSugestao(conversa: NonNullable<Awaited<ReturnType<typeof carregarConversaAutorizada>>>) {
  const [mensagens, lead, itens] = await Promise.all([
    prisma.assistenteMensagem.findMany({ where: { conversaId: conversa.id }, orderBy: { criadoEm: 'desc' }, take: 30, select: { remetente: true, texto: true, criadoEm: true } }),
    conversa.leadId ? prisma.lead.findUnique({ where: { id: conversa.leadId }, select: { estagio: true, modeloInteresse: true } }) : null,
    respostasAtivas(conversa.assistente.vendedor.usuarioId),
  ])
  const cfg = lerConfigAssistente(conversa.assistente.configuracao)
  const respostas = (conversa.respostas ?? {}) as Record<string, string>
  const moto = lead?.modeloInteresse ?? respostaDoCampoAssistente(cfg, respostas, 'modeloInteresse')
  const ctx = { nomeContato: conversa.nomeContato, vendedor: conversa.assistente.vendedor.nome, empresa: cfg.nomeEmpresa, moto }
  const textosDoCliente = ultimasDoCliente(mensagens)
  const sugestoes = sugestoesDaBase(itens, { textosDoCliente, estagio: lead?.estagio ?? null, ctx })
  // Motos do estoque de que a conversa fala (ou a moto de interesse do lead).
  const { motos: estoque } = await vitrineDaLoja(conversa.assistente.vendedor.usuarioId)
  const citadas: typeof estoque = []
  for (const t of [...textosDoCliente, moto ?? '']) {
    for (const m of acharMotos(t, estoque)) if (!citadas.some(c => c.id === m.id)) citadas.push(m)
  }
  const motos = citadas.sort((a, b) => Number(b.situacao === 'DISPONIVEL') - Number(a.situacao === 'DISPONIVEL')).slice(0, 3)
  return { mensagens, lead, respostas, moto, sugestoes, motos }
}

router.get('/assistente/conversas/:id/sugestoes', requireProLaboreAuth, requireModulo('assistente', 'VER'), async (req: Request, res: Response) => {
  const conversa = await carregarConversaAutorizada(req, res)
  if (!conversa) return
  if (conversa.tipo !== 'LEAD') { res.json({ sugestoes: [], nota: null, faixa: null, sinais: [], iaLigada: false }); return }
  const { sugestoes, motos } = await contextoDeSugestao(conversa)
  res.json({
    sugestoes,
    motos: motos.map(m => ({ id: m.id, nome: nomeDaMoto(m), situacao: m.situacao, km: m.km, cor: m.cor, foto: m.fotos[0] ?? null })),
    nota: conversa.nota, faixa: conversa.nota === null ? null : faixaNota(conversa.nota), sinais: conversa.sinais ?? [], iaLigada: copilotoIaLigada() })
})

// Botão "Enviar moto": a ficha na legenda da 1ª foto, mais até duas fotos.
// Sai pelo WhatsApp do vendedor e conta como resposta dele.
const enviarMotoSchema = z.object({ motoId: z.string().max(40), fotos: z.number().int().min(0).max(3).optional() })
router.post('/assistente/conversas/:id/enviar-moto', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const p = enviarMotoSchema.safeParse(req.body)
  if (!p.success) { res.status(400).json({ error: 'Escolha a moto' }); return }
  const conversa = await carregarConversaAutorizada(req, res)
  if (!conversa) return
  if (conversa.tipo !== 'LEAD') { res.status(400).json({ error: 'Só em conversas de lead' }); return }
  const { assistente } = conversa
  if (!assistente.instancia || assistente.status !== 'CONECTADO') { res.status(409).json({ error: 'O WhatsApp desse vendedor não está conectado agora' }); return }
  const usuarioId = assistente.vendedor.usuarioId
  const linha = await prisma.smMotoEstoque.findFirst({ where: { id: p.data.motoId, usuarioId }, select: SELECT_MOTO_VITRINE })
  if (!linha) { res.status(404).json({ error: 'Moto não encontrada no estoque' }); return }
  const moto = paraVitrine(linha)
  const { mostrarPreco } = await vitrineDaLoja(usuarioId)
  const legenda = fichaTexto(moto, { mostrarPreco })
  const destino = conversa.jid ?? conversa.numeroContato
  const fotos = moto.fotos.slice(0, Math.max(1, p.data.fotos ?? 3))
  try {
    if (!fotos.length) await enviarFotoNaConversa(assistente.instancia, conversa.id, destino, { url: '', legenda }, 'VENDEDOR')
    for (const [i, url] of fotos.entries()) await enviarFotoNaConversa(assistente.instancia, conversa.id, destino, { url, legenda: i === 0 ? legenda : '' }, 'VENDEDOR')
  } catch (e) {
    res.status(502).json({ error: mensagemErroWhatsapp(e) })
    return
  }
  const agora = new Date()
  await prisma.$transaction([
    prisma.assistenteConversa.update({
      where: { id: conversa.id },
      data: { ultimaMensagemEm: agora, ...((conversa.status === 'ATIVA' || conversa.status === 'AGUARDANDO_VENDEDOR') && { status: 'ASSUMIDA', assumidaEm: agora }) },
    }),
    prisma.smMotoEstoque.update({ where: { id: moto.id }, data: { enviosWhatsapp: { increment: 1 } } }),
    // Moto de interesse do lead, se ainda não tinha.
    ...(conversa.leadId ? [prisma.lead.updateMany({ where: { id: conversa.leadId, modeloInteresse: null }, data: { modeloInteresse: nomeDaMoto(moto) } })] : []),
  ])
  await avaliarJornada(conversa.id).catch(e => logger.warn({ err: e }, 'assistente: falha na jornada do lead'))
  res.status(201).json({ ok: true, fotos: fotos.length })
})

// "Sugerir com IA": a sugestão do Copiloto, já enxergando as respostas da
// loja. Sem IA (ou se ela errar um número), cai no modelo pronto.
router.post('/assistente/conversas/:id/sugestao-ia', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const conversa = await carregarConversaAutorizada(req, res)
  if (!conversa) return
  if (conversa.tipo !== 'LEAD') { res.status(400).json({ error: 'Só conversas de lead têm sugestão' }); return }
  const { mensagens, lead, respostas, moto, sugestoes, motos } = await contextoDeSugestao(conversa)
  const usuarioId = conversa.assistente.vendedor.usuarioId
  const cliente = primeiroNomeAssistente(conversa.nomeContato)
  const emOrdem = [...mensagens].reverse()
  let sugestao: SugestaoIA | null = null
  let origem = 'MODELO'
  if (copilotoIaLigada()) {
    const memoria = (await memoriaParaIA(usuarioId, conversa.assistente.vendedorId)).filter(m => ['ESTILO', 'PREFERENCIA', 'APRENDIZADO'].includes(m.tipo))
    sugestao = await sugerirResposta(usuarioId, {
      cliente: { nome: cliente, estagioNoCrm: lead?.estagio ?? null, motoDeInteresse: moto, respostasDoPreAtendimento: respostasParaIA(respostas) },
      conversa: emOrdem.map(m => ({ de: m.remetente === 'CONTATO' ? 'CLIENTE' : m.remetente === 'VENDEDOR' ? 'VENDEDOR' : 'ASSISTENTE_AUTOMATICO', texto: textoParaIA(m.texto, respostas), quando: m.criadoEm.toISOString().slice(0, 16) })),
      conteudos: [], memoria, vendedor: primeiroNomeAssistente(conversa.assistente.vendedor.nome),
      respostasDaLoja: respostasDaLojaParaIA(sugestoes),
      estoque: motos.map(fichaParaIA),
    }).catch(e => { logger.warn({ err: e }, 'assistente: sugestão por IA falhou'); return null })
    if (sugestao) origem = 'IA'
  }
  // Sem IA: o modelo usa as respostas aprovadas da loja e a situação real do estoque.
  sugestao ??= sugestaoModelo(ultimasDoCliente(mensagens, 1)[0] ?? '', cliente, null, { respostasDaLoja: sugestoes, moto, motosCitadas: motos.map(m => ({ nome: nomeDaMoto(m), situacao: m.situacao })) })
  await prisma.copilotoSugestao.create({ data: { usuarioId, pessoa: conversa.assistente.vendedorId, conversaId: conversa.id, conteudo: sugestao as unknown as Prisma.InputJsonValue, origem, estagioNaHora: lead?.estagio ?? null } })
    .catch(e => logger.warn({ err: e }, 'assistente: falha ao guardar a sugestão'))
  res.json({ origem, leitura: sugestao.leitura, opcoes: sugestao.opcoes })
})

const acaoConversaSchema = z.object({ acao: z.enum(['ASSUMIR', 'DEVOLVER', 'ENCERRAR', 'NAO_E_LEAD', 'CRIAR_LEAD', 'PARAR_FOLLOW', 'RETOMAR_FOLLOW']) })

router.post('/assistente/conversas/:id/acao', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = acaoConversaSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: 'Ação inválida' })
    return
  }
  const conversa = await carregarConversaAutorizada(req, res)
  if (!conversa) return
  if (conversa.tipo !== 'LEAD') {
    res.status(400).json({ error: 'Só conversas de lead têm essas ações' })
    return
  }
  const agora = new Date()
  const { acao } = parse.data
  if (acao === 'ASSUMIR') {
    await prisma.assistenteConversa.update({ where: { id: conversa.id }, data: { status: 'ASSUMIDA', assumidaEm: conversa.assumidaEm ?? agora } })
  } else if (acao === 'DEVOLVER') {
    // Só dá pra devolver quem ainda não terminou o roteiro — o assistente
    // continua da pergunta em que parou.
    if (conversa.resultado) {
      res.status(400).json({ error: 'Esse contato já terminou o roteiro — a conversa agora é com o vendedor' })
      return
    }
    await prisma.assistenteConversa.update({ where: { id: conversa.id }, data: { status: 'ATIVA' } })
  } else if (acao === 'PARAR_FOLLOW') {
    await prisma.assistenteConversa.update({ where: { id: conversa.id }, data: { followParado: 'VENDEDOR' } })
  } else if (acao === 'RETOMAR_FOLLOW') {
    // Quem pediu para parar não volta a receber pelo painel.
    if (conversa.followParado === 'PEDIU_PARAR') {
      res.status(409).json({ error: 'O cliente pediu para parar de receber mensagens' })
      return
    }
    await prisma.assistenteConversa.update({ where: { id: conversa.id }, data: { followParado: null } })
  } else if (acao === 'ENCERRAR') {
    await prisma.assistenteConversa.update({ where: { id: conversa.id }, data: { status: 'ENCERRADA', encerradaEm: agora } })
  } else if (acao === 'NAO_E_LEAD') {
    // O lead que entrou sozinho na 1ª mensagem sai do CRM junto, se ninguém
    // mexeu nele à mão (continua em Lead, ou em Abordado só pelo avanço
    // automático de quando o vendedor respondeu) e sem venda.
    const automatico = conversa.leadId
      ? await prisma.lead.findFirst({
        where: {
          id: conversa.leadId, origemCadastro: 'WHATSAPP', estagio: { in: ['LEAD', 'ABORDADO'] }, vendaId: null,
          historico: { none: { origem: null, estagioAnterior: { not: null } } },
        },
        select: { id: true },
      })
      : null
    await prisma.$transaction([
      prisma.assistenteConversa.update({ where: { id: conversa.id }, data: { status: 'ENCERRADA', resultado: 'NAO_E_LEAD', encerradaEm: agora, ...(automatico && { leadId: null }) } }),
      ...(automatico ? [
        prisma.leadEstagioHistorico.deleteMany({ where: { leadId: automatico.id } }),
        prisma.lead.delete({ where: { id: automatico.id } }),
      ] : []),
      prisma.assistenteContatoIgnorado.upsert({
        where: { assistenteId_numero: { assistenteId: conversa.assistenteId, numero: conversa.numeroContato } },
        update: { motivo: 'MARCADO_PELO_VENDEDOR' },
        create: { assistenteId: conversa.assistenteId, numero: conversa.numeroContato, motivo: 'MARCADO_PELO_VENDEDOR' },
      }),
    ])
  } else if (acao === 'CRIAR_LEAD') {
    if (!conversa.leadId) {
      const cfg = lerConfigAssistente(conversa.assistente.configuracao)
      const leadId = await vincularOuCriarLeadAssistente(conversa.assistente.vendedor.usuarioId, conversa.assistente.vendedorId, cfg, conversa)
      await prisma.assistenteConversa.update({ where: { id: conversa.id }, data: { leadId } })
    }
  }
  const atualizada = await prisma.assistenteConversa.findUnique({ where: { id: conversa.id }, include: CONVERSA_LISTA_INCLUDE })
  res.json(atualizada)
})

router.get('/assistente/ignorados', requireProLaboreAuth, requireModulo('assistente', 'VER'), async (req: Request, res: Response) => {
  const vendedor = await resolverVendedorDoAssistente(req, res, req.query.vendedorId)
  if (!vendedor) return
  const assistente = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id }, select: { id: true } })
  if (!assistente) {
    res.json([])
    return
  }
  res.json(await prisma.assistenteContatoIgnorado.findMany({ where: { assistenteId: assistente.id }, orderBy: { criadoEm: 'desc' }, take: 500 }))
})

router.delete('/assistente/ignorados/:id', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const item = await prisma.assistenteContatoIgnorado.findUnique({
    where: { id: String(req.params.id) },
    include: { assistente: { include: { vendedor: { select: { usuarioId: true } } } } },
  })
  const { sub: usuarioId, papel, vendedorId } = req.proLaboreUser!
  if (!item || item.assistente.vendedor.usuarioId !== usuarioId || ((papel === 'VENDEDOR' || papel === 'SUPERVISOR') && item.assistente.vendedorId !== vendedorId)) {
    res.status(404).json({ error: 'Contato não encontrado' })
    return
  }
  await prisma.assistenteContatoIgnorado.delete({ where: { id: item.id } })
  res.json({ ok: true })
})

// Simulador: roda o mesmo roteiro da conversa real, sem WhatsApp e sem
// gravar nada — usa a configuração que está na tela (mesmo sem salvar).
const simularAssistenteSchema = z.object({
  vendedorId: z.string().optional(),
  configuracao: configAssistenteSchema.optional(),
  estado: z.object({ etapa: z.number().int().min(0), respostas: z.record(z.string(), z.string()) }).nullable(),
  texto: z.string().trim().min(1).max(2000),
  nomeContato: z.string().max(80).optional(),
})

router.post('/assistente/simular', requireProLaboreAuth, requireModulo('assistente', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = simularAssistenteSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({ error: parse.error.issues[0].message })
    return
  }
  const vendedor = await resolverVendedorDoAssistente(req, res, parse.data.vendedorId)
  if (!vendedor) return
  let salva: unknown = parse.data.configuracao
  if (!salva) salva = (await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id }, select: { configuracao: true } }))?.configuracao
  const cfg = lerConfigAssistente(salva)
  const ctx = { nomeContato: parse.data.nomeContato ?? 'Cliente Teste', vendedor: vendedor.nome, empresa: cfg.nomeEmpresa }
  // As respostas aprovadas da base entram no teste como na conversa de verdade.
  const [itens, vitrine] = await Promise.all([respostasAtivas(req.proLaboreUser!.sub), vitrineDaLoja(req.proLaboreUser!.sub)])
  const base = baseParaRobo(itens, { ...ctx, moto: parse.data.estado ? respostaDoCampoAssistente(cfg, parse.data.estado.respostas, 'modeloInteresse') : null }, vitrine)
  const passo = parse.data.estado
    ? avancarRoteiroAssistente(cfg, parse.data.estado, parse.data.texto, ctx, base) // pré-venda (Ajuste 3): o robô não simula
    : iniciarRoteiroAssistente(cfg, ctx, parse.data.texto, base)
  const usado = passo.conhecimentoUsado ? itens.find(i => i.id === passo.conhecimentoUsado) : null
  const motoUsada = passo.motoUsada ? vitrine.motos.find(m => m.id === passo.motoUsada) : null
  res.json({
    ...passo,
    conhecimento: usado ? { id: usado.id, titulo: usado.titulo } : motoUsada ? { id: motoUsada.id, titulo: `Estoque: ${nomeDaMoto(motoUsada)}` } : null,
    resumo: passo.desfecho
      ? [...linhasResumoAssistente(cfg, passo.estado.respostas), ...(passo.simulacao ? [{ rotulo: 'Simulação', valor: resumoSimulacao(passo.simulacao as unknown as ResultadoSimulacao) }] : [])]
      : [],
    gatilho: parse.data.estado ? null : casaGatilhoAssistente(parse.data.texto, cfg.gatilhos),
  })
})

// Painel de desempenho do assistente num período (dias corridos no horário
// de Brasília, terminando hoje).
router.get('/assistente/resumo', requireProLaboreAuth, requireModulo('assistente', 'VER'), async (req: Request, res: Response) => {
  const vendedor = await resolverVendedorDoAssistente(req, res, req.query.vendedorId)
  if (!vendedor) return
  const dias = Math.min(365, Math.max(1, Number(req.query.dias) || 30))
  const assistente = await prisma.assistenteComercial.findUnique({ where: { vendedorId: vendedor.id }, select: { id: true, configuracao: true } })
  const hoje = diaBrasilia(new Date())
  const inicioDia = new Date(hoje.getTime() - (dias - 1) * 86_400_000)
  const inicio = inicioDoDiaBrasilia(inicioDia)
  const [conversas, aguardandoAgora] = assistente
    ? await Promise.all([
      prisma.assistenteConversa.findMany({
        where: { assistenteId: assistente.id, tipo: 'LEAD', robo: true, criadoEm: { gte: inicio } },
        select: {
          criadoEm: true, status: true, resultado: true, origem: true, etapaRoteiro: true, ultimaMensagemEm: true,
          aguardandoVendedorEm: true, assumidaEm: true, leadId: true, lead: { select: { estagio: true } },
        },
      }),
      prisma.assistenteConversa.count({ where: { assistenteId: assistente.id, tipo: 'LEAD', status: 'AGUARDANDO_VENDEDOR' } }),
    ])
    : [[], 0]
  res.json(montarResumoAssistente({ conversas, aguardandoAgora, dias, inicioDia, cfg: lerConfigAssistente(assistente?.configuracao) }))
})

// ============ REUNIÕES E ANOTAÇÕES ============
// Bloco pessoal do usuário logado — reuniões/aulas/vídeos que ele quer
// manter registrados, com transcrição (por enquanto digitada/colada à mão;
// o campo já existe pronto pra receber texto de uma transcrição automática
// por IA quando essa integração for feita) e anotações livres, soltas ou
// vinculadas a uma reunião. Estritamente privado por identidade logada —
// mesmo o dono não vê o bloco pessoal de um vendedor, e vice-versa.

const TIPOS_REUNIAO = ['REUNIAO', 'AULA', 'VIDEO', 'OUTRO', 'DAILY'] as const
const CATEGORIAS_NOTA = ['TRABALHO', 'IDEIA', 'APRENDIZADO', 'OUTRO'] as const

function reuniaoWhereBase(req: Request): { usuarioId: string; vendedorId: string | null } {
  const usuarioId = req.proLaboreUser!.sub
  const vendedorId = req.proLaboreUser!.papel === 'DONO' ? null : req.proLaboreUser!.vendedorId!
  return { usuarioId, vendedorId }
}

// Ajuste 1: as atas do Daily ficam em Reuniões. A do modo gestão (com números por pessoa) só para o dono e o
// supervisor; a do modo equipe (só o que foi decidido) para toda a equipe.
function reuniaoVisivel(req: Request): Prisma.ReuniaoWhereInput {
  const papel = papelDoUsuario(req.proLaboreUser!)
  const gestao = papel === 'DONO' || papel === 'SUPERVISOR'
  return { OR: [reuniaoWhereBase(req), { usuarioId: req.proLaboreUser!.sub, tipo: 'DAILY', ...(gestao ? {} : { modo: 'EQUIPE' }) }] }
}

router.get('/reunioes', requireProLaboreAuth, requireModulo('reunioes', 'VER'), async (req: Request, res: Response) => {
  const { tipo } = req.query
  const reunioes = await prisma.reuniao.findMany({
    where: { AND: [reuniaoVisivel(req), typeof tipo === 'string' && (TIPOS_REUNIAO as readonly string[]).includes(tipo) ? { tipo } : {}] },
    include: { _count: { select: { notas: true } } },
    orderBy: { data: 'desc' },
  })
  res.json(reunioes.map(r => ({
    id: r.id, titulo: r.titulo, tipo: r.tipo, data: r.data, duracaoSegundos: r.duracaoSegundos,
    nomeArquivoOriginal: r.nomeArquivoOriginal, temTranscricao: !!r.transcricao, quantidadeNotas: r._count.notas,
  })))
})

const reuniaoSchema = z.object({
  titulo: z.string().trim().min(1, 'Título não pode ser vazio').max(200, 'Título muito longo'),
  tipo: z.enum(TIPOS_REUNIAO).optional(),
  data: z.string().datetime().optional(),
  duracaoSegundos: z.number().int().nonnegative().optional(),
  nomeArquivoOriginal: z.string().max(255).optional(),
  transcricao: z.string().max(50000, 'Transcrição muito longa').optional(),
})

router.post('/reunioes', requireProLaboreAuth, requireModulo('reunioes', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = reuniaoSchema.safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: parse.error.issues[0].message }); return }
  const reuniao = await prisma.reuniao.create({
    data: { ...reuniaoWhereBase(req), ...parse.data, data: parse.data.data ? new Date(parse.data.data) : undefined },
  })
  res.status(201).json(reuniao)
})

router.get('/reunioes/:id', requireProLaboreAuth, requireModulo('reunioes', 'VER'), async (req: Request, res: Response) => {
  const reuniao = await prisma.reuniao.findFirst({
    where: { AND: [{ id: String(req.params.id) }, reuniaoVisivel(req)] },
    include: { notas: { orderBy: { criadoEm: 'asc' } } },
  })
  if (!reuniao) { res.status(404).json({ error: 'Reunião não encontrada' }); return }
  res.json(reuniao)
})

router.patch('/reunioes/:id', requireProLaboreAuth, requireModulo('reunioes', 'EDITAR'), async (req: Request, res: Response) => {
  const parse = reuniaoSchema.partial().safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: parse.error.issues[0].message }); return }
  const existente = await prisma.reuniao.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Reunião não encontrada' }); return }
  const atualizada = await prisma.reuniao.update({
    where: { id: existente.id },
    data: { ...parse.data, data: parse.data.data ? new Date(parse.data.data) : undefined },
  })
  res.json(atualizada)
})

router.delete('/reunioes/:id', requireProLaboreAuth, requireModulo('reunioes', 'EDITAR'), async (req: Request, res: Response) => {
  const existente = await prisma.reuniao.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Reunião não encontrada' }); return }
  await prisma.reuniao.delete({ where: { id: existente.id } })
  res.json({ ok: true })
})

router.get('/notas', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'VER'), async (req: Request, res: Response) => {
  const { reuniaoId, categoria, pastaId } = req.query
  const notas = await prisma.nota.findMany({
    where: {
      ...reuniaoWhereBase(req),
      reuniaoId: typeof reuniaoId === 'string' ? reuniaoId : null,
      // Sem o parâmetro = sem filtro de pasta (uso antigo, lista tudo).
      // Com o parâmetro presente (mesmo vazio) = filtra por aquela pasta
      // exata, "" virando null (nível raiz) — é como a tela de Anotações
      // navega pasta por pasta.
      ...(typeof pastaId === 'string' ? { pastaId: pastaId || null } : {}),
      ...(typeof categoria === 'string' && (CATEGORIAS_NOTA as readonly string[]).includes(categoria) ? { categoria } : {}),
    },
    orderBy: { criadoEm: 'desc' },
  })
  res.json(notas)
})

// Tipos de bloco do EditorBlocos (frontend) — ver comentário do campo
// Nota.blocos no schema. Validado de forma solta (zod não força a coerência
// tipo/marcado/icone — quem faz isso é o editor), só protegendo tamanho.
const TIPOS_BLOCO = ['paragrafo', 'titulo1', 'titulo2', 'titulo3', 'lista', 'lista_numerada', 'checkbox', 'citacao', 'codigo', 'divisor', 'callout', 'imagem'] as const
const blocoSchema = z.object({
  id: z.string(),
  tipo: z.enum(TIPOS_BLOCO),
  texto: z.string().max(20000, 'Bloco muito longo (máx. 20 mil caracteres)'),
  marcado: z.boolean().optional(),
  icone: z.string().max(8, 'Ícone inválido').optional(),
})

const notaSchema = z.object({
  titulo: z.string().trim().max(200, 'Título muito longo').optional(),
  // Páginas com textos colados (roteiros, atas): até ~200 mil caracteres.
  conteudo: z.string().max(200000, 'Página muito longa (máx. 200 mil caracteres)').optional(),
  blocos: z.array(blocoSchema).max(3000, 'Página com blocos demais').optional(),
  icone: z.string().max(8, 'Ícone inválido').nullable().optional(),
  categoria: z.enum(CATEGORIAS_NOTA).optional(),
  reuniaoId: z.string().optional(),
  pastaId: z.string().nullable().optional(),
})

async function validarPastaDoUsuario(req: Request, pastaId: string): Promise<boolean> {
  const pasta = await prisma.pasta.findFirst({ where: { id: pastaId, ...reuniaoWhereBase(req) } })
  return !!pasta
}

router.post('/notas', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const parse = notaSchema.safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: parse.error.issues[0].message }); return }
  if (parse.data.reuniaoId) {
    const reuniao = await prisma.reuniao.findFirst({ where: { id: parse.data.reuniaoId, ...reuniaoWhereBase(req) } })
    if (!reuniao) { res.status(404).json({ error: 'Reunião não encontrada' }); return }
  }
  if (parse.data.pastaId && !(await validarPastaDoUsuario(req, parse.data.pastaId))) {
    res.status(404).json({ error: 'Pasta não encontrada' }); return
  }
  const nota = await prisma.nota.create({ data: { ...reuniaoWhereBase(req), ...parse.data, conteudo: parse.data.conteudo ?? '' } })
  res.status(201).json(nota)
})

router.patch('/notas/:id', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const parse = notaSchema.omit({ reuniaoId: true }).partial().safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: parse.error.issues[0].message }); return }
  if (parse.data.pastaId && !(await validarPastaDoUsuario(req, parse.data.pastaId))) {
    res.status(404).json({ error: 'Pasta não encontrada' }); return
  }
  const existente = await prisma.nota.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Nota não encontrada' }); return }
  const atualizada = await prisma.nota.update({ where: { id: existente.id }, data: parse.data })
  res.json(atualizada)
})

router.delete('/notas/:id', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const existente = await prisma.nota.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Nota não encontrada' }); return }
  await prisma.nota.delete({ where: { id: existente.id } })
  res.json({ ok: true })
})

// --- Pastas: organização em árvore das Anotações (departamento, módulo,
// pasta, subpasta — é tudo o mesmo conceito de container aninhável). Volta
// sempre a lista inteira e achatada (ver comentário do modelo Pasta) —
// dá pra montar a árvore/breadcrumb no cliente sem N chamadas.
router.get('/pastas', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'VER'), async (req: Request, res: Response) => {
  const pastas = await prisma.pasta.findMany({ where: reuniaoWhereBase(req), orderBy: { nome: 'asc' } })
  res.json(pastas)
})

const pastaSchema = z.object({
  nome: z.string().trim().min(1, 'Nome não pode ser vazio').max(100, 'Nome muito longo'),
  icone: z.string().max(8, 'Ícone inválido').nullable().optional(),
  paiId: z.string().nullable().optional(),
})

router.post('/pastas', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const parse = pastaSchema.safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: parse.error.issues[0].message }); return }
  if (parse.data.paiId && !(await validarPastaDoUsuario(req, parse.data.paiId))) {
    res.status(404).json({ error: 'Pasta pai não encontrada' }); return
  }
  const pasta = await prisma.pasta.create({ data: { ...reuniaoWhereBase(req), ...parse.data } })
  res.status(201).json(pasta)
})

router.patch('/pastas/:id', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const parse = pastaSchema.partial().safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: parse.error.issues[0].message }); return }
  const existente = await prisma.pasta.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Pasta não encontrada' }); return }
  if (parse.data.paiId) {
    if (!(await validarPastaDoUsuario(req, parse.data.paiId))) { res.status(404).json({ error: 'Pasta pai não encontrada' }); return }
    const todas = await prisma.pasta.findMany({ where: reuniaoWhereBase(req), select: { id: true, paiId: true } })
    if (descendentesDe(todas, [existente.id]).has(parse.data.paiId)) {
      res.status(400).json({ error: 'Uma pasta não pode ir pra dentro dela mesma' }); return
    }
  }
  const atualizada = await prisma.pasta.update({ where: { id: existente.id }, data: parse.data })
  res.json(atualizada)
})

router.delete('/pastas/:id', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const existente = await prisma.pasta.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Pasta não encontrada' }); return }
  await excluirPastasSubindoConteudo(req, [existente.id])
  res.json({ ok: true })
})

// Ids da pasta (ou pastas) e de tudo que está dentro dela, em qualquer nível.
function descendentesDe(todas: Array<{ id: string; paiId: string | null }>, raizes: string[]): Set<string> {
  const resultado = new Set(raizes)
  let mudou = true
  while (mudou) {
    mudou = false
    for (const p of todas) {
      if (p.paiId && resultado.has(p.paiId) && !resultado.has(p.id)) { resultado.add(p.id); mudou = true }
    }
  }
  return resultado
}

// Excluir pasta nunca apaga o que está dentro: subpastas, páginas e mapas
// sobem pro nível de cima (a pasta mãe da que foi excluída). Com várias
// pastas aninhadas excluídas juntas, sobe até a primeira que sobrou.
async function excluirPastasSubindoConteudo(req: Request, ids: string[]) {
  const base = reuniaoWhereBase(req)
  const todas = await prisma.pasta.findMany({ where: base, select: { id: true, paiId: true } })
  const porId = new Map(todas.map(p => [p.id, p]))
  const apagar = new Set(ids.filter(id => porId.has(id)))
  const destinoDe = (id: string): string | null => {
    let atual = porId.get(id)?.paiId ?? null
    while (atual && apagar.has(atual)) atual = porId.get(atual)?.paiId ?? null
    return atual
  }
  await prisma.$transaction(async tx => {
    for (const id of apagar) {
      const destino = destinoDe(id)
      await tx.pasta.updateMany({ where: { ...base, paiId: id, id: { notIn: [...apagar] } }, data: { paiId: destino } })
      await tx.nota.updateMany({ where: { ...base, pastaId: id }, data: { pastaId: destino } })
      await tx.mapaMental.updateMany({ where: { ...base, pastaId: id }, data: { pastaId: destino } })
    }
    // Filhas antes das mães (a relação pai→filha não tem cascata).
    await tx.pasta.updateMany({ where: { ...base, id: { in: [...apagar] } }, data: { paiId: null } })
    await tx.pasta.deleteMany({ where: { ...base, id: { in: [...apagar] } } })
  })
}

// --- Ações em lote na tela de Anotações (seleção de vários itens) ---
const loteAnotacoesSchema = z.object({
  pastas: z.array(z.string()).max(500).default([]),
  notas: z.array(z.string()).max(500).default([]),
  mapas: z.array(z.string()).max(500).default([]),
})

router.post('/anotacoes/mover', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const parse = loteAnotacoesSchema.extend({ destinoPastaId: z.string().nullable() }).safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: 'Seleção inválida' }); return }
  const { pastas, notas, mapas, destinoPastaId } = parse.data
  const base = reuniaoWhereBase(req)
  if (destinoPastaId) {
    if (!(await validarPastaDoUsuario(req, destinoPastaId))) { res.status(404).json({ error: 'Pasta de destino não encontrada' }); return }
    if (pastas.length) {
      const todas = await prisma.pasta.findMany({ where: base, select: { id: true, paiId: true } })
      if (descendentesDe(todas, pastas).has(destinoPastaId)) {
        res.status(400).json({ error: 'Não dá pra mover uma pasta pra dentro dela mesma' }); return
      }
    }
  }
  const [p, n, m] = await prisma.$transaction([
    prisma.pasta.updateMany({ where: { ...base, id: { in: pastas } }, data: { paiId: destinoPastaId } }),
    prisma.nota.updateMany({ where: { ...base, id: { in: notas } }, data: { pastaId: destinoPastaId } }),
    prisma.mapaMental.updateMany({ where: { ...base, id: { in: mapas } }, data: { pastaId: destinoPastaId } }),
  ])
  res.json({ movidos: p.count + n.count + m.count })
})

// Páginas são apagadas, mapas mentais vão pra lixeira e pastas somem
// soltando o conteúdo pro nível de cima (mesmas regras das exclusões uma a uma).
router.post('/anotacoes/excluir', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const parse = loteAnotacoesSchema.safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: 'Seleção inválida' }); return }
  const { pastas, notas, mapas } = parse.data
  const base = reuniaoWhereBase(req)
  const [n, m] = await prisma.$transaction([
    prisma.nota.deleteMany({ where: { ...base, id: { in: notas } } }),
    prisma.mapaMental.updateMany({ where: { ...base, id: { in: mapas }, excluidoEm: null }, data: { excluidoEm: new Date() } }),
  ])
  if (pastas.length) await excluirPastasSubindoConteudo(req, pastas)
  res.json({ excluidos: n.count + m.count + pastas.length })
})

// --- Mapas mentais / board: outro "tipo de página" dentro da mesma árvore
// de Anotações (mora dentro de uma Pasta como uma Nota). `raiz` é o formato
// legado (árvore recursiva de nós, só mapa mental puro) — mantido só pra
// mapas antigos nunca reabertos ainda no formato novo, nunca mais escrito
// pelo backend. O formato atual é plano: `objetos` (qualquer forma/nó no
// canvas) + `conectores` (ligação entre dois objetos quaisquer, não só
// pai→filho), validados de forma solta como os blocos do EditorBlocos — só
// protegem tamanho/quantidade, não impõem a coerência tipo/conteúdo (quem
// faz isso é o frontend, MapaMental.tsx via @xyflow/react).
interface NoMapaInput { id: string; texto: string; x: number; y: number; filhos: NoMapaInput[] }
const noMapaSchema: z.ZodType<NoMapaInput> = z.lazy(() => z.object({
  id: z.string(),
  texto: z.string().max(300, 'Texto do nó muito longo'),
  x: z.number(),
  y: z.number(),
  filhos: z.array(noMapaSchema).max(40, 'Muitos nós filhos'),
}))

function criarNoMapaPadrao(texto: string): NoMapaInput {
  return { id: 'raiz', texto, x: 0, y: 0, filhos: [] }
}

const TIPOS_OBJETO_BOARD = [
  'noMapa', 'forma', 'sticky', 'texto', 'icone', 'secao', 'tabela',
  'desenho', 'frame', 'botao', 'inputWireframe', 'avatar', 'pilha', 'tarefa',
  'comentario', 'imagem',
] as const
const boardObjetoSchema = z.object({
  id: z.string(),
  tipo: z.enum(TIPOS_OBJETO_BOARD),
  x: z.number(),
  y: z.number(),
  largura: z.number().optional(),
  altura: z.number().optional(),
  travado: z.boolean().optional(),
  zIndex: z.number().optional(),
  estilo: z.record(z.string(), z.unknown()).optional(),
  conteudo: z.record(z.string(), z.unknown()),
  // Limite bem mais alto que os outros tipos de objeto por causa do
  // desenho à mão livre — um traço razoável já tem centenas de pontos
  // {x,y}, cada um uns 20-30 caracteres de JSON.
}).refine(o => JSON.stringify(o).length <= 40000, 'Objeto do board muito grande')

const boardConectorSchema = z.object({
  id: z.string(),
  origemId: z.string(),
  destinoId: z.string(),
  estilo: z.record(z.string(), z.unknown()).optional(),
  label: z.string().max(200, 'Label do conector muito longo').optional(),
})

function criarBoardPadrao(texto: string) {
  const idCentral = 'central'
  return {
    objetos: [{ id: idCentral, tipo: 'noMapa' as const, x: 0, y: 0, conteudo: { texto, ehCentral: true } }],
    conectores: [] as unknown[],
  }
}

router.get('/mapas-mentais', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'VER'), async (req: Request, res: Response) => {
  const { pastaId } = req.query
  const mapas = await prisma.mapaMental.findMany({
    where: {
      ...reuniaoWhereBase(req),
      excluidoEm: null,
      // Mesma convenção de /notas: sem o parâmetro = sem filtro (lista tudo,
      // uso da árvore da sidebar); com o parâmetro = filtra por aquela pasta.
      ...(typeof pastaId === 'string' ? { pastaId: pastaId || null } : {}),
    },
    orderBy: { criadoEm: 'desc' },
  })
  res.json(mapas)
})

// Purga preguiçosa: sem cron (a API roda em função serverless, sem processo
// persistente pra agendar nada) — em vez disso, toda visita à lixeira já
// aproveita e apaga em definitivo o que passou do prazo, antes de listar.
const DIAS_RETENCAO_LIXEIRA = 30

router.get('/mapas-mentais/lixeira', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'VER'), async (req: Request, res: Response) => {
  const base = reuniaoWhereBase(req)
  const limite = new Date(Date.now() - DIAS_RETENCAO_LIXEIRA * 24 * 60 * 60 * 1000)
  await prisma.mapaMental.deleteMany({ where: { ...base, excluidoEm: { lt: limite } } })
  const mapas = await prisma.mapaMental.findMany({
    where: { ...base, excluidoEm: { not: null } },
    orderBy: { excluidoEm: 'desc' },
  })
  res.json(mapas)
})

// Temas visuais do canvas (fundo + pontilhado) — catálogo espelhado em
// TEMAS_BOARD no frontend (MapaMental.tsx). Null/ausente = tema padrão ('claro').
const TEMAS_BOARD = ['claro', 'escuro', 'quente', 'quadriculado'] as const

// Painel "Aparência" (layout + paleta de cor) — catálogos espelhados em
// LAYOUTS_BOARD/PALETAS_COR_BOARD no frontend.
const LAYOUTS_BOARD = ['manual', 'mapaMental', 'organograma', 'lista'] as const
const PALETAS_COR_BOARD = ['meister', 'ocean', 'sunset', 'pastel', 'vintage', 'bubbles'] as const
// Temas do motor de mapa mental fiel (referencia/motor-mapa-mental.html) —
// só usados quando layout !== 'manual'; independentes de PALETAS_COR_BOARD,
// que segue valendo pro board livre.
const TEMAS_MOTOR_MAPA = ['meister', 'prism', 'ocean', 'sunset', 'noite'] as const
const configuracaoBoardSchema = z.object({
  layout: z.enum(LAYOUTS_BOARD).optional(),
  paleta: z.enum(PALETAS_COR_BOARD).optional(),
  temaMotor: z.enum(TEMAS_MOTOR_MAPA).optional(),
  doisLados: z.boolean().optional(),
}).nullable().optional()

const mapaMentalSchema = z.object({
  titulo: z.string().trim().max(200, 'Título muito longo').optional(),
  icone: z.string().max(8, 'Ícone inválido').nullable().optional(),
  tema: z.enum(TEMAS_BOARD).nullable().optional(),
  configuracao: configuracaoBoardSchema,
  raiz: noMapaSchema.optional(),
  objetos: z.array(boardObjetoSchema).max(500, 'Board com objetos demais').optional(),
  conectores: z.array(boardConectorSchema).max(1000, 'Board com conectores demais').optional(),
  pastaId: z.string().nullable().optional(),
})

router.post('/mapas-mentais', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const parse = mapaMentalSchema.safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: parse.error.issues[0].message }); return }
  if (parse.data.pastaId && !(await validarPastaDoUsuario(req, parse.data.pastaId))) {
    res.status(404).json({ error: 'Pasta não encontrada' }); return
  }
  const { raiz, objetos, conectores, configuracao, ...resto } = parse.data
  const padrao = objetos ? null : criarBoardPadrao('Ideia central')
  const mapa = await prisma.mapaMental.create({
    data: {
      ...reuniaoWhereBase(req), ...resto,
      objetos: (objetos ?? padrao?.objetos) as unknown as Prisma.InputJsonValue,
      conectores: (conectores ?? padrao?.conectores) as unknown as Prisma.InputJsonValue,
      ...(raiz ? { raiz: raiz as unknown as Prisma.InputJsonValue } : {}),
      ...(configuracao !== undefined ? { configuracao: (configuracao ?? Prisma.JsonNull) as unknown as Prisma.InputJsonValue } : {}),
    },
  })
  res.status(201).json(mapa)
})

// Throttle de snapshot: sem isso, cada autosave (debounce de 500ms lá no
// front) criaria uma versão nova, enchendo o histórico de dezenas de
// snapshots quase idênticos de uma única sessão de edição contínua. Um
// snapshot por board a cada N minutos já é o suficiente pra "voltar pra
// como estava antes" fazer sentido, sem virar ruído.
const THROTTLE_VERSAO_MS = 3 * 60 * 1000
const MAX_VERSOES_POR_BOARD = 50

async function talvezSalvarVersao(mapaMentalId: string, objetosAtuais: unknown, conectoresAtuais: unknown) {
  const ultima = await prisma.mapaMentalVersao.findFirst({ where: { mapaMentalId }, orderBy: { criadoEm: 'desc' } })
  if (ultima && Date.now() - ultima.criadoEm.getTime() < THROTTLE_VERSAO_MS) return
  await prisma.mapaMentalVersao.create({
    data: {
      mapaMentalId,
      objetos: objetosAtuais as Prisma.InputJsonValue,
      conectores: conectoresAtuais as Prisma.InputJsonValue,
    },
  })
  const excedentes = await prisma.mapaMentalVersao.findMany({
    where: { mapaMentalId }, orderBy: { criadoEm: 'desc' }, skip: MAX_VERSOES_POR_BOARD, select: { id: true },
  })
  if (excedentes.length > 0) await prisma.mapaMentalVersao.deleteMany({ where: { id: { in: excedentes.map(v => v.id) } } })
}

router.patch('/mapas-mentais/:id', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const parse = mapaMentalSchema.partial().safeParse(req.body)
  if (!parse.success) { res.status(400).json({ error: parse.error.issues[0].message }); return }
  if (parse.data.pastaId && !(await validarPastaDoUsuario(req, parse.data.pastaId))) {
    res.status(404).json({ error: 'Pasta não encontrada' }); return
  }
  const existente = await prisma.mapaMental.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Mapa mental não encontrado' }); return }
  const { raiz, objetos, conectores, configuracao, ...resto } = parse.data
  // Snapshot do estado ANTERIOR (não do que está chegando agora) — assim
  // "restaurar a última versão" sempre volta pra antes da mudança em curso.
  if (objetos || conectores) await talvezSalvarVersao(existente.id, existente.objetos, existente.conectores)
  const atualizado = await prisma.mapaMental.update({
    where: { id: existente.id },
    data: {
      ...resto,
      ...(raiz ? { raiz: raiz as unknown as Prisma.InputJsonValue } : {}),
      ...(objetos ? { objetos: objetos as unknown as Prisma.InputJsonValue } : {}),
      ...(conectores ? { conectores: conectores as unknown as Prisma.InputJsonValue } : {}),
      ...(configuracao !== undefined ? { configuracao: (configuracao ?? Prisma.JsonNull) as unknown as Prisma.InputJsonValue } : {}),
    },
  })
  res.json(atualizado)
})

router.get('/mapas-mentais/:id/versoes', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'VER'), async (req: Request, res: Response) => {
  const existente = await prisma.mapaMental.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Mapa mental não encontrado' }); return }
  const versoes = await prisma.mapaMentalVersao.findMany({
    where: { mapaMentalId: existente.id }, orderBy: { criadoEm: 'desc' }, select: { id: true, criadoEm: true },
  })
  res.json(versoes)
})

router.post('/mapas-mentais/:id/versoes/:versaoId/restaurar', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const existente = await prisma.mapaMental.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req) } })
  if (!existente) { res.status(404).json({ error: 'Mapa mental não encontrado' }); return }
  const versao = await prisma.mapaMentalVersao.findFirst({ where: { id: String(req.params.versaoId), mapaMentalId: existente.id } })
  if (!versao) { res.status(404).json({ error: 'Versão não encontrada' }); return }
  // Snapshot forçado (ignora o throttle) do estado atual antes de restaurar
  // — sem isso, restaurar uma versão antiga jogaria fora sem chance de
  // volta o que estava no board um segundo atrás.
  await prisma.mapaMentalVersao.create({
    data: { mapaMentalId: existente.id, objetos: existente.objetos as Prisma.InputJsonValue, conectores: existente.conectores as Prisma.InputJsonValue },
  })
  const atualizado = await prisma.mapaMental.update({
    where: { id: existente.id },
    data: { objetos: versao.objetos as Prisma.InputJsonValue, conectores: versao.conectores as Prisma.InputJsonValue },
  })
  res.json(atualizado)
})

router.delete('/mapas-mentais/:id', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const existente = await prisma.mapaMental.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req), excluidoEm: null } })
  if (!existente) { res.status(404).json({ error: 'Mapa mental não encontrado' }); return }
  await prisma.mapaMental.update({ where: { id: existente.id }, data: { excluidoEm: new Date() } })
  res.json({ ok: true })
})

router.post('/mapas-mentais/:id/restaurar', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  const existente = await prisma.mapaMental.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req), excluidoEm: { not: null } } })
  if (!existente) { res.status(404).json({ error: 'Mapa mental não encontrado na lixeira' }); return }
  const restaurado = await prisma.mapaMental.update({ where: { id: existente.id }, data: { excluidoEm: null } })
  res.json(restaurado)
})

router.delete('/mapas-mentais/:id/definitivo', requireProLaboreAuth, requireAlgumModulo(['reunioes', 'anotacoes'], 'EDITAR'), async (req: Request, res: Response) => {
  // Só apaga de vez o que já está na lixeira — proteção contra excluir um
  // board inteiro sem passar pela confirmação em dois passos.
  const existente = await prisma.mapaMental.findFirst({ where: { id: String(req.params.id), ...reuniaoWhereBase(req), excluidoEm: { not: null } } })
  if (!existente) { res.status(404).json({ error: 'Mapa mental não encontrado na lixeira' }); return }
  await prisma.mapaMental.delete({ where: { id: existente.id } })
  res.json({ ok: true })
})

export default router
