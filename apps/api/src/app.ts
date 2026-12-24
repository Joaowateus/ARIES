import 'dotenv/config'
import './lib/ambiente'
import express from 'express'
import cors from 'cors'
import compression from 'compression'
import helmet from 'helmet'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { loginDoPedido } from './lib/loginDoPedido'
import { pinoHttp } from 'pino-http'
import { prisma } from './lib/prisma'
import { logger } from './lib/logger'
import { requestId } from './middleware/requestId'
import { errorHandler, notFound } from './middleware/errorHandler'
import authRoutes from './routes/auth'
import empresaRoutes from './routes/empresa'
import usuariosRoutes from './routes/usuarios'
import produtosRoutes from './routes/produtos'
import oportunidadesRoutes from './routes/oportunidades'
import contratosRoutes from './routes/contratos'
import financeiroRoutes from './routes/financeiro'
import dashboardRoutes from './routes/dashboard'
import precificacaoRoutes from './routes/precificacao'
import protocolosRoutes from './routes/protocolos'
import metasRoutes from './routes/metas'
import metasComerciaisRoutes from './routes/metasComerciais'
import funilRoutes from './routes/funil'
import insightsRoutes from './routes/insights'
import meuPainelRoutes from './routes/meuPainel'
import rotinasRoutes from './routes/rotinas'
import tarefasRoutes from './routes/tarefas'
import marketplaceRoutes from './routes/marketplace'
import socialMediaRoutes from './routes/socialMedia'
import processosRoutes from './routes/processos'
import treinamentosRoutes from './routes/treinamentos'
import auditoriasRoutes from './routes/auditorias'
import gestaoRoutes from './routes/gestao'
import notificacoesRoutes from './routes/notificacoes'
import calendarioRoutes from './routes/calendario'
import relatoriosRoutes from './routes/relatorios'
import proLaboreRoutes from './routes/proLabore'
import proLaboreApresentacoesRoutes from './routes/proLaboreApresentacoes'
import proLaboreTrafegoRoutes from './routes/proLaboreTrafego'
import proLaboreHomeProducaoRoutes from './routes/proLaboreHomeProducao'
import proLaboreComissoesRoutes from './routes/proLaboreComissoes'
import proLaboreSocialEmpresaRoutes from './routes/proLaboreSocialEmpresa'
import proLaboreImagensRoutes from './routes/proLaboreImagens'
import proLaborePreferenciasRoutes from './routes/proLaborePreferencias'
import proLaboreSmRoutes from './routes/proLaboreSm'
import proLaboreSmProducaoRoutes from './routes/proLaboreSmProducao'
import proLaboreSmCalendarioRoutes from './routes/proLaboreSmCalendario'
import proLaboreSmAtendimentoRoutes from './routes/proLaboreSmAtendimento'
import proLaboreSmAtribuicaoRoutes from './routes/proLaboreSmAtribuicao'
import proLaboreSmCrmRoutes from './routes/proLaboreSmCrm'
import proLaboreSmDesempenhoRoutes from './routes/proLaboreSmDesempenho'
import proLaboreSmMetodoRoutes from './routes/proLaboreSmMetodo'
import proLaboreSmCentralRoutes from './routes/proLaboreSmCentral'
import proLaboreCopilotoRoutes from './routes/proLaboreCopiloto'
import proLaboreMusePessoalRoutes from './routes/proLaboreMusePessoal'
import proLaboreCerebroRoutes from './routes/proLaboreCerebro'
import proLaboreFilaPensamentoRoutes from './routes/proLaboreFilaPensamento'
import proLaboreIntelRoutes from './routes/proLaboreIntel'
import proLaboreSistemaRoutes from './routes/proLaboreSistema'
import proLaboreJornadaRoutes from './routes/proLaboreJornada'
import proLaboreMetricasRoutes from './routes/proLaboreMetricas'
import proLaboreQualidadeRoutes from './routes/proLaboreQualidade'
import proLaboreRecomendacoesRoutes from './routes/proLaboreRecomendacoes'
import proLaboreHojeRoutes from './routes/proLaboreHoje'
import proLaboreDailyRoutes from './routes/proLaboreDaily'
import { comAutor } from './lib/autorAuditoria'
import proLaboreFollowRoutes from './routes/proLaboreFollow'
import proLaboreLeadNotasRoutes from './routes/proLaboreLeadNotas'
import proLaboreAssistenteMidiaRoutes from './routes/proLaboreAssistenteMidia'
import proLaboreTranscricaoWorkerRoutes from './routes/proLaboreTranscricaoWorker'
import proLaboreProcessoRoutes from './routes/proLaboreProcesso'
import proLaboreLigacoesRoutes from './routes/proLaboreLigacoes'
import proLaboreAssistenteConhecimentoRoutes from './routes/proLaboreAssistenteConhecimento'
import proLaboreAssistenteVitrineRoutes from './routes/proLaboreAssistenteVitrine'
import proLaboreAssistenteCreditoRoutes from './routes/proLaboreAssistenteCredito'
import proLaboreAssistenteCapturaRoutes from './routes/proLaboreAssistenteCaptura'
import proLaboreAgendaTarefasRoutes from './routes/proLaboreAgendaTarefas'
import proLaboreAgenteRoutes from './routes/proLaboreAgente'
import proLaboreBarraLateralRoutes from './routes/proLaboreBarraLateral'
import proLaboreAssistenteFollowRoutes from './routes/proLaboreAssistenteFollow'
import proLaboreInicioRoutes from './routes/proLaboreInicio'
import proLaboreCentralRoutes from './routes/proLaboreCentral'
import proLaboreDisparoRoutes from './routes/proLaboreDisparo'
import proLaboreSmTestesRoutes from './routes/proLaboreSmTestes'
import proLaboreSmAssistenteRoutes from './routes/proLaboreSmAssistente'
import proLaboreSmFocoRoutes from './routes/proLaboreSmFoco'
import proLaboreSmBuscaRoutes from './routes/proLaboreSmBusca'
import proLaboreSmRetrospectivaRoutes from './routes/proLaboreSmRetrospectiva'
import proLaboreSmPulsoRoutes from './routes/proLaboreSmPulso'
import proLaboreSmCapturaRoutes from './routes/proLaboreSmCaptura'
import proLaboreSmConcorrentesRoutes from './routes/proLaboreSmConcorrentes'
import proLaboreSmReferenciasRoutes from './routes/proLaboreSmReferencias'
import proLaboreSmAcervoRoutes from './routes/proLaboreSmAcervo'
import proLaboreSmPlanejamentoRoutes from './routes/proLaboreSmPlanejamento'
import proLaboreMetaConexaoRoutes from './routes/proLaboreMetaConexao'
import proLaboreAcessosRoutes from './routes/proLaboreAcessos'
import proLaboreFinanceiroRoutes from './routes/proLaboreFinanceiro'
import { guardaPapelSocialMedia } from './lib/smAcesso'
import { adaptarAgendadorDaVercel } from './lib/cronVercel'
import { motivoDoBanco } from './lib/bancoDisponivel'

// Setup do Express isolado do listen() — assim o mesmo app serve tanto o
// servidor tradicional (src/index.ts, usado localmente e em hosts sempre
// ligados) quanto a função serverless da Vercel (api/index.ts, que nunca
// chama listen(), quem recebe a conexão HTTP é a própria plataforma).
const app = express()

// A Vercel entrega a requisição através do próprio proxy dela — sem isso,
// o express-rate-limit não confia no cabeçalho X-Forwarded-For e loga um
// ValidationError a cada requisição, além de arriscar tratar todo mundo
// como se viesse do mesmo IP.
app.set('trust proxy', 1)

// Security headers
app.use(helmet())

// Comprime toda resposta JSON (o /painel, em especial, manda um ano inteiro
// de dados mês a mês) — sem isso cada resposta trafega maior do que
// precisa, o que pesa mais ainda em conexões mais lentas.
app.use(compression())

// Request ID — must be first so all middleware/handlers can use it
app.use(requestId)

// Autor padrão das escritas (auditoria): webhooks são integração, rotinas
// agendadas são automação; pedidos com login trocam pelo usuário no
// requireProLaboreAuth.
app.use((req, _res, next) => {
  const p = req.path
  const origem = /webhook/i.test(p) ? 'INTEGRACAO' : /cron|\/rotinas\/|\/jobs?\/|transcricao-worker/i.test(p) ? 'AUTOMACAO' : 'SISTEMA'
  comAutor({ origem }, () => next())
})

// Structured HTTP logging
app.use(pinoHttp({
  logger,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  customProps: (req: any) => ({ traceId: req.requestId }),
  quietReqLogger: true,
}))

// CORS — maxAge faz o navegador guardar a resposta do preflight (OPTIONS)
// por 24h em vez de repeti-lo antes de cada chamada. Toda requisição daqui
// carrega Authorization (não é "simple request"), então sem isso cada ida
// à API — login, trocar de aba, salvar algo — pagava dois round-trips de
// rede (preflight + a requisição em si) em vez de um só.
// Quem pode chamar a API: o site (FRONTEND_URL) e, na troca de endereço, também os endereços
// de CORS_ORIGENS_EXTRAS (separados por vírgula), para o endereço antigo continuar funcionando.
const origensPermitidas = [process.env.FRONTEND_URL ?? 'http://localhost:3000', ...(process.env.CORS_ORIGENS_EXTRAS ?? '').split(',')]
  .map(o => o.trim().replace(/\/+$/, '')).filter(Boolean)
app.use(cors({
  origin: origensPermitidas.length === 1 ? origensPermitidas[0] : origensPermitidas,
  credentials: true,
  maxAge: 86400,
}))

// Limite global por minuto. Quem está logado (token válido) é contado pelo
// próprio login: na loja todo mundo sai pelo mesmo IP, e 5 pessoas trocando
// de aba (~12 chamadas cada) encostavam nos 200/min do IP inteiro. Sem login
// (ou com token inválido) continua contado pelo IP, com o limite de antes.
const LIMITE_POR_LOGIN = 300
const LIMITE_POR_IP = 200
app.use(rateLimit({
  windowMs: 60_000,
  limit: req => (loginDoPedido(req) ? LIMITE_POR_LOGIN : LIMITE_POR_IP),
  keyGenerator: req => loginDoPedido(req) ?? `ip:${ipKeyGenerator(req.ip ?? '')}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMIT', message: 'Muitas requisições. Tente novamente em breve.' },
  // Webhooks do WhatsApp (assistente e Aries) chegam sempre do mesmo IP (o servidor Evolution) e
  // em rajada quando vários leads escrevem juntos — é autenticado pelo
  // segredo na URL, não pelo limite.
  // Transmissão ao vivo das apresentações: numa sala/escritório todo mundo
  // sai pelo mesmo IP, e o apresentador manda o ponteiro várias vezes por
  // segundo — rotas autenticadas, fora do limite por IP.
  skip: req => req.path.startsWith('/pro-labore/assistente/webhook/') || req.path.startsWith('/pro-labore/agente/webhook/')
    || req.path.startsWith('/pro-labore/transcricao-worker/')
    || /^\/pro-labore\/apresentacoes\/[^/]+\/(transmissao|estado|palco)$/.test(req.path),
}))

// Stricter rate limit for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMIT_AUTH', message: 'Muitas tentativas de login. Aguarde 15 minutos.' },
  // "Quem sou eu" (GET /me) roda a cada página aberta, com o token já válido:
  // não é tentativa de login. Contado aqui, quem abre o app pelo aviso do
  // celular (PWA) ficava bloqueado depois de 20 aberturas em 15 minutos.
  skip: req => req.method === 'GET' && req.path === '/me',
})

// Guarda o corpo cru junto: o webhook da Meta assina os bytes exatos que
// enviou (X-Hub-Signature-256), e o JSON já interpretado não serve pra
// conferir a assinatura.
app.use(express.json({ limit: '4mb', verify: (req, _res, buf) => { (req as unknown as { rawBody?: Buffer }).rawBody = buf } }))

// Health check
const START_TIME = Date.now()
app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({
      status: 'ok',
      database: 'ok',
      version: process.env.npm_package_version ?? '1.0.0',
      uptime: Math.floor((Date.now() - START_TIME) / 1000),
      ts: new Date().toISOString(),
    })
  } catch (e) {
    res.status(503).json({
      status: 'degraded',
      database: 'error',
      motivo: motivoDoBanco(e),
      version: process.env.npm_package_version ?? '1.0.0',
      uptime: Math.floor((Date.now() - START_TIME) / 1000),
      ts: new Date().toISOString(),
    })
  }
})

app.use('/auth', authLimiter, authRoutes)
app.use('/empresa', empresaRoutes)
app.use('/usuarios', usuariosRoutes)
app.use('/produtos', produtosRoutes)
app.use('/oportunidades', oportunidadesRoutes)
app.use('/contratos', contratosRoutes)
app.use('/financeiro', financeiroRoutes)
app.use('/dashboard', dashboardRoutes)
app.use('/precificacao', precificacaoRoutes)
app.use('/protocolos', protocolosRoutes)
app.use('/metas', metasRoutes)
app.use('/metas-comerciais', metasComerciaisRoutes)
app.use('/funil', funilRoutes)
app.use('/insights', insightsRoutes)
app.use('/meu-painel', meuPainelRoutes)
app.use('/rotinas', rotinasRoutes)
app.use('/tarefas', tarefasRoutes)
app.use('/marketplace', marketplaceRoutes)
app.use('/social-media', socialMediaRoutes)
app.use('/processos', processosRoutes)
app.use('/treinamentos', treinamentosRoutes)
app.use('/auditorias', auditoriasRoutes)
app.use('/gestao', gestaoRoutes)
app.use('/notificacoes', notificacoesRoutes)
app.use('/calendario', calendarioRoutes)
app.use('/relatorios', relatoriosRoutes)
app.use('/pro-labore/auth', authLimiter)
app.use('/pro-labore/sm/convite', authLimiter)
// Token do papel Social Media só passa no espaço dele (antes de qualquer rota).
app.use('/pro-labore', guardaPapelSocialMedia)
app.use(adaptarAgendadorDaVercel)
app.use('/pro-labore', proLaboreRoutes)
app.use('/pro-labore', proLaboreApresentacoesRoutes)
app.use('/pro-labore', proLaboreTrafegoRoutes)
app.use('/pro-labore', proLaboreHomeProducaoRoutes)
app.use('/pro-labore', proLaboreComissoesRoutes)
app.use('/pro-labore', proLaboreSocialEmpresaRoutes)
app.use('/pro-labore', proLaboreImagensRoutes)
app.use('/pro-labore', proLaborePreferenciasRoutes)
app.use('/pro-labore', proLaboreSmRoutes)
app.use('/pro-labore', proLaboreSmProducaoRoutes)
app.use('/pro-labore', proLaboreSmCalendarioRoutes)
app.use('/pro-labore', proLaboreSmAtendimentoRoutes)
app.use('/pro-labore', proLaboreSmAtribuicaoRoutes)
app.use('/pro-labore', proLaboreSmCrmRoutes)
app.use('/pro-labore', proLaboreSmDesempenhoRoutes)
app.use('/pro-labore', proLaboreSmMetodoRoutes)
app.use('/pro-labore', proLaboreSmCentralRoutes)
app.use('/pro-labore', proLaboreCopilotoRoutes)
app.use('/pro-labore', proLaboreMusePessoalRoutes)
app.use('/pro-labore', proLaboreCerebroRoutes)
app.use('/pro-labore', proLaboreFilaPensamentoRoutes)
app.use('/pro-labore', proLaboreIntelRoutes)
app.use('/pro-labore', proLaboreSistemaRoutes)
app.use('/pro-labore', proLaboreJornadaRoutes)
app.use('/pro-labore', proLaboreMetricasRoutes)
app.use('/pro-labore', proLaboreQualidadeRoutes)
app.use('/pro-labore', proLaboreRecomendacoesRoutes)
app.use('/pro-labore', proLaboreHojeRoutes)
app.use('/pro-labore', proLaboreDailyRoutes)
app.use('/pro-labore', proLaboreFollowRoutes)
app.use('/pro-labore', proLaboreLeadNotasRoutes)
app.use('/pro-labore', proLaboreAssistenteMidiaRoutes)
app.use('/pro-labore', proLaboreTranscricaoWorkerRoutes)
app.use('/pro-labore', proLaboreProcessoRoutes)
app.use('/pro-labore', proLaboreLigacoesRoutes)
app.use('/pro-labore', proLaboreAssistenteConhecimentoRoutes)
app.use('/pro-labore', proLaboreAssistenteVitrineRoutes)
app.use('/pro-labore', proLaboreAssistenteCreditoRoutes)
app.use('/pro-labore', proLaboreAssistenteCapturaRoutes)
app.use('/pro-labore', proLaboreAgendaTarefasRoutes)
app.use('/pro-labore', proLaboreAgenteRoutes)
app.use('/pro-labore', proLaboreBarraLateralRoutes)
app.use('/pro-labore', proLaboreAssistenteFollowRoutes)
app.use('/pro-labore', proLaboreInicioRoutes)
app.use('/pro-labore', proLaboreDisparoRoutes)
app.use('/pro-labore', proLaboreCentralRoutes)
app.use('/pro-labore', proLaboreSmTestesRoutes)
app.use('/pro-labore', proLaboreSmAssistenteRoutes)
app.use('/pro-labore', proLaboreSmFocoRoutes)
app.use('/pro-labore', proLaboreSmBuscaRoutes)
app.use('/pro-labore', proLaboreSmRetrospectivaRoutes)
app.use('/pro-labore', proLaboreSmPulsoRoutes)
app.use('/pro-labore', proLaboreSmCapturaRoutes)
app.use('/pro-labore', proLaboreSmConcorrentesRoutes)
app.use('/pro-labore', proLaboreSmReferenciasRoutes)
app.use('/pro-labore', proLaboreSmAcervoRoutes)
app.use('/pro-labore', proLaboreSmPlanejamentoRoutes)
app.use('/pro-labore', proLaboreMetaConexaoRoutes)
app.use('/pro-labore', proLaboreAcessosRoutes)
app.use('/pro-labore', proLaboreFinanceiroRoutes)

// 404 and error handlers must be last
app.use(notFound)
app.use(errorHandler)

export default app
