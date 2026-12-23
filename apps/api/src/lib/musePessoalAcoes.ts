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
import { avaliarSaudeSessao, decidirVinculoConversa, duplicidadesLeads, ehSessaoFantasma, fonteExecucaoRespostaAuto, leadsDaEquipe, pessoasProvavelmenteDuplicadas } from './whatsappSaudeRegras'
import {
  aprovacaoConfere, chaveDedupeEnvio, emitirTokenAprovacaoEnvio, hashConteudoEnvio,
  hashNumeroRemetente, identidadeEnvioValida, mascararNumeroRemetente,
  verificarTokenAprovacaoEnvio,
} from './identidadeEnvio'
import { lerDoBlob, linkTemporario } from './armazenamento'
import {
  PREVIA_MIDIA_SEGUNDOS, previaMidiaDisponivel, segundosRestantesPrevia,
  tokenPreviaMidia, verificarTokenPreviaMidia,
} from './musePessoalPreviaMidia'
import {
  avaliarEscopoSeguro, avaliarRespostaAutomatica, dentroDoHorarioPolitica,
  estadoExecucaoRespostaAuto, podeExecutarAgoraRespostaAuto,
  relogioNaPolitica, validarAtivacaoGlobalRespostaAuto,
  validarConclusaoMotorRespostaAuto, validarPoliticaRespostaAuto,
  validarRegistroMotorRespostaAuto, validarRespostaAutomatica,
} from './respostaAutomaticaRegras'
import {
  ativarRespostaAutomaticaTodos, avisarRespostaAutomatica, concluirClaim,
  concluirClaimMotor, contagensRespostaAuto, definirKillSwitchRespostaAuto,
  definirPoliticaRespostaAuto, lerPoliticaRespostaAuto,
  listarPoliticasRespostaAuto, reconciliarPendenteAtivacao,
  registrarClaimMotor, reivindicarResposta, saudeSessaoDaPessoa, sessaoSaudavel,
  type PoliticaLinha,
} from './respostaAutomatica'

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
async function conversaAlvoEnvio(ctx: CtxPonte, leadId: string | null, conversaId: string | null) {
  return prisma.assistenteConversa.findFirst({
    where: {
      ...(conversaId ? { id: conversaId } : { leadId: leadId! }),
      assistente: { vendedor: { usuarioId: ctx.usuarioId, ...(gestao(ctx) ? {} : { id: ctx.vendedorId ?? '__nenhum__' }) } },
    },
    orderBy: { ultimaMensagemEm: 'desc' },
    select: {
      id: true, tipo: true, status: true, numeroContato: true, jid: true, leadId: true, followParado: true,
      assistente: { select: { id: true, instancia: true, status: true, vendedorId: true, numeroWhatsapp: true, conectadoEm: true, ultimoEventoEm: true, atendimentoAutomatico: true } },
    },
  })
}

/**
 * Aprovação registrada de envio (v23): valida identidade/destino/opt-out e
 * emite token assinado pelo servidor (15 min, uso único no envio),
 * amarrado ao hash do conteúdo exato. Sem token, envio é recusado.
 */
/** Vínculo da aprovação automática (v24/v25): política registrada + gatilho. Só o
 *  serviço de resposta automática passa isto (interno, nunca do body). */
export interface VinculoRespostaAutomatica {
  politicaId: string
  politicaVersao: number
  mensagemGatilhoId: string
}

export async function aprovarEnvioWhatsappAgente(
  ctx: CtxPonte, body: unknown, vinculo?: VinculoRespostaAutomatica,
): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'assistente')) return erro(403, 'Seu acesso ao Assistente é só para ver. Peça ao gestor para liberar a edição.')
  const v = validarWhatsappAgente(body)
  if (!v.ok) return erro(400, v.erro)
  const { leadId, conversaId, texto, midiaId, legenda, idempotenciaChave, emNomeDePessoaId } = v.dados
  const conversa = await conversaAlvoEnvio(ctx, leadId, conversaId)
  if (!conversa) return erro(404, 'Conversa não encontrada no seu acesso. O cliente precisa já ter conversa no seu WhatsApp comercial (ou o lead é de outra carteira).')
  if (conversa.followParado === 'PEDIU_PARAR') return erro(403, 'Este cliente pediu para parar as mensagens.')
  const { assistente } = conversa
  if (!assistente.instancia || assistente.status !== 'CONECTADO') return erro(409, 'O WhatsApp comercial não está conectado agora.')
  if (!assistente.numeroWhatsapp) return erro(409, 'IDENTIDADE_NAO_COMPROVADA: número remetente da instância não registrado; envio sem identidade comprovada é recusado.')
  const identidade = identidadeEnvioValida({
    papel: ctx.papel, vendedorIdChave: ctx.vendedorId,
    instanciaVendedorId: assistente.vendedorId, emNomeDePessoaId,
  })
  if (!identidade.ok) return erro(403, identidade.erro)
  const hashConteudo = hashConteudoEnvio({ conversaId: conversa.id, leadId: conversa.leadId, texto, midiaId, legenda })
  const emitido = emitirTokenAprovacaoEnvio({
    usuarioId: ctx.usuarioId, pessoaChave: ctx.pessoaChave, papel: ctx.papel,
    instanciaVendedorId: assistente.vendedorId,
    numeroRemetenteHash: hashNumeroRemetente(assistente.numeroWhatsapp!),
    conversaId: conversa.id, hashConteudo, idempotenciaChave: idempotenciaChave!,
    ...(vinculo ? {
      politicaId: vinculo.politicaId, politicaVersao: vinculo.politicaVersao,
      mensagemGatilhoId: vinculo.mensagemGatilhoId,
    } : {}),
  })
  if (!emitido) return erro(503, 'Assinatura de aprovação indisponível no servidor (segredo não configurado); envio congelado sem aprovação registrada.')
  return { ok: true, status: 201, dados: {
    aprovacaoToken: emitido.token, expiraEm: emitido.expiraEm, hashConteudo,
    conversaId: conversa.id, leadId: conversa.leadId, idempotenciaChave,
    identidade: {
      pessoaChave: ctx.pessoaChave, papel: ctx.papel,
      instanciaVendedorId: assistente.vendedorId,
      numeroRemetenteMascarado: mascararNumeroRemetente(assistente.numeroWhatsapp!),
      emNomeDePessoaId: emNomeDePessoaId ?? assistente.vendedorId,
    },
    aviso: 'Aprovação registrada e assinada pelo servidor (15 min, uso único). Envie com os MESMOS campos + idempotenciaChave + aprovacaoToken; qualquer alteração invalida.',
  } }
}

export async function enviarWhatsappAgente(
  ctx: CtxPonte, body: unknown, vinculo?: VinculoRespostaAutomatica,
): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'assistente')) return erro(403, 'Seu acesso ao Assistente é só para ver. Peça ao gestor para liberar a edição.')
  const v = validarWhatsappAgente(body)
  if (!v.ok) return erro(400, v.erro)
  const { leadId, conversaId, texto, midiaId, legenda, idempotenciaChave, aprovacaoToken, emNomeDePessoaId } = v.dados
  if (!aprovacaoToken) {
    return erro(403, 'APROVACAO_REGISTRADA_EXIGIDA: primeiro POST /acoes/whatsapp/aprovacao com os mesmos campos e idempotenciaChave; depois envie com aprovacaoToken. PedidoDona sozinho não autoriza mais (v23).')
  }

  const conversa = await conversaAlvoEnvio(ctx, leadId, conversaId)
  if (!conversa) return erro(404, 'Conversa não encontrada no seu acesso. O cliente precisa já ter conversa no seu WhatsApp comercial (ou o lead é de outra carteira).')
  if (conversa.followParado === 'PEDIU_PARAR') return erro(403, 'Este cliente pediu para parar as mensagens.')
  const { assistente } = conversa
  if (!assistente.instancia || assistente.status !== 'CONECTADO') return erro(409, 'O WhatsApp comercial não está conectado agora.')
  if (!assistente.numeroWhatsapp) return erro(409, 'IDENTIDADE_NAO_COMPROVADA: número remetente da instância não registrado; envio recusado.')
  const identidade = identidadeEnvioValida({
    papel: ctx.papel, vendedorIdChave: ctx.vendedorId,
    instanciaVendedorId: assistente.vendedorId, emNomeDePessoaId,
  })
  if (!identidade.ok) return erro(403, identidade.erro)

  const hashConteudo = hashConteudoEnvio({ conversaId: conversa.id, leadId: conversa.leadId, texto, midiaId, legenda })
  const carga = verificarTokenAprovacaoEnvio(aprovacaoToken)
  if (!carga || !aprovacaoConfere(carga, {
    usuarioId: ctx.usuarioId, pessoaChave: ctx.pessoaChave, papel: ctx.papel,
    instanciaVendedorId: assistente.vendedorId,
    numeroRemetenteHash: hashNumeroRemetente(assistente.numeroWhatsapp!),
    conversaId: conversa.id, hashConteudo, idempotenciaChave: idempotenciaChave!,
    ...(vinculo ? {
      politicaId: vinculo.politicaId, politicaVersao: vinculo.politicaVersao,
      mensagemGatilhoId: vinculo.mensagemGatilhoId,
    } : {}),
  })) {
    return erro(403, 'APROVACAO_INVALIDA: token vencido/adulterado ou conteúdo/destino/identidade diferentes da aprovação registrada. Nada foi enviado; aprove de novo.')
  }

  // Dedupe: mesma idempotência nunca reenvia (sequencial e concorrente).
  const dedupe = chaveDedupeEnvio(ctx.usuarioId, ctx.pessoaChave, idempotenciaChave!)
  const jaEnviada = await prisma.assistenteMensagem.findFirst({
    where: { conversaId: conversa.id, origem: dedupe },
    select: { id: true, providerId: true },
  }).catch(() => null)
  if (jaEnviada) {
    return { ok: true, status: 200, dados: {
      enviado: true, idempotente: true, conversaId: conversa.id, leadId: conversa.leadId,
      mensagemId: jaEnviada.id, hashConteudo,
      aviso: 'Idempotência repetida: mensagem já registrada/enviada, nenhum reenvio.',
    } }
  }

  const telefone = normalizarTelefone(conversa.numeroContato) ?? conversa.numeroContato.replace(/\D/g, '')
  const situacao = await situacaoDe(ctx.usuarioId, telefone).catch(() => null)
  if (situacao && situacao.situacao !== 'AUTORIZADO') {
    return erro(403, situacao.situacao === 'BLOQUEADO' ? 'Contato bloqueado: não recebe mensagem.' : 'Contato pediu para não receber (opt-out).')
  }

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
  let registro
  try {
    registro = await prisma.assistenteMensagem.create({
      data: {
        conversaId: conversa.id, remetente: 'VENDEDOR',
        texto: midia ? (corpo || `[${midia.tipo.toLowerCase()}: ${midia.nome}]`) : texto!,
        // origem = chave de dedupe; providerId provisório único trava corrida.
        origem: dedupe, providerId: dedupe, pessoaId: assistente.vendedorId,
      },
    })
  } catch {
    const existente = await prisma.assistenteMensagem.findFirst({
      where: { origem: dedupe }, select: { id: true, conversaId: true },
    }).catch(() => null)
    if (existente) {
      return { ok: true, status: 200, dados: {
        enviado: true, idempotente: true, conversaId: existente.conversaId,
        leadId: conversa.leadId, mensagemId: existente.id, hashConteudo,
        aviso: 'Idempotência repetida (corrida): nenhum reenvio.',
      } }
    }
    return erro(502, 'Não consegui registrar o envio com dedupe; nada foi enviado.')
  }
  try {
    const digitando = Math.min(4000, 800 + corpo.length * 25)
    const providerId = midia && arquivo
      ? await enviarMidia(assistente.instancia, destino, { tipo: TIPO_EVOLUTION[midia.tipo], mime: arquivo.mime, dados: arquivo.dados, url: arquivo.url, nomeArquivo: arquivo.nomeArquivo }, corpo, digitando)
      : await enviarTexto(assistente.instancia, destino, texto!, digitando)
    if (providerId) await prisma.assistenteMensagem.update({ where: { id: registro.id }, data: { providerId } }).catch(() => undefined)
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
  return { ok: true, status: 201, dados: {
    enviado: true, idempotente: false, conversaId: conversa.id, leadId: conversa.leadId,
    mensagemId: registro.id, tipo: midia ? midia.tipo : 'TEXTO', hashConteudo,
    identidade: {
      pessoaChave: ctx.pessoaChave, papel: ctx.papel,
      instanciaVendedorId: assistente.vendedorId,
      numeroRemetenteMascarado: mascararNumeroRemetente(assistente.numeroWhatsapp!),
      emNomeDePessoaId: emNomeDePessoaId ?? assistente.vendedorId,
      aprovadaEm: new Date(carga.aprovadaEm),
    },
  } }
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

// ---------- CRM/funil do agente pessoal (Doutrina v10) ----------
// Mexer no CRM/funil da dona somente a pedido direto dela (pedidoDona),
// só na carteira dela conforme o papel (vendedor = própria; gestão =
// equipe), módulo CRM EDITAR, histórico de etapa + auditoria da ponte.
// Nada é apagado: mover/vincular/criar histórico preserva o passado.

import {
  MAPA_ETAPA_CRM, codigoLeadHistorico, leadNaCarteira, pendenciaDaVenda, vendaNaCarteira,
  validarCorrigirPendenciasAgente, validarLeadHistoricoAgente, validarMoverEtapaAgente,
  validarVincularVendaAgente, type EtapaCrmAgente,
} from './musePessoalCrm'

const SELECT_LEAD_CRM = {
  id: true, usuarioId: true, vendedorId: true, responsavelFechamentoId: true,
  responsavelQualificacaoId: true, nomeCliente: true, etapa: true, estagio: true,
  fase: true, vendaId: true, fechadoEm: true,
} as const
const SELECT_VENDA_CRM = {
  id: true, usuarioId: true, vendedorId: true, data: true, valorVenda: true,
  situacao: true, lead: { select: { id: true, etapa: true, estagio: true, vendedorId: true } },
} as const

type Tx = Prisma.TransactionClient

async function nomeAutor(ctx: CtxPonte): Promise<string> {
  if (!ctx.vendedorId) return 'Agente pessoal do dono (Ultron)'
  const v = await prisma.vendedor.findFirst({ where: { id: ctx.vendedorId, usuarioId: ctx.usuarioId }, select: { nome: true } })
  return v ? `Agente pessoal de ${v.nome}` : 'Agente pessoal'
}

/** Fecha o histórico aberto e registra a passagem (nunca apaga o anterior). */
async function registrarPassagem(tx: Tx, leadId: string, de: string | null, para: string,
  motivo: string, autor: { id: string | null; nome: string }, quando = new Date()) {
  await tx.leadEstagioHistorico.updateMany({
    where: { leadId, saiuEm: null }, data: { saiuEm: quando },
  })
  await tx.leadEstagioHistorico.create({
    data: {
      leadId, estagioAnterior: de, estagioNovo: para, criadoEm: quando,
      origem: 'AGENTE_PESSOAL', motivo, autorOrigem: 'USUARIO',
      autorId: autor.id, autorNome: autor.nome,
    },
  })
}

async function aplicarEtapa(tx: Tx, lead: { id: string; etapa: string | null; estagio: string },
  etapa: EtapaCrmAgente, motivo: string, autor: { id: string | null; nome: string },
  extra: Record<string, unknown> = {}, quando = new Date()) {
  const mapa = MAPA_ETAPA_CRM[etapa]
  await tx.lead.update({
    where: { id: lead.id },
    data: {
      etapa, estagio: mapa.estagio, fase: mapa.fase, entrouNaEtapaEm: quando,
      pendenciasEtapa: [], revisarEtapa: false,
      auditoriaAutor: autor.nome,
      ...(etapa === 'VENDA' ? { fechadoEm: (extra.fechadoEm as Date | undefined) ?? quando } : {}),
      ...(etapa === 'PERDIDO' ? { perdidoEm: quando, estagioPerda: lead.etapa ?? lead.estagio } : {}),
      ...extra,
    } as never,
  })
  await registrarPassagem(tx, lead.id, lead.etapa ?? lead.estagio, etapa, motivo, autor, quando)
}

const podeCrm = (ctx: CtxPonte) => podeAgir(ctx, 'crm')
const ERRO_CRM_EDITAR = 'Seu acesso ao CRM é só para ver. Peça ao gestor para liberar a edição.'

/** Mover lead da própria carteira de etapa, a pedido da dona. */
export async function moverEtapaCrmAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  if (!podeCrm(ctx)) return erro(403, ERRO_CRM_EDITAR)
  const v = validarMoverEtapaAgente(body)
  if (!v.ok) return erro(400, v.erro)
  const lead = await prisma.lead.findFirst({ where: { id: v.dados.leadId, usuarioId: ctx.usuarioId }, select: SELECT_LEAD_CRM })
  if (!lead || !leadNaCarteira(ctx, lead)) return erro(404, 'Lead não encontrado na sua carteira.')
  if (lead.vendaId && v.dados.etapa !== 'VENDA') {
    return erro(409, 'Lead com venda vinculada fica em VENDA/FECHADO; não movo para trás para não quebrar a base de vendas.')
  }
  if (v.dados.etapa === 'VENDA' && !lead.vendaId) {
    return erro(409, 'VENDA exige venda vinculada: use vincular-venda com a venda confirmada, ou lead-historico se a venda está sem lead.')
  }
  const autor = { id: ctx.vendedorId, nome: await nomeAutor(ctx) }
  const motivo = `Movido pelo agente pessoal a pedido direto da dona${v.dados.motivo ? `: ${v.dados.motivo}` : ''}`
  await prisma.$transaction(async tx => {
    await aplicarEtapa(tx, lead, v.dados.etapa, motivo, autor)
  })
  return { ok: true, status: 200, dados: { leadId: lead.id, de: lead.etapa ?? lead.estagio, para: v.dados.etapa, estagio: MAPA_ETAPA_CRM[v.dados.etapa].estagio } }
}

/** Vincular venda confirmada própria ao lead próprio e fechar em VENDA. */
export async function vincularVendaCrmAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  if (!podeCrm(ctx)) return erro(403, ERRO_CRM_EDITAR)
  const v = validarVincularVendaAgente(body)
  if (!v.ok) return erro(400, v.erro)
  const [lead, venda] = await Promise.all([
    prisma.lead.findFirst({ where: { id: v.dados.leadId, usuarioId: ctx.usuarioId }, select: SELECT_LEAD_CRM }),
    prisma.venda.findFirst({ where: { id: v.dados.vendaId, usuarioId: ctx.usuarioId }, select: SELECT_VENDA_CRM }),
  ])
  if (!lead || !leadNaCarteira(ctx, lead)) return erro(404, 'Lead não encontrado na sua carteira.')
  if (!venda || !vendaNaCarteira(ctx, venda)) return erro(404, 'Venda não encontrada na sua carteira.')
  if (venda.situacao !== 'CONFIRMADA') return erro(409, 'Só venda CONFIRMADA vincula e fecha o lead em VENDA.')
  if (lead.vendaId && lead.vendaId !== venda.id) return erro(409, 'Este lead já está vinculado a outra venda; não quebro o vínculo existente.')
  if (venda.lead && venda.lead.id !== lead.id) return erro(409, 'Esta venda já está vinculada a outro lead; não quebro o vínculo existente.')
  if (lead.vendedorId && venda.vendedorId && lead.vendedorId !== venda.vendedorId) {
    return erro(409, 'Vínculo cruzado: lead e venda são de vendedores diferentes. Não vinculo sem decisão da gestão (exceção para revisar).')
  }
  const autor = { id: ctx.vendedorId, nome: await nomeAutor(ctx) }
  const jaEstava = lead.vendaId === venda.id && lead.etapa === 'VENDA' && lead.estagio === 'FECHADO'
  if (!jaEstava) {
    await prisma.$transaction(async tx => {
      await aplicarEtapa(tx, lead, 'VENDA',
        'Venda confirmada vinculada pelo agente pessoal a pedido direto da dona; lead fechado em VENDA/FECHADO.',
        autor, { vendaId: venda.id, fechadoEm: venda.data, responsavelFechamentoId: venda.vendedorId ?? lead.responsavelFechamentoId })
    })
  }
  return { ok: true, status: 200, dados: { leadId: lead.id, vendaId: venda.id, etapa: 'VENDA', estagio: 'FECHADO', idempotente: jaEstava } }
}

/** Sequencial estável do ano na loja (posição da venda entre as confirmadas). */
async function sequencialVendaAno(usuarioId: string, venda: { id: string; data: Date }): Promise<number> {
  const ano = venda.data.getUTCFullYear()
  const antes = await prisma.venda.count({
    where: {
      usuarioId, situacao: 'CONFIRMADA',
      data: { gte: new Date(Date.UTC(ano, 0, 1)), lt: new Date(Date.UTC(ano + 1, 0, 1)) },
      OR: [{ data: { lt: venda.data } }, { data: venda.data, id: { lt: venda.id } }],
    },
  })
  return antes + 1
}

async function criarLeadHistoricoTx(tx: Tx, ctx: CtxPonte,
  venda: { id: string; vendedorId: string | null; data: Date; valorVenda: number },
  autor: { id: string | null; nome: string }, sequencial: number) {
  const ano = venda.data.getUTCFullYear()
  const codigo = codigoLeadHistorico(ano, sequencial)
  const lead = await tx.lead.create({
    data: {
      usuarioId: ctx.usuarioId, vendedorId: venda.vendedorId,
      responsavelFechamentoId: venda.vendedorId,
      nomeCliente: codigo, telefone: null, email: null, cpf: null,
      observacao: 'Lead histórico criado a partir de venda confirmada sem lead no CRM. Nome e telefone não inventados; origem histórica não identificada.',
      estagio: 'FECHADO', etapa: 'VENDA', fase: 'FECHAMENTO', vendaId: venda.id,
      valorNegociacao: venda.valorVenda,
      origemTipo: 'DESCONHECIDA', origemConfiabilidade: 'INCOMPLETO',
      origemCadastro: 'VENDA_HISTORICA',
      criadoEm: venda.data, entrouNaEtapaEm: venda.data, fechadoEm: venda.data,
      pendenciasEtapa: [], revisarEtapa: false, auditoriaAutor: autor.nome,
    },
    select: { id: true, nomeCliente: true },
  })
  await tx.leadEstagioHistorico.create({
    data: {
      leadId: lead.id, estagioAnterior: null, estagioNovo: 'VENDA', criadoEm: venda.data,
      origem: 'AGENTE_PESSOAL',
      motivo: 'Lead histórico numérico criado para venda confirmada sem lead no CRM (sem inventar nome/telefone), a pedido direto da dona.',
      autorOrigem: 'USUARIO', autorId: autor.id, autorNome: autor.nome,
    },
  })
  return lead
}

/** Criar lead histórico numérico para venda confirmada própria sem lead. */
export async function criarLeadHistoricoCrmAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  if (!podeCrm(ctx)) return erro(403, ERRO_CRM_EDITAR)
  const v = validarLeadHistoricoAgente(body)
  if (!v.ok) return erro(400, v.erro)
  const venda = await prisma.venda.findFirst({ where: { id: v.dados.vendaId, usuarioId: ctx.usuarioId }, select: SELECT_VENDA_CRM })
  if (!venda || !vendaNaCarteira(ctx, venda)) return erro(404, 'Venda não encontrada na sua carteira.')
  if (venda.situacao !== 'CONFIRMADA') return erro(409, 'Lead histórico só para venda CONFIRMADA.')
  if (venda.lead) {
    return { ok: true, status: 200, dados: { leadId: venda.lead.id, vendaId: venda.id, etapa: venda.lead.etapa, idempotente: true } }
  }
  const autor = { id: ctx.vendedorId, nome: await nomeAutor(ctx) }
  const sequencial = await sequencialVendaAno(ctx.usuarioId, venda)
  const lead = await prisma.$transaction(tx => criarLeadHistoricoTx(tx, ctx, venda, autor, sequencial))
  return { ok: true, status: 201, dados: { leadId: lead.id, codigo: lead.nomeCliente, vendaId: venda.id, etapa: 'VENDA', estagio: 'FECHADO', idempotente: false } }
}

/**
 * Corrigir pendências da base do ano na própria carteira (gestão: equipe ou
 * pessoa pedida), a pedido da dona, idempotente e transacional por venda:
 * venda confirmada sem lead ganha lead histórico numérico; lead vinculado
 * fora de VENDA é levado a VENDA/FECHADO registrando a passagem. Vínculo
 * cruzado vira exceção reportada, nunca é quebrado. Nada é apagado.
 */
export async function corrigirPendenciasCrmAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  if (!podeCrm(ctx)) return erro(403, ERRO_CRM_EDITAR)
  const v = validarCorrigirPendenciasAgente(body)
  if (!v.ok) return erro(400, v.erro)
  if (ctx.escopoDados === 'PROPRIO' && v.dados.pessoaId && v.dados.pessoaId !== ctx.vendedorId) {
    return erro(403, 'Esta chave só corrige as pendências da própria carteira.')
  }
  const pessoaAlvo = ctx.escopoDados === 'PROPRIO' ? ctx.vendedorId : v.dados.pessoaId
  if (pessoaAlvo && ctx.escopoDados === 'EQUIPE') {
    const existe = await prisma.vendedor.findFirst({ where: { id: pessoaAlvo, usuarioId: ctx.usuarioId }, select: { id: true } })
    if (!existe) return erro(404, 'Pessoa não encontrada nesta loja.')
  }
  const ano = v.dados.ano
  const vendas = await prisma.venda.findMany({
    where: {
      usuarioId: ctx.usuarioId, situacao: 'CONFIRMADA',
      data: { gte: new Date(Date.UTC(ano, 0, 1)), lt: new Date(Date.UTC(ano + 1, 0, 1)) },
      ...(pessoaAlvo ? { vendedorId: pessoaAlvo } : {}),
    },
    orderBy: [{ data: 'asc' }, { id: 'asc' }],
    select: {
      id: true, vendedorId: true, data: true, valorVenda: true, situacao: true,
      lead: { select: SELECT_LEAD_CRM },
    },
  })
  const autor = { id: ctx.vendedorId, nome: await nomeAutor(ctx) }
  let criados = 0; let corrigidos = 0; let jaOk = 0
  const excecoes: Array<{ vendaId: string; motivo: string }> = []
  for (const venda of vendas) {
    const pendencia = pendenciaDaVenda(venda, venda.lead)
    if (!pendencia) { jaOk++; continue }
    if (venda.lead && venda.lead.vendedorId && venda.vendedorId && venda.lead.vendedorId !== venda.vendedorId) {
      excecoes.push({ vendaId: venda.id, motivo: 'Vínculo cruzado entre vendedores diferentes; revisar com a gestão, vínculo preservado.' })
      continue
    }
    try {
      if (pendencia === 'SEM_LEAD') {
        const sequencial = await sequencialVendaAno(ctx.usuarioId, venda)
        await prisma.$transaction(tx => criarLeadHistoricoTx(tx, ctx, venda, autor, sequencial))
        criados++
      } else if (venda.lead) {
        const lead = venda.lead
        await prisma.$transaction(async tx => {
          await aplicarEtapa(tx, lead, 'VENDA',
            'Correção de pendência da base de vendas do ano pelo agente pessoal a pedido direto da dona: lead com venda confirmada levado a VENDA/FECHADO.',
            autor, { fechadoEm: venda.data })
        })
        corrigidos++
      }
    } catch (e) {
      excecoes.push({ vendaId: venda.id, motivo: e instanceof Error ? e.message.slice(0, 200) : 'Falha ao corrigir.' })
    }
  }
  return {
    ok: true, status: 200,
    dados: {
      ano, pessoaId: pessoaAlvo ?? 'EQUIPE', confirmadas: vendas.length,
      leadsHistoricosCriados: criados, leadsCorrigidosParaVenda: corrigidos,
      jaEmVenda: jaOk, excecoes, apagado: 0,
    },
  }
}

/**
 * Saneamento WhatsApp (item 7 auditoria 19/12/2026), a pedido direto da
 * dona: relatório de saúde das sessões (stale/caída com ação humana),
 * conversas sem lead, duplicidades de lead/equipe — e, só com aplicar:true,
 * vínculo conversa→lead no match inequívoco (DDD+8, lead aberto único na
 * mesma carteira). Padrão é dry-run: nada muda sem aplicar. Nunca envia
 * mensagem, nunca repareia, nunca funde/apaga lead ou pessoa: ambíguo,
 * cruzado e duplicado viram exceção para a gestão decidir.
 */
export async function sanearWhatsappAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'assistente') && !podeCrm(ctx)) return erro(403, 'Seu acesso ao WhatsApp/CRM é só para ver. Peça ao gestor para liberar a edição.')
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (!pedidoDaDona(b)) return erro(400, 'Saneamento só a pedido direto da dona: mande pedidoDona: true (aplicar: true só depois de ver o relatório).')
  const aplicar = b.aplicar === true
  const escopoVendedor = gestao(ctx) ? null : ctx.vendedorId ?? '__nenhum__'
  const [assistentes, conversas, leads, pessoas] = await Promise.all([
    prisma.assistenteComercial.findMany({
      where: { vendedor: { usuarioId: ctx.usuarioId, ...(escopoVendedor ? { id: escopoVendedor } : {}) } },
      select: { id: true, vendedorId: true, status: true, conectadoEm: true, ultimoEventoEm: true, numeroWhatsapp: true, vendedor: { select: { nome: true } } },
    }),
    prisma.assistenteConversa.findMany({
      where: { tipo: 'LEAD', leadId: null, assistente: { vendedor: { usuarioId: ctx.usuarioId, ...(escopoVendedor ? { id: escopoVendedor } : {}) } } },
      orderBy: [{ ultimaMensagemEm: 'desc' }],
      select: { id: true, tipo: true, numeroContato: true, status: true, ultimaMensagemEm: true, assistente: { select: { vendedorId: true } } },
    }),
    prisma.lead.findMany({
      where: { usuarioId: ctx.usuarioId },
      select: { id: true, vendedorId: true, estagio: true, telefone: true },
    }),
    prisma.vendedor.findMany({ where: { usuarioId: ctx.usuarioId }, select: { id: true, nome: true, email: true } }),
  ])
  const numerosEquipe = assistentes.map(a => a.numeroWhatsapp)
  const sessoes = assistentes.map(a => ({ responsavel: a.vendedor.nome, status: a.status, ...avaliarSaudeSessao(a) }))
  const decisoes = conversas.map(c => ({
    conversaId: c.id, status: c.status, ultimaMensagemEm: c.ultimaMensagemEm,
    decisao: decidirVinculoConversa({ tipo: c.tipo, numeroContato: c.numeroContato, vendedorId: c.assistente.vendedorId }, leads, numerosEquipe),
  }))
  let vinculadas = 0
  if (aplicar) {
    for (const d of decisoes) {
      if (d.decisao.acao !== 'VINCULAR') continue
      // Idempotente e sem corrida: só vincula se continua sem lead.
      const r = await prisma.assistenteConversa.updateMany({ where: { id: d.conversaId, leadId: null }, data: { leadId: d.decisao.leadId } })
      vinculadas += r.count
    }
  }
  const porCodigo: Record<string, number> = {}
  for (const d of decisoes) {
    const codigo = d.decisao.acao === 'VINCULAR' ? 'VINCULAR' : d.decisao.codigo
    porCodigo[codigo] = (porCodigo[codigo] ?? 0) + 1
  }
  return {
    ok: true, status: 200,
    dados: {
      aplicar, sessoes,
      conversasSemLead: conversas.length, porCodigo,
      vinculadas: aplicar ? vinculadas : 0,
      vinculaveis: decisoes.filter(d => d.decisao.acao === 'VINCULAR').map(d => ({ conversaId: d.conversaId, leadId: (d.decisao as { leadId: string }).leadId })),
      excecoes: decisoes.filter(d => d.decisao.acao === 'NAO_VINCULAR').map(d => ({
        conversaId: d.conversaId, status: d.status, ultimaMensagemEm: d.ultimaMensagemEm,
        codigo: (d.decisao as { codigo: string }).codigo, motivo: d.decisao.motivo,
        candidatos: (d.decisao as { candidatos: string[] }).candidatos,
      })),
      duplicidadesLeads: duplicidadesLeads(leads).map(g => ({ ...g, chave: `***${g.chave.slice(-4)}` })),
      leadsDaEquipe: leadsDaEquipe(leads, numerosEquipe),
      pessoasProvavelmenteDuplicadas: pessoasProvavelmenteDuplicadas(pessoas),
      apagado: 0, mensagensEnviadas: 0, repareado: 0,
    },
  }
}

// ---------- Resposta comercial automática (Doutrina v25, base v24) ----------
// O agente pessoal responde sozinho SOMENTE com política registrada no
// servidor — global do dono p/ todos com WhatsApp comercial (v25, sem
// autorização individual, inclusive o João) ou opt-in da própria pessoa
// (v24) —, sessão comercial saudável (stale = ativa mas pendente, não
// executa nem finge saudável), horário/tetos, kill-switch desligado, sem
// opt-out e no escopo seguro. Aprovação de
// cada envio é automática e amarrada (token v23 + política/versão +
// mensagem-gatilho + hash); claim único coordena com o robô interno
// (um responde só) e toda resposta/escalação avisa agente pessoal/Central.
// Não usa motor livre de mensagens: destino é a conversa registrada,
// texto curto sem preço/condição/estoque/compromisso.

const dtoPoliticaRespostaAuto = (p: PoliticaLinha | null) => p ? {
  id: p.id, pessoa: p.pessoa, ativo: p.ativo, pendenteAtivacao: p.pendenteAtivacao,
  killSwitch: p.killSwitch, horarioInicioMin: p.horarioInicioMin,
  horarioFimMin: p.horarioFimMin, diasSemana: p.diasSemana, fusoHorario: p.fusoHorario,
  tetoHora: p.tetoHora, tetoDia: p.tetoDia, tetoConversaDia: p.tetoConversaDia,
  autorizadoEm: p.autorizadoEm, autorizadoPor: p.autorizadoPor,
  canalAutorizacao: p.canalAutorizacao, evidenciaRef: p.evidenciaRef,
  origemAutorizacao: p.canalAutorizacao === 'DONO_GLOBAL' ? 'DONO_GLOBAL'
    : p.canalAutorizacao ? 'OPT_IN_PESSOA' : null,
  revogadoEm: p.revogadoEm, versao: p.versao, atualizadoEm: p.atualizadoEm,
} : null

const dtoSessaoRespostaAuto = (s: Awaited<ReturnType<typeof saudeSessaoDaPessoa>>) => ({
  status: s.status, atendimentoAutomaticoRobo: s.atendimentoAutomatico,
  // ERR-LEGADO-005: CONECTADO gravado sem prova de vida = sessao fantasma;
  // fonteExecucao declara quem responde de verdade (motor Baileys).
  sessaoFantasma: ehSessaoFantasma(s.status, s.saude),
  fonteExecucao: fonteExecucaoRespostaAuto(sessaoSaudavel(s)),
  saude: s.saude?.saude ?? null, statusEfetivo: s.saude?.statusEfetivo ?? null,
  confiavel: s.saude?.confiavel ?? false,
  idadeUltimoEventoMin: s.saude?.idadeUltimoEventoMin ?? null,
  alerta: s.saude?.alerta ?? null,
  saudavelParaAtivar: sessaoSaudavel(s),
  saudavelParaExecutar: sessaoSaudavel(s),
})

/** Pessoa alvo: quem vende (vendedora/supervisor) só a si; dono informa pessoaId. */
function pessoaAlvoRespostaAuto(ctx: CtxPonte, pessoaId: string | null): string | null {
  if (ctx.papel === 'VENDEDOR' || ctx.papel === 'SUPERVISOR') {
    if (!ctx.vendedorId) return null
    if (pessoaId && pessoaId !== ctx.vendedorId) return null
    return ctx.vendedorId
  }
  if (ctx.papel === 'DONO') return pessoaId
  return null
}

export async function statusRespostaAutomaticaAgente(
  ctx: CtxPonte, pessoaId: string | null,
): Promise<ResultadoAcao> {
  if (ctx.papel === 'DONO' && !pessoaId) {
    const politicas = await listarPoliticasRespostaAuto(ctx.usuarioId)
    return { ok: true, status: 200, dados: {
      politicas: politicas.map(dtoPoliticaRespostaAuto),
      aviso: 'Política por pessoa (global do dono v25 ou opt-in v24); ativa com pendenteAtivacao não executa até a sessão ficar saudável. GET com ?pessoaId= traz sessão/claims da pessoa. POST /ativar-todos (só dono) ativa todos com WhatsApp comercial.',
    } }
  }
  const pessoa = pessoaAlvoRespostaAuto(ctx, pessoaId)
  if (!pessoa) return erro(403, 'Resposta automática é por pessoa: vendedora/supervisor só a própria política; dono informe pessoaId.')
  const [politicaLida, sessao, claims] = await Promise.all([
    lerPoliticaRespostaAuto(ctx.usuarioId, pessoa),
    saudeSessaoDaPessoa(ctx.usuarioId, pessoa),
    prisma.respostaAutomaticaClaim.findMany({
      where: { usuarioId: ctx.usuarioId, pessoa },
      orderBy: { criadoEm: 'desc' }, take: 20,
      select: {
        id: true, conversaId: true, mensagemGatilhoId: true, ator: true, status: true,
        motivo: true, politicaVersao: true, respostaMensagemId: true, criadoEm: true,
        mensagemExternaId: true, destinoMascarado: true, tipoMensagem: true,
      },
    }).catch(() => []),
  ])
  const politica = await reconciliarPendenteAtivacao(politicaLida, sessaoSaudavel(sessao))
  const estadoExecucao = estadoExecucaoRespostaAuto(politica, sessaoSaudavel(sessao))
  // v28: podeExecutarAgora reflete janela/dias/fuso da política NESTE
  // instante — EXECUTANDO fora do horário não executa agora (antes dizia
  // true fora do horário, como se fosse 24h).
  const agora = new Date()
  const dentroDoHorario = politica ? dentroDoHorarioPolitica(politica, agora) : false
  const podeExecutarAgora = podeExecutarAgoraRespostaAuto(politica, sessaoSaudavel(sessao), agora)
  return { ok: true, status: 200, dados: {
    pessoa, politica: dtoPoliticaRespostaAuto(politica),
    sessao: dtoSessaoRespostaAuto(sessao), claims,
    podeAtivar: true, podeExecutarAgora, dentroDoHorario,
    estadoExecucao,
    aviso: estadoExecucao === 'EXECUTANDO' && !dentroDoHorario
      ? `Ativa e com sessão saudável, mas FORA do horário/dias da política (${politica?.fusoHorario}): podeExecutarAgora false, nada responde sozinho até abrir a janela.`
      : estadoExecucao === 'EXECUTANDO'
      ? 'Ativa e executando dentro de horário/tetos/escopo seguro; robô interno cede no horário da política.'
      : estadoExecucao === 'PENDENTE_SESSAO'
        ? 'Política ATIVA, execução pendente de sessão saudável (stale/caída não finge saudável): nada responde sozinho e o robô interno não cede até a sessão voltar.'
        : estadoExecucao === 'KILL_SWITCH'
          ? 'Kill-switch ligado: nada responde sozinho até liberar.'
          : 'Inativa/sem política: dono ativa todos em POST /ativar-todos (v25) ou a pessoa registra opt-in (v24).',
  } }
}

export async function definirPoliticaRespostaAutomaticaAgente(
  ctx: CtxPonte, body: unknown,
): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'assistente')) return erro(403, 'Seu acesso ao Assistente é só para ver. Peça ao gestor para liberar a edição.')
  const v = validarPoliticaRespostaAuto(body)
  if (!v.ok) return erro(400, v.erro)
  if (v.dados.autorizacaoDono && !(ctx.papel === 'DONO' && ctx.pessoaChave === 'EQUIPE')) {
    return erro(403, 'AUTORIZACAO_DONO_EXIGIDA: política do dono (DONO_GLOBAL) só pela chave do dono/Ultron; agente de pessoa não se autoautoriza em nome do dono.')
  }
  const pessoa = pessoaAlvoRespostaAuto(ctx, v.dados.pessoaId)
  if (!pessoa) return erro(403, 'Vendedora/supervisor só define a própria política; dono informe pessoaId da dona do número.')
  const alvo = await prisma.vendedor.findFirst({
    where: { id: pessoa, usuarioId: ctx.usuarioId, ativo: true }, select: { id: true },
  }).catch(() => null)
  if (!alvo) return erro(404, 'Pessoa não encontrada na equipe ativa desta loja.')
  const r = await definirPoliticaRespostaAuto({
    usuarioId: ctx.usuarioId, pessoa, registradoPor: ctx.pessoaChave, entrada: v.dados,
  })
  if (r.politica) {
    await avisarRespostaAutomatica({
      usuarioId: ctx.usuarioId, pessoa, conversaId: '-', claimId: null,
      estado: 'POLITICA',
      detalhe: r.politica.ativo && r.politica.pendenteAtivacao
        ? `Política de resposta automática ATIVA (${r.politica.canalAutorizacao === 'DONO_GLOBAL' ? 'política global do dono, sem autorização individual' : 'opt-in registrado'}), execução PENDENTE de sessão saudável: sessão stale/caída não finge saudável e nada responde sozinho até voltar.`
        : r.politica.ativo
          ? `Política de resposta automática ATIVADA (${r.politica.canalAutorizacao === 'DONO_GLOBAL' ? 'política global do dono, sem autorização individual' : 'opt-in registrado'}) com sessão saudável.`
          : 'Política de resposta automática registrada inativa/desativada.',
    }).catch(() => undefined)
  }
  const dados = {
    politica: dtoPoliticaRespostaAuto(r.politica ?? null),
    sessao: r.sessao ? dtoSessaoRespostaAuto(r.sessao) : null,
    aviso: r.aviso ?? r.erro,
  }
  return r.ok
    ? { ok: true, status: r.status, dados }
    : { ok: false, status: r.status, erro: r.erro, dados }
}

/**
 * Política global do dono (v25): ativa a resposta automática para TODOS os
 * usuários ativos com WhatsApp comercial — inclusive o próprio João — sem
 * autorização individual de cada pessoa. Só a chave do dono/Ultron.
 * Idempotente (repetir sem mudança não grava nem reavisa), auditado por
 * pessoa (autorizadoPor=EQUIPE, canal=DONO_GLOBAL, evidenciaRef do lote),
 * preserva kill-switch/horário/tetos existentes e avisa agente pessoal +
 * Central de quem mudou. Sessão stale entra ativa mas pendenteAtivacao.
 */
export async function ativarTodosRespostaAutomaticaAgente(
  ctx: CtxPonte, body: unknown,
): Promise<ResultadoAcao> {
  if (!(ctx.papel === 'DONO' && ctx.pessoaChave === 'EQUIPE')) {
    return erro(403, 'AUTORIZACAO_DONO_EXIGIDA: ativar a resposta automática para todos é política do dono — só a chave do dono/Ultron, nunca agente de pessoa.')
  }
  const v = validarAtivacaoGlobalRespostaAuto(body)
  if (!v.ok) return erro(400, v.erro)
  const pessoas = await ativarRespostaAutomaticaTodos({
    usuarioId: ctx.usuarioId, autorizadoPor: ctx.pessoaChave, entrada: v.dados,
  })
  for (const item of pessoas.filter(i => i.alterado)) {
    await avisarRespostaAutomatica({
      usuarioId: ctx.usuarioId, pessoa: item.pessoa, conversaId: '-', claimId: null,
      estado: 'POLITICA',
      detalhe: item.estadoExecucao === 'PENDENTE_SESSAO'
        ? 'Política global do dono ATIVOU a resposta automática neste número (sem autorização individual), mas a execução está PENDENTE de sessão saudável: sessão stale/caída não finge saudável, robô interno não cede e nada responde sozinho até a sessão voltar. Avise a pessoa.'
        : item.estadoExecucao === 'KILL_SWITCH'
          ? 'Política global do dono ATIVOU a resposta automática neste número (sem autorização individual), mas o kill-switch continua ligado: nada responde sozinho até liberar. Avise a pessoa.'
          : 'Política global do dono ATIVOU a resposta automática neste número (sem autorização individual), sessão saudável: agente responde sozinho em horário/tetos/escopo seguro, opt-out barra, aviso a cada resposta/escalação. Avise a pessoa.',
    }).catch(() => undefined)
  }
  const contar = (estado: string) => pessoas.filter(i => i.estadoExecucao === estado).length
  return { ok: true, status: 200, dados: {
    autorizadoPor: ctx.pessoaChave, canalAutorizacao: 'DONO_GLOBAL',
    idempotenciaChave: v.dados.idempotenciaChave,
    resumo: {
      totalComWhatsappComercial: pessoas.length,
      ativas: pessoas.filter(i => i.politica.ativo).length,
      executando: contar('EXECUTANDO'),
      pendentesSessao: contar('PENDENTE_SESSAO'),
      killSwitch: contar('KILL_SWITCH'),
      alteradas: pessoas.filter(i => i.alterado).length,
      inalteradas: pessoas.filter(i => !i.alterado).length,
    },
    pessoas: pessoas.map(i => ({
      pessoa: i.pessoa, alterado: i.alterado, estadoExecucao: i.estadoExecucao,
      politica: dtoPoliticaRespostaAuto(i.politica),
      sessao: dtoSessaoRespostaAuto(i.sessao),
    })),
    aviso: 'Política do dono ativa para todos com WhatsApp comercial, sem autorização individual. Execução só com sessão saudável (pendenteAtivacao honesto), horário/tetos/kill-switch/opt-out/escopo seguro/claim preservados; repetir o lote sem mudança é idempotente.',
  } }
}

export async function killSwitchRespostaAutomaticaAgente(
  ctx: CtxPonte, body: unknown,
): Promise<ResultadoAcao> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (typeof b.ligado !== 'boolean') return erro(400, 'Informe ligado: true (parar agora) ou false (liberar o kill-switch; política continua como estava).')
  const pessoa = pessoaAlvoRespostaAuto(ctx, textoLimpo(b.pessoaId, 40))
  if (!pessoa) return erro(403, 'Vendedora/supervisor só no próprio kill-switch; dono informe pessoaId.')
  const politica = await definirKillSwitchRespostaAuto({
    usuarioId: ctx.usuarioId, pessoa, ligado: b.ligado,
  })
  if (!politica) return erro(404, 'Sem política registrada para esta pessoa: nada para liberar.')
  await avisarRespostaAutomatica({
    usuarioId: ctx.usuarioId, pessoa, conversaId: '-', claimId: null, estado: 'POLITICA',
    detalhe: b.ligado
      ? 'Kill-switch da resposta automática LIGADO: nada responde sozinho até liberar.'
      : 'Kill-switch da resposta automática liberado.',
  }).catch(() => undefined)
  return { ok: true, status: 200, dados: {
    politica: dtoPoliticaRespostaAuto(politica),
    aviso: b.ligado ? 'Parado agora.' : 'Kill-switch liberado; vale a política (ativo/horário/tetos).',
  } }
}

/**
 * Responder automaticamente a uma mensagem no comercial. Só o agente
 * pessoal da própria pessoa (vendedora/supervisor com a chave dela), só
 * conversa do número dela — v26: qualquer remetente, lead da carteira ou
 * não — só gatilho que é a última mensagem do contato sem resposta
 * nossa depois. Exceção v25 p/ o próprio João: a chave do dono/Ultron é o
 * agente pessoal dele, então responde automático SÓ no número dele mesmo —
 * vínculo comprovado no servidor (vendedor com papel DONO ou mesmo e-mail
 * do dono da loja), nunca em nome de Ellen/Naiza/qualquer outra pessoa.
 */
export async function responderAutomaticoWhatsappAgente(
  ctx: CtxPonte, body: unknown,
): Promise<ResultadoAcao> {
  if (!podeAgir(ctx, 'assistente')) return erro(403, 'Seu acesso ao Assistente é só para ver.')
  const ehDono = ctx.papel === 'DONO' && ctx.pessoaChave === 'EQUIPE'
  if (!ehDono && !((ctx.papel === 'VENDEDOR' || ctx.papel === 'SUPERVISOR') && ctx.vendedorId)) {
    return erro(403, 'Resposta automática só pelo agente pessoal da própria pessoa (chave dela) — ou, no número do próprio João, pela chave do dono/Ultron. Ninguém responde automático em nome de outra pessoa.')
  }
  const v = validarRespostaAutomatica(body)
  if (!v.ok) return erro(400, v.erro)
  const { conversaId, mensagemGatilhoId, texto, escalar, motivoEscalacao, idempotenciaChave } = v.dados
  const agora = new Date()

  const conversa = await conversaAlvoEnvio(ctx, null, conversaId)
  if (!conversa) return erro(404, 'Conversa não encontrada no seu acesso.')
  const pessoa = conversa.assistente.vendedorId
  if (!ehDono && pessoa !== ctx.vendedorId) {
    return erro(404, 'Conversa não encontrada no seu número comercial.')
  }
  if (ehDono) {
    const [donoLoja, donoNumero] = await Promise.all([
      prisma.proLaboreUsuario.findUnique({
        where: { id: ctx.usuarioId }, select: { email: true },
      }).catch(() => null),
      prisma.vendedor.findFirst({
        where: { id: pessoa, usuarioId: ctx.usuarioId },
        select: { email: true, papel: true },
      }).catch(() => null),
    ])
    const numeroDoProprioDono = !!donoNumero && (donoNumero.papel === 'DONO'
      || (!!donoLoja?.email && !!donoNumero.email
        && donoNumero.email.toLowerCase() === donoLoja.email.toLowerCase()))
    if (!numeroDoProprioDono) {
      return erro(403, 'Resposta automática em nome de outra pessoa é do agente pessoal dela, não do dono/Ultron. A chave do dono só responde automático no número do próprio João (vínculo papel DONO ou mesmo e-mail comprovado no servidor).')
    }
  }
  const gatilho = await prisma.assistenteMensagem.findFirst({
    where: { id: mensagemGatilhoId, conversaId: conversa.id, remetente: 'CONTATO' },
    select: { id: true, texto: true, criadoEm: true },
  }).catch(() => null)
  if (!gatilho) return erro(404, 'Mensagem-gatilho não encontrada nesta conversa (precisa ser mensagem do cliente).')
  const depois = await prisma.assistenteMensagem.findFirst({
    where: { conversaId: conversa.id, criadoEm: { gt: gatilho.criadoEm } },
    orderBy: { criadoEm: 'asc' }, select: { id: true, remetente: true },
  }).catch(() => null)
  if (depois && depois.remetente !== 'CONTATO') {
    return erro(409, 'JA_RESPONDIDO: já houve resposta nossa depois do gatilho (robô, vendedora ou agente); um responde só.')
  }

  const politicaLida = await lerPoliticaRespostaAuto(ctx.usuarioId, pessoa)
  const hashConteudo = texto
    ? hashConteudoEnvio({ conversaId: conversa.id, leadId: conversa.leadId, texto, midiaId: null, legenda: null })
    : null

  // Escalação declarada pelo agente: claim ESCALADA + aviso, sem enviar.
  // Claim ocupado/enviada continua barrando (um responde só).
  const claim = await reivindicarResposta({
    usuarioId: ctx.usuarioId, pessoa, conversaId: conversa.id,
    mensagemGatilhoId, ator: 'AGENTE_PESSOAL',
    politicaId: politicaLida?.id ?? null, politicaVersao: politicaLida?.versao ?? null,
    hashConteudo, idempotenciaChave, agora,
  })
  if (!claim.ok) {
    return { ok: false, status: 409, erro: claim.motivo, dados: {
      claimId: claim.claim?.id ?? null, ator: claim.claim?.ator ?? null,
      statusClaim: claim.claim?.status ?? null, enviado: false,
    } }
  }
  if (claim.reaproveitado) {
    return { ok: true, status: 200, dados: {
      enviado: true, idempotente: true, conversaId: conversa.id,
      claimId: claim.claim.id, mensagemId: claim.claim.respostaMensagemId,
      aviso: 'Idempotência repetida: resposta já enviada e registrada, nenhum reenvio.',
    } }
  }
  const escalarComAviso = async (
    status: 'ESCALADA' | 'BLOQUEADA', motivo: string, httpStatus: number,
  ): Promise<ResultadoAcao> => {
    await concluirClaim(claim.claim.id, status, { motivo })
    await avisarRespostaAutomatica({
      usuarioId: ctx.usuarioId, pessoa, conversaId: conversa.id,
      claimId: claim.claim.id, estado: status, detalhe: motivo,
    }).catch(() => undefined)
    return { ok: false, status: httpStatus, erro: motivo, dados: {
      enviado: false, escalado: true, conversaId: conversa.id, claimId: claim.claim.id,
    } }
  }
  if (escalar) {
    return escalarComAviso('ESCALADA',
      `ESCALADO_PELO_AGENTE: ${motivoEscalacao ?? 'agente declarou que a dona deve responder.'}`, 422)
  }

  const sessao = await saudeSessaoDaPessoa(ctx.usuarioId, pessoa)
  const telefone = normalizarTelefone(conversa.numeroContato) ?? conversa.numeroContato.replace(/\D/g, '')
  const situacao = await situacaoDe(ctx.usuarioId, telefone).catch(() => null)
  const optOut = conversa.followParado === 'PEDIU_PARAR'
    || (!!situacao && situacao.situacao !== 'AUTORIZADO')
  const relogio = politicaLida ? relogioNaPolitica(agora, politicaLida.fusoHorario) : { minutos: 0 }
  const inicioDia = new Date(agora.getTime() - (relogio.minutos * 60 + agora.getSeconds()) * 1000)
  const contagens = await contagensRespostaAuto({
    usuarioId: ctx.usuarioId, pessoa, conversaId: conversa.id, inicioDia, agora,
  })
  const politica = await reconciliarPendenteAtivacao(politicaLida, sessaoSaudavel(sessao))
  const avaliacao = avaliarRespostaAutomatica({
    politica, sessaoSaudavel: sessaoSaudavel(sessao), optOut,
    enviadasUltimaHora: Math.max(0, contagens.ultimaHora - 1),
    enviadasHoje: Math.max(0, contagens.hoje - 1),
    enviadasConversaHoje: Math.max(0, contagens.conversaHoje - 1),
    gatilhoIdadeMin: (agora.getTime() - gatilho.criadoEm.getTime()) / 60000,
    escopo: avaliarEscopoSeguro(texto!, gatilho.texto),
    agora,
  })
  if (!avaliacao.permitido) {
    const httpStatus = avaliacao.motivo?.startsWith('TETO') ? 429
      : avaliacao.motivo === 'OPT_OUT' || avaliacao.motivo === 'SEM_POLITICA'
        || avaliacao.motivo === 'POLITICA_INATIVA' || avaliacao.motivo === 'KILL_SWITCH' ? 403
      : avaliacao.motivo === 'SESSAO_NAO_SAUDAVEL' ? 409 : 422
    return escalarComAviso(
      avaliacao.motivo === 'ESCOPO_ESCALAR' ? 'ESCALADA' : 'BLOQUEADA',
      `${avaliacao.motivo}: ${avaliacao.detalhe}`, httpStatus)
  }

  // Aprovação automática amarrada: token v23 com política/versão+gatilho.
  // pedidoDona aqui NÃO é pedido por mensagem: é a autorização registrada
  // na política (dono global v25 ou opt-in v24), já conferida acima; o
  // body público continua recusando. Dono no próprio número declara
  // emNomeDePessoaId (identidade registrada v23).
  const vinculo: VinculoRespostaAutomatica = {
    politicaId: politica!.id, politicaVersao: politica!.versao, mensagemGatilhoId,
  }
  const corpoEnvio = {
    pedidoDona: true, conversaId: conversa.id, texto,
    idempotenciaChave: `auto-${idempotenciaChave}`.slice(0, 80),
    ...(ehDono ? { emNomeDePessoaId: pessoa } : {}),
  }
  const aprovacao = await aprovarEnvioWhatsappAgente(ctx, corpoEnvio, vinculo)
  if (!aprovacao.ok) {
    await concluirClaim(claim.claim.id, 'FALHA', { motivo: aprovacao.erro ?? 'aprovação automática recusada' })
    await avisarRespostaAutomatica({
      usuarioId: ctx.usuarioId, pessoa, conversaId: conversa.id, claimId: claim.claim.id,
      estado: 'FALHA', detalhe: `Aprovação automática recusada: ${aprovacao.erro ?? 'sem detalhe'}`,
    }).catch(() => undefined)
    return { ok: false, status: aprovacao.status, erro: aprovacao.erro, dados: {
      enviado: false, escalado: true, conversaId: conversa.id, claimId: claim.claim.id,
    } }
  }
  const envio = await enviarWhatsappAgente(ctx, {
    ...corpoEnvio, aprovacaoToken: aprovacao.dados?.aprovacaoToken,
  }, vinculo)
  if (!envio.ok) {
    await concluirClaim(claim.claim.id, 'FALHA', { motivo: envio.erro ?? 'envio recusado' })
    await avisarRespostaAutomatica({
      usuarioId: ctx.usuarioId, pessoa, conversaId: conversa.id, claimId: claim.claim.id,
      estado: 'FALHA', detalhe: `Envio automático não saiu: ${envio.erro ?? 'sem detalhe'}`,
    }).catch(() => undefined)
    return { ok: false, status: envio.status, erro: envio.erro, dados: {
      enviado: false, escalado: true, conversaId: conversa.id, claimId: claim.claim.id,
    } }
  }
  const mensagemId = typeof envio.dados?.mensagemId === 'string' ? envio.dados.mensagemId : null
  await concluirClaim(claim.claim.id, 'ENVIADA', { respostaMensagemId: mensagemId })
  await avisarRespostaAutomatica({
    usuarioId: ctx.usuarioId, pessoa, conversaId: conversa.id, claimId: claim.claim.id,
    estado: 'ENVIADA',
    detalhe: 'Agente pessoal respondeu automaticamente dentro da política registrada (dono global ou opt-in; escopo seguro, sem preço/condição).',
  }).catch(() => undefined)
  return { ok: true, status: 201, dados: {
    enviado: true, idempotente: envio.dados?.idempotente === true,
    conversaId: conversa.id, leadId: conversa.leadId, mensagemId,
    claimId: claim.claim.id, politicaId: politica!.id, politicaVersao: politica!.versao,
    mensagemGatilhoId, hashConteudo,
    aviso: 'Resposta automática enviada e registrada; agente pessoal/Central avisados. Robô interno não responde esta mensagem (claim único).',
  } }
}

// ---------- Registro do motor reserva (v28, ator MOTOR) ----------
// Só a chave do dono/Ultron (mesmo padrão do worker de ligação): o motor
// Baileys pareado responde fora do ARIES quando a Evolution está morta e
// REGISTRA aqui o claim — histórico, aviso agente pessoal/Central e tetos
// passam a enxergar a resposta. Este endpoint não envia nada, não aceita
// pedido de envio e não devolve token: envio livre continua proibido.

const dtoClaimMotor = (c: {
  id: string; pessoa: string; ator: string; status: string
  conversaId: string | null; mensagemGatilhoId: string | null
  mensagemExternaId: string | null; destinoMascarado: string | null
  destinoHash: string | null; tipoMensagem: string | null
  hashConteudo: string | null; respostaExternaId: string | null
  politicaId: string | null; politicaVersao: number | null
  motivo: string | null; expiraEm: Date | null; criadoEm: Date
}) => ({
  claimId: c.id, pessoa: c.pessoa, ator: c.ator, status: c.status,
  conversaId: c.conversaId, mensagemGatilhoId: c.mensagemGatilhoId,
  mensagemExternaId: c.mensagemExternaId, destinoMascarado: c.destinoMascarado,
  destinoHash: c.destinoHash, tipo: c.tipoMensagem, textoHash: c.hashConteudo,
  respostaExternaId: c.respostaExternaId,
  politicaId: c.politicaId, politicaVersao: c.politicaVersao,
  motivo: c.motivo, expiraEm: c.expiraEm, criadoEm: c.criadoEm,
})

async function avisarClaimMotor(
  usuarioId: string,
  claim: { id: string; pessoa: string; conversaId: string | null; status: string; tipoMensagem: string | null; destinoMascarado: string | null },
): Promise<void> {
  if (claim.status !== 'ENVIADA' && claim.status !== 'FALHA') return
  await avisarRespostaAutomatica({
    usuarioId, pessoa: claim.pessoa, conversaId: claim.conversaId ?? '-',
    claimId: claim.id, estado: claim.status,
    detalhe: claim.status === 'ENVIADA'
      ? `Motor reserva (Baileys pareado, fora do ARIES/Evolution) respondeu automaticamente${claim.tipoMensagem ? ` (${claim.tipoMensagem})` : ''} para destino ${claim.destinoMascarado ?? 'mascarado'}: claim ator MOTOR registrado, conta nos tetos e ninguém responde esta mensagem de novo. Continue a conversa sem repetir a resposta do motor.`
      : 'Motor reserva (Baileys pareado) tentou responder fora do ARIES e falhou: claim ator MOTOR registrado como FALHA; a conversa precisa de atendimento da pessoa/agente.',
  }).catch(() => undefined)
}

export async function registrarMotorRespostaAutomaticaAgente(
  ctx: CtxPonte, body: unknown,
): Promise<ResultadoAcao> {
  if (!(ctx.papel === 'DONO' && ctx.pessoaChave === 'EQUIPE')) {
    return erro(403, 'REGISTRO_MOTOR_SOMENTE_DONO: registrar claim do motor reserva é só pela chave do dono/Ultron (worker do motor); agente de pessoa não registra em nome do motor.')
  }
  const v = validarRegistroMotorRespostaAuto(body)
  if (!v.ok) return erro(400, v.erro)
  const alvo = await prisma.vendedor.findFirst({
    where: { id: v.dados.pessoaId, usuarioId: ctx.usuarioId, ativo: true }, select: { id: true },
  }).catch(() => null)
  if (!alvo) return erro(404, 'Pessoa não encontrada na equipe ativa desta loja.')
  const r = await registrarClaimMotor({ usuarioId: ctx.usuarioId, entrada: v.dados })
  if (!r.ok) {
    return { ok: false, status: r.status, erro: r.erro, dados: r.claim ? dtoClaimMotor(r.claim) : undefined }
  }
  // Aviso Central só quando o fato nasce aqui (criação ENVIADA/FALHA ou
  // conclusão via replay): replay idêntico não reavisa.
  if (r.concluidoAgora) {
    await avisarClaimMotor(ctx.usuarioId, r.claim)
  }
  return { ok: true, status: r.reaproveitado ? 200 : 201, dados: {
    ...dtoClaimMotor(r.claim), reaproveitado: r.reaproveitado, enviadoPeloServidor: false,
    aviso: r.claim.status === 'REIVINDICADA'
      ? 'Claim do motor registrado (REIVINDICADA): um responde só. Envie pelo motor e conclua em POST /acoes/whatsapp/resposta-automatica/motor-registro/:claimId/concluir com ENVIADA/FALHA.'
      : 'Resposta do motor registrada no histórico (ator MOTOR), conta nos tetos e agente pessoal/Central avisados. Servidor não enviou nada.',
  } }
}

export async function concluirMotorRespostaAutomaticaAgente(
  ctx: CtxPonte, claimId: string, body: unknown,
): Promise<ResultadoAcao> {
  if (!(ctx.papel === 'DONO' && ctx.pessoaChave === 'EQUIPE')) {
    return erro(403, 'REGISTRO_MOTOR_SOMENTE_DONO: concluir claim do motor reserva é só pela chave do dono/Ultron.')
  }
  const v = validarConclusaoMotorRespostaAuto(body)
  if (!v.ok) return erro(400, v.erro)
  const r = await concluirClaimMotor({
    usuarioId: ctx.usuarioId, claimId, status: v.dados.status,
    respostaExternaId: v.dados.respostaExternaId, motivo: v.dados.motivo,
  })
  if (!r.ok) {
    return { ok: false, status: r.status, erro: r.erro, dados: r.claim ? dtoClaimMotor(r.claim) : undefined }
  }
  if (!r.reaproveitado) await avisarClaimMotor(ctx.usuarioId, r.claim)
  return { ok: true, status: 200, dados: {
    ...dtoClaimMotor(r.claim), reaproveitado: r.reaproveitado, enviadoPeloServidor: false,
    aviso: 'Claim do motor concluído e registrado; agente pessoal/Central avisados. Servidor não enviou nada.',
  } }
}
