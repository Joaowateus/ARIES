// Ponte ARIES <-> Muse pessoal do Social Media (Doutrina v11, 18/12/2026).
// Duas abas, só social: (1) aplicativo SM — produção/pautas, calendário,
// atendimento, desempenho e referências; (2) informações SM do sistema —
// contas da operação, mídias, alcance e conteúdos. A chave relê membro e
// permissões a cada pedido (rotas/proLaboreMusePessoal); aqui, mesmo que o
// banco tenha nível amplo em CRM/vendas/tráfego/etc., a ponte ignora: só
// análise, produção, atendimento e estoque (leitura) valem. Ações só a
// pedido direto da dona (pedidoDona: true), módulo COMPLETO e auditoria na
// rota. Aprovação de pauta continua do gestor; responder conversa usa o
// serviço existente do Atendimento (janela de 24 h da Meta vale).
import { z } from 'zod'
import { prisma } from './prisma'
import { mascararProfundo } from './musePessoal'
import { filtroCursorMuse, mascararNome, niveisPonteSM, paginarMuse } from './musePessoalCatalogo'
export { niveisPonteSM }
import type { ContextoSM, ModuloSM, NivelSM, PermissoesSM } from './smAcesso'
import { COLUNAS, FORMATOS, ORIGENS, PILARES, gerarCodigo, marcarAvisosLidos, notificar, pendenciasParaPublicar } from './smPautas'
import { calendarioDoMes, carregarConfig, diaLocal } from './smCalendario'
import { estadoJanela, responderConversa, tempoRespostaSemana } from './smAtendimento'
import { analisarContaSocialMedia } from './socialMediaResumo'
import { diagnosticoDosReels, filtrarParaOPapel, hierarquiaDasMetricas, sinaisDoPeriodo } from './smDesempenho'
import { painelReferencias } from './smReferencias'
import { buscar } from './smBusca'
import { pedidoDaDona } from './centralUltron'
import type { CtxPonte, ParamsPonte } from './musePessoalLeituras'
import type { ResultadoAcao } from './musePessoalAcoes'

const erro = (status: number, msg: string): ResultadoAcao => ({ ok: false, status, erro: msg })
const semDados = (motivo: string) => ({ estado: 'sem_dados' as const, valor: null, motivo })
const PESO: Record<string, number> = { SEM_ACESSO: 0, LEITURA: 1, COMPLETO: 2 }

export function permissoesPonteSM(ctx: CtxPonte): PermissoesSM {
  return {
    niveis: niveisPonteSM(ctx.smNiveis ?? {}) as Record<ModuloSM, NivelSM>,
    // mostrarValores nunca na ponte; aprovação do gestor vale a do banco.
    regras: { aprovacaoGestor: ctx.smRegras?.aprovacaoGestor ?? true, mostrarValores: false, relatorioSemanal: false, assistenteIA: false },
  }
}

const podeSM = (ctx: CtxPonte, m: ModuloSM, minimo: NivelSM) =>
  ctx.papel === 'DONO' || PESO[permissoesPonteSM(ctx).niveis[m]] >= PESO[minimo]

/** ContextoSM sintético para reusar busca/desempenho já filtrados por papel. */
function contextoSMDaPonte(ctx: CtxPonte): ContextoSM {
  const permissoes = permissoesPonteSM(ctx)
  const nivel = (m: ModuloSM): NivelSM => (ctx.papel === 'DONO' ? 'COMPLETO' : permissoes.niveis[m])
  return {
    usuarioId: ctx.usuarioId, visao: ctx.papel === 'DONO' ? 'GESTOR' : 'SOCIAL_MEDIA',
    verComo: false, somenteLeitura: false, membroId: ctx.smMembroId ?? null, permissoes,
    nivel, pode: (m, minimo) => PESO[nivel(m)] >= PESO[minimo],
  }
}

const SELECT_PAUTA = {
  id: true, titulo: true, pilar: true, formato: true, etapaFunil: true, status: true, ordem: true,
  prazo: true, origem: true, gancho: true, retencao: true, recompensa: true, cta: true, legenda: true,
  agendadoPara: true, codigo: true, trial: true, aprovacao: true, enviadaAprovacaoEm: true, aprovadaEm: true,
  comentarioAprovacao: true, publicacaoStatus: true, publicacaoErro: true, publicadaEm: true, permalink: true,
  criadoPor: true, criadoEm: true, atualizadoEm: true,
  moto: { select: { id: true, modelo: true, marca: true, ano: true, cor: true, situacao: true } },
  midias: { select: { id: true, tipo: true, ordem: true }, orderBy: { ordem: 'asc' as const } },
} as const

type PautaLinha = Awaited<ReturnType<typeof carregarPauta>>
async function carregarPauta(usuarioId: string, id: string) {
  return prisma.smPauta.findFirst({ where: { id, usuarioId }, select: SELECT_PAUTA })
}
const dtoPauta = (p: NonNullable<PautaLinha>) => ({
  ...p,
  pendenciasPublicacao: p.status === 'PUBLICADO' ? [] : pendenciasParaPublicar(p, p.midias),
  urlApp: `/pro-labore/sm/producao?pauta=${p.id}`,
})

// ---------- Aba 1: aplicativo Social Media ----------

export async function lerSocialApp(ctx: CtxPonte, p: ParamsPonte) {
  const u = ctx.usuarioId
  const [porStatus, aguardando, conta] = await Promise.all([
    podeSM(ctx, 'producao', 'LEITURA')
      ? prisma.smPauta.groupBy({ by: ['status'], where: { usuarioId: u }, _count: { _all: true } }) : [],
    podeSM(ctx, 'atendimento', 'LEITURA')
      ? prisma.smConversa.count({ where: { usuarioId: u, aguardandoDesde: { not: null }, status: { not: 'ARQUIVADA' } } }) : null,
    prisma.socialMediaConta.findUnique({
      where: { titular: `dono:${u}` },
      select: { nomeUsuario: true, nomeExibicao: true, seguidores: true, publicacoesTotal: true, ultimaSincronizacaoEm: true },
    }),
  ])
  const proximas = podeSM(ctx, 'producao', 'LEITURA') ? await prisma.smPauta.findMany({
    where: { usuarioId: u, status: { not: 'PUBLICADO' } },
    orderBy: [{ agendadoPara: 'asc' }, { ordem: 'asc' }], take: Math.min(p.limite, 25), select: SELECT_PAUTA,
  }) : []
  return mascararProfundo({
    conta: conta ? { usuario: conta.nomeUsuario, nome: conta.nomeExibicao, seguidores: conta.seguidores, publicacoesTotal: conta.publicacoesTotal, ultimaSincronizacaoEm: conta.ultimaSincronizacaoEm } : semDados('Conta do Instagram da operação não conectada.'),
    producao: podeSM(ctx, 'producao', 'LEITURA') ? {
      porStatus: Object.fromEntries(porStatus.map(x => [x.status, x._count._all])),
      aguardandoAprovacaoGestor: porStatus.find(x => x.status === 'APROVACAO')?._count._all ?? 0,
      proximas: proximas.map(dtoPauta),
    } : semDados('Sem acesso ao módulo Produção.'),
    atendimento: aguardando === null ? semDados('Sem acesso ao módulo Atendimento.') : { aguardandoResposta: aguardando },
    secoes: {
      pautas: '/pro-labore/muse-pessoal/social-app/pautas',
      calendario: '/pro-labore/muse-pessoal/social-app/calendario?mes=AAAA-MM',
      atendimento: '/pro-labore/muse-pessoal/social-app/atendimento',
      desempenho: '/pro-labore/muse-pessoal/social-app/desempenho',
      referencias: '/pro-labore/muse-pessoal/social-app/referencias',
    },
    acoes: 'A pedido direto da dona (pedidoDona: true) e módulo COMPLETO: POST /acoes/social/pautas, /acoes/social/pautas/:id/mover, /acoes/social/pautas/:id/agendar, /acoes/social/conversas/:id/responder.',
  })
}

export async function lerPautasSocial(ctx: CtxPonte, p: ParamsPonte) {
  if (!podeSM(ctx, 'producao', 'LEITURA')) return { erro: 'SEM_MODULO' as const }
  const linhas = await prisma.smPauta.findMany({
    where: {
      usuarioId: ctx.usuarioId,
      ...(p.filtros.status ? { status: p.filtros.status } : {}),
      ...(p.q ? { OR: [{ titulo: { contains: p.q, mode: 'insensitive' as const } }, { codigo: { contains: p.q, mode: 'insensitive' as const } }] } : {}),
      ...filtroCursorMuse(p.cursor),
    } as never,
    orderBy: [{ criadoEm: 'desc' }, { id: 'desc' }], take: p.limite + 1, select: SELECT_PAUTA,
  })
  const pagina = paginarMuse(linhas, p.limite)
  return mascararProfundo({
    itens: pagina.itens.map(dtoPauta), temMais: pagina.temMais, proximoCursor: pagina.proximoCursor,
    colunas: COLUNAS, aprovacaoGestor: permissoesPonteSM(ctx).regras.aprovacaoGestor,
  })
}

export async function lerPautaSocial(ctx: CtxPonte, id: string) {
  if (!podeSM(ctx, 'producao', 'LEITURA')) return { erro: 'SEM_MODULO' as const }
  const pauta = await carregarPauta(ctx.usuarioId, id)
  return pauta ? mascararProfundo(dtoPauta(pauta)) : { erro: 'NAO_ENCONTRADO' as const }
}

export async function lerCalendarioSocial(ctx: CtxPonte, mesPedido: unknown) {
  if (!podeSM(ctx, 'producao', 'LEITURA')) return { erro: 'SEM_MODULO' as const }
  const mes = typeof mesPedido === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesPedido) ? mesPedido : diaLocal(new Date()).slice(0, 7)
  const cal = await calendarioDoMes(ctx.usuarioId, mes, { podeArrastar: podeSM(ctx, 'producao', 'COMPLETO') })
  return mascararProfundo({ ...cal, mes })
}

export async function lerAtendimentoSocial(ctx: CtxPonte, p: ParamsPonte) {
  if (!podeSM(ctx, 'atendimento', 'LEITURA')) return { erro: 'SEM_MODULO' as const }
  const u = ctx.usuarioId
  const [config, conversas, tempoMedioMin] = await Promise.all([
    carregarConfig(u),
    prisma.smConversa.findMany({
      where: { usuarioId: u, status: { not: 'ARQUIVADA' }, ...(p.filtros.status ? { status: p.filtros.status } : {}) },
      orderBy: [{ aguardandoDesde: 'asc' }, { ultimaMsgEm: 'desc' }], take: p.limite,
      select: {
        id: true, canal: true, clienteNome: true, clienteUsuario: true, postTitulo: true, postCode: true,
        motoInteresse: true, status: true, ultimaMsgEm: true, ultimaEntradaEm: true, aguardandoDesde: true,
        mensagens: { orderBy: { enviadaEm: 'desc' }, take: 1, select: { texto: true, direcao: true, enviadaEm: true } },
      },
    }),
    tempoRespostaSemana(u),
  ])
  const agora = new Date()
  return mascararProfundo({
    metaRespostaMin: config.metaRespostaMin, tempoMedioRespostaSemanaMin: tempoMedioMin,
    contadores: {
      aguardando: conversas.filter(c => c.aguardandoDesde).length,
      direct: conversas.filter(c => c.canal !== 'COMENTARIO').length,
      comentarios: conversas.filter(c => c.canal === 'COMENTARIO').length,
    },
    conversas: conversas.map(c => ({
      id: c.id, canal: c.canal, nome: mascararNome(c.clienteNome) ?? (c.clienteUsuario ? `@${c.clienteUsuario}` : 'Cliente'),
      post: { titulo: c.postTitulo, codigo: c.postCode }, motoInteresse: c.motoInteresse, status: c.status,
      ultimaMsgEm: c.ultimaMsgEm, aguardandoDesde: c.aguardandoDesde,
      atrasada: !!c.aguardandoDesde && agora.getTime() - c.aguardandoDesde.getTime() > config.metaRespostaMin * 60_000,
      janela: estadoJanela(c, agora),
      previa: c.mensagens[0]?.texto ?? null, ultimaDirecao: c.mensagens[0]?.direcao ?? null,
      urlApp: `/pro-labore/sm/atendimento?conversa=${c.id}`,
    })),
  })
}

export async function lerConversaSocial(ctx: CtxPonte, id: string) {
  if (!podeSM(ctx, 'atendimento', 'LEITURA')) return { erro: 'SEM_MODULO' as const }
  const c = await prisma.smConversa.findFirst({
    where: { id, usuarioId: ctx.usuarioId },
    select: {
      id: true, canal: true, clienteNome: true, clienteUsuario: true, postTitulo: true, postCode: true,
      motoInteresse: true, status: true, ultimaMsgEm: true, ultimaEntradaEm: true, aguardandoDesde: true,
      mensagens: { orderBy: { enviadaEm: 'asc' }, take: 100, select: { id: true, direcao: true, autor: true, automacao: true, texto: true, enviadaEm: true } },
    },
  })
  if (!c) return { erro: 'NAO_ENCONTRADO' as const }
  return mascararProfundo({
    id: c.id, canal: c.canal, nome: mascararNome(c.clienteNome) ?? (c.clienteUsuario ? `@${c.clienteUsuario}` : 'Cliente'),
    post: { titulo: c.postTitulo, codigo: c.postCode }, motoInteresse: c.motoInteresse, status: c.status,
    ultimaMsgEm: c.ultimaMsgEm, aguardandoDesde: c.aguardandoDesde, janela: estadoJanela(c),
    mensagens: c.mensagens,
  })
}

/** Remove qualquer campo de dinheiro/gasto que escape do filtro por papel. */
function semDinheiro<T>(valor: T): T {
  if (Array.isArray(valor)) return valor.map(v => semDinheiro(v)) as T
  if (valor && typeof valor === 'object' && !(valor instanceof Date)) {
    return Object.fromEntries(Object.entries(valor as Record<string, unknown>)
      .filter(([k]) => !/gasto|valor|preco|receita|custo/i.test(k))
      .map(([k, v]) => [k, semDinheiro(v)])) as T
  }
  return valor
}

export async function lerDesempenhoSocial(ctx: CtxPonte, p: ParamsPonte) {
  if (!podeSM(ctx, 'analise', 'LEITURA')) return { erro: 'SEM_MODULO' as const }
  const u = ctx.usuarioId
  const conta = await prisma.socialMediaConta.findUnique({ where: { titular: `dono:${u}` } })
  if (!conta) return mascararProfundo({ conectado: false, ...semDados('Conta do Instagram da operação não conectada.') })
  const [analise, config] = await Promise.all([
    analisarContaSocialMedia({
      usuarioId: u, conta, vendedorTitular: null,
      inicio: p.filtros.inicio ?? null, fim: p.filtros.fim ?? null, origem: null,
    }),
    carregarConfig(u),
  ])
  const filtrada = filtrarParaOPapel(analise, contextoSMDaPonte(ctx))
  return mascararProfundo(semDinheiro({
    ...filtrada, conectado: true,
    hierarquia: hierarquiaDasMetricas(filtrada).filter(h => !['vendas', 'mql', 'leads'].includes(h.chave)),
    sinais: sinaisDoPeriodo(analise, config),
    reelsDiagnostico: diagnosticoDosReels(analise),
    metas: { metaRetencao: config.metaRetencao, metaPuloPct: config.metaPuloPct, metaEnviosMil: config.metaEnviosMil, metaSalvosMil: config.metaSalvosMil, metaCurtidasPct: config.metaCurtidasPct },
  }))
}

export async function lerReferenciasSocial(ctx: CtxPonte, p: ParamsPonte) {
  if (!podeSM(ctx, 'producao', 'LEITURA')) return { erro: 'SEM_MODULO' as const }
  const painel = await painelReferencias(ctx.usuarioId)
  const limite = Math.min(p.limite, 50)
  return mascararProfundo({
    disponivel: painel.disponivel, conta: painel.conta, hashtagsSemana: painel.hashtagsSemana,
    motos: painel.motos, perfis: painel.perfis,
    posts: painel.posts.slice(0, limite), salvos: painel.salvos.slice(0, limite),
  })
}

// ---------- Aba 2: informações Social Media do sistema ----------

export async function lerSocialSistema(ctx: CtxPonte, p: ParamsPonte) {
  const u = ctx.usuarioId
  // Só a conta da operação (titular dono/empresa), nunca conta pessoal da equipe.
  const contas = await prisma.socialMediaConta.findMany({
    where: { usuarioId: u, OR: [{ titular: `dono:${u}` }, { vendedorId: null }] },
    select: { id: true, nomeUsuario: true, nomeExibicao: true, tipoConexao: true, seguidores: true, publicacoesTotal: true, ultimaSincronizacaoEm: true },
  })
  const contaIds = contas.map(c => c.id)
  const [snapshots, midias, pautas, conversas] = await Promise.all([
    contaIds.length ? prisma.socialMediaSnapshotDiario.findMany({
      where: { contaId: { in: contaIds }, data: { gte: p.periodo.de, lte: p.periodo.ate } },
      orderBy: { data: 'asc' },
      select: { data: true, alcanceContaDia: true, interacoesDia: true, novosSeguidoresDia: true, visitasPerfilDia: true, publicacoesNoDia: true },
    }) : [],
    contaIds.length ? prisma.socialMediaMidia.findMany({
      where: {
        contaId: { in: contaIds }, publicadoEm: { gte: p.periodo.de, lte: p.periodo.ate },
        ...(p.q ? { legenda: { contains: p.q, mode: 'insensitive' as const } } : {}),
      },
      orderBy: [{ publicadoEm: 'desc' }, { id: 'desc' }], take: p.limite + 1,
      select: {
        id: true, instagramMediaId: true, tipo: true, formato: true, legenda: true, urlPermalink: true,
        publicadoEm: true, curtidas: true, comentarios: true, salvamentos: true, compartilhamentos: true,
        alcance: true, impressoes: true, visualizacoes: true, interacoesTotais: true, seguidoresGerados: true,
      },
    }) : [],
    podeSM(ctx, 'producao', 'LEITURA') ? prisma.smPauta.findMany({
      where: { usuarioId: u, ...(p.filtros.status ? { status: p.filtros.status } : {}) },
      orderBy: [{ atualizadoEm: 'desc' }], take: Math.min(p.limite, 50), select: SELECT_PAUTA,
    }) : [],
    podeSM(ctx, 'atendimento', 'LEITURA')
      ? prisma.smConversa.groupBy({ by: ['status'], where: { usuarioId: u }, _count: { _all: true } }) : [],
  ])
  const soma = (f: (s: (typeof snapshots)[number]) => number) => snapshots.reduce((a, s) => a + f(s), 0)
  const pagina = { itens: midias.slice(0, p.limite), temMais: midias.length > p.limite, proximoCursor: null }
  return mascararProfundo({
    contas: contas.map(c => ({
      usuario: c.nomeUsuario, nome: c.nomeExibicao, tipoConexao: c.tipoConexao, seguidores: c.seguidores,
      publicacoesTotal: c.publicacoesTotal, configurado: true, ultimaSincronizacaoEm: c.ultimaSincronizacaoEm,
    })),
    resumo: snapshots.length ? {
      alcance: soma(s => s.alcanceContaDia), interacoes: soma(s => s.interacoesDia),
      novosSeguidores: soma(s => s.novosSeguidoresDia), visitasPerfil: soma(s => s.visitasPerfilDia),
      publicacoes: soma(s => s.publicacoesNoDia), diasSincronizados: snapshots.length,
      serie: snapshots,
    } : semDados('Sem snapshot social sincronizado no período.'),
    midias: {
      itens: pagina.itens.map(m => ({ ...m, legenda: m.legenda?.slice(0, 500) ?? null })),
      temMais: pagina.temMais, proximoCursor: pagina.proximoCursor,
    },
    conteudos: { itens: pautas.map(dtoPauta) },
    conversasSociaisPorStatus: Object.fromEntries(conversas.map(c => [c.status, c._count._all])),
  })
}

/** Busca da ponte para SM: só o índice social do aplicativo (sem CRM/vendas). */
export async function lerBuscaSocial(ctx: CtxPonte, q: string) {
  const r = await buscar(contextoSMDaPonte(ctx), q)
  // Ações de criar pauta/ganchos da paleta não são executáveis pela ponte:
  // ficam só os links do app; criar é POST /acoes/social/pautas a pedido.
  const limpar = (itens: typeof r.posts) => itens.map(i => ({
    id: i.id, titulo: i.titulo, detalhe: i.sub,
    urlApp: i.acao.tipo === 'LINK' ? i.acao.href : '/pro-labore/sm/producao',
  }))
  // Conversa: título é o nome do cliente e detalhe traz a última mensagem —
  // na ponte vai mascarado (P1), sem trecho da conversa.
  const limparConversas = (itens: typeof r.conversas) => itens.map(i => ({
    id: i.id, titulo: mascararNome(i.titulo.replace(/^@/, '')) ?? 'Cliente',
    detalhe: 'Conversa social (abra no Atendimento para ver o conteúdo)',
    urlApp: i.acao.tipo === 'LINK' ? i.acao.href : '/pro-labore/sm/atendimento',
  }))
  return mascararProfundo({
    q, escopo: 'social',
    estoque: limpar(r.estoque), conteudos: limpar(r.posts), conversas: limparConversas(r.conversas),
    total: r.estoque.length + r.posts.length + r.conversas.length,
  })
}

// ---------- Ações sociais a pedido da dona ----------

const textoOpcional = (max: number) => z.string().trim().max(max).nullable().optional()
const pautaSchema = z.object({
  pedidoDona: z.literal(true),
  titulo: z.string().trim().min(3, 'Dê um título à pauta').max(120),
  pilar: z.enum(PILARES), formato: z.enum(FORMATOS),
  status: z.enum(['IDEIA', 'ROTEIRO', 'GRAVACAO', 'EDICAO']).optional(),
  prazo: z.coerce.date().nullable().optional(),
  motoId: z.string().nullable().optional(),
  origem: z.enum(ORIGENS).optional(),
  gancho: textoOpcional(500), retencao: textoOpcional(1000), recompensa: textoOpcional(500),
  cta: textoOpcional(300), legenda: textoOpcional(2200),
  agendadoPara: z.coerce.date().nullable().optional(),
  trial: z.boolean().optional(),
})

function exigePedidoEModulo(ctx: CtxPonte, body: unknown, modulo: ModuloSM): ResultadoAcao | null {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (!pedidoDaDona(b)) return erro(400, 'Ação social só a pedido direto da dona: mande pedidoDona: true depois que ela pedir e confirmar o conteúdo.')
  if (!podeSM(ctx, modulo, 'COMPLETO')) return erro(403, `Seu acesso ao módulo ${modulo} não é COMPLETO. Peça ao gestor para liberar.`)
  return null
}

export async function criarPautaSocialAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  const trava = exigePedidoEModulo(ctx, body, 'producao')
  if (trava) return trava
  const parse = pautaSchema.safeParse(body)
  if (!parse.success) return erro(400, parse.error.issues[0]?.message ?? 'Dados inválidos')
  const d = parse.data
  const moto = d.motoId
    ? await prisma.smMotoEstoque.findFirst({ where: { id: d.motoId, usuarioId: ctx.usuarioId }, select: { id: true, modelo: true } })
    : null
  if (d.motoId && !moto) return erro(400, 'Moto não encontrada no estoque')
  const criada = await prisma.smPauta.create({
    data: {
      usuarioId: ctx.usuarioId, titulo: d.titulo, pilar: d.pilar, formato: d.formato,
      prazo: d.prazo ?? null, motoId: moto?.id ?? null, origem: d.origem ?? 'MANUAL',
      gancho: d.gancho, retencao: d.retencao, recompensa: d.recompensa, cta: d.cta, legenda: d.legenda,
      agendadoPara: d.agendadoPara ?? null, trial: d.trial ?? false,
      checklist: {}, status: d.status ?? 'IDEIA', ordem: Date.now(), criadoPor: 'SOCIAL_MEDIA',
    },
    select: SELECT_PAUTA,
  })
  if (criada.agendadoPara) {
    await prisma.smPauta.update({
      where: { id: criada.id },
      data: { codigo: await gerarCodigo(ctx.usuarioId, { ...criada, agendadoPara: criada.agendadoPara, moto }) },
    })
  }
  const pauta = await carregarPauta(ctx.usuarioId, criada.id)
  return { ok: true, status: 201, dados: { pauta: pauta ? dtoPauta(pauta) : null } }
}

async function moverPauta(ctx: CtxPonte, id: string, destino: string, agendadoPara?: Date | null): Promise<ResultadoAcao> {
  const p = await carregarPauta(ctx.usuarioId, id)
  if (!p) return erro(404, 'Pauta não encontrada')
  if (p.status === 'PUBLICADO') return erro(409, 'Pauta já publicada')
  if (p.publicacaoStatus === 'PROCESSANDO') return erro(409, 'A pauta está sendo publicada agora')
  const regra = permissoesPonteSM(ctx).regras.aprovacaoGestor
  const data: Record<string, unknown> = { status: destino, ordem: Date.now() }
  if (agendadoPara !== undefined) data.agendadoPara = agendadoPara
  const pautaComData = { ...p, agendadoPara: agendadoPara !== undefined ? agendadoPara : p.agendadoPara }
  if (destino === 'APROVACAO') {
    if (!pautaComData.agendadoPara) return erro(409, 'Defina a data e a hora da publicação antes de enviar para aprovação')
    if (regra) Object.assign(data, { aprovacao: 'PENDENTE', enviadaAprovacaoEm: new Date(), aprovadaEm: null, comentarioAprovacao: null })
    else Object.assign(data, { aprovacao: null })
  } else if (destino === 'AGENDADO') {
    const pendencias = pendenciasParaPublicar(pautaComData, p.midias)
    if (pendencias.length) return erro(409, pendencias[0])
    if (regra && p.aprovacao !== 'APROVADA') {
      return erro(409, 'Só vai para Agendado com a aprovação do gestor. Envie para aprovação (status APROVACAO).')
    }
    Object.assign(data, { publicacaoStatus: 'AGUARDANDO', publicacaoTentativas: 0, publicacaoErro: null })
  } else {
    Object.assign(data, { aprovacao: p.aprovacao === 'AJUSTE' ? 'AJUSTE' : null, publicacaoStatus: null, publicacaoContainerId: null })
  }
  await prisma.smPauta.update({ where: { id: p.id }, data: data as never })
  if (pautaComData.agendadoPara) {
    const codigo = await gerarCodigo(ctx.usuarioId, { ...p, agendadoPara: pautaComData.agendadoPara })
    await prisma.smPauta.update({ where: { id: p.id }, data: { codigo } })
  }
  if (destino === 'APROVACAO' && regra) {
    await notificar(ctx.usuarioId, 'GESTOR', 'APROVACAO', `aprovacao:${p.id}`,
      `Pauta para aprovar: ${p.titulo}`, 'Abra a Produção para aprovar ou pedir ajuste.', { pautaId: p.id })
  }
  if (destino !== 'APROVACAO') await marcarAvisosLidos(ctx.usuarioId, `aprovacao:${p.id}`)
  const pauta = await carregarPauta(ctx.usuarioId, p.id)
  return { ok: true, status: 200, dados: { pauta: pauta ? dtoPauta(pauta) : null } }
}

/** Editar conteúdo da pauta (mesma regra da tela: mexeu depois de aprovada, volta para aprovação). */
export async function atualizarPautaSocialAgente(ctx: CtxPonte, id: string, body: unknown): Promise<ResultadoAcao> {
  const trava = exigePedidoEModulo(ctx, body, 'producao')
  if (trava) return trava
  const parse = pautaSchema.omit({ pedidoDona: true }).partial().extend({ pedidoDona: z.literal(true) }).safeParse(body)
  if (!parse.success) return erro(400, parse.error.issues[0]?.message ?? 'Dados inválidos')
  const { pedidoDona: _pd, status: _st, ...d } = parse.data
  if (!Object.keys(d).length) return erro(400, 'Informe ao menos um campo para atualizar')
  const p = await carregarPauta(ctx.usuarioId, id)
  if (!p) return erro(404, 'Pauta não encontrada')
  if (p.status === 'PUBLICADO') return erro(409, 'Pauta já publicada')
  if (p.publicacaoStatus === 'PROCESSANDO') return erro(409, 'A pauta está sendo publicada agora')
  if (d.motoId) {
    const moto = await prisma.smMotoEstoque.findFirst({ where: { id: d.motoId, usuarioId: ctx.usuarioId }, select: { id: true } })
    if (!moto) return erro(400, 'Moto não encontrada no estoque')
  }
  const campos = ['titulo','pilar','formato','prazo','gancho','retencao','recompensa','cta','legenda','agendadoPara','trial','motoId'] as const
  const mudou = campos.some(c => c in d && String((d as Record<string, unknown>)[c] ?? '') !== String((p as unknown as Record<string, unknown>)[c] ?? ''))
  const regra = permissoesPonteSM(ctx).regras.aprovacaoGestor
  const voltaAprovacao = mudou && regra && ctx.papel !== 'DONO' &&
    (p.status === 'AGENDADO' || (p.status === 'APROVACAO' && p.aprovacao === 'APROVADA'))
  await prisma.smPauta.update({
    where: { id: p.id },
    data: {
      ...d,
      ...(voltaAprovacao ? { status: 'APROVACAO', aprovacao: 'PENDENTE', aprovadaEm: null, enviadaAprovacaoEm: new Date(), publicacaoStatus: null } : {}),
    } as never,
  })
  const atual = await carregarPauta(ctx.usuarioId, p.id)
  if (atual?.agendadoPara && ('agendadoPara' in d || 'formato' in d || 'motoId' in d)) {
    const codigo = await gerarCodigo(ctx.usuarioId, { ...atual, agendadoPara: atual.agendadoPara })
    if (codigo !== atual.codigo) await prisma.smPauta.update({ where: { id: p.id }, data: { codigo } })
  }
  if (voltaAprovacao) {
    await notificar(ctx.usuarioId, 'GESTOR', 'APROVACAO', `aprovacao:${p.id}`,
      `Pauta alterada depois de aprovada: ${atual?.titulo ?? p.titulo}`,
      'O conteúdo mudou depois da sua aprovação. Confira de novo antes de ir ao ar.', { pautaId: p.id })
  }
  const pauta = await carregarPauta(ctx.usuarioId, p.id)
  return { ok: true, status: 200, dados: { pauta: pauta ? dtoPauta(pauta) : null } }
}

export async function moverPautaSocialAgente(ctx: CtxPonte, id: string, body: unknown): Promise<ResultadoAcao> {
  const trava = exigePedidoEModulo(ctx, body, 'producao')
  if (trava) return trava
  const parse = z.object({ pedidoDona: z.literal(true), status: z.enum(COLUNAS) }).safeParse(body)
  if (!parse.success) return erro(400, 'Coluna inválida (IDEIA, ROTEIRO, GRAVACAO, EDICAO, APROVACAO ou AGENDADO)')
  return moverPauta(ctx, id, parse.data.status)
}

/** Agendar = definir data/hora e enviar para aprovação (ou Agendado se já aprovada/sem regra). */
export async function agendarPautaSocialAgente(ctx: CtxPonte, id: string, body: unknown): Promise<ResultadoAcao> {
  const trava = exigePedidoEModulo(ctx, body, 'producao')
  if (trava) return trava
  const parse = z.object({ pedidoDona: z.literal(true), agendadoPara: z.coerce.date() }).safeParse(body)
  if (!parse.success) return erro(400, 'Informe agendadoPara (data e hora da publicação)')
  if (parse.data.agendadoPara.getTime() < Date.now() - 60_000) return erro(409, 'A data da publicação já passou')
  const p = await carregarPauta(ctx.usuarioId, id)
  if (!p) return erro(404, 'Pauta não encontrada')
  const regra = permissoesPonteSM(ctx).regras.aprovacaoGestor
  const destino = regra && p.aprovacao !== 'APROVADA' ? 'APROVACAO' : 'AGENDADO'
  return moverPauta(ctx, id, destino, parse.data.agendadoPara)
}

export async function responderConversaSocialAgente(ctx: CtxPonte, id: string, body: unknown): Promise<ResultadoAcao> {
  const trava = exigePedidoEModulo(ctx, body, 'atendimento')
  if (trava) return trava
  const parse = z.object({
    pedidoDona: z.literal(true),
    texto: z.string().trim().min(1, 'Escreva a resposta').max(1000, 'Resposta longa demais (máx. 1.000 caracteres)'),
  }).safeParse(body)
  if (!parse.success) return erro(400, parse.error.issues[0]?.message ?? 'Dados inválidos')
  const conversa = await prisma.smConversa.findFirst({ where: { id, usuarioId: ctx.usuarioId } })
  if (!conversa) return erro(404, 'Conversa não encontrada')
  if (conversa.status === 'ARQUIVADA') return erro(409, 'Conversa arquivada')
  try {
    await responderConversa(conversa, parse.data.texto)
  } catch (e) {
    return erro(409, e instanceof Error ? e.message : 'Falha ao enviar')
  }
  return { ok: true, status: 200, dados: { ok: true, conversaId: id, canal: conversa.canal } }
}
