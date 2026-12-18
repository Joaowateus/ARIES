// Ações comerciais do agente pessoal (Doutrina ARIES v8/v9, decisão do João,
// 18/12/2026): a trava de envio caiu. A pedido direto da dona, o agente
// manda WhatsApp comercial (texto, imagem, vídeo, áudio, documento da
// biblioteca), liga cadência e cria/inicia disparo — sempre pelos serviços
// que já existem (assistente/Evolution, cadência do CRM, motor do Disparo),
// com o escopo do papel da chave, opt-out, limites anti-ban do Disparo e
// auditoria. Diretiva da Central sozinha não é pedido da dona: quem pede é
// a pessoa, na conversa com o agente dela (campo pedidoDona).
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { nivelAtende, permissoesEfetivas } from './acessos'
import { enviarMidia, enviarTexto } from './whatsappEvolution'
import { situacaoDe } from './disparo/autorizacao'
import { arquivoParaEnvio, listarMidias } from './disparo/midias'
import { configDaLoja, evento, prepararCampanha, transicionar } from './disparo/motor'
import { leitorDoPapel, type DefinicaoPublico } from './disparo/publico'
import { FINALIDADES, TIPOS_PASSO, normalizarTelefone, renderizar, type Conteudo } from './disparo/regras'
import { aplicarCadencia } from './assistenteCadenciaCrm'
import type { CtxPonte } from './musePessoalLeituras'
import { pedidoDaDona, validarWhatsappAgente } from './centralUltron'
import { lerDoBlob, linkTemporario } from './armazenamento'
import {
  PREVIA_MIDIA_SEGUNDOS, previaMidiaDisponivel, segundosRestantesPrevia,
  tokenPreviaMidia, verificarTokenPreviaMidia,
} from './musePessoalPreviaMidia'

export interface ResultadoAcao { ok: boolean; status: number; erro?: string; dados?: Record<string, unknown> }
const erro = (status: number, msg: string): ResultadoAcao => ({ ok: false, status, erro: msg })
const gestao = (ctx: CtxPonte) => ctx.papel === 'DONO' || ctx.papel === 'SUPERVISOR'

/** Módulo EDITAR é a trava que resta: vale o papel atual da chave. */
export function podeAgir(ctx: CtxPonte, modulo: string): boolean {
  return ctx.papel === 'DONO' || nivelAtende(ctx.permissoes[modulo], 'EDITAR')
}

const textoLimpo = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

const TIPO_EVOLUTION: Record<string, 'image' | 'video' | 'audio' | 'document'> = {
  IMAGEM: 'image', VIDEO: 'video', AUDIO: 'audio', DOCUMENTO: 'document',
}

/**
 * WhatsApp comercial individual pelo número da própria pessoa (assistente
 * dela), para lead/conversa da carteira dela (gestão: da loja). Opt-out
 * REVOGADO/BLOQUEADO barra; conversa com followParado PEDIU_PARAR barra.
 * Mídia sai da biblioteca do Disparo (imagem/vídeo/áudio/documento).
 */
export async function enviarWhatsappAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'assistente')) return erro(403, 'Seu acesso ao Assistente é só para ver. Peça ao gestor para liberar a edição.')
  const v = validarWhatsappAgente(body)
  if (!v.ok) return erro(400, v.erro)
  const { leadId, conversaId, texto, midiaId, legenda } = v.dados

  // Conversa alvo: a informada, ou a conversa do lead. Escopo: vendedor só
  // a conversa do próprio assistente; gestão, qualquer uma da loja.
  const conversa = await prisma.assistenteConversa.findFirst({
    where: {
      ...(conversaId ? { id: conversaId } : { leadId: leadId! }),
      assistente: { vendedor: { usuarioId: ctx.usuarioId, ...(gestao(ctx) ? {} : { id: ctx.vendedorId ?? '__nenhum__' }) } },
    },
    orderBy: { ultimaMensagemEm: 'desc' },
    select: {
      id: true, tipo: true, status: true, numeroContato: true, jid: true, leadId: true, followParado: true,
      assistente: { select: { id: true, instancia: true, status: true, vendedorId: true } },
    },
  })
  if (!conversa) return erro(404, 'Conversa não encontrada no seu acesso. O cliente precisa já ter conversa no seu WhatsApp comercial (ou o lead é de outra carteira).')
  if (conversa.followParado === 'PEDIU_PARAR') return erro(403, 'Este cliente pediu para parar as mensagens.')
  const { assistente } = conversa
  if (!assistente.instancia || assistente.status !== 'CONECTADO') return erro(409, 'O WhatsApp comercial não está conectado agora.')

  const telefone = normalizarTelefone(conversa.numeroContato) ?? conversa.numeroContato.replace(/\D/g, '')
  const situacao = await situacaoDe(ctx.usuarioId, telefone).catch(() => null)
  if (situacao && situacao.situacao !== 'AUTORIZADO') {
    return erro(403, situacao.situacao === 'BLOQUEADO' ? 'Contato bloqueado: não recebe mensagem.' : 'Contato pediu para não receber (opt-out).')
  }

  // Anti-ban do envio individual: teto por pessoa/hora pela auditoria da
  // ponte (o Disparo tem os limites próprios, mais largos, no motor).
  const ultimaHora = await prisma.musePessoalAuditoria.count({
    where: { usuarioId: ctx.usuarioId, pessoa: ctx.pessoaChave, rota: 'acoes/whatsapp', resultado: 'ENVIADO', criadoEm: { gte: new Date(Date.now() - 3600e3) } },
  }).catch(() => 0)
  if (ultimaHora >= 90) return erro(429, 'Limite de envio individual da hora atingido (90/hora, mesmo teto do Disparo). Aguarde ou use um disparo.')

  let midia: { tipo: string; nome: string } | null = null
  let arquivo: Awaited<ReturnType<typeof arquivoParaEnvio>> = null
  if (midiaId) {
    const m = await prisma.disparoMidia.findFirst({
      where: { id: midiaId, usuarioId: ctx.usuarioId, arquivadoEm: null, status: 'PRONTA' },
      select: { tipo: true, nome: true },
    })
    if (!m || !TIPO_EVOLUTION[m.tipo]) return erro(404, 'Mídia não encontrada na biblioteca comercial (ou ainda não está pronta).')
    arquivo = await arquivoParaEnvio(midiaId)
    if (!arquivo) return erro(409, 'Não consegui ler o arquivo da mídia agora.')
    midia = m
  }

  const destino = conversa.jid ?? conversa.numeroContato
  const corpo = legenda ?? texto ?? ''
  const registro = await prisma.assistenteMensagem.create({
    data: {
      conversaId: conversa.id, remetente: 'VENDEDOR',
      texto: midia ? (corpo || `[${midia.tipo.toLowerCase()}: ${midia.nome}]`) : texto!,
      origem: 'AGENTE_PESSOAL', pessoaId: ctx.vendedorId,
    },
  })
  try {
    const digitando = Math.min(4000, 800 + corpo.length * 25)
    const providerId = midia && arquivo
      ? await enviarMidia(assistente.instancia, destino, { tipo: TIPO_EVOLUTION[midia.tipo], mime: arquivo.mime, dados: arquivo.dados, url: arquivo.url, nomeArquivo: arquivo.nomeArquivo }, corpo, digitando)
      : await enviarTexto(assistente.instancia, destino, texto!, digitando)
    if (providerId) await prisma.assistenteMensagem.update({ where: { id: registro.id }, data: { providerId } }).catch(() => undefined)
    // Texto + mídia juntos: a mídia leva a legenda; texto extra vai em seguida.
    if (midia && texto && legenda) await enviarTexto(assistente.instancia, destino, texto, digitando).catch(() => undefined)
  } catch (e) {
    await prisma.assistenteMensagem.delete({ where: { id: registro.id } }).catch(() => undefined)
    return erro(502, `WhatsApp não aceitou o envio: ${e instanceof Error ? e.message.slice(0, 200) : 'erro desconhecido'}`)
  }
  const agora = new Date()
  await prisma.assistenteConversa.update({
    where: { id: conversa.id },
    data: { ultimaMensagemEm: agora, ...(conversa.tipo === 'LEAD' && (conversa.status === 'ATIVA' || conversa.status === 'AGUARDANDO_VENDEDOR') ? { status: 'ASSUMIDA', assumidaEm: agora } : {}) },
  }).catch(() => undefined)
  return { ok: true, status: 201, dados: { enviado: true, conversaId: conversa.id, leadId: conversa.leadId, mensagemId: registro.id, tipo: midia ? midia.tipo : 'TEXTO' } }
}

/**
 * Biblioteca comercial para o agente escolher imagem/vídeo/áudio/documento
 * e MOSTRAR a prévia à dona antes de enviar (Doutrina v9): cada mídia traz
 * `previaUrl` (e `capaPreviaUrl` no vídeo com capa), link temporário de
 * 15 minutos, de uma mídia só, amarrado à pessoa da chave — sem chave
 * pessoal, sem endereço do armazenamento, sem segredo. Vencido o prazo,
 * listar de novo emite outro. O link é para a dona ver, nunca para o
 * cliente: ao cliente vai o arquivo pelo envio (midiaId), não o link.
 * Sem segredo de assinatura no servidor, a prévia cai para o link
 * assinado do Supabase Storage com o mesmo prazo curto.
 */
export async function listarMidiasAgente(ctx: CtxPonte, origem = ''): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'disparo') && !podeAgir(ctx, 'assistente')) return erro(403, 'Seu acesso não inclui a biblioteca comercial.')
  const comToken = previaMidiaDisponivel()
  const midias = await listarMidias(ctx.usuarioId, comToken ? null : PREVIA_MIDIA_SEGUNDOS)
  const base = origem.replace(/\/+$/, '')
  let previaExpiraEm: Date | null = null
  const lista = midias.map(m => {
    let previaUrl: string | null = comToken ? null : m.arquivoUrl
    let capaPreviaUrl: string | null = comToken ? null : m.capaUrl
    if (comToken) {
      const t = tokenPreviaMidia({ usuarioId: ctx.usuarioId, midiaId: m.id, pessoa: ctx.pessoaChave })
      if (t) {
        previaUrl = `${base}/pro-labore/muse-pessoal/acoes/midias/${m.id}/previa?token=${t.token}`
        previaExpiraEm = t.expiraEm
      }
      if (m.temCapa) {
        const tc = tokenPreviaMidia({ usuarioId: ctx.usuarioId, midiaId: m.id, pessoa: ctx.pessoaChave, capa: true })
        if (tc) capaPreviaUrl = `${base}/pro-labore/muse-pessoal/acoes/midias/${m.id}/previa?token=${tc.token}`
      }
    }
    return {
      id: m.id, nome: m.nome, tipo: m.tipo, mime: m.mime, tamanho: m.tamanho, legenda: m.legenda,
      largura: m.largura, altura: m.altura, duracaoSeg: m.duracaoSeg,
      previaUrl, capaPreviaUrl,
    }
  })
  if (!comToken && lista.some(m => m.previaUrl)) {
    previaExpiraEm = new Date(Date.now() + PREVIA_MIDIA_SEGUNDOS * 1000)
  }
  return {
    ok: true, status: 200,
    dados: {
      midias: lista,
      previaExpiraEm: previaExpiraEm?.toISOString() ?? null,
      previaValidadeSegundos: PREVIA_MIDIA_SEGUNDOS,
      comoUsarPrevia: 'Mostre previaUrl (e capaPreviaUrl, se houver) à dona para ela ver o arquivo antes de aprovar o envio. O link vence em 15 minutos; vencido, liste a biblioteca de novo. Nunca mande o link de prévia ao cliente: ao cliente vai o arquivo pelo envio com midiaId.',
    },
  }
}

export type ResultadoPrevia =
  | { ok: true; tipo: 'redirecionar'; url: string; pessoa: string }
  | { ok: true; tipo: 'arquivo'; mime: string; nome: string; dados: Buffer; pessoa: string }
  | { ok: false; status: number; erro: string }

/**
 * Abre a prévia pelo token temporário (a dona toca no link, sem chave).
 * Recheck completo a cada abertura: assinatura e prazo do token, mídia
 * pronta e não arquivada na loja do token, pessoa ainda ativa e com
 * EDITAR em disparo/assistente (dono = EQUIPE). Arquivo no Supabase
 * redireciona para link assinado com o tempo que resta do token; Blob
 * (privado ou público) e banco são servidos pela API, sem expor o
 * endereço permanente do armazenamento.
 */
export async function abrirPreviaMidia(midiaId: string, token: unknown): Promise<ResultadoPrevia> {
  const carga = verificarTokenPreviaMidia(token, midiaId)
  if (!carga) return { ok: false, status: 404, erro: 'Prévia não encontrada ou vencida. Peça ao agente para listar a biblioteca de novo.' }
  if (carga.p !== 'EQUIPE') {
    const v = await prisma.vendedor.findFirst({
      where: { id: carga.p, usuarioId: carga.u },
      select: { ativo: true, papel: true, permissoes: true },
    }).catch(() => null)
    const papel = v?.papel === 'SUPERVISOR' ? 'SUPERVISOR' : 'VENDEDOR'
    const permissoes = v ? permissoesEfetivas(papel, v.permissoes) : {}
    if (!v?.ativo || (!nivelAtende(permissoes.disparo, 'EDITAR') && !nivelAtende(permissoes.assistente, 'EDITAR'))) {
      return { ok: false, status: 404, erro: 'Prévia não encontrada ou vencida. Peça ao agente para listar a biblioteca de novo.' }
    }
  }
  const m = await prisma.disparoMidia.findFirst({
    where: { id: midiaId, usuarioId: carga.u, arquivadoEm: null, status: 'PRONTA' },
    select: {
      nome: true, mime: true, blobUrl: true, blobAcesso: true,
      capaMime: true, capaBlobUrl: true, capaBlobAcesso: true,
    },
  }).catch(() => null)
  if (!m) return { ok: false, status: 404, erro: 'Prévia não encontrada ou vencida. Peça ao agente para listar a biblioteca de novo.' }
  const capa = carga.c === 1
  const mime = capa ? m.capaMime : m.mime
  const blobUrl = capa ? m.capaBlobUrl : m.blobUrl
  const blobAcesso = capa ? m.capaBlobAcesso : m.blobAcesso
  if (!mime) return { ok: false, status: 404, erro: 'Esta mídia não tem capa.' }
  if (blobUrl && (blobAcesso === 'supabase' || blobUrl.startsWith('supabase://'))) {
    const url = await linkTemporario(blobUrl, segundosRestantesPrevia(carga)).catch(() => null)
    if (url) return { ok: true, tipo: 'redirecionar', url, pessoa: carga.p }
    // Storage recusou assinar: tenta servir os bytes pela API abaixo.
  }
  let dados: Buffer | null = null
  if (blobUrl) dados = await lerDoBlob(blobUrl, blobAcesso).catch(() => null)
  if (!dados) {
    const linha = await prisma.disparoMidia.findUnique({
      where: { id: midiaId },
      select: capa ? { capaDados: true } : { dados: true },
    }).catch(() => null) as { dados?: Buffer | Uint8Array | null; capaDados?: Buffer | Uint8Array | null } | null
    const bruto = capa ? linha?.capaDados : linha?.dados
    dados = bruto ? Buffer.from(bruto) : null
  }
  if (!dados?.length) return { ok: false, status: 502, erro: 'Não consegui ler o arquivo agora. Tente de novo em instantes.' }
  return { ok: true, tipo: 'arquivo', mime, nome: capa ? `capa-${m.nome}` : m.nome, dados, pessoa: carga.p }
}

/** Cadência de follow nos leads da própria carteira, a pedido da dona. */
export async function aplicarCadenciaAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'assistente') && !podeAgir(ctx, 'crm')) return erro(403, 'Seu acesso não permite ligar cadência.')
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (!pedidoDaDona(b)) return erro(400, 'Cadência só a pedido direto da dona: mande pedidoDona: true.')
  const leadIds = Array.isArray(b.leadIds) ? b.leadIds.filter((x): x is string => typeof x === 'string').slice(0, 200) : []
  const cadenciaId = textoLimpo(b.cadenciaId, 60) ?? 'leve'
  if (!leadIds.length) return erro(400, 'Informe leadIds (da sua carteira).')
  const escopo = gestao(ctx) ? {} : { vendedorId: ctx.vendedorId ?? '__nenhum__' }
  try {
    const resultados = await aplicarCadencia(ctx.usuarioId, leadIds, cadenciaId, {
      autor: { id: ctx.vendedorId, nome: 'Agente pessoal' }, escopo,
    })
    return { ok: true, status: 200, dados: { cadenciaId, resultados } }
  } catch (e) {
    return erro(400, e instanceof Error ? e.message : 'Cadência não aplicada.')
  }
}

function validarConteudoAgente(conteudo: Conteudo): string | null {
  if (!conteudo || !Array.isArray(conteudo.passos) || conteudo.passos.length < 1 || conteudo.passos.length > 10) return 'Conteúdo precisa de 1 a 10 passos.'
  for (const [i, p] of conteudo.passos.entries()) {
    if (!(TIPOS_PASSO as readonly string[]).includes(p.tipo)) return `Passo ${i + 1}: tipo inválido.`
    if (p.tipo === 'TEXTO' && !p.texto?.trim()) return `A mensagem ${i + 1} está sem texto.`
    if (p.tipo !== 'TEXTO' && !p.midiaId) return `A mensagem ${i + 1} precisa de um arquivo da biblioteca (midiaId).`
    const r = renderizar(p.texto ?? '', {}, conteudo.fallbacks ?? {})
    if (r.desconhecidas.length) return `Variável desconhecida na mensagem ${i + 1}: ${r.desconhecidas.map(x => `{{${x}}}`).join(', ')}`
  }
  return null
}

/**
 * Disparo a pedido da dona: cria a campanha dela (público no escopo do
 * papel, remetente o número dela salvo gestão), prepara o público pelo
 * motor (opt-out, autorização, limites anti-ban e janela valem lá) e, se
 * iniciar, põe na fila. Se a loja exige aprovação e ela não é gestão, a
 * campanha para em NEEDS_REVIEW como na tela.
 */
export async function criarDisparoAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'disparo')) return erro(403, 'Seu acesso ao Disparo é só para ver. Peça ao gestor para liberar a edição.')
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (!pedidoDaDona(b)) return erro(400, 'Disparo só a pedido direto da dona: mande pedidoDona: true depois que ela pedir e confirmar público e conteúdo.')
  const nome = textoLimpo(b.nome, 120)
  if (!nome || nome.length < 2) return erro(400, 'Informe o nome da campanha.')
  const finalidade = typeof b.finalidade === 'string' ? b.finalidade.toUpperCase() : 'MARKETING'
  if (!(FINALIDADES as readonly string[]).includes(finalidade)) return erro(400, 'Finalidade deve ser MARKETING, OPERACIONAL ou RELACIONAMENTO.')
  const publico = b.publico as DefinicaoPublico | undefined
  if (!publico || typeof publico.base !== 'string') return erro(400, 'Informe o público (base LEADS/CLIENTES/CONTATARAM/TODOS e filtros), como na tela do Disparo.')
  if (publico.base.startsWith('INSTAGRAM')) return erro(400, 'Pela ponte o disparo é WhatsApp; Instagram continua na tela do Disparo.')
  const conteudo = b.conteudo as Conteudo | undefined
  const erroConteudo = conteudo ? validarConteudoAgente(conteudo) : 'Informe o conteúdo (passos de texto/mídia).'
  if (erroConteudo) return erro(400, erroConteudo)

  // Remetente: o número da própria pessoa; gestão pode indicar outro da loja.
  const assistente = await prisma.assistenteComercial.findFirst({
    where: {
      vendedor: { usuarioId: ctx.usuarioId },
      ...(typeof b.assistenteId === 'string' && b.assistenteId
        ? { id: b.assistenteId, ...(gestao(ctx) ? {} : { vendedorId: ctx.vendedorId ?? '__nenhum__' }) }
        : { vendedorId: ctx.vendedorId ?? '__nenhum__' }),
    },
    select: { id: true, status: true },
  })
  if (!assistente) return erro(403, 'Você não pode enviar por esse número (ou seu WhatsApp comercial não está cadastrado).')

  const nomeAutor = 'Agente pessoal'
  const campanha = await prisma.disparoCampanha.create({
    data: {
      usuarioId: ctx.usuarioId, nome, finalidade, canal: 'WHATSAPP', assistenteId: assistente.id,
      publico: publico as unknown as Prisma.InputJsonValue,
      conteudo: conteudo as unknown as Prisma.InputJsonValue,
      config: (b.config && typeof b.config === 'object' ? b.config : {}) as Prisma.InputJsonValue,
      agendadaPara: typeof b.agendadaPara === 'string' ? new Date(b.agendadaPara) : null,
      responsavelId: ctx.vendedorId, responsavelNome: nomeAutor, criadoPorId: ctx.vendedorId, criadoPorNome: nomeAutor,
      versoes: { create: { versao: 1, nome, publico: publico as unknown as Prisma.InputJsonValue, conteudo: conteudo as unknown as Prisma.InputJsonValue, config: {} as Prisma.InputJsonValue, autorNome: nomeAutor, motivo: 'Criada pelo agente pessoal a pedido da dona' } },
    },
    select: { id: true, status: true },
  })
  await evento({ usuarioId: ctx.usuarioId, campanhaId: campanha.id, tipo: 'CRIADA', descricao: `Campanha "${nome}" criada pelo agente pessoal a pedido da dona`, autorNome: nomeAutor }).catch(() => undefined)

  const config = await configDaLoja(ctx.usuarioId)
  const aprovacao = config.exigirAprovacao && !gestao(ctx)
  const leitor = leitorDoPapel(ctx.usuarioId, ctx.papel, ctx.vendedorId)
  const okValidar = await transicionar(campanha.id, 'VALIDATING', {
    de: ['DRAFT'], autorNome: nomeAutor, motivo: 'Preparação do público (agente pessoal)',
    dados: { preparo: { leitor, aprovacao } as unknown as Prisma.InputJsonValue, erro: null },
  })
  if (!okValidar) return { ok: true, status: 201, dados: { campanhaId: campanha.id, status: campanha.status, preparada: false } }
  const preparo = await Promise.race([
    prepararCampanha(campanha.id).catch(() => null),
    new Promise<null>(resolve => setTimeout(() => resolve(null), 12_000)),
  ])
  const atual = await prisma.disparoCampanha.findUnique({ where: { id: campanha.id }, select: { status: true, totais: true } })
  let status = atual?.status ?? 'VALIDATING'
  if (b.iniciar !== false && status === 'READY') {
    const quando = typeof b.agendadaPara === 'string' ? new Date(b.agendadaPara) : null
    const agendar = !!quando && quando.getTime() > Date.now() + 60_000
    if (await transicionar(campanha.id, agendar ? 'SCHEDULED' : 'QUEUED', { de: ['READY'], autorNome: nomeAutor, motivo: agendar ? `Agendada para ${quando!.toISOString()}` : 'Início imediato (agente pessoal)', dados: { agendadaPara: agendar ? quando : null } })) {
      status = agendar ? 'SCHEDULED' : 'QUEUED'
    }
  }
  return {
    ok: true, status: 201,
    dados: {
      campanhaId: campanha.id, status, preparada: !!preparo,
      ...(preparo ? { elegiveis: preparo.elegiveis, excluidos: preparo.excluidos } : {}),
      ...(status === 'NEEDS_REVIEW' ? { aguardandoAprovacao: true, aviso: 'A loja exige aprovação da gestão para esta campanha sair.' } : {}),
      ...(status === 'VALIDATING' ? { aviso: 'Preparando o público; a rotina termina e o motor envia respeitando janela, opt-out e limites.' } : {}),
    },
  }
}

/** Pausar/cancelar a própria campanha (gestão: qualquer uma da loja). */
export async function controlarDisparoAgente(ctx: CtxPonte, campanhaId: string, acao: string): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'disparo')) return erro(403, 'Seu acesso ao Disparo é só para ver.')
  const c = await prisma.disparoCampanha.findFirst({
    where: { id: campanhaId, usuarioId: ctx.usuarioId, excluidaEm: null, ...(gestao(ctx) ? {} : { criadoPorId: ctx.vendedorId ?? '__nenhum__' }) },
    select: { id: true, status: true },
  })
  if (!c) return erro(404, 'Campanha não encontrada no seu acesso.')
  if (acao === 'pausar') {
    const ok = await transicionar(c.id, 'PAUSED', { de: ['RUNNING', 'QUEUED'], autorNome: 'Agente pessoal', motivo: 'Pausada pelo agente pessoal', dados: { erro: null } })
    return ok ? { ok: true, status: 200, dados: { campanhaId: c.id, status: 'PAUSED' } } : erro(409, 'A campanha não está enviando.')
  }
  if (acao === 'cancelar') {
    const ok = await transicionar(c.id, 'CANCELLED', { autorNome: 'Agente pessoal', motivo: 'Cancelada pelo agente pessoal' })
    return ok ? { ok: true, status: 200, dados: { campanhaId: c.id, status: 'CANCELLED' } } : erro(409, 'Não foi possível cancelar esta campanha.')
  }
  return erro(400, 'Ação deve ser pausar ou cancelar.')
}
