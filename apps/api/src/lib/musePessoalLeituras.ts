// Ponte ARIES <-> Muse pessoal: leituras aba por aba; escritas só na Central Ultron.
// Cada leitor projeta DTO allowlist: campo que não está aqui não sai. P1 em
// tudo: nome/telefone/e-mail mascarados, dinheiro em faixa/percentual,
// segredo (senha, token, chave, CPF, nascimento, bancário) nunca é
// selecionado. Recorte sempre usuarioId + (pessoa alvo | equipe), conforme
// o papel resolvido no servidor a cada requisição.
import { prisma } from './prisma'
import { MODULOS, nivelAtende, type Permissoes } from './acessos'
import { gerarDia, hojeChave } from './copiloto'
import { chaveDia } from './copilotoFatos'
import { playbookAtual } from './copilotoPlaybook'
import {
  briefingDaPonte, funilDaPonte, gargalosDaPonte, indicadoresDaPonte, mascararProfundo,
} from './musePessoal'
import { DOUTRINA_ARIES_BASE, HIERARQUIA_ULTRON, LIVRO_REGRAS_CORPORATIVAS, doutrinaDesatualizada, statusEfetivoDiretiva } from './centralUltron'
import {
  ABAS_MUSE, DEFINICOES_MUSE, FALTANTES_SEM_DADOS_MUSE, acessoAbaMuse, faixaMonetaria,
  filtroCursorMuse, mascararEmail, mascararNome, mascararTelefone, paginarMuse, percentual,
  type CursorMuse, type PeriodoMuse,
} from './musePessoalCatalogo'
import { escritasPonteMuse, operacoesPonteMuse } from './musePessoalOpenApi'
import { lerBuscaSocial, lerSocialSistema, niveisPonteSM } from './musePessoalSocial'
import { pendenciaDaVenda } from './musePessoalCrm'
import { avaliarSaudeSessao, ehSessaoFantasma, fonteExecucaoRespostaAuto } from './whatsappSaudeRegras'
import { agregarDemandaEstoque, normalizarModelo } from './modeloNormalizacao'
import { caminhosFotoVitrine, estoqueFotoPonteAtiva, midiaPublicaVitrine } from './estoqueFotoRegras'
import {
  codificarCursorHistorico, filtroCursorHistorico, previaUrlConversa,
  sequenciaAtualPonte, type CursorHistorico,
} from './ponteEventos'

export interface CtxPonte {
  tokenId: string
  usuarioId: string
  /** Pessoa da chave: 'EQUIPE' (dono) ou vendedorId. */
  pessoaChave: string
  vendedorId: string | null
  papel: string // DONO | SUPERVISOR | VENDEDOR | SOCIAL_MEDIA (atual, do banco)
  sdr: boolean
  funcao: string | null
  escopoDados: 'PROPRIO' | 'EQUIPE' | 'SOCIAL'
  /** Só SOCIAL_MEDIA: membro e permissões relidos a cada pedido. */
  smMembroId?: string | null
  smNiveis?: Record<string, string | undefined>
  smRegras?: { aprovacaoGestor: boolean; mostrarValores: boolean }
  permissoes: Permissoes
  expiraEm: Date
}

export interface ParamsPonte {
  periodo: PeriodoMuse
  limite: number
  cursor: CursorMuse | null
  q: string | null
  filtros: Record<string, string | undefined>
}

const DIA = 24 * 3600e3
const diasEntre = (de: Date, ate = new Date()) => Math.max(0, Math.floor((ate.getTime() - de.getTime()) / DIA))
const semDados = (motivo: string) => ({ estado: 'sem_dados' as const, valor: null, motivo })

/**
 * Alvo da leitura: pessoa específica ou equipe. Sem pessoaId, o padrão muda
 * por aba (inteligência/home = a própria pessoa; operação = equipe para
 * quem tem escopo). Pessoa de outra loja não existe aqui (404 na rota).
 */
export async function resolverAlvo(ctx: CtxPonte, pessoaId: string | null, padrao: 'PROPRIO' | 'EQUIPE'):
  Promise<{ pessoaId: string | null } | { erro: 'NAO_ENCONTRADO' }> {
  if (pessoaId && pessoaId !== 'EQUIPE') {
    const v = await prisma.vendedor.findFirst({ where: { id: pessoaId, usuarioId: ctx.usuarioId }, select: { id: true } })
    return v ? { pessoaId: v.id } : { erro: 'NAO_ENCONTRADO' }
  }
  if (pessoaId === 'EQUIPE' || (padrao === 'EQUIPE' && ctx.escopoDados === 'EQUIPE')) return { pessoaId: null }
  return { pessoaId: ctx.vendedorId } // dono sem pessoaId numa aba pessoal = EQUIPE do Copiloto
}

const whereLeadPessoa = (pessoaId: string | null) => (pessoaId
  ? { OR: [{ vendedorId: pessoaId }, { responsavelFechamentoId: pessoaId }, { responsavelQualificacaoId: pessoaId }] }
  : {})
const nomeEquipe = async (usuarioId: string) => {
  const vs = await prisma.vendedor.findMany({ where: { usuarioId }, select: { id: true, nome: true } })
  return new Map(vs.map(v => [v.id, v.nome]))
}

// ---------- Transversal: eu, catálogo, definições, busca ----------
/** Doutrina ARIES vigente da loja (publicada pelo dono ou base v1) + confirmação da pessoa. */
export async function lerDoutrinaAtual(usuarioId: string, pessoa?: string | null) {
  const [publicada, confirmacao] = await Promise.all([
    prisma.ultronDoutrinaVersao.findFirst({
      where: { usuarioId, ativa: true }, orderBy: { versao: 'desc' },
      select: { versao: true, titulo: true, regras: true, diretrizes: true, informacoes: true, criadoEm: true },
    }).catch(() => null),
    pessoa
      ? prisma.ultronDoutrinaConfirmacao.findUnique({
          where: { usuarioId_pessoa: { usuarioId, pessoa } },
          select: { versao: true, confirmadaEm: true },
        }).catch(() => null)
      : Promise.resolve(null),
  ])
  // Base do código mais nova que a publicada vence: subir a Doutrina no
  // deploy (v13) não pode ficar escondido atrás de versão antiga publicada.
  const atual = publicada && publicada.versao >= DOUTRINA_ARIES_BASE.versao
    ? {
        versao: publicada.versao, titulo: publicada.titulo, regras: publicada.regras,
        diretrizes: publicada.diretrizes, informacoes: publicada.informacoes,
        origem: 'PUBLICADA' as const, publicadaEm: publicada.criadoEm,
      }
    : {
        versao: DOUTRINA_ARIES_BASE.versao, titulo: DOUTRINA_ARIES_BASE.titulo,
        regras: DOUTRINA_ARIES_BASE.regras.map(r => `- ${r}`).join('\n'),
        diretrizes: DOUTRINA_ARIES_BASE.diretrizes, informacoes: DOUTRINA_ARIES_BASE.informacoes,
        origem: 'BASE' as const, publicadaEm: null,
      }
  return {
    ...atual,
    leituraObrigatoria: DOUTRINA_ARIES_BASE.leituraObrigatoria,
    precedencia: LIVRO_REGRAS_CORPORATIVAS.precedenciaTexto,
    minhaVersaoConfirmada: confirmacao?.versao ?? null,
    confirmadaEm: confirmacao?.confirmadaEm ?? null,
    desatualizado: pessoa ? doutrinaDesatualizada(confirmacao?.versao, atual.versao) : null,
    confirmarEm: '/pro-labore/muse-pessoal/doutrina/confirmar',
    consultaAutomatica: DOUTRINA_ARIES_BASE.consultaAutomatica,
  }
}


export async function lerEu(ctx: CtxPonte) {
  const social = ctx.papel === 'SOCIAL_MEDIA'
  return {
    papel: ctx.papel, sdr: ctx.sdr, funcao: ctx.funcao,
    escopoDados: ctx.escopoDados, somenteLeitura: false, dadosSomenteLeitura: true, escritasPermitidas: escritasPonteMuse(ctx.papel), openapi: '/pro-labore/muse-pessoal/openapi.json', escopos: social ? 'social_media_somente' : 'sem_escopos_le_tudo_do_papel',
    expiraEm: ctx.expiraEm, fuso: 'America/Belem',
    modulos: social
      ? Object.entries(niveisPonteSM(ctx.smNiveis ?? {})).map(([chave, nivel]) => ({ chave, rotulo: chave, nivel }))
      : MODULOS.map(m => ({ chave: m.chave, rotulo: m.rotulo, nivel: ctx.permissoes[m.chave] ?? 'NENHUM' })),
    abasDisponiveis: ABAS_MUSE.filter(a => acessoAbaMuse(a.chave, ctx).disponivel).map(a => a.chave),
    catalogo: '/pro-labore/muse-pessoal/catalogo',
    hierarquia: HIERARQUIA_ULTRON,
    livroRegras: LIVRO_REGRAS_CORPORATIVAS,
    doutrina: await lerDoutrinaAtual(ctx.usuarioId, ctx.pessoaChave),
    diretivas: '/pro-labore/muse-pessoal/diretivas',
    diretivasPendentes: '/pro-labore/muse-pessoal/diretivas/pendentes',
    mensagensAgentes: '/pro-labore/muse-pessoal/mensagens',
  }
}

export async function lerCatalogo(ctx: CtxPonte) {
  const social = ctx.papel === 'SOCIAL_MEDIA'
  return {
    versao: 3, somenteLeitura: false, dadosSomenteLeitura: true, escritasPermitidas: escritasPonteMuse(ctx.papel), openapi: '/pro-labore/muse-pessoal/openapi.json', operacoes: operacoesPonteMuse(ctx.papel), escopos: social ? 'social_media_somente' : 'sem_escopos_le_tudo_do_papel',
    papel: ctx.papel, escopoDados: ctx.escopoDados,
    regra: social
      ? 'Chave Social Media (Doutrina v12): conecta igual à das demais pessoas e lê, sem limitação dentro do papel social, o aplicativo SM (produção/pautas, calendário, atendimento, desempenho, referências), as informações sociais do sistema (contas da operação, mídias, alcance, conteúdos) e a base de conhecimento (Central de Conhecimento: verbetes aprovados, indicadores do papel, pautas/posts, busca com a regra fina de cada fonte), mais Central Ultron/Doutrina/mensagens e busca filtrada social. CRM, comercial/vendas, WhatsApp comercial, disparo, tráfego, equipe, financeiro e configurações retornam 403 e não são listados. Ações sociais só a pedido direto da dona (pedidoDona: true), módulo COMPLETO e auditoria; aprovação de pauta é do gestor. Conector somente GET está incompleto: monte/atualize pelo OpenAPI.'
      : 'A chave lê tudo que o papel acessa, aba por aba (GET). Na Central Ultron ela também escreve o mínimo necessário: POST confirmar diretiva/Doutrina/mensagem e enviar mensagem entre agentes (criar diretiva e ligação-sinal só equipe só chave do dono — Doutrina v17, mock por padrão, nem listada para os demais papéis). Conector somente GET está incompleto: monte/atualize pelo OpenAPI em /pro-labore/muse-pessoal/openapi.json. Limite é permissão de módulo, escopo de dados e P1 (máscara/faixa); segredo nunca sai.',
    hierarquia: HIERARQUIA_ULTRON,
    livroRegras: LIVRO_REGRAS_CORPORATIVAS,
    doutrina: await lerDoutrinaAtual(ctx.usuarioId, ctx.pessoaChave),
    parametrosComuns: {
      periodo: 'hoje|ontem|7d|30d|90d|mes|mes_anterior', pessoaId: 'id da pessoa ou EQUIPE (só quem tem escopo de equipe)',
      q: 'busca textual (nunca CPF/telefone/e-mail)', limite: '1–100, padrão 25', cursor: 'proximoCursor da página anterior',
    },
    // Social Media nem lista as abas fora do papel.
    abas: ABAS_MUSE.map(a => ({ ...a, ...acessoAbaMuse(a.chave, ctx) })).filter(a => !social || a.disponivel),
    faltantesSemDados: FALTANTES_SEM_DADOS_MUSE.filter(x => !social || ['social-app', 'social', 'conhecimento', 'estoque'].includes(x.aba)),
  }
}

export function lerDefinicoes(p: ParamsPonte, ctx?: CtxPonte) {
  const aba = p.filtros.aba
  const social = ctx?.papel === 'SOCIAL_MEDIA'
  const itens = DEFINICOES_MUSE.filter(d => (!social || ['central-ultron', 'social-app', 'social', 'conhecimento', 'estoque', 'busca'].includes(d.aba))
    && (!aba || d.aba === aba) && (!p.q || `${d.chave} ${d.rotulo}`.toLowerCase().includes(p.q.toLowerCase())))
  return {
    definicoes: itens,
    formulasMetas: social ? { dinheiro: 'valores não saem para a chave Social Media', aprovacaoGestor: 'pauta só agenda com aprovação do gestor quando a regra vale' } : {
      scoreFaixas: { excelente: 85, bom: 70, atencao: 50 }, scoreEsperado: 75, scoreEsperadoRampa30d: 60,
      pesosEixos: { conversao: 25, atividade: 20, follow_up: 20, resposta: 15, organizacao: 10, constancia: 10 },
      slaRespostaMinutos: 5, slaJanela: 'seg–sáb 8h–18h America/Belem, relógio pausa fora',
      dinheiro: 'faixa/percentual (P1), nunca valor exato para a IA',
    },
  }
}

export async function lerBusca(ctx: CtxPonte, p: ParamsPonte) {
  const q = p.q!
  if (ctx.papel === 'SOCIAL_MEDIA') return lerBuscaSocial(ctx, q)
  const contem = { contains: q, mode: 'insensitive' as const }
  const limite = Math.min(p.limite, 20)
  const resultados: Array<Record<string, unknown>> = []
  const pode = (aba: string) => acessoAbaMuse(aba, ctx).disponivel
  if (pode('crm')) {
    const leads = await prisma.lead.findMany({
      where: { usuarioId: ctx.usuarioId, ...whereLeadPessoa(ctx.escopoDados === 'PROPRIO' ? ctx.vendedorId : null), OR: [{ nomeCliente: contem }, { modeloInteresse: contem }] },
      orderBy: { atualizadoEm: 'desc' }, take: limite,
      select: { id: true, nomeCliente: true, modeloInteresse: true, etapa: true, estagio: true },
    })
    for (const l of leads) resultados.push({ tipo: 'lead', id: l.id, rotulo: mascararNome(l.nomeCliente), detalhe: l.modeloInteresse, etapa: l.etapa, estagio: l.estagio, urlApp: '/pro-labore/leads' })
  }
  if (pode('estoque')) {
    const motos = await prisma.smMotoEstoque.findMany({
      where: { usuarioId: ctx.usuarioId, situacao: { not: 'VENDIDA' }, OR: [{ modelo: contem }, { marca: contem }] },
      take: limite, select: { id: true, modelo: true, marca: true, ano: true, cor: true, situacao: true },
    })
    for (const m of motos) resultados.push({ tipo: 'estoque', id: m.id, rotulo: [m.marca, m.modelo, m.ano].filter(Boolean).join(' '), detalhe: m.cor, situacao: m.situacao, urlApp: '/pro-labore/estoque' })
  }
  if (pode('disparo')) {
    const camps = await prisma.disparoCampanha.findMany({
      where: { usuarioId: ctx.usuarioId, excluidaEm: null, nome: contem, ...(ctx.escopoDados === 'PROPRIO' ? { OR: [{ responsavelId: ctx.vendedorId }, { criadoPorId: ctx.vendedorId }] } : {}) },
      take: limite, select: { id: true, nome: true, status: true, objetivo: true },
    })
    for (const c of camps) resultados.push({ tipo: 'campanha_disparo', id: c.id, rotulo: c.nome, detalhe: c.objetivo, status: c.status, urlApp: '/pro-labore/disparo' })
  }
  if (pode('social') && ctx.escopoDados === 'EQUIPE') {
    const pautas = await prisma.smPauta.findMany({
      where: { usuarioId: ctx.usuarioId, titulo: contem }, take: limite,
      select: { id: true, titulo: true, formato: true, status: true },
    })
    for (const x of pautas) resultados.push({ tipo: 'conteudo_social', id: x.id, rotulo: x.titulo, detalhe: x.formato, status: x.status, urlApp: '/pro-labore/social-media' })
  }
  if (pode('equipe')) {
    const pessoas = await prisma.vendedor.findMany({
      where: { usuarioId: ctx.usuarioId, nome: contem }, take: limite,
      select: { id: true, nome: true, papel: true, ativo: true },
    })
    for (const v of pessoas) resultados.push({ tipo: 'pessoa', id: v.id, rotulo: v.nome, detalhe: v.papel, ativo: v.ativo, urlApp: '/pro-labore/equipe' })
  }
  return mascararProfundo({ q, total: resultados.length, itens: resultados.slice(0, limite) })
}

// ---------- Aba 1: Home / Produção ----------

const EIXOS_HOME = ['conversao', 'atividade', 'follow_up', 'resposta', 'organizacao', 'constancia'] as const
export async function lerHome(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'PROPRIO')
  if ('erro' in alvo) return alvo
  const chaveScore = alvo.pessoaId ?? `equipe:${ctx.usuarioId}`
  const desde = chaveDia(new Date(p.periodo.de.getTime() - 3 * 3600e3))
  const [serie, config] = await Promise.all([
    prisma.homeScoreDia.findMany({
      where: { usuarioId: ctx.usuarioId, vendedorId: chaveScore, dia: { gte: desde } },
      orderBy: { dia: 'asc' }, select: { dia: true, score: true, eixos: true },
    }),
    alvo.pessoaId ? prisma.homeConfigPessoa.findUnique({ where: { vendedorId: alvo.pessoaId }, select: { metaAtividadeDia: true, slaRespostaMin: true, scoreEsperado: true } }) : null,
  ])
  const ultimo = serie[serie.length - 1]
  const eixosBrutos = (ultimo?.eixos && typeof ultimo.eixos === 'object' ? ultimo.eixos : {}) as Record<string, unknown>
  const eixos = Object.fromEntries(EIXOS_HOME.map(e => [e, typeof eixosBrutos[e] === 'number' ? eixosBrutos[e] : null]))
  // Percentil anônimo: só com 5+ pessoas com score no mesmo dia, sem nomes.
  let percentil: unknown = semDados('Percentil anônimo exige 5+ pessoas com score no dia.')
  if (alvo.pessoaId && ultimo?.score != null) {
    const doDia = await prisma.homeScoreDia.findMany({
      where: { usuarioId: ctx.usuarioId, dia: ultimo.dia, score: { not: null }, NOT: { vendedorId: { startsWith: 'equipe:' } } },
      select: { score: true },
    })
    if (doDia.length >= 5) {
      const abaixo = doDia.filter(x => (x.score ?? 0) < (ultimo.score ?? 0)).length
      percentil = { ...percentual(abaixo, doDia.length), anonimo: true }
    }
  }
  const agora = new Date()
  const [followsVencidos, followsHoje, aguardando] = await Promise.all([
    prisma.leadFollow.count({ where: { usuarioId: ctx.usuarioId, status: 'PENDENTE', agendadoPara: { lt: agora }, ...(alvo.pessoaId ? { vendedorId: alvo.pessoaId } : {}) } }),
    prisma.leadFollow.count({ where: { usuarioId: ctx.usuarioId, status: 'PENDENTE', agendadoPara: { gte: p.periodo.de, lte: new Date(p.periodo.de.getTime() + DIA) }, ...(alvo.pessoaId ? { vendedorId: alvo.pessoaId } : {}) } }),
    contarAguardandoWhatsapp(ctx, alvo.pessoaId),
  ])
  return {
    pessoaId: alvo.pessoaId ?? 'EQUIPE',
    score: ultimo ? { dia: ultimo.dia, valor: ultimo.score, faixa: ultimo.score == null ? null : ultimo.score >= 85 ? 'EXCELENTE' : ultimo.score >= 70 ? 'BOM' : ultimo.score >= 50 ? 'ATENCAO' : 'CRITICO', esperado: config?.scoreEsperado ?? 75 } : semDados('Ainda não há score da Home registrado no período.'),
    eixos: ultimo ? eixos : semDados('Sem eixos no período.'),
    pesos: { conversao: 25, atividade: 20, follow_up: 20, resposta: 15, organizacao: 10, constancia: 10 },
    serie: serie.map(s => ({ dia: s.dia, score: s.score })),
    percentilAnonimo: percentil,
    filaDoDia: { followsVencidos, followsHoje, whatsappAguardando: aguardando },
    config: { metaAtividadeDia: config?.metaAtividadeDia ?? null, slaRespostaMin: config?.slaRespostaMin ?? 5 },
  }
}

async function assistentesDoAlvo(ctx: CtxPonte, pessoaId: string | null) {
  const lista = await prisma.assistenteComercial.findMany({
    where: { vendedor: { usuarioId: ctx.usuarioId, ...(pessoaId ? { id: pessoaId } : {}) } },
    select: { id: true, vendedorId: true, status: true, conectadoEm: true, ultimoEventoEm: true, numeroWhatsapp: true, atendimentoAutomatico: true },
  })
  return lista
}
async function contarAguardandoWhatsapp(ctx: CtxPonte, pessoaId: string | null) {
  const assistentes = await assistentesDoAlvo(ctx, pessoaId)
  if (!assistentes.length) return 0
  return prisma.assistenteConversa.count({ where: { assistenteId: { in: assistentes.map(a => a.id) }, status: 'AGUARDANDO_VENDEDOR' } })
}

// ---------- Aba 2: Painel ----------

export async function lerPainel(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'EQUIPE')
  if ('erro' in alvo) return alvo
  const periodoLead = { criadoEm: { gte: p.periodo.de, lte: p.periodo.ate } }
  const base = { usuarioId: ctx.usuarioId, ...whereLeadPessoa(alvo.pessoaId) }
  const [demanda, qualificados, porOrigem, vendas, funil] = await Promise.all([
    prisma.lead.count({ where: { ...base, ...periodoLead } }),
    prisma.lead.count({ where: { ...base, ...periodoLead, etapa: { in: ['MQL', 'SQL', 'NEGOCIACAO', 'PROPOSTA', 'AGENDAMENTO', 'VISITA', 'VENDA'] } } }),
    prisma.lead.groupBy({ by: ['origemTipo'], where: { ...base, ...periodoLead }, _count: { _all: true } }),
    prisma.venda.findMany({
      where: { usuarioId: ctx.usuarioId, situacao: 'CONFIRMADA', data: { gte: p.periodo.de, lte: p.periodo.ate }, ...(alvo.pessoaId ? { vendedorId: alvo.pessoaId } : {}) },
      select: { valorVenda: true, pagamentoComissaoId: true, lead: { select: { id: true } } },
    }),
    prisma.lead.groupBy({ by: ['etapa', 'estagio'], where: base, _count: { _all: true } }),
  ])
  const podeValores = acessoAbaMuse('comercial', ctx).disponivel && !ctx.sdr
    && (ctx.papel === 'DONO' || nivelAtende(ctx.permissoes.vendas, 'VER') || nivelAtende(ctx.permissoes.financeiro, 'VER') || ctx.escopoDados === 'PROPRIO')
  const vendido = vendas.reduce((s, v) => s + v.valorVenda, 0)
  const pagas = vendas.filter(v => v.pagamentoComissaoId).length
  return {
    pessoaId: alvo.pessoaId ?? 'EQUIPE',
    demandaPeriodo: demanda,
    qualificados: percentual(qualificados, demanda),
    origemDemanda: porOrigem.map(o => ({ origem: o.origemTipo ?? 'DESCONHECIDA', leads: o._count._all })),
    vendasQuantidade: vendas.length,
    vendasComLead: percentual(vendas.filter(v => v.lead).length, vendas.length),
    vendidoFaixa: podeValores ? faixaMonetaria(vendido) : semDados('Valores fora do seu acesso (ou SDR).'),
    comissaoPagaQuantidade: pagas,
    funilOperacao: funilDaPonte(funil),
  }
}

// ---------- Aba 3: CRM ----------

export async function lerCrm(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'EQUIPE')
  if ('erro' in alvo) return alvo
  const base = { usuarioId: ctx.usuarioId, ...whereLeadPessoa(alvo.pessoaId) }
  const agora = new Date()
  const [linhas, total, abertos, parados30, semDono, perdas] = await Promise.all([
    prisma.lead.groupBy({ by: ['etapa', 'estagio'], where: base, _count: { _all: true } }),
    prisma.lead.count({ where: base }),
    prisma.lead.count({ where: { ...base, estagio: { in: ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA'] } } }),
    prisma.lead.count({ where: { ...base, estagio: { in: ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA'] }, atualizadoEm: { lt: new Date(agora.getTime() - 30 * DIA) } } }),
    prisma.lead.count({ where: { usuarioId: ctx.usuarioId, vendedorId: null, estagio: { in: ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA'] } } }),
    prisma.lead.groupBy({ by: ['motivoPerda'], where: { ...base, estagio: 'PERDIDO', perdidoEm: { gte: p.periodo.de, lte: p.periodo.ate } }, _count: { _all: true } }),
  ])
  const whereLista: Record<string, unknown> = { ...base, ...filtroCursorMuse(p.cursor) }
  if (p.filtros.etapa) whereLista.etapa = p.filtros.etapa
  if (p.filtros.estagio) whereLista.estagio = p.filtros.estagio
  if (p.filtros.origem) whereLista.origemTipo = p.filtros.origem
  if (p.filtros.temperatura) whereLista.temperatura = p.filtros.temperatura
  if (p.filtros.modelo) whereLista.modeloInteresse = { contains: p.filtros.modelo, mode: 'insensitive' }
  if (p.q) whereLista.OR = [{ nomeCliente: { contains: p.q, mode: 'insensitive' } }, { modeloInteresse: { contains: p.q, mode: 'insensitive' } }]
  const leads = await prisma.lead.findMany({
    where: whereLista as never, orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }], take: p.limite + 1,
    select: {
      id: true, nomeCliente: true, telefone: true, email: true, modeloInteresse: true, etapa: true, estagio: true,
      temperatura: true, temperaturaManual: true, origemTipo: true, origemCampanha: true, tipoLead: true,
      vendedorId: true, pontuacao: true, etiquetas: true, motivoPerda: true, criadoEm: true, atualizadoEm: true, entrouNaEtapaEm: true,
    },
  })
  const nomes = await nomeEquipe(ctx.usuarioId)
  const pagina = paginarMuse(leads, p.limite)
  return mascararProfundo({
    pessoaId: alvo.pessoaId ?? 'EQUIPE',
    resumo: {
      carteiraTotal: total, abertos, parados30Mais: parados30,
      semDono: ctx.escopoDados === 'EQUIPE' ? semDono : null,
      funil: funilDaPonte(linhas),
      perdasPorMotivo: perdas.map(x => ({ motivo: x.motivoPerda ?? 'SEM_MOTIVO', quantidade: x._count._all })),
      temperatura: semDados('Temperatura só sai preenchida por lead; agregado calculado ainda não existe.'),
    },
    leads: {
      itens: pagina.itens.map(l => ({
        id: l.id, nome: mascararNome(l.nomeCliente), telefone: mascararTelefone(l.telefone), email: mascararEmail(l.email),
        modelo: l.modeloInteresse, etapa: l.etapa, estagio: l.estagio,
        temperatura: l.temperaturaManual ?? l.temperatura, origem: l.origemTipo, campanha: l.origemCampanha, canal: l.tipoLead,
        dono: l.vendedorId ? nomes.get(l.vendedorId) ?? null : null, pontuacao: l.pontuacao, etiquetas: l.etiquetas,
        motivoPerda: l.motivoPerda, diasParado: diasEntre(l.atualizadoEm), criadoEm: l.criadoEm, atualizadoEm: l.atualizadoEm,
      })),
      temMais: pagina.temMais, proximoCursor: pagina.proximoCursor,
    },
  })
}

export async function lerLeadDetalhe(ctx: CtxPonte, leadId: string) {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, usuarioId: ctx.usuarioId, ...(ctx.escopoDados === 'PROPRIO' ? whereLeadPessoa(ctx.vendedorId) : {}) },
    select: {
      id: true, nomeCliente: true, telefone: true, email: true, modeloInteresse: true, etapa: true, estagio: true, fase: true,
      formaPagamento: true, situacaoCnh: true, temEntrada: true, levantamentoCompleto: true, perfilCliente: true,
      origemTipo: true, origemCampanha: true, origemConjunto: true, origemTituloAnuncio: true, origemLista: true,
      origemConfiabilidade: true, temperatura: true, temperaturaManual: true, pontuacao: true, etiquetas: true,
      motivoPerda: true, estagioPerda: true, reativacoes: true, vendedorId: true, criadoEm: true, atualizadoEm: true, entrouNaEtapaEm: true,
      historico: { orderBy: { criadoEm: 'desc' }, take: 30, select: { estagioAnterior: true, estagioNovo: true, origem: true, criadoEm: true } },
      follows: { orderBy: { agendadoPara: 'desc' }, take: 10, select: { agendadoPara: true, canal: true, tipo: true, status: true, resultado: true } },
      visitas: { orderBy: { marcadaPara: 'desc' }, take: 10, select: { marcadaPara: true, checkinEm: true, falta: true, resultado: true } },
    },
  })
  if (!lead) return { erro: 'NAO_ENCONTRADO' as const }
  const nomes = await nomeEquipe(ctx.usuarioId)
  return mascararProfundo({
    id: lead.id, nome: mascararNome(lead.nomeCliente), telefone: mascararTelefone(lead.telefone), email: mascararEmail(lead.email),
    modelo: lead.modeloInteresse, etapa: lead.etapa, estagio: lead.estagio, fase: lead.fase,
    levantamento: { formaPagamento: lead.formaPagamento, situacaoCnh: lead.situacaoCnh, temEntrada: lead.temEntrada, completo: lead.levantamentoCompleto, perfilCliente: lead.perfilCliente },
    origem: { tipo: lead.origemTipo, campanha: lead.origemCampanha, conjunto: lead.origemConjunto, anuncio: lead.origemTituloAnuncio, lista: lead.origemLista, confiabilidade: lead.origemConfiabilidade },
    temperatura: lead.temperaturaManual ?? lead.temperatura, pontuacao: lead.pontuacao, etiquetas: lead.etiquetas,
    perda: { motivo: lead.motivoPerda, estagio: lead.estagioPerda }, reativacoes: lead.reativacoes,
    dono: lead.vendedorId ? nomes.get(lead.vendedorId) ?? null : null,
    diasParado: diasEntre(lead.atualizadoEm), criadoEm: lead.criadoEm, atualizadoEm: lead.atualizadoEm, entrouNaEtapaEm: lead.entrouNaEtapaEm,
    historico: lead.historico, follows: lead.follows, visitas: lead.visitas,
    credito: semDados('Ficha/análise de crédito não sai para a IA; só status agregado no CRM.'),
  })
}

// ---------- Atividades / Agenda / Follow ----------

export async function lerAtividades(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'EQUIPE')
  if ('erro' in alvo) return alvo
  const agora = new Date()
  const whereFollow = { usuarioId: ctx.usuarioId, ...(alvo.pessoaId ? { vendedorId: alvo.pessoaId } : {}) }
  const [follows, tarefas, atividades, vencidos, feitosPeriodo] = await Promise.all([
    prisma.leadFollow.findMany({
      where: { ...whereFollow, ...(p.filtros.status ? { status: p.filtros.status } : { status: 'PENDENTE' }) },
      orderBy: { agendadoPara: 'asc' }, take: p.limite,
      select: { id: true, leadId: true, vendedorId: true, agendadoPara: true, canal: true, tipo: true, status: true, resultado: true, criadoEm: true, lead: { select: { nomeCliente: true, modeloInteresse: true, etapa: true } } },
    }),
    prisma.agendaTarefa.findMany({
      where: { usuarioId: ctx.usuarioId, ...(alvo.pessoaId ? { autorId: alvo.pessoaId } : {}), dia: { gte: p.periodo.de, lte: p.periodo.ate } },
      orderBy: { dia: 'asc' }, take: p.limite,
      select: { id: true, titulo: true, dia: true, horario: true, feitaEm: true, autorId: true, criadoEm: true },
    }),
    prisma.atividade.findMany({
      where: { usuarioId: ctx.usuarioId, ...(alvo.pessoaId ? { responsavelId: alvo.pessoaId } : {}), ...(p.filtros.status ? { status: p.filtros.status } : { status: 'PENDENTE' }) },
      orderBy: { prazo: 'asc' }, take: p.limite,
      select: { id: true, tipo: true, origemTipo: true, prazo: true, canal: true, oQueFazer: true, status: true, resultado: true, responsavelId: true, criadoEm: true },
    }),
    prisma.leadFollow.count({ where: { ...whereFollow, status: 'PENDENTE', agendadoPara: { lt: agora } } }),
    prisma.leadFollow.count({ where: { ...whereFollow, status: 'FEITO', feitoEm: { gte: p.periodo.de, lte: p.periodo.ate } } }),
  ])
  const nomes = await nomeEquipe(ctx.usuarioId)
  return mascararProfundo({
    pessoaId: alvo.pessoaId ?? 'EQUIPE',
    resumo: { followsVencidos: vencidos, followsFeitosPeriodo: feitosPeriodo, tarefasPeriodo: tarefas.length, tarefasFeitas: tarefas.filter(t => t.feitaEm).length },
    follows: follows.map(f => ({
      id: f.id, leadId: f.leadId, lead: mascararNome(f.lead.nomeCliente), modelo: f.lead.modeloInteresse, etapa: f.lead.etapa,
      responsavel: f.vendedorId ? nomes.get(f.vendedorId) ?? null : null,
      agendadoPara: f.agendadoPara, vencido: f.status === 'PENDENTE' && f.agendadoPara < agora,
      canal: f.canal, tipo: f.tipo, status: f.status, resultado: f.resultado,
    })),
    tarefas: tarefas.map(t => ({ id: t.id, titulo: t.titulo, dia: t.dia, horario: t.horario, feita: !!t.feitaEm, autor: nomes.get(t.autorId) ?? null })),
    atividades: atividades.map(a => ({
      id: a.id, tipo: a.tipo, origemTipo: a.origemTipo, prazo: a.prazo, vencida: a.status === 'PENDENTE' && a.prazo < agora,
      canal: a.canal, oQueFazer: a.oQueFazer, status: a.status, resultado: a.resultado,
      responsavel: a.responsavelId ? nomes.get(a.responsavelId) ?? null : null,
    })),
  })
}

// ---------- Aba 4: WhatsApp ----------

export async function lerWhatsapp(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'EQUIPE')
  if ('erro' in alvo) return alvo
  const assistentes = await assistentesDoAlvo(ctx, alvo.pessoaId)
  const ids = assistentes.map(a => a.id)
  const nomes = await nomeEquipe(ctx.usuarioId)
  if (!ids.length) return { pessoaId: alvo.pessoaId ?? 'EQUIPE', resumo: semDados('Nenhum assistente de WhatsApp vinculado.'), conversas: { itens: [], temMais: false, proximoCursor: null } }
  const base = { assistenteId: { in: ids } }
  const [porStatus, conversasSemLead, conversas, primeiras] = await Promise.all([
    prisma.assistenteConversa.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    prisma.assistenteConversa.count({ where: { ...base, tipo: 'LEAD', leadId: null } }),
    prisma.assistenteConversa.findMany({
      where: { ...base, ...filtroCursorMuse(p.cursor), ...(p.filtros.status ? { status: p.filtros.status } : {}), ...(p.q ? { nomeContato: { contains: p.q, mode: 'insensitive' } } : {}) } as never,
      orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }], take: p.limite + 1,
      select: { id: true, assistenteId: true, nomeContato: true, status: true, nota: true, resultado: true, origem: true, leadId: true, ultimaMensagemEm: true, aguardandoVendedorEm: true, criadoEm: true },
    }),
    prisma.assistenteMensagem.findMany({
      where: { primeiraRespostaHumana: true, criadoEm: { gte: p.periodo.de, lte: p.periodo.ate }, conversa: { assistenteId: { in: ids } } },
      select: { criadoEm: true, conversa: { select: { criadoEm: true } } }, take: 500,
    }),
  ])
  const tempos = primeiras.map(m => (m.criadoEm.getTime() - m.conversa.criadoEm.getTime()) / 60000).filter(t => t >= 0).sort((a, b) => a - b)
  const mediana = tempos.length ? tempos[Math.floor(tempos.length / 2)] : null
  const dentroSla = tempos.filter(t => t <= 5).length
  const pagina = paginarMuse(conversas, p.limite)
  const donoAssistente = new Map(assistentes.map(a => [a.id, nomes.get(a.vendedorId) ?? null]))
  return mascararProfundo({
    pessoaId: alvo.pessoaId ?? 'EQUIPE',
    tempoReal: {
      eventosEm: '/pro-labore/muse-pessoal/eventos',
      sequenciaAtual: await sequenciaAtualPonte(ctx.usuarioId),
      comoUsar: 'Long-poll: GET /eventos?desde=<ultimaSequencia>&esperaSegundos=25 devolve na hora mensagem nova, recibo, mídia, transcrição, diretiva e mensagem entre agentes, retomando por sequência sem perder. Histórico integral em GET /whatsapp/conversas/:id/mensagens. O servidor não acorda agente parado: a consulta periódica reconcilia.',
    },
    // Item 7: status gravado não é verdade. saude/statusEfetivo/confiavel
    // vêm de avaliarSaudeSessao (stale/inconsistente nunca sai como
    // CONECTADO confiável) e alerta diz a ação humana (reparear só com a
    // pessoa presente, nunca automático).
    sessoes: assistentes.map(a => {
      const saude = avaliarSaudeSessao(a)
      return {
        responsavel: nomes.get(a.vendedorId) ?? null, status: a.status,
        statusEfetivo: saude.statusEfetivo, saude: saude.saude, confiavel: saude.confiavel,
        // ERR-LEGADO-005: fantasma = CONECTADO gravado sem prova de vida;
        // quem executa a resposta automatica e o motor, nao esta sessao.
        sessaoFantasma: ehSessaoFantasma(a.status, saude),
        fonteExecucao: fonteExecucaoRespostaAuto(saude.saude === 'SAUDAVEL' && saude.confiavel),
        idadeUltimoEventoMin: saude.idadeUltimoEventoMin, alerta: saude.alerta,
        numero: mascararTelefone(a.numeroWhatsapp), conectadoEm: a.conectadoEm, ultimoEventoEm: a.ultimoEventoEm,
        atendimentoAutomatico: a.atendimentoAutomatico,
      }
    }),
    resumo: {
      porStatus: Object.fromEntries(porStatus.map(s => [s.status, s._count._all])),
      conversasSemLead,
      sessoesComAlerta: assistentes.filter(a => avaliarSaudeSessao(a).alerta).length,
      primeiraRespostaHumana: tempos.length
        ? { medianaMinutos: Math.round(mediana! * 10) / 10, dentroDe5Min: percentual(dentroSla, tempos.length), amostra: tempos.length, nota: 'Tempo corrido desde a abertura da conversa; SLA comercial exato está na Home.' }
        : semDados('Sem primeira resposta humana no período.'),
    },
    conversas: {
      itens: pagina.itens.map(c => ({
        id: c.id, contato: mascararNome(c.nomeContato), status: c.status, nota: c.nota, resultado: c.resultado,
        origem: c.origem, leadId: c.leadId, responsavel: donoAssistente.get(c.assistenteId) ?? null,
        ultimaMensagemEm: c.ultimaMensagemEm,
        esperaMinutos: c.status === 'AGUARDANDO_VENDEDOR' && c.aguardandoVendedorEm ? Math.round((Date.now() - c.aguardandoVendedorEm.getTime()) / 60000) : null,
      })),
      temMais: pagina.temMais, proximoCursor: pagina.proximoCursor,
    },
  })
}

export interface OpcoesHistoricoConversa {
  cursor?: CursorHistorico | null
  /** anterior = mensagens mais antigas que o cursor; posterior = mais novas. */
  direcao?: 'anterior' | 'posterior'
  limite?: number
  /** Origem pública da API para montar previaUrl da mídia. */
  origem?: string
}

/**
 * Histórico integral paginado da conversa (Doutrina v14): sem teto de 20 e
 * sem corte de texto. Página padrão = mais recentes (ordem cronológica na
 * resposta); cursorAnterior busca as mais antigas, cursorPosterior as mais
 * novas que a página — (criadoEm, id) estável mesmo com timestamps iguais.
 * Cada mensagem traz id, timestamps, recibo (ou desconhecido), mídia com
 * previaUrl temporária e estado/texto da transcrição do áudio.
 */
export async function lerHistoricoConversa(ctx: CtxPonte, conversaId: string, opcoes: OpcoesHistoricoConversa = {}) {
  const assistentes = await assistentesDoAlvo(ctx, ctx.escopoDados === 'PROPRIO' ? ctx.vendedorId : null)
  const conversa = await prisma.assistenteConversa.findFirst({
    where: { id: conversaId, assistenteId: { in: assistentes.map(a => a.id) } },
    select: {
      id: true, assistenteId: true, nomeContato: true, status: true, nota: true, resultado: true, origem: true, leadId: true,
      ultimaMensagemEm: true, aguardandoVendedorEm: true, assumidaEm: true, encerradaEm: true,
    },
  })
  if (!conversa) return { erro: 'NAO_ENCONTRADO' as const }
  const limite = Math.min(200, Math.max(1, Math.floor(opcoes.limite ?? 50)))
  const direcao = opcoes.direcao ?? 'anterior'
  const cursor = opcoes.cursor ?? null
  // Sem cursor: página mais recente. Com cursor anterior: mais antigas que
  // ele (busca desc e inverte). Com cursor posterior: mais novas (asc).
  const buscandoAntigas = !cursor || direcao === 'anterior'
  const [total, linhas] = await Promise.all([
    prisma.assistenteMensagem.count({ where: { conversaId: conversa.id } }),
    prisma.assistenteMensagem.findMany({
      where: { conversaId: conversa.id, ...(cursor ? filtroCursorHistorico(cursor, direcao) : {}) },
      orderBy: buscandoAntigas ? [{ criadoEm: 'desc' }, { id: 'desc' }] : [{ criadoEm: 'asc' }, { id: 'asc' }],
      take: limite + 1,
      select: {
        id: true, remetente: true, texto: true, origem: true, tipoMidia: true,
        criadoEm: true, enviadaEm: true, reciboStatus: true, reciboEm: true, pessoaId: true,
        midia: {
          select: {
            id: true, tipo: true, mime: true, duracaoSeg: true, tamanho: true, nomeArquivo: true, status: true,
            transcricaoStatus: true, transcricaoTexto: true, transcricaoErro: true, transcricaoEm: true,
            transcricaoTentativas: true, transcricaoModelo: true, transcricaoIdioma: true,
          },
        },
      },
    }),
  ])
  const temMaisNaDirecao = linhas.length > limite
  const paginaBruta = temMaisNaDirecao ? linhas.slice(0, limite) : linhas
  const pagina = buscandoAntigas ? [...paginaBruta].reverse() : paginaBruta
  const primeira = pagina[0]
  const ultima = pagina[pagina.length - 1]
  const cursorDe = (m: { criadoEm: Date; id: string } | undefined) =>
    m ? codificarCursorHistorico({ criadoEmMs: m.criadoEm.getTime(), id: m.id }) : null
  // Há página do outro lado? Sem cursor, a página é a mais recente: não há
  // posterior. Com cursor, o outro lado existe se a página não é vazia e
  // (na direção buscada sobrou linha ou viemos de uma página vizinha).
  const temAnterior = buscandoAntigas ? temMaisNaDirecao : !!cursor && pagina.length > 0
  const temPosterior = buscandoAntigas ? !!cursor && pagina.length > 0 : temMaisNaDirecao
  const mensagens = pagina.map(m => {
    const previa = m.midia && opcoes.origem
      ? previaUrlConversa(opcoes.origem, { usuarioId: ctx.usuarioId, midiaId: m.midia.id, conversaId: conversa.id, pessoa: ctx.pessoaChave })
      : null
    return {
      id: m.id, autor: m.remetente, texto: m.texto, origem: m.origem,
      tipoMidia: m.tipoMidia ?? m.midia?.tipo ?? null,
      criadoEm: m.criadoEm, enviadaEm: m.enviadaEm,
      recibo: m.reciboStatus ? { status: m.reciboStatus, em: m.reciboEm } : { status: 'DESCONHECIDO', em: null },
      midia: m.midia ? {
        id: m.midia.id, tipo: m.midia.tipo, mime: m.midia.mime, duracaoSeg: m.midia.duracaoSeg,
        tamanho: m.midia.tamanho, nomeArquivo: m.midia.nomeArquivo, status: m.midia.status,
        previaUrl: previa?.previaUrl ?? null, previaExpiraEm: previa?.previaExpiraEm ?? null,
        transcricao: m.midia.tipo === 'AUDIO'
          ? { status: m.midia.transcricaoStatus, texto: m.midia.transcricaoTexto, erro: m.midia.transcricaoErro, em: m.midia.transcricaoEm, tentativas: m.midia.transcricaoTentativas, modelo: m.midia.transcricaoModelo, idioma: m.midia.transcricaoIdioma }
          : null,
      } : null,
    }
  })
  return mascararProfundo({
    id: conversa.id, contato: mascararNome(conversa.nomeContato), status: conversa.status, nota: conversa.nota,
    resultado: conversa.resultado, origem: conversa.origem, leadId: conversa.leadId,
    ultimaMensagemEm: conversa.ultimaMensagemEm, aguardandoVendedorEm: conversa.aguardandoVendedorEm,
    assumidaEm: conversa.assumidaEm, encerradaEm: conversa.encerradaEm,
    historico: {
      total, limite, direcao: cursor ? direcao : 'recentes',
      mensagens,
      temAnterior, temPosterior,
      cursorAnterior: temAnterior ? cursorDe(primeira) : null,
      cursorPosterior: temPosterior ? cursorDe(ultima) : null,
      comoPaginar: 'Histórico integral persistido no ARIES (a Evolution não sincroniza histórico antigo: syncFullHistory desligado). Para as mais antigas: GET /whatsapp/conversas/:id/mensagens?cursor=<cursorAnterior>&direcao=anterior. Para as mais novas: direcao=posterior com cursorPosterior. Texto integral, sem corte; mídia em previaUrl (15 min, revalidada na abertura).',
    },
    // Compatibilidade: trechosRecentes agora é a página integral, sem teto/corte.
    trechosRecentes: mensagens,
    aviso: 'Histórico integral paginado da própria carteira (Doutrina v15, transcrição local gratuita do áudio com estado/texto em midia.transcricao): total, cursores anterior/posterior, recibo e mídia com prévia temporária. Eventos em tempo real em GET /pro-labore/muse-pessoal/eventos.',
  })
}

export async function lerConversaDetalhe(ctx: CtxPonte, conversaId: string, opcoes: OpcoesHistoricoConversa = {}) {
  return lerHistoricoConversa(ctx, conversaId, opcoes)
}

// ---------- Aba 5: Disparo ----------

export async function lerDisparo(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'EQUIPE')
  if ('erro' in alvo) return alvo
  const whereCampanha = {
    usuarioId: ctx.usuarioId, excluidaEm: null,
    ...(alvo.pessoaId ? { OR: [{ responsavelId: alvo.pessoaId }, { criadoPorId: alvo.pessoaId }] } : {}),
    ...(p.filtros.status ? { status: p.filtros.status } : {}),
    ...(p.q ? { nome: { contains: p.q, mode: 'insensitive' as const } } : {}),
    ...filtroCursorMuse(p.cursor),
  }
  const campanhas = await prisma.disparoCampanha.findMany({
    where: whereCampanha as never, orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }], take: p.limite + 1,
    select: { id: true, nome: true, objetivo: true, finalidade: true, canal: true, status: true, responsavelNome: true, agendadaPara: true, iniciadaEm: true, concluidaEm: true, criadoEm: true },
  })
  const pagina = paginarMuse(campanhas, p.limite)
  const ids = pagina.itens.map(c => c.id)
  const [destinatarios, eventos] = await Promise.all([
    ids.length ? prisma.disparoDestinatario.groupBy({ by: ['campanhaId', 'status'], where: { campanhaId: { in: ids } }, _count: { _all: true } }) : [],
    prisma.disparoEvento.groupBy({ by: ['tipo'], where: { usuarioId: ctx.usuarioId, criadoEm: { gte: p.periodo.de, lte: p.periodo.ate } }, _count: { _all: true } }),
  ])
  const porCampanha = new Map<string, Record<string, number>>()
  for (const d of destinatarios) {
    const m = porCampanha.get(d.campanhaId) ?? {}
    m[d.status] = d._count._all
    porCampanha.set(d.campanhaId, m)
  }
  return mascararProfundo({
    pessoaId: alvo.pessoaId ?? 'EQUIPE',
    eventosPeriodo: Object.fromEntries(eventos.map(e => [e.tipo, e._count._all])),
    campanhas: {
      itens: pagina.itens.map(c => {
        const status = porCampanha.get(c.id) ?? {}
        const total = Object.values(status).reduce((s, n) => s + n, 0)
        return {
          id: c.id, nome: c.nome, objetivo: c.objetivo, finalidade: c.finalidade, canal: c.canal, status: c.status,
          responsavel: c.responsavelNome, agendadaPara: c.agendadaPara, iniciadaEm: c.iniciadaEm, concluidaEm: c.concluidaEm,
          destinatariosTotal: total, destinatariosPorStatus: status,
          respondeu: percentual(status.RESPONDEU ?? 0, total),
        }
      }),
      temMais: pagina.temMais, proximoCursor: pagina.proximoCursor,
    },
    segmentosSalvos: semDados('Segmento salvo formal ainda não existe; só agregados de campanha.'),
  })
}

// ---------- Aba 6: Tráfego (agregados, sem token) ----------

export async function lerTrafego(ctx: CtxPonte, p: ParamsPonte) {
  const conta = await prisma.trafegoConta.findUnique({
    where: { usuarioId: ctx.usuarioId },
    select: { id: true, nome: true, moeda: true, ultimaSincronizacaoEm: true, historicoDesde: true },
  })
  if (!conta) return { resumo: semDados('Conta de tráfego não conectada.'), campanhas: [] }
  const insights = await prisma.trafegoInsightDiario.findMany({
    where: { contaId: conta.id, data: { gte: p.periodo.de, lte: p.periodo.ate } },
    select: { campanhaId: true, campanhaNome: true, adsetNome: true, adNome: true, gasto: true, impressoes: true, cliques: true, conversas: true, leads: true },
    take: 5000,
  })
  const agregar = (chave: (i: (typeof insights)[number]) => string) => {
    const mapa = new Map<string, { nome: string; gasto: number; impressoes: number; cliques: number; conversas: number; leads: number }>()
    for (const i of insights) {
      const k = chave(i)
      const a = mapa.get(k) ?? { nome: k, gasto: 0, impressoes: 0, cliques: 0, conversas: 0, leads: 0 }
      a.gasto += i.gasto; a.impressoes += i.impressoes; a.cliques += i.cliques; a.conversas += i.conversas; a.leads += i.leads
      mapa.set(k, a)
    }
    return [...mapa.values()].sort((a, b) => b.gasto - a.gasto).slice(0, p.limite).map(a => ({
      nome: a.nome, gastoFaixa: faixaMonetaria(a.gasto), impressoes: a.impressoes, cliques: a.cliques,
      ctr: percentual(a.cliques, a.impressoes), conversas: a.conversas, leads: a.leads,
      custoPorLeadFaixa: a.leads ? faixaMonetaria(a.gasto / a.leads) : semDados('Sem leads no período para custo por lead.'),
    }))
  }
  const totalGasto = insights.reduce((s, i) => s + i.gasto, 0)
  const totalLeads = insights.reduce((s, i) => s + i.leads, 0)
  const [leadsCrm, leadsOrigemConhecida] = await Promise.all([
    prisma.lead.count({ where: { usuarioId: ctx.usuarioId, criadoEm: { gte: p.periodo.de, lte: p.periodo.ate } } }),
    prisma.lead.count({ where: { usuarioId: ctx.usuarioId, criadoEm: { gte: p.periodo.de, lte: p.periodo.ate }, origemTipo: { not: null } } }),
  ])
  return {
    conta: { nome: conta.nome, moeda: conta.moeda, configurado: true, ultimaSincronizacaoEm: conta.ultimaSincronizacaoEm, historicoDesde: conta.historicoDesde },
    resumo: {
      gastoFaixa: faixaMonetaria(totalGasto), leadsMeta: totalLeads,
      custoPorLeadFaixa: totalLeads ? faixaMonetaria(totalGasto / totalLeads) : semDados('Sem leads Meta no período.'),
      coberturaAtribuicaoCrm: percentual(leadsOrigemConhecida, leadsCrm),
      linhasInsight: insights.length,
    },
    campanhas: agregar(i => i.campanhaNome),
    conjuntos: agregar(i => i.adsetNome),
    anuncios: agregar(i => i.adNome),
    decisoesRegistradas: semDados('Decisão de tráfego aprovada/executada ainda não tem entidade própria.'),
  }
}

// ---------- Aba 7: Social (agregados, sem token) ----------

export async function lerSocial(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  if (ctx.papel === 'SOCIAL_MEDIA') return lerSocialSistema(ctx, p)
  const alvo = await resolverAlvo(ctx, pessoaId, 'EQUIPE')
  if ('erro' in alvo) return alvo
  const contas = await prisma.socialMediaConta.findMany({
    where: { usuarioId: ctx.usuarioId, ...(alvo.pessoaId ? { vendedorId: alvo.pessoaId } : {}) },
    select: { id: true, nomeUsuario: true, seguidores: true, publicacoesTotal: true, ultimaSincronizacaoEm: true, vendedorId: true },
  })
  const snapshots = contas.length ? await prisma.socialMediaSnapshotDiario.findMany({
    where: { contaId: { in: contas.map(c => c.id) }, data: { gte: p.periodo.de, lte: p.periodo.ate } },
    select: { alcanceContaDia: true, interacoesDia: true, novosSeguidoresDia: true, visitasPerfilDia: true, publicacoesNoDia: true },
  }) : []
  const soma = (f: (s: (typeof snapshots)[number]) => number) => snapshots.reduce((acc, s) => acc + f(s), 0)
  const equipe = ctx.escopoDados === 'EQUIPE'
  const [pautas, conversasSociais, leadsSociais] = await Promise.all([
    equipe ? prisma.smPauta.findMany({
      where: { usuarioId: ctx.usuarioId, ...(p.filtros.status ? { status: p.filtros.status } : {}), ...(p.q ? { titulo: { contains: p.q, mode: 'insensitive' as const } } : {}), ...filtroCursorMuse(p.cursor) } as never,
      orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }], take: p.limite + 1,
      select: { id: true, titulo: true, pilar: true, formato: true, status: true, codigo: true, agendadoPara: true, publicadaEm: true, criadoEm: true },
    }) : [],
    equipe ? prisma.smConversa.groupBy({ by: ['status'], where: { usuarioId: ctx.usuarioId }, _count: { _all: true } }) : [],
    prisma.lead.count({ where: { usuarioId: ctx.usuarioId, origem: 'INSTAGRAM_ORGANICO', criadoEm: { gte: p.periodo.de, lte: p.periodo.ate }, ...whereLeadPessoa(alvo.pessoaId) } }),
  ])
  const pagina = paginarMuse(pautas, p.limite)
  return mascararProfundo({
    pessoaId: alvo.pessoaId ?? 'EQUIPE',
    contas: contas.map(c => ({ usuario: c.nomeUsuario, seguidores: c.seguidores, publicacoesTotal: c.publicacoesTotal, configurado: true, ultimaSincronizacaoEm: c.ultimaSincronizacaoEm })),
    resumo: snapshots.length ? {
      alcance: soma(s => s.alcanceContaDia), interacoes: soma(s => s.interacoesDia),
      novosSeguidores: soma(s => s.novosSeguidoresDia), visitasPerfil: soma(s => s.visitasPerfilDia),
      publicacoes: soma(s => s.publicacoesNoDia), diasSincronizados: snapshots.length, leadsSociaisPeriodo: leadsSociais,
    } : semDados('Sem snapshot social sincronizado no período.'),
    conteudos: equipe ? {
      itens: pagina.itens.map(x => ({ id: x.id, titulo: x.titulo, pilar: x.pilar, formato: x.formato, status: x.status, codigo: x.codigo, agendadoPara: x.agendadoPara, publicadaEm: x.publicadaEm })),
      temMais: pagina.temMais, proximoCursor: pagina.proximoCursor,
    } : semDados('Conteúdos/pautas são do espaço Social Media da operação; seu acesso mostra suas contas.'),
    conversasSociaisPorStatus: equipe ? Object.fromEntries(conversasSociais.map(c => [c.status, c._count._all])) : null,
  })
}

// ---------- Aba 8: Inteligência (leituras pessoais do Copiloto) ----------

const pessoaCopiloto = (ctx: CtxPonte, alvo: { pessoaId: string | null }) => alvo.pessoaId ?? 'EQUIPE'
async function ultimoDiaCopiloto(ctx: CtxPonte, pessoa: string) {
  const buscar = () => prisma.copilotoDia.findFirst({
    where: { usuarioId: ctx.usuarioId, pessoa }, orderBy: { dia: 'desc' },
    select: { dia: true, indice: true, origem: true, fatos: true, achados: true, relatorio: true, geradoEm: true },
  })
  const ultimo = await buscar()
  if (ultimo?.dia === hojeChave()) return ultimo
  // Briefing da ponte nunca pode ser foto velha: se o dia de hoje ainda não
  // foi gerado (cron/perfil), gera agora pelas regras, sem IA paga.
  await gerarDia(ctx.usuarioId, pessoa, { comIA: false }).catch(() => null)
  return buscar()
}
const semDia = { disponivel: false, atual: false, estado: 'sem_briefing', dataReferencia: null, hoje: hojeChave(), motivo: 'Ainda não há briefing gerado para você nem foi possível gerar o de hoje pelas regras. Abra o Pergunte ao ARIES uma vez.' }

/** Diretivas abertas do alvo (Central Ultron): o agente vê antes do briefing. */
async function diretivasAbertasResumo(ctx: CtxPonte, alvoPessoaId: string | null) {
  const linhas = await prisma.ultronDiretivaDestinatario.findMany({
    where: {
      usuarioId: ctx.usuarioId, status: { in: ['PENDENTE', 'RECEBIDA'] },
      ...(alvoPessoaId ? { pessoa: alvoPessoaId } : {}),
      diretiva: { canceladaEm: null },
    },
    select: { status: true, diretiva: { select: { prazoEm: true, canceladaEm: true } } },
  }).catch(() => [])
  const agora = new Date()
  const vencidas = linhas.filter(l => statusEfetivoDiretiva(l.status, l.diretiva.prazoEm, l.diretiva.canceladaEm, agora) === 'VENCIDA').length
  const mensagensPendentes = await prisma.ultronMensagemAgente.count({
    where: { usuarioId: ctx.usuarioId, status: { in: ['PENDENTE', 'RECEBIDA'] }, ...(alvoPessoaId ? { destinatarioPessoa: alvoPessoaId } : {}) },
  }).catch(() => 0)
  return {
    abertas: linhas.length, vencidas, mensagensAgentesPendentes: mensagensPendentes,
    endpoint: '/pro-labore/muse-pessoal/diretivas',
    regra: 'Diretiva da Central Ultron tem precedência operacional: ler, avisar a pessoa, confirmar recebimento e conclusão.',
  }
}

export async function lerBriefing(ctx: CtxPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'PROPRIO')
  if ('erro' in alvo) return alvo
  const pessoa = pessoaCopiloto(ctx, alvo)
  const diretivas = await diretivasAbertasResumo(ctx, alvo.pessoaId)
  const doutrina = await lerDoutrinaAtual(ctx.usuarioId, pessoa)
  const dia = await ultimoDiaCopiloto(ctx, pessoa)
  if (!dia) return { ...semDia, diretivas, hierarquia: HIERARQUIA_ULTRON, livroRegras: LIVRO_REGRAS_CORPORATIVAS, doutrina }
  const acoes = await prisma.copilotoAcao.findMany({ where: { usuarioId: ctx.usuarioId, pessoa, dia: dia.dia }, orderBy: { ordem: 'asc' }, select: { tipo: true, texto: true, porque: true, status: true } })
  const atual = dia.dia === hojeChave()
  return { disponivel: true, atual, estado: atual ? 'atual' : 'desatualizado', dataReferencia: dia.dia, hoje: hojeChave(), aviso: atual ? null : `Briefing de ${dia.dia}, não de hoje (${hojeChave()}): não apresente como briefing atual; use diretivas/dados atuais da ponte e declare a data.`, geradoEm: dia.geradoEm, diretivas, hierarquia: HIERARQUIA_ULTRON, livroRegras: LIVRO_REGRAS_CORPORATIVAS, doutrina, ...briefingDaPonte(dia, acoes) }
}
export async function lerIndicadores(ctx: CtxPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'PROPRIO')
  if ('erro' in alvo) return alvo
  const dia = await ultimoDiaCopiloto(ctx, pessoaCopiloto(ctx, alvo))
  if (!dia) return semDia
  return { disponivel: true, atual: dia.dia === hojeChave(), estado: dia.dia === hojeChave() ? 'atual' : 'desatualizado', dataReferencia: dia.dia, hoje: hojeChave(), ...indicadoresDaPonte(dia.fatos, dia.indice) }
}
export async function lerGargalos(ctx: CtxPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'PROPRIO')
  if ('erro' in alvo) return alvo
  const dia = await ultimoDiaCopiloto(ctx, pessoaCopiloto(ctx, alvo))
  if (!dia) return semDia
  return { disponivel: true, atual: dia.dia === hojeChave(), estado: dia.dia === hojeChave() ? 'atual' : 'desatualizado', dataReferencia: dia.dia, hoje: hojeChave(), ...gargalosDaPonte(dia.fatos, dia.achados) }
}
export async function lerFunil(ctx: CtxPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'EQUIPE')
  if ('erro' in alvo) return alvo
  const linhas = await prisma.lead.groupBy({ by: ['etapa', 'estagio'], where: { usuarioId: ctx.usuarioId, ...whereLeadPessoa(alvo.pessoaId) }, _count: { _all: true } })
  const mensal = !alvo.pessoaId
    ? await prisma.funilMensal.findMany({ where: { usuarioId: ctx.usuarioId }, orderBy: { mesReferencia: 'desc' }, take: 6, select: { mesReferencia: true, leads: true, abordados: true, negociacao: true, proposta: true } })
    : null
  return { escopo: alvo.pessoaId ? 'PROPRIO' : 'EQUIPE', pessoaId: alvo.pessoaId ?? 'EQUIPE', ...funilDaPonte(linhas), funilMensalOperacao: mensal }
}
export async function lerPlaybook(ctx: CtxPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'PROPRIO')
  if ('erro' in alvo) return alvo
  const pb = await playbookAtual(ctx.usuarioId, pessoaCopiloto(ctx, alvo))
  if (!pb) return { disponivel: false, motivo: 'Ainda não há playbook seu. Ele nasce no sábado ou pelo botão no Pergunte ao ARIES.' }
  return mascararProfundo({ disponivel: true, semana: pb.semana, foco: pb.foco, gargalo: pb.gargalo, origem: pb.origem, indiceAntes: pb.indiceAntes, indiceDepois: pb.indiceDepois, geradoEm: pb.geradoEm, conteudo: pb.conteudo })
}
export async function lerAnotacoes(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'PROPRIO')
  if ('erro' in alvo) return alvo
  // Só o resumo mascarado das anotações que a pessoa ligou em "Ensinar ao
  // ARIES". A anotação original nunca sai pela ponte, nem para a gestão.
  const itens = await prisma.copilotoMemoria.findMany({
    where: { usuarioId: ctx.usuarioId, pessoa: pessoaCopiloto(ctx, alvo), ativa: true, chave: { startsWith: 'anotacao:' } },
    orderBy: { atualizadoEm: 'desc' }, take: p.limite, select: { texto: true, atualizadoEm: true },
  })
  const filtrados = p.q ? itens.filter(i => i.texto.toLowerCase().includes(p.q!.toLowerCase())) : itens
  return mascararProfundo({ total: filtrados.length, itens: filtrados })
}
export async function lerEvolucao(ctx: CtxPonte, diasPedido: unknown, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'PROPRIO')
  if ('erro' in alvo) return alvo
  const pessoa = pessoaCopiloto(ctx, alvo)
  const dias = Math.min(90, Math.max(7, Number(diasPedido) || 30))
  const desde = chaveDia(new Date(Date.now() - dias * DIA))
  const [registros, acoes, estudosConcluidos] = await Promise.all([
    prisma.copilotoDia.findMany({ where: { usuarioId: ctx.usuarioId, pessoa, dia: { gte: desde } }, orderBy: { dia: 'asc' }, select: { dia: true, indice: true } }),
    prisma.copilotoAcao.findMany({ where: { usuarioId: ctx.usuarioId, pessoa, dia: { gte: desde } }, select: { dia: true, tipo: true, status: true, resultado: true } }),
    prisma.copilotoEstudo.count({ where: { usuarioId: ctx.usuarioId, pessoa, status: 'CONCLUIDO' } }),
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
export async function lerEstudos(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'PROPRIO')
  if ('erro' in alvo) return alvo
  const itens = await prisma.copilotoEstudo.findMany({
    where: {
      usuarioId: ctx.usuarioId, pessoa: pessoaCopiloto(ctx, alvo), status: { not: 'DESCARTADO' },
      ...(p.filtros.competencia ? { competencia: p.filtros.competencia } : {}),
      ...(p.q ? { titulo: { contains: p.q, mode: 'insensitive' as const } } : {}),
    },
    orderBy: { criadoEm: 'desc' }, take: p.limite,
    select: { competencia: true, titulo: true, tipo: true, url: true, fonte: true, porque: true, origem: true, status: true, util: true, anotacao: true, criadoEm: true, concluidoEm: true },
  })
  return mascararProfundo({ total: itens.length, itens })
}
export async function lerInteligencia(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const [briefing, gargalos, playbook, evolucao, recomendacoes] = await Promise.all([
    lerBriefing(ctx, pessoaId), lerGargalos(ctx, pessoaId), lerPlaybook(ctx, pessoaId),
    lerEvolucao(ctx, 30, pessoaId),
    prisma.recomendacao.groupBy({
      by: ['status', 'area'],
      where: { usuarioId: ctx.usuarioId, criadoEm: { gte: p.periodo.de, lte: p.periodo.ate }, ...(ctx.escopoDados === 'PROPRIO' ? { destinatarioId: ctx.vendedorId } : {}) },
      _count: { _all: true },
    }),
  ])
  if ('erro' in briefing) return briefing
  return {
    briefing, gargalos, playbook, evolucao,
    recomendacoesPorStatusArea: recomendacoes.map(r => ({ status: r.status, area: r.area, quantidade: r._count._all })),
    evidenciasTrechos: semDados('Trecho de conversa como evidência de gargalo depende de pipeline próprio.'),
  }
}

// ---------- Aba 9: Comercial ----------

export async function lerComercial(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, 'EQUIPE')
  if ('erro' in alvo) return alvo
  const comValores = !ctx.sdr
  const vendas = await prisma.venda.findMany({
    where: {
      usuarioId: ctx.usuarioId, data: { gte: p.periodo.de, lte: p.periodo.ate },
      ...(alvo.pessoaId ? { vendedorId: alvo.pessoaId } : {}),
      ...(p.filtros.situacao ? { situacao: p.filtros.situacao } : {}),
      ...filtroCursorMuse(p.cursor),
    } as never,
    orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }], take: p.limite + 1,
    select: {
      id: true, data: true, valorVenda: true, valorComissao: true, situacao: true, origem: true, canalEntrada: true,
      vendedorId: true, pagamentoComissaoId: true, criadoEm: true,
      lead: { select: { id: true, nomeCliente: true, modeloInteresse: true, origemTipo: true } },
      moto: { select: { modelo: true, marca: true, ano: true } },
    },
  })
  const pagina = paginarMuse(vendas, p.limite)
  const confirmadas = vendas.filter(v => v.situacao === 'CONFIRMADA')
  const vendido = confirmadas.reduce((s, v) => s + v.valorVenda, 0)
  const comissaoGerada = confirmadas.reduce((s, v) => s + (v.valorComissao ?? 0), 0)
  const nomes = await nomeEquipe(ctx.usuarioId)
  const podeCaixa = ctx.papel === 'DONO' || (ctx.escopoDados === 'EQUIPE' && nivelAtende(ctx.permissoes.financeiro, 'VER'))
  const caixa = podeCaixa ? await prisma.lancamentoFinanceiro.groupBy({
    by: ['categoria'], where: { usuarioId: ctx.usuarioId, canceladoEm: null, pagoEm: { gte: p.periodo.de, lte: p.periodo.ate } },
    _count: { _all: true }, _sum: { valorTotal: true },
  }) : null
  return mascararProfundo({
    pessoaId: alvo.pessoaId ?? 'EQUIPE',
    resumo: {
      vendasQuantidade: confirmadas.length,
      vendidoFaixa: comValores ? faixaMonetaria(vendido) : semDados('SDR não vê valores de venda.'),
      comissaoGeradaFaixa: comValores ? faixaMonetaria(comissaoGerada) : semDados('SDR não vê comissão.'),
      comissaoPagaQuantidade: confirmadas.filter(v => v.pagamentoComissaoId).length,
      vendasComLead: percentual(confirmadas.filter(v => v.lead).length, confirmadas.length),
      vendasSemLeadOrigem: confirmadas.filter(v => !v.lead).length,
    },
    vendas: {
      itens: pagina.itens.map(v => ({
        id: v.id, data: v.data, situacao: v.situacao,
        cliente: v.lead ? mascararNome(v.lead.nomeCliente) : null,
        modelo: v.moto ? [v.moto.marca, v.moto.modelo, v.moto.ano].filter(Boolean).join(' ') : v.lead?.modeloInteresse ?? null,
        vendedor: v.vendedorId ? nomes.get(v.vendedorId) ?? null : null,
        origem: v.lead?.origemTipo ?? v.origem, canalEntrada: v.canalEntrada,
        valorFaixa: comValores ? faixaMonetaria(v.valorVenda) : null,
        comissaoFaixa: comValores ? faixaMonetaria(v.valorComissao) : null,
        comissaoPaga: !!v.pagamentoComissaoId, ligadaAoLead: !!v.lead,
      })),
      temMais: pagina.temMais, proximoCursor: pagina.proximoCursor,
    },
    caixaPorCategoria: caixa
      ? caixa.map(c => ({ categoria: c.categoria, lancamentos: c._count._all, totalFaixa: faixaMonetaria(c._sum.valorTotal ?? 0) }))
      : semDados('Caixa é do dono/financeiro com escopo de equipe.'),
    posVenda: semDados('Pós-venda/revisões ainda não têm entidade própria.'),
  })
}

/**
 * Base de vendas do ano inteiro (Doutrina v10): cada venda com o lead
 * vinculado (etapa/estágio/origem) ou a pendência explícita. Isolamento:
 * vendedor/SDR só as próprias vendas; gestão (dono/supervisor) a equipe ou
 * a pessoa pedida, conforme o papel. Valores em faixa (P1), nome mascarado.
 */
export async function lerVendasAno(ctx: CtxPonte, ano: number, pessoaId: string | null, situacao?: string | null) {
  const alvo = await resolverAlvo(ctx, pessoaId, ctx.escopoDados === 'PROPRIO' ? 'PROPRIO' : 'EQUIPE')
  if ('erro' in alvo) return alvo
  const pessoaAlvo = ctx.escopoDados === 'PROPRIO' ? ctx.vendedorId : alvo.pessoaId
  const comValores = !ctx.sdr
  const vendas = await prisma.venda.findMany({
    where: {
      usuarioId: ctx.usuarioId,
      data: { gte: new Date(Date.UTC(ano, 0, 1)), lt: new Date(Date.UTC(ano + 1, 0, 1)) },
      ...(pessoaAlvo ? { vendedorId: pessoaAlvo } : {}),
      ...(situacao ? { situacao } : {}),
    },
    orderBy: [{ data: 'asc' }, { id: 'asc' }], take: 2001,
    select: {
      id: true, data: true, valorVenda: true, valorComissao: true, situacao: true,
      origem: true, canalEntrada: true, vendedorId: true, pagamentoComissaoId: true,
      confirmadaEm: true, criadoEm: true,
      lead: {
        select: {
          id: true, nomeCliente: true, modeloInteresse: true, etapa: true, estagio: true, fase: true,
          origemTipo: true, origem: true, origemCadastro: true, vendedorId: true, fechadoEm: true, criadoEm: true,
        },
      },
      moto: { select: { modelo: true, marca: true, ano: true } },
    },
  })
  const temMais = vendas.length > 2000
  const itensBrutos = temMais ? vendas.slice(0, 2000) : vendas
  const confirmadas = itensBrutos.filter(v => v.situacao === 'CONFIRMADA')
  const nomes = await nomeEquipe(ctx.usuarioId)
  const porMes = Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    confirmadas: confirmadas.filter(v => v.data.getUTCMonth() === i).length,
  }))
  const porOrigem = new Map<string, number>()
  for (const v of confirmadas) {
    const o = v.lead?.origemTipo ?? v.origem ?? 'DESCONHECIDA'
    porOrigem.set(o, (porOrigem.get(o) ?? 0) + 1)
  }
  const porVendedor = ctx.escopoDados === 'EQUIPE' && !pessoaAlvo
    ? [...new Set(confirmadas.map(v => v.vendedorId))].map(id => ({
        vendedorId: id, vendedor: id ? nomes.get(id) ?? null : null,
        confirmadas: confirmadas.filter(v => v.vendedorId === id).length,
        comLead: confirmadas.filter(v => v.vendedorId === id && v.lead).length,
        semLead: confirmadas.filter(v => v.vendedorId === id && !v.lead).length,
      }))
    : null
  return mascararProfundo({
    ano, pessoaId: pessoaAlvo ?? 'EQUIPE',
    escopo: ctx.escopoDados === 'PROPRIO' ? 'SOMENTE_VENDAS_PROPRIAS' : pessoaAlvo ? 'PESSOA_PEDIDA' : 'EQUIPE',
    resumo: {
      total: itensBrutos.length,
      confirmadas: confirmadas.length,
      canceladas: itensBrutos.filter(v => v.situacao === 'CANCELADA').length,
      aguardandoConfirmacao: itensBrutos.filter(v => v.situacao === 'AGUARDANDO_CONFIRMACAO').length,
      comLead: confirmadas.filter(v => v.lead).length,
      semLead: confirmadas.filter(v => !v.lead).length,
      leadEmVenda: confirmadas.filter(v => v.lead?.etapa === 'VENDA' && v.lead?.estagio === 'FECHADO').length,
      leadForaDeVenda: confirmadas.filter(v => pendenciaDaVenda(v, v.lead) === 'FORA_DE_VENDA').length,
      vendasComLead: percentual(confirmadas.filter(v => v.lead).length, confirmadas.length),
      vendidoFaixa: comValores ? faixaMonetaria(confirmadas.reduce((s, v) => s + v.valorVenda, 0)) : semDados('SDR não vê valores de venda.'),
      comissaoGeradaFaixa: comValores ? faixaMonetaria(confirmadas.reduce((s, v) => s + (v.valorComissao ?? 0), 0)) : semDados('SDR não vê comissão.'),
      porMes,
      porOrigem: [...porOrigem.entries()].map(([origem, quantidade]) => ({ origem, quantidade })),
      porVendedor,
    },
    vendas: {
      itens: itensBrutos.map(v => ({
        id: v.id, data: v.data, situacao: v.situacao, confirmadaEm: v.confirmadaEm, criadoEm: v.criadoEm,
        vendedorId: v.vendedorId, vendedor: v.vendedorId ? nomes.get(v.vendedorId) ?? null : null,
        modelo: v.moto ? [v.moto.marca, v.moto.modelo, v.moto.ano].filter(Boolean).join(' ') : v.lead?.modeloInteresse ?? null,
        origem: v.lead?.origemTipo ?? v.origem ?? 'DESCONHECIDA', canalEntrada: v.canalEntrada,
        valorFaixa: comValores ? faixaMonetaria(v.valorVenda) : null,
        comissaoFaixa: comValores ? faixaMonetaria(v.valorComissao) : null,
        comissaoPaga: !!v.pagamentoComissaoId,
        pendencia: pendenciaDaVenda(v, v.lead),
        lead: v.lead ? {
          id: v.lead.id, nome: mascararNome(v.lead.nomeCliente),
          etapa: v.lead.etapa, estagio: v.lead.estagio, fase: v.lead.fase,
          origemTipo: v.lead.origemTipo, origem: v.lead.origem, origemCadastro: v.lead.origemCadastro,
          vendedorId: v.lead.vendedorId, fechadoEm: v.lead.fechadoEm, criadoEm: v.lead.criadoEm,
          historicoNumerico: /^VENDA-\d{4}-\d{4}$/.test(v.lead.nomeCliente),
        } : null,
      })),
      temMais,
    },
  })
}

/** Pendências da base do ano na própria carteira (ou equipe, gestão). */
export async function lerPendenciasVendasAno(ctx: CtxPonte, ano: number, pessoaId: string | null) {
  const base = await lerVendasAno(ctx, ano, pessoaId, 'CONFIRMADA')
  if ('erro' in base) return base
  const b = base as { resumo: Record<string, unknown>; vendas: { itens: Array<Record<string, unknown>> } }
  const pendentes = b.vendas.itens.filter(v => v.pendencia)
  return {
    ano, pessoaId: (base as { pessoaId: string }).pessoaId,
    resumo: {
      confirmadas: b.resumo.confirmadas, comLead: b.resumo.comLead, semLead: b.resumo.semLead,
      leadEmVenda: b.resumo.leadEmVenda, leadForaDeVenda: b.resumo.leadForaDeVenda,
      pendencias: pendentes.length,
    },
    pendencias: pendentes,
    comoCorrigir: 'A pedido direto da dona: POST /pro-labore/muse-pessoal/acoes/crm/corrigir-pendencias com {pedidoDona:true, ano} cria lead histórico numérico para venda sem lead e leva lead vinculado para VENDA/FECHADO, com histórico e auditoria, sem apagar nada.',
  }
}

// ---------- Aba 10: Equipe ----------

export async function lerEquipe(ctx: CtxPonte, p: ParamsPonte) {
  const vendedores = await prisma.vendedor.findMany({
    where: { usuarioId: ctx.usuarioId, ...(p.q ? { nome: { contains: p.q, mode: 'insensitive' as const } } : {}) },
    orderBy: { nome: 'asc' }, take: p.limite,
    select: { id: true, nome: true, papel: true, funcao: true, ativo: true, vende: true, criadoEm: true },
  })
  const agora = new Date()
  const pessoas = await Promise.all(vendedores.map(async v => {
    const [score, carteira, followsVencidos, vendasMes, aguardando] = await Promise.all([
      prisma.homeScoreDia.findFirst({ where: { usuarioId: ctx.usuarioId, vendedorId: v.id }, orderBy: { dia: 'desc' }, select: { dia: true, score: true, eixos: true } }),
      prisma.lead.count({ where: { usuarioId: ctx.usuarioId, ...whereLeadPessoa(v.id), estagio: { in: ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA'] } } }),
      prisma.leadFollow.count({ where: { usuarioId: ctx.usuarioId, vendedorId: v.id, status: 'PENDENTE', agendadoPara: { lt: agora } } }),
      prisma.venda.count({ where: { usuarioId: ctx.usuarioId, vendedorId: v.id, situacao: 'CONFIRMADA', data: { gte: p.periodo.de, lte: p.periodo.ate } } }),
      contarAguardandoWhatsapp(ctx, v.id),
    ])
    const eixos = (score?.eixos && typeof score.eixos === 'object' ? score.eixos : {}) as Record<string, unknown>
    const eixoFraco = EIXOS_HOME.filter(e => typeof eixos[e] === 'number').sort((a, b) => (eixos[a] as number) - (eixos[b] as number))[0] ?? null
    return {
      id: v.id, nome: v.nome, papel: v.papel, funcao: v.funcao, ativo: v.ativo, vende: v.vende,
      score: score ? { dia: score.dia, valor: score.score, eixoQuePuxa: eixoFraco } : semDados('Sem score registrado.'),
      carteiraAberta: carteira, followsVencidos, vendasPeriodo: vendasMes, whatsappAguardando: aguardando,
    }
  }))
  const scores = pessoas.map(x => (typeof x.score === 'object' && x.score && 'valor' in x.score ? (x.score as { valor: number | null }).valor : null)).filter((s): s is number => s != null)
  return {
    resumo: {
      pessoas: pessoas.length, ativas: pessoas.filter(x => x.ativo).length,
      scoreMedio: scores.length ? Math.round((scores.reduce((s, n) => s + n, 0) / scores.length) * 10) / 10 : semDados('Ninguém com score ainda.'),
      scoreEsperado: 75,
    },
    pessoas,
    nota: 'Conversa, memória e anotação pessoal de cada um não sobem para a gestão pela ponte.',
  }
}

// ---------- Estoque / Produtos ----------

export async function lerEstoque(ctx: CtxPonte, p: ParamsPonte) {
  const motos = await prisma.smMotoEstoque.findMany({
    where: {
      usuarioId: ctx.usuarioId,
      ...(p.filtros.situacao ? { situacao: p.filtros.situacao } : { situacao: { not: 'VENDIDA' } }),
      ...(p.q ? { OR: [{ modelo: { contains: p.q, mode: 'insensitive' as const } }, { marca: { contains: p.q, mode: 'insensitive' as const } }] } : {}),
      ...filtroCursorMuse(p.cursor),
    } as never,
    orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }], take: p.limite + 1,
    select: { id: true, modelo: true, marca: true, ano: true, cor: true, versao: true, km: true, cilindrada: true, preco: true, situacao: true, entradaEm: true, destaques: true, fotos: true, videoUrl: true, enviosWhatsapp: true, criadoEm: true },
  })
  const pagina = paginarMuse(motos, p.limite)
  const porModelo = await prisma.smMotoEstoque.groupBy({
    by: ['modelo', 'situacao'], where: { usuarioId: ctx.usuarioId, situacao: { not: 'VENDIDA' } }, _count: { _all: true },
  })
  // Qualidade do cadastro: só contagens. Placa é selecionada para contar
  // presença e nunca sai daqui (valor não vai para a IA, regra da ficha).
  const cadastro = await prisma.smMotoEstoque.findMany({
    where: { usuarioId: ctx.usuarioId, situacao: { not: 'VENDIDA' } },
    select: { modelo: true, ano: true, placa: true, situacao: true, fotos: true },
  })
  const anoLimite = new Date().getFullYear() + 1
  const qualidadeCadastro = {
    total: cadastro.length,
    semPlaca: cadastro.filter(m => !m.placa).length,
    anoAusenteOuInvalido: cadastro.filter(m => m.ano == null || m.ano < 1980 || m.ano > anoLimite).length,
    modeloForaDaLista: cadastro.filter(m => !normalizarModelo(m.modelo).canonico).length,
    // Foto da vitrine (Oferta): DISPONIVEL sem foto válida = oferta sem
    // prova de foto p/ essa unidade; só contagem, atrás da mesma flag.
    ...(estoqueFotoPonteAtiva()
      ? { disponivelSemFoto: cadastro.filter(m => m.situacao === 'DISPONIVEL' && !caminhosFotoVitrine(m.fotos).length).length }
      : {}),
  }
  // Demanda × estoque (auditoria 19/12/2026 item 11): leads abertos do
  // período por modelo normalizado contra unidades DISPONIVEL. Social
  // Media não vê CRM: para esse papel continua sem_dados declarado.
  const disponiveisBruto = porModelo
    .filter(m => m.situacao === 'DISPONIVEL')
    .map(m => ({ modelo: m.modelo, quantidade: m._count._all }))
  let demandaSemEstoque: unknown
  if (ctx.papel === 'SOCIAL_MEDIA') {
    demandaSemEstoque = semDados('Demanda de leads é dado de CRM, fora do acesso Social Media.')
  } else {
    const demandaBruta = await prisma.lead.groupBy({
      by: ['modeloInteresse'],
      where: {
        usuarioId: ctx.usuarioId,
        estagio: { notIn: ['FECHADO', 'PERDIDO'] },
        criadoEm: { gte: p.periodo.de, lte: p.periodo.ate },
        ...(ctx.escopoDados === 'PROPRIO' ? whereLeadPessoa(ctx.vendedorId) : {}),
      } as never,
      _count: { _all: true },
    })
    const demanda = agregarDemandaEstoque(
      demandaBruta.map(d => ({ modelo: d.modeloInteresse, quantidade: d._count._all })),
      disponiveisBruto,
    )
    demandaSemEstoque = {
      estado: 'ok' as const,
      periodo: { de: p.periodo.de, ate: p.periodo.ate },
      ...demanda,
      nota: 'Só modelo inequívoco classifica (lista fechada/aliases); ambíguo e texto livre ficam em naoClassificados, sem casamento inventado.',
    }
  }
  return {
    resumo: {
      disponiveisPorModelo: porModelo.map(m => ({
        modelo: m.modelo, modeloCanonico: normalizarModelo(m.modelo).canonico,
        situacao: m.situacao, quantidade: m._count._all,
      })),
      qualidadeCadastro,
    },
    motos: {
      itens: pagina.itens.map(m => ({
        id: m.id, modelo: m.modelo, modeloCanonico: normalizarModelo(m.modelo).canonico,
        marca: m.marca, ano: m.ano, cor: m.cor, versao: m.versao, km: m.km,
        cilindrada: m.cilindrada, precoFaixa: ctx.papel === 'SOCIAL_MEDIA' ? null : faixaMonetaria(m.preco), situacao: m.situacao,
        diasParada: diasEntre(m.entradaEm), destaques: m.destaques, enviosWhatsapp: m.enviosWhatsapp,
        // Foto/vídeo reais da unidade (Oferta): fotoUrl = capa, fotos =
        // galeria, videoUrl = vídeo, só DISPONIVEL e só caminho da
        // própria API, atrás de ESTOQUE_FOTO_PONTE=1 (flag desligada =
        // nenhum campo novo). Preço segue só em faixa; placa nunca sai.
        ...midiaPublicaVitrine(m, m.situacao),
      })),
      temMais: pagina.temMais, proximoCursor: pagina.proximoCursor,
    },
    demandaSemEstoque,
  }
}

// ---------- Relatórios ----------

export async function lerRelatorios(ctx: CtxPonte, p: ParamsPonte) {
  const podeGasto = ctx.papel === 'DONO' || nivelAtende(ctx.permissoes.trafego, 'VER') || nivelAtende(ctx.permissoes.indicadores, 'VER')
  const [funilMensal, metasEtapa, gastoMensal, recomendacoes] = await Promise.all([
    prisma.funilMensal.findMany({ where: { usuarioId: ctx.usuarioId }, orderBy: { mesReferencia: 'desc' }, take: 12, select: { mesReferencia: true, leads: true, abordados: true, negociacao: true, proposta: true } }),
    prisma.metaFunilProLabore.findMany({ where: { usuarioId: ctx.usuarioId }, select: { etapa: true, metaPct: true, tipoMeta: true } }),
    podeGasto ? prisma.gastoAnuncioMensal.findMany({ where: { usuarioId: ctx.usuarioId }, orderBy: { mesReferencia: 'desc' }, take: 12, select: { mesReferencia: true, valor: true } }) : [],
    prisma.recomendacao.groupBy({ by: ['status', 'area'], where: { usuarioId: ctx.usuarioId, criadoEm: { gte: p.periodo.de, lte: p.periodo.ate } }, _count: { _all: true } }),
  ])
  return {
    funilMensal,
    metasEtapa: metasEtapa.map(m => ({ etapa: m.etapa, tipoMeta: m.tipoMeta, metaPercentual: Math.round(m.metaPct * 1000) / 10 })),
    gastoAnuncioMensalFaixa: podeGasto
      ? gastoMensal.map(g => ({ mesReferencia: g.mesReferencia, gastoFaixa: faixaMonetaria(g.valor) }))
      : semDados('Gasto com anúncio fora do seu acesso.'),
    recomendacoesPorStatusArea: recomendacoes.map(r => ({ status: r.status, area: r.area, quantidade: r._count._all })),
  }
}

// ---------- Aba 11: Configurações (não-secretas) ----------

export async function lerConfiguracoes(ctx: CtxPonte) {
  const [param, trafego, social, assistentes, disparoConfig] = await Promise.all([
    prisma.parametroLiquidez.findUnique({
      where: { usuarioId: ctx.usuarioId },
      select: {
        metaMensalPadrao: true, metaFaturamentoAnual: true, metaPostagensSemanais: true, diasLeadParado: true,
        agendaLimiarBomPct: true, agendaLimiarAtencaoPct: true, volumeMinimoDetectores: true,
        jornadaFaltasAtePerda: true, reguaModo: true, atualizadoEm: true,
      },
    }),
    prisma.trafegoConta.findUnique({ where: { usuarioId: ctx.usuarioId }, select: { id: true, ultimaSincronizacaoEm: true } }),
    prisma.socialMediaConta.count({ where: { usuarioId: ctx.usuarioId } }),
    assistentesDoAlvo(ctx, null),
    prisma.disparoConfig.findUnique({ where: { usuarioId: ctx.usuarioId }, select: { id: true, atualizadoEm: true } }),
  ])
  return {
    operacao: param ? {
      metaMensalPadraoFaixa: faixaMonetaria(param.metaMensalPadrao),
      metaFaturamentoAnualFaixa: faixaMonetaria(param.metaFaturamentoAnual),
      metaPostagensSemanais: param.metaPostagensSemanais, diasLeadParado: param.diasLeadParado,
      agendaLimiarBomPct: param.agendaLimiarBomPct, agendaLimiarAtencaoPct: param.agendaLimiarAtencaoPct,
      volumeMinimoDetectores: param.volumeMinimoDetectores, jornadaFaltasAtePerda: param.jornadaFaltasAtePerda,
      reguaModo: param.reguaModo, atualizadoEm: param.atualizadoEm,
      tetosComissao: semDados('Teto de comissão é valor exato de regra interna; para a IA só faixa de resultado no Comercial.'),
    } : semDados('Parâmetros da operação ainda não registrados.'),
    integracoes: {
      trafegoMeta: { configurado: !!trafego, ultimaSincronizacaoEm: trafego?.ultimaSincronizacaoEm ?? null },
      socialInstagram: { configurado: social > 0, contas: social },
      whatsappAssistente: { configurado: assistentes.length > 0, sessoes: assistentes.map(a => ({ status: a.status, ultimoEventoEm: a.ultimoEventoEm })) },
      disparo: { configurado: !!disparoConfig, atualizadoEm: disparoConfig?.atualizadoEm ?? null },
    },
    nota: 'Segredo nunca sai: integração é só configurado sim/não e última sincronização.',
  }
}

// ---------- Resumo: todas as abas acessíveis numa chamada ----------

export async function lerResumo(ctx: CtxPonte, p: ParamsPonte, pessoaId: string | null) {
  const secoes: Record<string, unknown> = {}
  const tentar = async (chave: string, fn: () => Promise<unknown>) => {
    if (!acessoAbaMuse(chave, ctx).disponivel) { secoes[chave] = { disponivel: false, motivo: acessoAbaMuse(chave, ctx).motivo }; return }
    try { secoes[chave] = await fn() } catch { secoes[chave] = semDados('Leitura indisponível agora; tente a aba separada.') }
  }
  if (ctx.papel === 'SOCIAL_MEDIA') {
    const { lerSocialApp } = await import('./musePessoalSocial')
    await tentar('social-app', () => lerSocialApp(ctx, { ...p, limite: Math.min(p.limite, 10) }))
    await tentar('social', () => lerSocial(ctx, { ...p, limite: Math.min(p.limite, 10) }, pessoaId))
    await tentar('estoque', () => lerEstoque(ctx, { ...p, limite: Math.min(p.limite, 10) }))
    return { papel: ctx.papel, escopoDados: ctx.escopoDados, somenteLeitura: false, dadosSomenteLeitura: true, escritasPermitidas: escritasPonteMuse(ctx.papel), openapi: '/pro-labore/muse-pessoal/openapi.json', geradoEm: new Date(), catalogo: '/pro-labore/muse-pessoal/catalogo', secoes }
  }
  await tentar('home', () => lerHome(ctx, p, pessoaId))
  await tentar('painel', () => lerPainel(ctx, p, pessoaId))
  await tentar('crm', () => lerCrm(ctx, { ...p, limite: Math.min(p.limite, 10) }, pessoaId))
  await tentar('atividades', () => lerAtividades(ctx, { ...p, limite: Math.min(p.limite, 10) }, pessoaId))
  await tentar('whatsapp', () => lerWhatsapp(ctx, { ...p, limite: Math.min(p.limite, 10) }, pessoaId))
  await tentar('disparo', () => lerDisparo(ctx, { ...p, limite: Math.min(p.limite, 10) }, pessoaId))
  await tentar('trafego', () => lerTrafego(ctx, p))
  await tentar('social', () => lerSocial(ctx, { ...p, limite: Math.min(p.limite, 10) }, pessoaId))
  await tentar('inteligencia', () => lerInteligencia(ctx, p, pessoaId))
  await tentar('comercial', () => lerComercial(ctx, { ...p, limite: Math.min(p.limite, 10) }, pessoaId))
  await tentar('equipe', () => lerEquipe(ctx, p))
  await tentar('estoque', () => lerEstoque(ctx, { ...p, limite: Math.min(p.limite, 10) }))
  await tentar('relatorios', () => lerRelatorios(ctx, p))
  await tentar('configuracoes', () => lerConfiguracoes(ctx))
  return { papel: ctx.papel, escopoDados: ctx.escopoDados, somenteLeitura: false, dadosSomenteLeitura: true, escritasPermitidas: escritasPonteMuse(ctx.papel), openapi: '/pro-labore/muse-pessoal/openapi.json', geradoEm: new Date(), catalogo: '/pro-labore/muse-pessoal/catalogo', secoes }
}
