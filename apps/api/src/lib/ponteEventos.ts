// Tempo real da ponte (Doutrina ARIES v14): outbox de eventos com sequência,
// recibos monotônicos, histórico paginado integral da conversa, prévia
// temporária da mídia da conversa e estado da transcrição de áudio.
//
// O outbox (pro_labore_ponte_eventos) é alimentado por triggers do banco
// (migration v14): mensagem nova, recibo, mídia, transcrição, diretiva e
// mensagem entre agentes entram com sequência crescente, qualquer que seja
// o caminho de escrita. O agente lê em GET /eventos?desde=<sequência> com
// long-poll (esperaSegundos até 25) e retoma de onde parou sem perder —
// lacunas de sequência (rollback de transação) são normais e inofensivas.
// Limite honesto: o servidor não acorda agente parado; quem está ativo em
// long-poll recebe na hora, e a consulta periódica reconcilia o resto.
import { prisma } from './prisma'
import { permissoesEfetivas } from './acessos'
import { nivelAtende } from './acessos'
import { arquivoDaMidia } from './assistenteMidia'
import {
  tokenPreviaConversa, verificarTokenPreviaConversa,
} from './musePessoalPreviaMidia'
import type { CtxPonte } from './musePessoalLeituras'
import { avancarRecibo, normalizarRecibo } from './ponteEventosRegras'
export * from './ponteEventosRegras'

/**
 * Aplica recibos vindos do webhook (MESSAGES_UPDATE) às mensagens da
 * conversa. Só avança; o trigger do banco emite o evento WHATSAPP_RECIBO.
 */
export async function aplicarRecibosConversa(
  itens: Array<{ providerId: string; status: string; instanteMs?: number | null }>,
): Promise<number> {
  let n = 0
  for (const it of itens) {
    const novo = normalizarRecibo(it.status)
    if (!novo || !it.providerId) continue
    const m = await prisma.assistenteMensagem.findUnique({
      where: { providerId: it.providerId },
      select: { id: true, reciboStatus: true },
    }).catch(() => null)
    if (!m) continue
    const avanco = avancarRecibo(m.reciboStatus, novo)
    if (!avanco) continue
    const quando = it.instanteMs ? new Date(it.instanteMs) : new Date()
    // updateMany com o estado lido: recibo concorrente mais avançado não regride.
    const r = await prisma.assistenteMensagem.updateMany({
      where: { id: m.id, reciboStatus: m.reciboStatus },
      data: { reciboStatus: avanco, reciboEm: quando },
    }).catch(() => ({ count: 0 }))
    n += r.count
  }
  return n
}

// ---------- Escopo dos eventos ----------
/** Filtro Prisma equivalente a eventoVisivel (a leitura já sai recortada). */
function filtroEventos(ctx: CtxPonte, somenteCentral = false) {
  if (ctx.papel === 'SOCIAL_MEDIA') {
    return { pessoaAlvo: ctx.pessoaChave, tipo: { in: ['DIRETIVA_NOVA', 'MENSAGEM_AGENTE_NOVA'] } }
  }
  if (somenteCentral) {
    // Sem módulo assistente: só Central (gestão vê a Central inteira).
    return ctx.escopoDados === 'EQUIPE'
      ? { tipo: { in: ['DIRETIVA_NOVA', 'MENSAGEM_AGENTE_NOVA'] } }
      : { pessoaAlvo: ctx.pessoaChave, tipo: { in: ['DIRETIVA_NOVA', 'MENSAGEM_AGENTE_NOVA'] } }
  }
  if (ctx.escopoDados === 'EQUIPE') return {}
  return { pessoaAlvo: ctx.pessoaChave }
}

export interface PaginaEventos {
  eventos: Array<Record<string, unknown>>
  /** Maior sequência devolvida (ou a pedida, se nada novo): retome daqui. */
  ultimaSequencia: number
  temMais: boolean
  aguardouSegundos: number
}

async function buscarEventos(ctx: CtxPonte, desde: bigint, limite: number, somenteCentral = false) {
  const linhas = await prisma.ponteEvento.findMany({
    where: { usuarioId: ctx.usuarioId, sequencia: { gt: desde }, ...filtroEventos(ctx, somenteCentral) },
    orderBy: { sequencia: 'asc' },
    take: limite + 1,
    select: {
      sequencia: true, tipo: true, pessoaAlvo: true, conversaId: true, mensagemId: true,
      midiaId: true, diretivaId: true, mensagemAgenteId: true, dados: true, criadoEm: true,
    },
  })
  return linhas
}

/**
 * Eventos depois de `desde`, com long-poll opcional: sem nada novo, espera
 * até esperaSegundos (teto 25) conferindo a cada ~700ms e devolve assim que
 * algo chega. Retomada por sequência: nada se perde entre consultas.
 */
export async function lerEventosPonte(
  ctx: CtxPonte,
  opcoes: { desde?: number; limite?: number; esperaSegundos?: number; somenteCentral?: boolean },
): Promise<PaginaEventos> {
  const desde = BigInt(Math.max(0, Math.floor(opcoes.desde ?? 0)))
  const limite = Math.min(200, Math.max(1, Math.floor(opcoes.limite ?? 50)))
  const esperaMs = Math.min(25, Math.max(0, opcoes.esperaSegundos ?? 0)) * 1000
  const inicio = Date.now()
  let linhas = await buscarEventos(ctx, desde, limite, opcoes.somenteCentral)
  while (!linhas.length && Date.now() - inicio < esperaMs) {
    await new Promise(r => setTimeout(r, Math.min(700, esperaMs - (Date.now() - inicio))))
    linhas = await buscarEventos(ctx, desde, limite, opcoes.somenteCentral)
  }
  const temMais = linhas.length > limite
  const pagina = temMais ? linhas.slice(0, limite) : linhas
  const eventos = pagina.map(e => ({
    sequencia: Number(e.sequencia),
    tipo: e.tipo,
    pessoaAlvo: e.pessoaAlvo,
    conversaId: e.conversaId,
    mensagemId: e.mensagemId,
    midiaId: e.midiaId,
    diretivaId: e.diretivaId,
    mensagemAgenteId: e.mensagemAgenteId,
    dados: e.dados,
    criadoEm: e.criadoEm,
    // Atalhos de leitura para o agente agir sem montar URL.
    ...(e.conversaId ? { conversaEm: `/pro-labore/muse-pessoal/whatsapp/conversas/${e.conversaId}/mensagens` } : {}),
    ...(e.tipo === 'DIRETIVA_NOVA' ? { diretivasEm: '/pro-labore/muse-pessoal/diretivas/pendentes' } : {}),
    ...(e.tipo === 'MENSAGEM_AGENTE_NOVA' ? { mensagensEm: '/pro-labore/muse-pessoal/mensagens' } : {}),
  }))
  return {
    eventos,
    ultimaSequencia: pagina.length ? Number(pagina[pagina.length - 1].sequencia) : Number(desde),
    temMais,
    aguardouSegundos: Math.round((Date.now() - inicio) / 100) / 10,
  }
}

/** Sequência atual da loja (para o agente começar do agora, sem replay). */
export async function sequenciaAtualPonte(usuarioId: string): Promise<number> {
  const ultima = await prisma.ponteEvento.findFirst({
    where: { usuarioId }, orderBy: { sequencia: 'desc' }, select: { sequencia: true },
  }).catch(() => null)
  return ultima ? Number(ultima.sequencia) : 0
}

// ---------- Prévia temporária da mídia da conversa ----------
export type ResultadoPreviaConversa =
  | { ok: true; tipo: 'arquivo'; mime: string; nome: string; dados: Buffer; pessoa: string }
  | { ok: false; status: number; erro: string }

/** Emite a URL de prévia (15 min) de uma mídia da conversa para a dona. */
export function previaUrlConversa(
  origem: string,
  dados: { usuarioId: string; midiaId: string; conversaId: string; pessoa: string },
): { previaUrl: string; previaExpiraEm: string } | null {
  const t = tokenPreviaConversa(dados)
  if (!t) return null
  return {
    previaUrl: `${origem}/pro-labore/muse-pessoal/whatsapp/midias/${dados.midiaId}/previa?token=${t.token}`,
    previaExpiraEm: t.expiraEm.toISOString(),
  }
}

/**
 * Abre a prévia pelo token, revalidando tudo a cada abertura (igual à
 * biblioteca v9): assinatura/prazo, pessoa ativa com módulo assistente,
 * mídia da loja do token e carteira — vendedora só a própria conversa;
 * gestão conforme o papel. Outra pessoa/carteira = 404 sem revelar.
 */
export async function abrirPreviaConversa(midiaId: string, token: unknown): Promise<ResultadoPreviaConversa> {
  const negado: ResultadoPreviaConversa = { ok: false, status: 404, erro: 'Prévia não encontrada ou vencida. Peça ao agente para abrir o histórico de novo.' }
  const carga = verificarTokenPreviaConversa(token, midiaId)
  if (!carga) return negado
  const midia = await prisma.assistenteMidia.findFirst({
    where: { id: midiaId, usuarioId: carga.u },
    select: {
      id: true, tipo: true, mime: true, nomeArquivo: true, mensagemId: true,
      mensagem: {
        select: {
          conversaId: true,
          conversa: { select: { assistente: { select: { vendedorId: true, vendedor: { select: { usuarioId: true } } } } } },
        },
      },
    },
  }).catch(() => null)
  if (!midia || midia.mensagem.conversaId !== carga.cv) return negado
  const donoCarteira = midia.mensagem.conversa.assistente.vendedorId
  if (midia.mensagem.conversa.assistente.vendedor.usuarioId !== carga.u) return negado
  if (carga.p !== 'EQUIPE') {
    const v = await prisma.vendedor.findFirst({
      where: { id: carga.p, usuarioId: carga.u },
      select: { ativo: true, papel: true, permissoes: true },
    }).catch(() => null)
    if (!v?.ativo) return negado
    const papel = v.papel === 'SUPERVISOR' ? 'SUPERVISOR' : 'VENDEDOR'
    const permissoes = permissoesEfetivas(papel, v.permissoes)
    if (!nivelAtende(permissoes.assistente, 'VER')) return negado
    // Carteira: vendedora só a própria; supervisor (gestão) a da equipe.
    if (papel !== 'SUPERVISOR' && donoCarteira !== carga.p) return negado
  }
  const arquivo = await arquivoDaMidia(midia.mensagemId).catch(() => null)
  if (!arquivo) return negado
  if (arquivo.status !== 'OK') {
    return { ok: false, status: 409, erro: arquivo.status === 'PENDENTE' ? 'A mídia ainda está baixando. Tente de novo em instantes.' : 'Esta mídia não está mais disponível para baixar.' }
  }
  const ext = (arquivo.mime.split('/')[1] ?? 'bin').replace(/[^a-z0-9]/gi, '') || 'bin'
  return {
    ok: true, tipo: 'arquivo', mime: arquivo.mime,
    nome: midia.nomeArquivo || `${midia.tipo.toLowerCase()}-${midia.id}.${ext}`,
    dados: arquivo.dados, pessoa: carga.p,
  }
}
