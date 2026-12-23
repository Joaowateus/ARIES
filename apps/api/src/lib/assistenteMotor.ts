// Motor do Assistente Comercial ligado ao WhatsApp de verdade: recebe os
// eventos do servidor Evolution (webhook), decide se a mensagem é de um lead
// novo, conduz o roteiro, passa a conversa pro vendedor e cria o Lead no CRM.
//
// Cadastro automático (independe das respostas): o contato novo que chama o
// vendedor entra no CRM, etapa Lead, já na primeira mensagem. Telefone que já
// tem lead aberto não duplica; lead perdido que volta a chamar vira follow
// pra hoje. Lead excluído do CRM nunca mais é cadastrado sozinho.
//
// Regras de segurança (o número é o WhatsApp pessoal/comercial do vendedor):
// - Só responde contato NOVO: veio de anúncio, usou uma frase de campanha,
//   ou nunca conversou com o vendedor (nem aqui, nem no histórico do
//   servidor). Na dúvida, não responde.
// - Parou de vez quando o vendedor digita qualquer coisa na conversa.
// - Conversa pessoal nunca é guardada: só o número entra na lista de
//   ignorados, pro assistente nunca se meter ali.
// - Grupo, status e canal são ignorados.

import { atualizarStatusDoProvedor, destinatarioRecente, ehEcoDoDisparo, registrarResposta } from './disparo/motor'
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { registrarEventoConexao } from './whatsappConexao'
import { chaveTelefone } from './whatsappSaudeRegras'
import { avancarPorFatos } from './jornadaRegras'
import { sincronizarLevantamento, linhasDaFicha, criarAtividadeDoBastao } from './assistentePreVendaCrm'
import { lerCadenciaDaConversa, quandoDoPasso, rotuloCadencia, type CadenciaDaConversa } from './assistenteCadencia'
import { DESTINOS_FORA_DA_REATIVACAO, SEM_CLIENTE_BLOQUEADO } from './etapasJornada'
import { logger } from './logger'
import { agenteDaPessoa, enviarComoPessoa } from './agenteEnvio'
import { diaBrasilia, inicioDoDiaBrasilia } from './socialMediaSync'
import { conversasRecentes, enviarImagem, enviarTexto, historicoDoContato, mensagensDoContato, perfilInstancia } from './whatsappEvolution'
import { DadosDoCliente, lerDadosDoCliente, mascararDadosPessoais, nomeFraco, nomeProprio, resumoDosDados, temIntencaoDeCompra } from './assistenteCaptura'
import { lerImagem } from './armazenamento'
import { MidiaRecebida, registrarMidias } from './assistenteMidia'
import { aplicarRecibosConversa } from './ponteEventos'
import { aplicarCadenciasDoLeadNovo } from './ligacoes'
import { donoRecompra } from './leadCrmMotorRegras'
import { origemPorCodigo } from './smAtribuicao'
import {
  ConfigAssistente, ContextoRoteiro, Desfecho, EstadoRoteiro, MidiaPasso, PassoRoteiro, TEXTO_MENU,
  avancarRoteiro, casaGatilho, complementarResposta, desiste, interpretarComando, iniciarRoteiro, lerConfig, linhasResumo, respostaDoCampo, textoPergunta,
} from './assistenteRoteiro'
import { ItemAtivo, VitrineLoja, baseParaRobo, registrarUso, respostasAtivas, vitrineDaLoja } from './assistenteRespostas'
import { ResultadoSimulacao, formatarCpf, leituraCredito, resumoSimulacao } from './assistenteSimulacao'
import { calcularNota } from './assistenteNota'
import { Avanco, Etiqueta, ROTULO_ETAPA, etiquetasDoLead, proximaEtapa, rebaixadoHaPouco } from './assistenteJornada'
import { ConfigFollow, FluxoFollow, PassoFollow, ROTULO_SITUACAO, SituacaoFollow, baseDoFollow, dentroDoHorario, escolherFluxo, fimDoFluxo, fluxoDa, inicioDoDiaBrt, lerConfigFollow, proximoFollow, quandoDevido, situacaoDoFollow } from './assistenteFollow'
import { preencherResposta } from './assistenteConhecimento'
import { MotoVitrine, acharMotos, nomeDaMoto } from './assistenteVitrine'
import { interpretarPergunta } from './assistentePessoal'
import { leadsEsperando, primeiroNomeVendedor, responderPergunta, resumoDoDia, tempoDesde as tempoDesdePessoal } from './assistentePessoalDados'
import { pl } from './formato'
import { agenteRespondeSozinhoAgora, avisarRespostaAutomatica, concluirClaim, contagensRespostaAuto, lerPoliticaRespostaAuto, reivindicarResposta } from './respostaAutomatica'
import { gerarRespostaRapida, lerContextoProcesso, type RespostaRapida } from './respostaRapidaRegras'

export const STATUS_ABERTOS = ['ATIVA', 'AGUARDANDO_VENDEDOR', 'ASSUMIDA']
// Mais velha que isso o robô não responde (servidor fora do ar, reentrega);
// até um dia ainda entra no CRM, sem resposta automática.
const MAX_IDADE_MENSAGEM_MS = 10 * 60_000
const MAX_IDADE_CADASTRO_MS = 24 * 3600e3
const TEXTO_SO_TEXTO = 'Por aqui eu só consigo ler mensagens de texto 🙂 Pode me responder escrevendo?'

type AssistenteCompleto = Prisma.AssistenteComercialGetPayload<{ include: { vendedor: { select: { id: true; nome: true; usuarioId: true } } } }>

export interface MensagemWhatsapp {
  id: string | null
  jid: string
  numero: string
  deMim: boolean
  texto: string
  ehTexto: boolean
  nomePerfil: string | null
  instanteMs: number | null
  veioDeAnuncio: boolean
  tituloAnuncio: string | null
  // Id do anúncio (clique para WhatsApp) que a Meta manda na 1ª mensagem.
  anuncioId: string | null
  // Endereço "@lid" sem o telefone ao lado: `numero` é só um identificador.
  semTelefone: boolean
  // Áudio, foto, vídeo, documento ou figurinha: o arquivo é baixado depois
  // (ver assistenteMidia) e sai pela prévia temporária da ponte (v14).
  midia: { tipo: MidiaRecebida['tipo']; mime: string | null; segundos: number | null; nomeArquivo: string | null } | null
}

export function soDigitos(v: string | null | undefined): string {
  return (v ?? '').replace(/\D/g, '')
}

export function formatarTelefone(digitos: string): string {
  const d = soDigitos(digitos)
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) {
    const ddd = d.slice(2, 4)
    const resto = d.slice(4)
    return `+55 ${ddd} ${resto.slice(0, resto.length - 4)}-${resto.slice(-4)}`
  }
  return d ? `+${d}` : ''
}

// ---------- Leitura do payload da Evolution ----------

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

const MIDIA_ROTULO: Record<string, string> = {
  audioMessage: '[áudio]', imageMessage: '[imagem]', videoMessage: '[vídeo]', documentMessage: '[documento]',
  stickerMessage: '[figurinha]', locationMessage: '[localização]', contactMessage: '[contato]', ptvMessage: '[vídeo]',
}

// Áudio, foto, vídeo, documento e figurinha viram arquivo para ouvir/ver na
// conversa e na prévia da ponte (v14 — antes vídeo/documento/figurinha eram
// só rótulo). Arquivo acima do teto de resposta da API fica INDISPONIVEL com
// o tamanho registrado, sem inventar disponibilidade.
function midiaDaMensagem(message: Obj): MensagemWhatsapp['midia'] {
  const seg = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null }
  const mime = (v: unknown) => str(v)?.split(';')[0].trim() ?? null
  if (message.audioMessage) { const a = obj(message.audioMessage); return { tipo: 'AUDIO', mime: mime(a.mimetype), segundos: seg(a.seconds), nomeArquivo: null } }
  if (message.imageMessage) { const i = obj(message.imageMessage); return { tipo: 'IMAGEM', mime: mime(i.mimetype), segundos: null, nomeArquivo: null } }
  if (message.videoMessage || message.ptvMessage) { const v = obj(message.videoMessage ?? message.ptvMessage); return { tipo: 'VIDEO', mime: mime(v.mimetype), segundos: seg(v.seconds), nomeArquivo: null } }
  if (message.documentMessage) { const d = obj(message.documentMessage); return { tipo: 'DOCUMENTO', mime: mime(d.mimetype), segundos: null, nomeArquivo: str(d.fileName)?.slice(0, 180) ?? null } }
  if (message.stickerMessage) { const f = obj(message.stickerMessage); return { tipo: 'FIGURINHA', mime: mime(f.mimetype) ?? 'image/webp', segundos: null, nomeArquivo: null } }
  return null
}

function extrairTexto(message: Obj): { texto: string; ehTexto: boolean } {
  const ext = obj(message.extendedTextMessage)
  const candidatos = [
    message.conversation, ext.text,
    obj(message.imageMessage).caption, obj(message.videoMessage).caption, obj(message.documentMessage).caption,
    obj(message.buttonsResponseMessage).selectedDisplayText, obj(obj(message.listResponseMessage)).title,
    obj(message.templateButtonReplyMessage).selectedDisplayText,
  ]
  const texto = candidatos.map(str).find(Boolean)
  if (texto) return { texto, ehTexto: true }
  const tipo = Object.keys(message).find(k => MIDIA_ROTULO[k])
  return { texto: tipo ? MIDIA_ROTULO[tipo] : '[mensagem]', ehTexto: false }
}

// Clique em anúncio "enviar mensagem pelo WhatsApp" chega com o anúncio de
// origem anexado (externalAdReply / conversionSource).
function contextosDaMensagem(dados: Obj, message: Obj): Obj[] {
  return [obj(dados.contextInfo), ...Object.values(message).map(v => obj(obj(v).contextInfo))]
}

function veioDeAnuncio(contextos: Obj[]): boolean {
  return contextos.some(c => {
    const ad = obj(c.externalAdReply)
    const fonte = `${str(c.conversionSource) ?? ''} ${str(c.entryPointConversionSource) ?? ''}`
    return str(ad.sourceType) === 'ad' || !!str(ad.sourceId) || /\bads?\b|ctwa|fb_ads/i.test(fonte)
  })
}

// Título do anúncio do clique para WhatsApp (ex.: "Onix 2020") — vai pra observação do lead.
function idDoAnuncio(contextos: Obj[]): string | null {
  for (const c of contextos) { const id = str(obj(c.externalAdReply).sourceId)?.trim(); if (id) return id.slice(0, 64) }
  return null
}

function tituloDoAnuncio(contextos: Obj[]): string | null {
  for (const c of contextos) {
    const ad = obj(c.externalAdReply)
    const titulo = (str(ad.title) ?? str(ad.body))?.trim()
    if (titulo) return titulo.slice(0, 120)
  }
  return null
}

export function lerMensagens(dadosBrutos: unknown): MensagemWhatsapp[] {
  const d = obj(dadosBrutos)
  const lista: unknown[] = Array.isArray(dadosBrutos) ? dadosBrutos : Array.isArray(d.messages) ? d.messages : [dadosBrutos]
  const saida: MensagemWhatsapp[] = []
  for (const bruto of lista) {
    const dados = obj(bruto)
    const key = obj(dados.key)
    const remoteJid = str(key.remoteJid)
    if (!remoteJid) continue
    if (remoteJid.endsWith('@g.us') || remoteJid.endsWith('@broadcast') || remoteJid.endsWith('@newsletter') || remoteJid === 'status@broadcast') continue
    const message = obj(dados.message)
    if (message.protocolMessage || message.reactionMessage || message.pollUpdateMessage) continue
    // Endereço "@lid" (identificador anônimo novo do WhatsApp) — o número de
    // telefone vem num campo alternativo quando o servidor conhece.
    const alternativo = str(key.remoteJidAlt) ?? str(key.senderPn) ?? str(dados.senderPn)
    const jidTelefone = remoteJid.endsWith('@lid') && alternativo ? alternativo : remoteJid
    const numero = soDigitos(jidTelefone.split('@')[0].split(':')[0])
    if (!numero) continue
    const { texto, ehTexto } = extrairTexto(message)
    const contextos = contextosDaMensagem(dados, message)
    const ts = Number(dados.messageTimestamp)
    saida.push({
      id: str(key.id),
      jid: remoteJid,
      numero,
      deMim: key.fromMe === true,
      texto,
      ehTexto,
      nomePerfil: str(dados.pushName),
      instanteMs: Number.isFinite(ts) && ts > 0 ? (ts > 1e12 ? ts : ts * 1000) : null,
      veioDeAnuncio: veioDeAnuncio(contextos),
      tituloAnuncio: tituloDoAnuncio(contextos),
      anuncioId: idDoAnuncio(contextos),
      semTelefone: jidTelefone.endsWith('@lid'),
      midia: midiaDaMensagem(message),
    })
  }
  return saida
}

// Atualização de status (MESSAGES_UPDATE): o id da mensagem e o novo status (entregue, lida).
function lerAtualizacoes(dadosBrutos: unknown): Array<{ providerId: string; status: string; instanteMs: number | null }> {
  const lista = Array.isArray(dadosBrutos) ? dadosBrutos : [dadosBrutos]
  const NUMERICO: Record<string, string> = { '1': 'PENDING', '2': 'SERVER_ACK', '3': 'DELIVERY_ACK', '4': 'READ', '5': 'PLAYED' }
  return lista.flatMap(b => {
    const d = obj(b)
    const key = obj(d.key)
    const upd = obj(d.update)
    const id = str(d.keyId) ?? str(key.id) ?? str(d.messageId) ?? null
    const bruto = d.status ?? upd.status
    const status = bruto == null ? null : NUMERICO[String(bruto)] ?? String(bruto)
    const ts = Number(d.dateTime ?? d.messageTimestamp ?? 0)
    return id && status ? [{ providerId: id, status, instanteMs: Number.isFinite(ts) && ts > 0 ? (ts > 1e12 ? ts : ts * 1000) : null }] : []
  })
}

// ---------- Entrada do webhook ----------

export async function processarWebhookAssistente(segredo: string, corpo: unknown): Promise<number> {
  const assistente = await prisma.assistenteComercial.findUnique({
    where: { webhookSegredo: segredo },
    include: { vendedor: { select: { id: true, nome: true, usuarioId: true } } },
  })
  if (!assistente) return 404
  const c = obj(corpo)
  const evento = (str(c.event) ?? '').toLowerCase().replace(/_/g, '.')
  // Aviso de outra sessão (ex.: a antiga que ficou presa no servidor): ignora, não mexe no status.
  const deOnde = str(c.instance)
  if (deOnde && assistente.instancia && deOnde !== assistente.instancia) return 200

  if (evento === 'connection.update') {
    // Item 7: evento de conexão é prova de vida — sem isto o ultimoEventoEm
    // ficava anterior à conexão (Ellen) e o status parecia velho/mentiroso.
    await prisma.assistenteComercial.update({ where: { id: assistente.id }, data: { ultimoEventoEm: new Date() } }).catch(() => {})
    await tratarConexao(assistente, obj(c.data))
    return 200
  }
  // Recibos (MESSAGES_UPDATE): Disparo e, desde a v14, também a conversa —
  // ACEITA/ENTREGUE/LIDA/REPRODUZIDA monotônicos na mensagem, com evento
  // no outbox da ponte para o agente pessoal saber na hora.
  if (evento === 'messages.update') {
    await prisma.assistenteComercial.update({ where: { id: assistente.id }, data: { ultimoEventoEm: new Date() } }).catch(() => {})
    const atualizacoes = lerAtualizacoes(c.data)
    await atualizarStatusDoProvedor(atualizacoes).catch(e => logger.warn({ err: e }, 'disparo: falha ao ler entregue/lida'))
    await aplicarRecibosConversa(atualizacoes).catch(e => logger.warn({ err: e }, 'ponte: falha ao aplicar recibo da conversa'))
    return 200
  }
  if (evento !== 'messages.upsert') return 200

  // v28: o webhook que chegou É a prova de vida — grava ANTES de tratar as
  // mensagens. Com atenção a partir de 60min sem evento, sessão quieta que
  // recebe mensagem voltaria ATENCAO na leitura de saúde dentro do
  // tratamento e a resposta rápida/agente não executaria (ativação quebrada
  // por silêncio, não por queda). Evento recebido = sessão viva agora.
  await prisma.assistenteComercial.update({ where: { id: assistente.id }, data: { ultimoEventoEm: new Date() } }).catch(() => {})
  const midias: MidiaRecebida[] = []
  for (const m of lerMensagens(c.data)) {
    try {
      await tratarMensagem(assistente, m)
      if (m.midia && m.id) midias.push({ providerId: m.id, ...m.midia })
    } catch (e) {
      logger.error({ err: e, assistenteId: assistente.id }, 'assistente: falha ao processar mensagem')
    }
  }
  // Áudios e fotos das mensagens gravadas: baixa já (com prazo) para ouvir/ver na conversa.
  if (midias.length) await registrarMidias(assistente.vendedor.usuarioId, midias).catch(e => logger.warn({ err: e }, 'assistente: falha ao registrar mídia'))
  await prisma.assistenteComercial.update({ where: { id: assistente.id }, data: { ultimoEventoEm: new Date() } })
  return 200
}

async function tratarConexao(a: AssistenteCompleto, dados: Obj) {
  const estado = str(dados.state)
  if (!estado) return
  // O motivo da queda (statusReason do Baileys) decide se é passageira ou se precisa de QR novo;
  // queda passageira não derruba o status (o servidor religa sozinho e a tela parava de piscar).
  // "Precisa reconectar" só sai com QR novo, não com o servidor religando sozinho.
  const motivoBruto = (dados as { statusReason?: unknown }).statusReason
  const motivo = motivoBruto != null && Number.isFinite(Number(motivoBruto)) ? Number(motivoBruto) : null
  const atual = await prisma.assistenteComercial.findUnique({ where: { id: a.id }, select: { id: true, status: true, eventosConexao: true } })
  if (!atual) return
  if ((await registrarEventoConexao(atual, estado, motivo)) === 'CONECTAR') await marcarConectado({ ...a, status: atual.status })
}

export async function marcarConectado(a: { id: string; instancia: string | null; status: string; nomeExibicao: string | null }) {
  let perfil = { numero: null as string | null, nome: null as string | null, fotoUrl: null as string | null }
  if (a.instancia) {
    try { perfil = await perfilInstancia(a.instancia) } catch (e) { logger.warn({ err: e }, 'assistente: perfil da instância indisponível') }
  }
  await prisma.assistenteComercial.update({
    where: { id: a.id },
    data: {
      status: 'CONECTADO', motivoQueda: null, ultimoEventoEm: new Date(),
      ...(a.status !== 'CONECTADO' && { conectadoEm: new Date() }),
      ...(perfil.numero && { numeroWhatsapp: perfil.numero }),
      ...(perfil.nome && !a.nomeExibicao && { nomeExibicao: perfil.nome }),
      ...(perfil.fotoUrl && { fotoPerfilUrl: perfil.fotoUrl }),
    },
  })
}

async function tratarMensagem(a: AssistenteCompleto, m: MensagemWhatsapp) {
  // Mensagem antiga (reentrega depois de o servidor ficar fora do ar,
  // sincronização) nunca dispara resposta; do cliente, até um dia, ainda
  // vira lead (sem o robô).
  const idade = m.instanteMs ? Date.now() - m.instanteMs : 0
  if (idade > MAX_IDADE_CADASTRO_MS) return
  const atrasada = idade > MAX_IDADE_MENSAGEM_MS
  const proprio = !!a.numeroWhatsapp && m.numero === a.numeroWhatsapp
  if (m.deMim) {
    if (atrasada) return
    if (proprio) await tratarSuporte(a, m)
    else await tratarMensagemDoVendedor(a, m)
    return
  }
  if (proprio) return
  await tratarMensagemDoContato(a, m, { semRobo: atrasada })
}

async function numeroDaEquipe(usuarioId: string, numero: string): Promise<boolean> {
  // Item 7: chave DDD+8 — só o final 8 tratava número de outro DDD como equipe.
  const chave = chaveTelefone(numero)
  if (!chave) return false
  const sessoes = await prisma.assistenteComercial.findMany({
    where: { vendedor: { usuarioId }, numeroWhatsapp: { endsWith: numero.slice(-8) } },
    select: { numeroWhatsapp: true },
  })
  return sessoes.some(x => chaveTelefone(x.numeroWhatsapp) === chave)
}

async function jaRegistrada(providerId: string | null): Promise<boolean> {
  if (!providerId) return false
  return !!(await prisma.assistenteMensagem.findUnique({ where: { providerId }, select: { id: true } }))
}

function contexto(a: AssistenteCompleto, cfg: ConfigAssistente, nomeContato: string): ContextoRoteiro {
  return { nomeContato, vendedor: a.vendedor.nome, empresa: cfg.nomeEmpresa }
}

async function comTrava<T>(chave: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${chave}))) t`
    return fn(tx)
  }, { maxWait: 10_000, timeout: 15_000 })
}

// ---------- Vendedor digitou no celular ----------

async function tratarMensagemDoVendedor(a: AssistenteCompleto, m: MensagemWhatsapp) {
  if (await jaRegistrada(m.id)) return // eco de algo que o próprio assistente/painel mandou
  // Eco de uma mensagem de campanha (Disparo): não é o vendedor escrevendo — não marca conversa pessoal.
  if (await ehEcoDoDisparo(a.id, m.numero, m.texto, m.id)) return
  const conversa = await prisma.assistenteConversa.findFirst({
    where: { assistenteId: a.id, tipo: 'LEAD', numeroContato: m.numero, status: { in: STATUS_ABERTOS } },
    orderBy: { criadoEm: 'desc' },
  })
  if (!conversa) {
    // O vendedor escreveu primeiro para alguém que já está no CRM (lead do
    // Instagram, da loja): a conversa passa a ser acompanhada (etiquetas,
    // nota, follow).
    const lead = m.semTelefone ? null : await leadAbertoDoTelefone(a.vendedor.usuarioId, m.numero)
    if (lead) {
      const agora = new Date()
      const criada = await prisma.assistenteConversa.create({
        data: {
          assistenteId: a.id, tipo: 'LEAD', robo: false, status: 'ASSUMIDA', assumidaEm: agora, leadId: lead.id,
          nomeContato: lead.nomeCliente, numeroContato: m.numero, jid: m.jid, ultimaMensagemEm: agora,
          mensagens: { create: { remetente: 'VENDEDOR', texto: m.texto, providerId: m.id, tipoMidia: m.midia?.tipo ?? null, reciboStatus: 'ACEITA', reciboEm: new Date(), enviadaEm: m.instanteMs ? new Date(m.instanteMs) : undefined, pessoaId: a.vendedorId } },
        },
        select: { id: true },
      })
      await prisma.assistenteContatoIgnorado.deleteMany({ where: { assistenteId: a.id, numero: m.numero, motivo: 'CONVERSA_PESSOAL' } })
      await prisma.assistenteContatoForaCrm.deleteMany({ where: { assistenteId: a.id, numero: m.numero } })
      await avaliarJornada(criada.id).catch(e => logger.warn({ err: e }, 'assistente: falha na jornada do lead'))
      return
    }
    // Conversa pessoal/antiga do vendedor: só marca o número pra nunca
    // ser tratado como lead. O conteúdo não é guardado.
    await prisma.assistenteContatoIgnorado.upsert({
      where: { assistenteId_numero: { assistenteId: a.id, numero: m.numero } },
      update: {},
      create: { assistenteId: a.id, numero: m.numero, motivo: 'CONVERSA_PESSOAL' },
    })
    return
  }
  // O eco da mensagem do assistente às vezes chega antes de o envio
  // terminar de gravar o ID — reconhece pelo texto recente.
  const eco = await prisma.assistenteMensagem.findFirst({
    where: { conversaId: conversa.id, remetente: { in: ['ASSISTENTE', 'VENDEDOR'] }, providerId: null, texto: m.texto, criadoEm: { gte: new Date(Date.now() - 2 * 60_000) } },
  })
  if (eco) {
    if (m.id) await prisma.assistenteMensagem.update({ where: { id: eco.id }, data: { providerId: m.id, criadoEm: new Date() } }).catch(() => undefined)
    return
  }
  const agora = new Date()
  await prisma.$transaction([
    prisma.assistenteMensagem.create({ data: { conversaId: conversa.id, remetente: 'VENDEDOR', texto: m.texto, providerId: m.id, tipoMidia: m.midia?.tipo ?? null, reciboStatus: 'ACEITA', reciboEm: new Date(), enviadaEm: m.instanteMs ? new Date(m.instanteMs) : undefined, pessoaId: a.vendedorId } }),
    prisma.assistenteConversa.update({
      where: { id: conversa.id },
      data: {
        ultimaMensagemEm: agora,
        ...(conversa.status !== 'ASSUMIDA' && { status: 'ASSUMIDA', assumidaEm: agora }),
      },
    }),
  ])
  await avaliarJornada(conversa.id).catch(e => logger.warn({ err: e }, 'assistente: falha na jornada do lead'))
}

// ---------- Contato escreveu ----------

interface AcaoPendente { conversaId: string; jid: string; passo: PassoRoteiro | null; mensagensAvulsas: string[]; nomeContato: string; origem: string | null; mensagemGatilhoId: string | null; rapida?: RespostaRapida | null }

async function tratarMensagemDoContato(a: AssistenteCompleto, m: MensagemWhatsapp, opcoes: { semRobo?: boolean } = {}) {
  if (await jaRegistrada(m.id)) return
  // Mensagem vinda do WhatsApp conectado de alguém da equipe (comunicado do Disparo, conversa interna):
  // nunca vira lead nem aciona o robô. Se for resposta a uma campanha, fica registrada nela.
  if (!m.semTelefone && await numeroDaEquipe(a.vendedor.usuarioId, m.numero)) {
    await registrarResposta(a.id, m.numero, m.texto, null).catch(e => logger.warn({ err: e }, 'disparo: falha ao registrar a resposta da equipe'))
    return
  }
  const cfg = lerConfig(a.configuracao)
  // Doutrina v26 (decisão do João 19/12/2026): sem limitador de carteira —
  // política ativa EXECUTANDO responde TODO MUNDO que mandar mensagem no
  // comercial, lead da carteira ou não, contato novo, conhecido, conversa
  // pessoal ou marcado "não é lead". Agente pessoal é o respondedor e o
  // robô interno cede (um responde só). Ativa mas pendente/stale: robô
  // segue nas regras antigas. Travas que ficam: opt-out, horário/tetos/
  // kill-switch/escopo seguro da política e anti-loop entre números
  // comerciais da equipe (retorno antecipado acima).
  const agentePrioritario = await agenteRespondeSozinhoAgora(a.vendedor.usuarioId, a.vendedorId)
    .catch(() => false)
  const semRoboEfetivo = !!opcoes.semRobo || agentePrioritario
  // Ficha que o cliente mandou por conta própria ("CPF: ... NASCIMENTO: ...").
  const dados = m.ehTexto ? lerDadosDoCliente(m.texto) : null

  // Checagens que precisam de rede ficam fora da trava.
  const aberta = await prisma.assistenteConversa.findFirst({
    where: { assistenteId: a.id, tipo: 'LEAD', numeroContato: m.numero, status: { in: STATUS_ABERTOS } },
    select: { id: true },
  })
  // Respostas aprovadas da base (dúvidas no meio do roteiro). Base fora do
  // ar não para o atendimento: o roteiro segue sem elas.
  const [ativos, vitrine]: [ItemAtivo[], VitrineLoja | undefined] = await Promise.all([
    a.atendimentoAutomatico ? respostasAtivas(a.vendedor.usuarioId, a.vendedorId).catch(e => { logger.warn({ err: e }, 'assistente: base de respostas indisponível'); return [] }) : [],
    a.atendimentoAutomatico || a.cadastroAutomatico || agentePrioritario ? vitrineDaLoja(a.vendedor.usuarioId).catch(e => { logger.warn({ err: e }, 'assistente: vitrine indisponível'); return undefined }) : undefined,
  ])
  // Opcoes reais p/ continuar apos a saudacao (v29): uma por modelo
  // (a mais nova), so DISPONIVEL, sem preco.
  const opcoesEstoque = (() => {
    const porModelo = new Map<string, { modelo: string; ano: number | null; cor: string | null }>()
    for (const moto of vitrine?.motos ?? []) {
      if (moto.situacao !== 'DISPONIVEL') continue
      const atual = porModelo.get(moto.modelo)
      if (!atual || (moto.ano ?? 0) > (atual.ano ?? 0)) porModelo.set(moto.modelo, moto)
    }
    return [...porModelo.values()].map(moto => [moto.modelo, moto.ano, moto.cor].filter(Boolean).join(' ')).slice(0, 8)
  })()
  let origem: string | null = null
  if (!aberta && (a.atendimentoAutomatico || a.cadastroAutomatico || agentePrioritario)) {
    if (m.veioDeAnuncio) origem = 'ANUNCIO'
    // Respondeu a uma campanha (Disparo): entra no CRM pelo caminho normal, sem o robô se apresentar.
    // Vem antes do "contato novo": o histórico do WhatsApp pode ainda não mostrar a mensagem da campanha.
    else if (await destinatarioRecente(a.id, m.numero)) origem = 'DISPARO'
    else if (casaGatilho(m.texto, cfg.gatilhos)) origem = 'GATILHO'
    else if ((a.cadastroAutomatico || cfg.responderContatosNovos) && await contatoSemHistorico(a, m)) origem = 'CONTATO_NOVO'
    // Contato que já conversava com o vendedor e falou em compra: vira lead,
    // mas o robô não se apresenta (o vendedor já conhece a pessoa).
    else if (a.cadastroAutomatico && (dados || temIntencaoDeCompra(m.texto, (vitrine?.motos ?? []).map(x => x.modelo)))) origem = 'INTENCAO'
    // v26: sem limitador — qualquer remetente vira conversa/gatilho do agente.
    else if (agentePrioritario) origem = 'RESPOSTA_AUTOMATICA'
  }
  // O roteiro só roda com as respostas ligadas; o cadastro no CRM acontece
  // mesmo com elas pausadas (aí o vendedor atende sozinho, sem conversa aqui).
  const roboAtende = !!origem && origem !== 'INTENCAO' && origem !== 'DISPARO' && !semRoboEfetivo && a.atendimentoAutomatico && (origem !== 'CONTATO_NOVO' || cfg.responderContatosNovos)
  const baseDoRobo = (nomeContato: string, respostas: Record<string, string>) =>
    baseParaRobo(ativos, { ...contexto(a, cfg, nomeContato), moto: respostaDoCampo(cfg, respostas, 'modeloInteresse') }, vitrine)
  let conversaTocada: string | null = null

  let acao = await comTrava(`${a.id}:${m.numero}`, async (tx): Promise<AcaoPendente | null> => {
    if (m.id && await tx.assistenteMensagem.findUnique({ where: { providerId: m.id }, select: { id: true } })) return null
    const conversa = await tx.assistenteConversa.findFirst({
      where: { assistenteId: a.id, tipo: 'LEAD', numeroContato: m.numero, status: { in: STATUS_ABERTOS } },
      orderBy: { criadoEm: 'desc' },
      include: { mensagens: { orderBy: { criadoEm: 'desc' }, take: 12 } },
    })

    if (conversa) {
      conversaTocada = conversa.id
      const esperandoResposta = perguntaJaEntregue(conversa.mensagens)
      const msgGatilho = await tx.assistenteMensagem.create({ data: { conversaId: conversa.id, remetente: 'CONTATO', texto: m.texto, providerId: m.id, tipoMidia: m.midia?.tipo ?? null, enviadaEm: m.instanteMs ? new Date(m.instanteMs) : undefined }, select: { id: true } })
      const base = {
        ultimaMensagemEm: new Date(), ...(m.nomePerfil && conversa.nomeContato === formatarTelefone(m.numero) && { nomeContato: m.nomePerfil }),
        // Cliente respondeu: o follow automático recomeça do zero; pediu para parar (com o vendedor), para de vez.
        ...(conversa.followPasso > 0 && { followPasso: 0 }),
        ...(conversa.retomadas > 0 && { retomadas: 0 }),
        ...(conversa.status !== 'ATIVA' && !conversa.followParado && desiste(m.texto) && { followParado: 'PEDIU_PARAR' }),
      }
      const estado: EstadoRoteiro = { etapa: conversa.etapaRoteiro, respostas: (conversa.respostas ?? {}) as Record<string, string> }
      if (dados) await aplicarDadosDoCliente(tx, { usuarioId: a.vendedor.usuarioId, conversaId: conversa.id, leadId: conversa.leadId, bancos: vitrine?.simulacao?.bancos ?? [], dados })
      if (conversa.status !== 'ATIVA' || !a.atendimentoAutomatico || semRoboEfetivo || conversa.pausadoEm) {
        // v27 (decisão do João 19/12/2026): executando, a primeira resposta
        // sai do servidor em segundos (alvo 5-15s), sem esperar a cadência
        // do agente pessoal; ele é avisado e continua a conversa. Opt-out
        // (followParado/desiste), pausado e conversa assumida nunca recebem.
        if (agentePrioritario && !opcoes.semRobo && conversa.status === 'ATIVA' && !conversa.pausadoEm
          && !conversa.followParado && m.ehTexto && !desiste(m.texto)) {
          // Processo de atendimento de venda (19/12/2026): memória em
          // respostas._processo (JSON) — lê o contexto, avança uma
          // pergunta e grava o atualizado junto do update da conversa.
          const rapida = gerarRespostaRapida({
            texto: m.texto, nomeContato: m.nomePerfil ?? conversa.nomeContato,
            nomeVendedor: a.vendedor.nome, conversaNova: false, opcoesEstoque,
            contexto: lerContextoProcesso(estado.respostas._processo),
          })
          await tx.assistenteConversa.update({ where: { id: conversa.id }, data: { ...base, respostas: { ...estado.respostas, _processo: JSON.stringify(rapida.contexto) } } })
          return { conversaId: conversa.id, jid: conversa.jid ?? m.jid, passo: null, mensagensAvulsas: [rapida.texto], nomeContato: m.nomePerfil ?? conversa.nomeContato, origem: conversa.origem, mensagemGatilhoId: msgGatilho.id, rapida }
        }
        // Mensagem que o robô perdeu (chegou atrasada): a conversa passa para o vendedor.
        const passa = opcoes.semRobo && conversa.status === 'ATIVA'
        await tx.assistenteConversa.update({ where: { id: conversa.id }, data: { ...base, ...(passa && { status: 'AGUARDANDO_VENDEDOR', aguardandoVendedorEm: new Date() }) } })
        return null
      }
      const nomeContato = m.nomePerfil ?? conversa.nomeContato
      if (!esperandoResposta) {
        // Várias mensagens seguidas antes do assistente responder: junta
        // na resposta anterior (ou na mensagem inicial) sem mandar nada.
        const novo = estado.etapa > 0 ? complementarResposta(cfg, estado, m.texto) : { ...estado, respostas: { ...estado.respostas, _inicial: `${estado.respostas._inicial ?? ''} ${m.texto}`.trim() } }
        await tx.assistenteConversa.update({ where: { id: conversa.id }, data: { ...base, respostas: novo.respostas } })
        return null
      }
      if (!m.ehTexto) {
        await tx.assistenteConversa.update({ where: { id: conversa.id }, data: base })
        return { conversaId: conversa.id, jid: conversa.jid ?? m.jid, passo: null, mensagensAvulsas: [TEXTO_SO_TEXTO], nomeContato, origem: conversa.origem, mensagemGatilhoId: msgGatilho.id }
      }
      // Pré-venda (Ajuste 3): o robô não simula nem pede CPF; entrega a ficha pronta para o vendedor simular.
      const passo = avancarRoteiro(cfg, estado, m.texto, contexto(a, cfg, nomeContato), baseDoRobo(nomeContato, estado.respostas))
      await tx.assistenteConversa.update({ where: { id: conversa.id }, data: { ...base, ...dadosDoPasso(passo) } })
      if (passo.ficha) await salvarFichaDoPasso(tx, conversa.id, a.vendedor.usuarioId, passo.ficha, vitrine?.simulacao?.bancos ?? [])
      return { conversaId: conversa.id, jid: conversa.jid ?? m.jid, passo, mensagensAvulsas: [], nomeContato, origem: conversa.origem, mensagemGatilhoId: msgGatilho.id }
    }

    if (!origem && !a.cadastroAutomatico && !agentePrioritario) return null
    const marcado = await tx.assistenteContatoIgnorado.findUnique({ where: { assistenteId_numero: { assistenteId: a.id, numero: m.numero } } })
    // "Conversa pessoal" de mais de 90 dias e sem troca recente (origem CONTATO_NOVO confirmou pelo histórico): entra como novo.
    const esquecido = !!marcado && origem === 'CONTATO_NOVO' && pessoalAntigo(marcado, m.instanteMs ?? Date.now())
    if (esquecido) await tx.assistenteContatoIgnorado.delete({ where: { id: marcado!.id } })
    const ignorado = esquecido ? null : marcado
    // "Não é lead" marcado pelo vendedor nunca entra. Conversa pessoal (o
    // vendedor escreveu primeiro) só vira lead por sinal forte: anúncio,
    // frase de campanha ou falou em compra. Lead perdido que volta a chamar
    // é sinalizado na Reativação.
    const pessoal = ignorado?.motivo === 'CONVERSA_PESSOAL'
    const bloqueado = !!ignorado && !pessoal
    // v26: conversa pessoal/"não é lead" não barra a resposta automática;
    // só não captura lead de quem foi marcado como fora do CRM.
    const origemDoCadastro = agentePrioritario
      ? (origem ?? 'RESPOSTA_AUTOMATICA')
      : bloqueado ? null : pessoal ? (origem && origem !== 'CONTATO_NOVO' ? origem : null) : origem
    // Responder todo mundo não cadastra todo mundo: lead só nasce pelas
    // origens de sempre; a universal só cria conversa/gatilho do agente.
    const leadId = a.cadastroAutomatico && !bloqueado && origemDoCadastro !== 'RESPOSTA_AUTOMATICA'
      ? (await capturarLead(tx, a, m, origemDoCadastro, dados))?.id ?? null : null
    if (leadId) {
      if (pessoal) await tx.assistenteContatoIgnorado.delete({ where: { id: ignorado!.id } })
      await tx.assistenteContatoForaCrm.deleteMany({ where: { assistenteId: a.id, numero: m.numero } })
    } else if (a.cadastroAutomatico && !ignorado) {
      await registrarForaDoCrm(tx, a, m)
    }
    if (!roboAtende || (ignorado && !agentePrioritario)) {
      // Lead sem o robô: a conversa fica registrada (aprendizado, sugestões,
      // follow), já com o vendedor. v26: executando, a conversa nasce mesmo
      // sem lead (fora da carteira) p/ o agente responder pelo gatilho.
      if (leadId || agentePrioritario) {
        conversaTocada = (await tx.assistenteConversa.create({
          data: {
            assistenteId: a.id, tipo: 'LEAD', robo: false, status: agentePrioritario ? 'ATIVA' : 'ASSUMIDA', leadId, origem: origemDoCadastro, anuncioId: m.anuncioId, anuncioTitulo: m.tituloAnuncio,
            nomeContato: m.nomePerfil ?? formatarTelefone(m.numero), numeroContato: m.numero, jid: m.jid,
            respostas: { _inicial: mascararDadosPessoais(m.texto) } as Prisma.InputJsonValue,
            mensagens: { create: { remetente: 'CONTATO', texto: m.texto, providerId: m.id, tipoMidia: m.midia?.tipo ?? null, enviadaEm: m.instanteMs ? new Date(m.instanteMs) : undefined } },
          },
          select: { id: true },
        })).id
        if (dados) await aplicarDadosDoCliente(tx, { usuarioId: a.vendedor.usuarioId, conversaId: conversaTocada, leadId, bancos: vitrine?.simulacao?.bancos ?? [], dados })
        // v27: primeira resposta imediata do servidor (segundos), claim
        // único e aviso ao agente pessoal; ele continua a conversa.
        if (agentePrioritario && !opcoes.semRobo && m.ehTexto && !desiste(m.texto)) {
          const msgGatilho = await tx.assistenteMensagem.findFirst({
            where: { conversaId: conversaTocada, remetente: 'CONTATO' },
            orderBy: { criadoEm: 'desc' }, select: { id: true },
          })
          const rapida = gerarRespostaRapida({
            texto: m.texto, nomeContato: m.nomePerfil,
            nomeVendedor: a.vendedor.nome, conversaNova: true, opcoesEstoque,
          })
          // Processo de atendimento de venda: grava o _processo inicial
          // p/ a próxima mensagem continuar de onde esta parou.
          await tx.assistenteConversa.update({
            where: { id: conversaTocada },
            data: { respostas: { _inicial: mascararDadosPessoais(m.texto), _processo: JSON.stringify(rapida.contexto) } },
          })
          return { conversaId: conversaTocada, jid: m.jid, passo: null, mensagensAvulsas: [rapida.texto], nomeContato: m.nomePerfil ?? formatarTelefone(m.numero), origem: origemDoCadastro, mensagemGatilhoId: msgGatilho?.id ?? null, rapida }
        }
      }
      return null
    }
    const nomeContato = m.nomePerfil ?? formatarTelefone(m.numero)
    const passo = iniciarRoteiro(cfg, contexto(a, cfg, nomeContato), m.texto, baseDoRobo(nomeContato, {}))
    const criada = await tx.assistenteConversa.create({
      data: {
        assistenteId: a.id, tipo: 'LEAD', nomeContato, numeroContato: m.numero, jid: m.jid, origem, leadId, anuncioId: m.anuncioId, anuncioTitulo: m.tituloAnuncio,
        ...dadosDoPasso(passo),
        mensagens: { create: { remetente: 'CONTATO', texto: m.texto, providerId: m.id, tipoMidia: m.midia?.tipo ?? null, enviadaEm: m.instanteMs ? new Date(m.instanteMs) : undefined } },
      },
    })
    conversaTocada = criada.id
    if (dados) await aplicarDadosDoCliente(tx, { usuarioId: a.vendedor.usuarioId, conversaId: criada.id, leadId, bancos: vitrine?.simulacao?.bancos ?? [], dados })
    const msgGatilho = await tx.assistenteMensagem.findFirst({
      where: { conversaId: criada.id, remetente: 'CONTATO' },
      orderBy: { criadoEm: 'desc' }, select: { id: true },
    })
    return { conversaId: criada.id, jid: m.jid, passo, mensagensAvulsas: [], nomeContato, origem, mensagemGatilhoId: msgGatilho?.id ?? null }
  })

  if (acao?.rapida) {
    // Tetos da política valem também para a resposta rápida do servidor:
    // estourou, nada sai sozinho e o agente pessoal escala/avisa.
    const politica = await lerPoliticaRespostaAuto(a.vendedor.usuarioId, a.vendedorId).catch(() => null)
    const contagens = await contagensRespostaAuto({
      usuarioId: a.vendedor.usuarioId, pessoa: a.vendedorId, conversaId: acao.conversaId,
      inicioDia: inicioDoDiaBrasilia(new Date()),
    }).catch(() => null)
    if (!politica || !contagens
      || contagens.ultimaHora >= politica.tetoHora
      || contagens.hoje >= politica.tetoDia
      || contagens.conversaHoje >= politica.tetoConversaDia) {
      logger.info({ conversaId: acao.conversaId }, 'assistente: resposta rápida barrada por teto da política')
      acao = null
    }
  }
  if (acao) {
    const textos = acao.passo ? acao.passo.mensagens : acao.mensagensAvulsas
    // Claim único por gatilho (v24/v25): se o agente pessoal já reivindicou/
    // respondeu/escalou esta mensagem, o robô não envia (um responde só).
    let claimRoboId: string | null = null
    if (acao.mensagemGatilhoId) {
      const claim = await reivindicarResposta({
        usuarioId: a.vendedor.usuarioId, pessoa: a.vendedorId,
        conversaId: acao.conversaId, mensagemGatilhoId: acao.mensagemGatilhoId,
        ator: 'ROBO_INTERNO',
      }).catch(() => null)
      if (claim && !claim.ok) {
        logger.info({ conversaId: acao.conversaId, motivo: claim.motivo }, 'assistente: robô cedeu a resposta (claim do agente pessoal)')
        acao = null
      } else if (claim?.ok) {
        claimRoboId = claim.claim.id
      }
    }
    // Rápida: "digitando" curto (alvo total 5-15s), nunca o atraso do roteiro.
    if (acao) await enviarDoAssistente(a, acao.rapida ? { ...cfg, atrasoSegundos: Math.min(cfg.atrasoSegundos || 3, 3) } : cfg, acao.conversaId, acao.jid, textos, acao.passo?.midias)
    if (acao && claimRoboId) await concluirClaim(claimRoboId, acao.rapida?.escalar ? 'ESCALADA' : 'ENVIADA', acao.rapida?.motivoEscalacao ? { motivo: acao.rapida.motivoEscalacao } : {})
    if (acao?.rapida) {
      await avisarRespostaAutomatica({
        usuarioId: a.vendedor.usuarioId, pessoa: a.vendedorId, conversaId: acao.conversaId,
        claimId: claimRoboId, estado: acao.rapida.escalar ? 'ESCALADA' : 'ENVIADA',
        detalhe: acao.rapida.escalar
          ? `Resposta rápida do servidor em segundos acolheu e escalou (${acao.rapida.motivoEscalacao}); assuma a conversa agora.`
          : 'Resposta rápida do servidor em segundos acolheu/qualificou; continue a conversa a partir dela, sem repetir a saudação.',
      }).catch(() => undefined)
    }
    if (acao?.passo?.desfecho === 'DESISTIU') {
      await anotarDesistencia(acao.conversaId).catch(e => logger.error({ err: e }, 'assistente: falha ao anotar desistência no lead'))
    } else if (acao?.passo?.desfecho) {
      await concluirAtendimento(a, cfg, acao.conversaId)
    }
    if (acao?.passo?.motoUsada) {
      await prisma.smMotoEstoque.updateMany({ where: { id: acao.passo.motoUsada }, data: { enviosWhatsapp: { increment: 1 } } }).catch(() => undefined)
    }
    if (acao?.passo?.conhecimentoUsado) {
      const usada = await prisma.assistenteConversa.findUnique({ where: { id: acao.conversaId }, select: { leadId: true } })
      await registrarUso({ usuarioId: a.vendedor.usuarioId, conhecimentoId: acao.passo.conhecimentoUsado, conversaId: acao.conversaId, leadId: usada?.leadId ?? null, canal: 'ROBO' })
        .catch(e => logger.warn({ err: e }, 'assistente: falha ao registrar uso da base'))
    }
  }
  // Disparo: a resposta de quem recebeu campanha é ligada à campanha (para a sequência, avisa o vendedor).
  if (!m.semTelefone) await registrarResposta(a.id, m.numero, m.texto, conversaTocada).catch(e => logger.warn({ err: e }, 'disparo: falha ao registrar a resposta'))
  if (conversaTocada) {
    await sincronizarLevantamento(conversaTocada).catch(e => logger.warn({ err: e }, 'pré-venda: falha ao gravar o levantamento no lead'))
    await pararCadenciaPorResposta(a, cfg, conversaTocada).catch(e => logger.warn({ err: e }, 'pré-venda: falha ao parar a cadência'))
    await atualizarNota(cfg, conversaTocada).catch(e => logger.warn({ err: e }, 'assistente: falha ao calcular a nota do lead'))
    await avaliarJornada(conversaTocada).catch(e => logger.warn({ err: e }, 'assistente: falha na jornada do lead'))
  }
}

// ---------- Jornada: etiquetas + avanço no funil ----------

const DIA_MS = 86_400_000

/**
 * Recalcula as etiquetas do lead pela conversa e, se a loja deixou ligado,
 * avança uma etapa quando há sinal claro (ver proximaEtapa). Avanço vai
 * para o histórico com o motivo e pode ser desfeito no card do CRM; o
 * vendedor recebe aviso no chat "Você" (menos o Lead → Abordado, que é ele
 * mesmo respondendo).
 */
export async function avaliarJornada(conversaId: string, opcoes: { avancar?: boolean; agora?: Date } = {}): Promise<{ etiquetas: Etiqueta[]; avanco: Avanco | null } | null> {
  const agora = opcoes.agora ?? new Date()
  const conversa = await prisma.assistenteConversa.findUnique({
    where: { id: conversaId },
    select: {
      tipo: true, leadId: true, respostas: true, nota: true, simulacao: true, ficha: { select: { analises: { select: { status: true } } } },
      assistente: { select: { id: true, instancia: true, numeroWhatsapp: true, configuracao: true, vendedor: { select: { nome: true, usuarioId: true } } } },
      mensagens: { orderBy: { criadoEm: 'desc' }, take: 80, select: { remetente: true, texto: true, criadoEm: true } },
    },
  })
  if (!conversa || conversa.tipo !== 'LEAD' || !conversa.leadId) return null
  const lead = await prisma.lead.findUnique({ where: { id: conversa.leadId }, select: { id: true, nomeCliente: true, estagio: true, etapa: true, etiquetas: true, avancosDesfeitos: true, vendaId: true } })
  if (!lead) return null
  const cfg = lerConfig(conversa.assistente.configuracao)
  const doContato = conversa.mensagens.filter(m => m.remetente === 'CONTATO')
  const doVendedor = conversa.mensagens.filter(m => m.remetente === 'VENDEDOR')
  const nossa = conversa.mensagens.find(m => m.remetente !== 'CONTATO')
  const etiquetas = etiquetasDoLead({
    cfg, respostas: (conversa.respostas ?? {}) as Record<string, string>, textosDoContato: doContato.map(m => m.texto), nota: conversa.nota,
    ultimaDoContatoEm: doContato[0]?.criadoEm ?? null, ultimaNossaEm: nossa?.criadoEm ?? null, agora, simulacao: avaliacaoDa(conversa.simulacao), credito: leituraCredito(conversa.ficha),
  })
  if (etiquetas.join() !== lead.etiquetas.join()) await prisma.lead.update({ where: { id: lead.id }, data: { etiquetas } })
  await prisma.assistenteConversa.update({ where: { id: conversaId }, data: { etiquetasEm: agora } })

  if (opcoes.avancar === false || lead.vendaId || lead.estagio === 'FECHADO' || lead.estagio === 'PERDIDO') return { etiquetas, avanco: null }
  // Jornada de 10 etapas: avança só por fatos (pessoa da loja respondeu, simulação enviada, banco aprovou).
  if (lead.etapa) { await avancarPorFatos(lead.id).catch(e => logger.warn({ err: e }, 'jornada: falha no avanço por fatos')); return { etiquetas, avanco: null } }
  const loja = await prisma.assistenteLoja.findUnique({ where: { usuarioId: conversa.assistente.vendedor.usuarioId }, select: { avancoAutomatico: true } })
  if (loja && !loja.avancoAutomatico) return { etiquetas, avanco: null }
  const historico = await prisma.leadEstagioHistorico.findMany({ where: { leadId: lead.id, criadoEm: { gte: new Date(agora.getTime() - 7 * DIA_MS) } } })
  if (rebaixadoHaPouco(historico, agora)) return { etiquetas, avanco: null }
  const avanco = proximaEtapa({
    estagio: lead.estagio, vendedorRespondeu: doVendedor.length > 0, textosDoContato: doContato.map(m => m.texto),
    textosDoVendedor: doVendedor.slice(0, 10).map(m => m.texto), etiquetas, nota: conversa.nota, desfeitos: lead.avancosDesfeitos,
  })
  if (!avanco) return { etiquetas, avanco: null }
  // Só move se ninguém mexeu no lead nesse meio-tempo.
  const movido = await prisma.lead.updateMany({ where: { id: lead.id, estagio: lead.estagio }, data: { estagio: avanco.para } })
  if (!movido.count) return { etiquetas, avanco: null }
  await prisma.leadEstagioHistorico.create({ data: { leadId: lead.id, estagioAnterior: lead.estagio, estagioNovo: avanco.para, origem: 'ASSISTENTE', motivo: avanco.motivo } })
  const a = conversa.assistente
  if (avanco.para !== 'ABORDADO' && cfg.avisarVendedor && a.numeroWhatsapp) {
    const texto = `➡️ Movi *${lead.nomeCliente}* para *${ROTULO_ETAPA[avanco.para]}* no CRM: ${avanco.motivo}.\nSe não for isso, toque em "Desfazer" no card do lead.`
    const suporte = await conversaDeSuporte({ ...a, vendedor: { nome: a.vendedor.nome } })
    await enviarDoAssistente(a, { ...cfg, atrasoSegundos: 0 }, suporte.id, a.numeroWhatsapp, [texto])
      .catch(e => logger.warn({ err: e }, 'assistente: falha ao avisar o avanço do lead'))
  }
  return { etiquetas, avanco }
}

// ---------- Follow automático (ver assistenteFollow.ts) ----------

const SELECT_CONVERSA_FOLLOW = {
  id: true, assistenteId: true, nomeContato: true, jid: true, numeroContato: true, respostas: true, followPasso: true, followUltimoEm: true, followFluxo: true, simulacao: true, cadencia: true,
  lead: { select: { id: true, usuarioId: true, vendedorId: true, estagio: true, modeloInteresse: true, perdidoEm: true } },
  ficha: { select: { analises: { where: { enviadaAoClienteEm: { not: null } }, select: { enviadaAoClienteEm: true } } } },
  mensagens: { orderBy: { criadoEm: 'desc' as const }, take: 40, select: { remetente: true, criadoEm: true } },
} satisfies Prisma.AssistenteConversaSelect
type ConversaFollow = Prisma.AssistenteConversaGetPayload<{ select: typeof SELECT_CONVERSA_FOLLOW }>

// Perdido por estes motivos não entra no resgate: comprou em outro lugar,
// desistiu, ou foi crédito (esse tem o follow de nova análise do vendedor).
const PERDA_SEM_RESGATE = ['CONCORRENCIA', 'DESISTIU', 'SEM_CREDITO']

function conversasDoFollow(assistenteIds: string[], agora: Date, resgate: boolean) {
  const abertas: Prisma.AssistenteConversaWhereInput = {
    assistenteId: { in: assistenteIds }, tipo: 'LEAD', status: 'ASSUMIDA', followParado: null,
    ultimaMensagemEm: { gte: new Date(agora.getTime() - 40 * DIA_MS) },
    lead: { is: { estagio: { notIn: ['FECHADO', 'PERDIDO'] }, vendaId: null, ...SEM_CLIENTE_BLOQUEADO } },
  }
  // Resgate: perdido nos últimos 200 dias, numa conversa que o vendedor já tinha assumido.
  const perdidas: Prisma.AssistenteConversaWhereInput = {
    assistenteId: { in: assistenteIds }, tipo: 'LEAD', followParado: null, assumidaEm: { not: null },
    lead: { is: { estagio: 'PERDIDO', vendaId: null, perdidoEm: { gte: new Date(agora.getTime() - 200 * DIA_MS) }, OR: [{ motivoPerda: null }, { motivoPerda: { notIn: PERDA_SEM_RESGATE } }], ...SEM_CLIENTE_BLOQUEADO, AND: [{ OR: [{ destinoPerda: null }, { destinoPerda: { notIn: DESTINOS_FORA_DA_REATIVACAO } }] }] } },
  }
  return prisma.assistenteConversa.findMany({
    where: resgate ? { OR: [abertas, perdidas] } : abertas,
    select: SELECT_CONVERSA_FOLLOW,
    orderBy: { ultimaMensagemEm: 'asc' },
    take: 400,
  })
}

interface PlanoFollow { fluxo: FluxoFollow; passo: number; baseEm: Date | null }

/** O fluxo, o passo e a data-base da conversa agora (null = nada a fazer). */
function planoDoFollow(cfgF: ConfigFollow, c: ConversaFollow): PlanoFollow | null {
  if (c.lead?.estagio === 'PERDIDO') {
    const fluxo = fluxoDa(cfgF, 'REATIVACAO')
    if (!fluxo.ativo || !c.lead.perdidoEm) return null
    // Escreveu depois da perda: o lead já volta quente para o vendedor (Reativação).
    const ultimaDoCliente = c.mensagens.find(m => m.remetente === 'CONTATO')
    if (ultimaDoCliente && ultimaDoCliente.criadoEm > c.lead.perdidoEm) return null
    return { fluxo, passo: c.followFluxo === 'REATIVACAO' ? c.followPasso : 0, baseEm: c.lead.perdidoEm }
  }
  const aprovacaoEnviadaEm = c.ficha?.analises.reduce<Date | null>((m, a) => (a.enviadaAoClienteEm && (!m || a.enviadaAoClienteEm > m) ? a.enviadaAoClienteEm : m), null) ?? null
  const simulacaoEm = (c.simulacao as { em?: string } | null)?.em
  // Lead que voltou do resgate para o funil recomeça pelo ponto de agora.
  const passo = c.followFluxo === 'REATIVACAO' ? 0 : c.followPasso
  const fluxo = escolherFluxo(cfgF, { situacao: situacaoDoFollow({ aprovacaoEnviadaEm, temSimulacao: !!c.simulacao }), fluxoAtual: c.followFluxo, passo })
  if (!fluxo) return null
  // Conta a partir do marco quando ele veio depois da resposta do vendedor (simulação mandada agora não gera follow no mesmo dia).
  const inicio = fluxo.situacao === 'APOS_APROVACAO' ? aprovacaoEnviadaEm : fluxo.situacao === 'APOS_SIMULACAO' && simulacaoEm ? new Date(simulacaoEm) : null
  const base = baseDoFollow(c.mensagens)
  return { fluxo, passo, baseEm: base && inicio && inicio > base ? inicio : base }
}

// A moto de interesse no estoque (disponível), para a foto/vídeo e o {moto}.
function motoDoFollow(cfg: ConfigAssistente, c: Pick<ConversaFollow, 'respostas' | 'lead'>, motos: MotoVitrine[]): { nome: string | null; moto: MotoVitrine | null } {
  const interesse = c.lead?.modeloInteresse ?? respostaDoCampo(cfg, (c.respostas ?? {}) as Record<string, string>, 'modeloInteresse')
  const moto = interesse ? acharMotos(interesse, motos.filter(m => m.situacao === 'DISPONIVEL'))[0] ?? null : null
  return { nome: moto ? nomeDaMoto(moto) : interesse, moto }
}

export function textoDoFollow(passo: PassoFollow, cfg: ConfigAssistente, ctx: { nomeContato: string; vendedor: string }, alvo: { nome: string | null; moto: MotoVitrine | null }): { texto: string; foto: string | null } {
  let texto = preencherResposta(passo.texto, { ...ctx, empresa: cfg.nomeEmpresa, moto: alvo.nome })
  if (passo.midia === 'VIDEO_MOTO' && alvo.moto?.videoUrl) texto += `\n🎬 ${alvo.moto.videoUrl}`
  const foto = passo.midia === 'IMAGEM' ? passo.imagem : passo.midia === 'FOTO_MOTO' ? alvo.moto?.fotos[0] ?? null : null
  return { texto, foto }
}

/**
 * Fim do fluxo sem resposta (fluxo com "avisar o vendedor"): vira follow do
 * vendedor no CRM para hoje, a não ser que ele já tenha um marcado.
 */
async function passarParaOVendedor(c: ConversaFollow, fluxo: FluxoFollow, vendedorId: string, agora: Date): Promise<boolean> {
  const marcado = await prisma.assistenteConversa.updateMany({ where: { id: c.id, followPasso: c.followPasso, followFluxo: c.followFluxo, followParado: null }, data: { followPasso: fluxo.passos.length + 1 } })
  if (!marcado.count || !c.lead) return false
  if (await prisma.leadFollow.count({ where: { leadId: c.lead.id, status: 'PENDENTE', tipo: 'CONTATO' } })) return false
  await prisma.leadFollow.create({
    data: {
      usuarioId: c.lead.usuarioId, leadId: c.lead.id, vendedorId: c.lead.vendedorId ?? vendedorId, agendadoPara: agora, canal: 'LIGACAO', criadoPor: 'Follow automático',
      nota: `Não respondeu ao follow automático (${ROTULO_SITUACAO[fluxo.situacao].toLowerCase()}). Tente uma ligação ou um áudio.`,
    },
  })
  return true
}

/**
 * Rodada do cron (a cada 15 min): manda o passo devido de cada conversa,
 * dentro do horário e do teto diário de cada número. Marca a conversa antes
 * de enviar, para duas rodadas juntas não mandarem em dobro.
 */
export async function rodarFollows(agora = new Date(), prazoMs = 8000): Promise<{ followsEnviados: number; followsParaVendedor: number }> {
  const inicio = Date.now()
  let enviados = 0, paraVendedor = 0
  for (const loja of await prisma.assistenteLoja.findMany({ where: { followAtivo: true } })) {
    const cfgF = lerConfigFollow(loja.followConfig)
    if (!dentroDoHorario(agora, cfgF)) continue
    const assistentes = await prisma.assistenteComercial.findMany({
      where: { vendedor: { usuarioId: loja.usuarioId }, status: 'CONECTADO', instancia: { not: null } },
      include: { vendedor: { select: { id: true, nome: true, usuarioId: true } } },
    })
    if (!assistentes.length) continue
    const { motos } = await vitrineDaLoja(loja.usuarioId).catch(() => ({ motos: [] as MotoVitrine[] }))
    const resgate = fluxoDa(cfgF, 'REATIVACAO').ativo
    for (const a of assistentes) {
      // v25: agente executando agora (sessão saudável) = follow do robô cede.
      if (await agenteRespondeSozinhoAgora(a.vendedor.usuarioId, a.vendedorId, agora).catch(() => false)) continue
      const cfg = lerConfig(a.configuracao)
      let hoje = await prisma.assistenteMensagem.count({ where: { origem: 'FOLLOW', criadoEm: { gte: inicioDoDiaBrt(agora) }, conversa: { assistenteId: a.id } } })
      for (const c of await conversasDoFollow([a.id], agora, resgate)) {
        if (hoje >= cfgF.tetoDiario || Date.now() - inicio > prazoMs) break
        // O vendedor escolheu uma cadência para este cliente: ela vale no lugar do follow automático.
        if (lerCadenciaDaConversa(c.cadencia)?.status === 'ATIVO') continue
        const plano = planoDoFollow(cfgF, c)
        if (!plano) continue
        if (fimDoFluxo({ fluxo: plano.fluxo, passo: plano.passo, ultimoFollowEm: c.followUltimoEm, agora })) {
          if (await passarParaOVendedor(c, plano.fluxo, a.vendedorId, agora).catch(e => { logger.warn({ err: e, conversaId: c.id }, 'assistente: fim do fluxo de follow'); return false })) paraVendedor += 1
          continue
        }
        const passo = proximoFollow({ passos: plano.fluxo.passos, passo: plano.passo, parado: null, baseEm: plano.baseEm, ultimoFollowEm: c.followUltimoEm, agora })
        if (!passo) continue
        const fluxo = plano.fluxo.situacao
        const marcado = await prisma.assistenteConversa.updateMany({ where: { id: c.id, followPasso: c.followPasso, followFluxo: c.followFluxo, followParado: null }, data: { followPasso: plano.passo + 1, followFluxo: fluxo, followUltimoEm: agora } })
        if (!marcado.count) continue
        const { texto, foto } = textoDoFollow(passo, cfg, { nomeContato: c.nomeContato, vendedor: a.vendedor.nome }, motoDoFollow(cfg, c, motos))
        const destino = c.jid ?? c.numeroContato
        try {
          if (foto) await enviarFotoNaConversa(a.instancia, c.id, destino, { url: foto, legenda: texto }, 'ASSISTENTE', 1500, 'FOLLOW', fluxo)
          else {
            const registro = await prisma.assistenteMensagem.create({ data: { conversaId: c.id, remetente: 'ASSISTENTE', texto, origem: 'FOLLOW', followFluxo: fluxo } })
            try {
              const id = await enviarTexto(a.instancia!, destino, texto, 1500)
              if (id) await prisma.assistenteMensagem.update({ where: { id: registro.id }, data: { providerId: id, criadoEm: new Date() } }).catch(() => undefined)
            } catch (e) {
              await prisma.assistenteMensagem.delete({ where: { id: registro.id } }).catch(() => undefined)
              throw e
            }
          }
          await prisma.assistenteConversa.update({ where: { id: c.id }, data: { ultimaMensagemEm: new Date() } })
          hoje += 1
          enviados += 1
        } catch (e) {
          // Não saiu: devolve o passo para a próxima rodada tentar de novo.
          await prisma.assistenteConversa.updateMany({ where: { id: c.id, followPasso: plano.passo + 1, followFluxo: fluxo }, data: { followPasso: c.followPasso, followFluxo: c.followFluxo, followUltimoEm: c.followUltimoEm } })
          logger.warn({ err: e, conversaId: c.id }, 'assistente: follow automático não saiu')
        }
      }
    }
  }
  return { followsEnviados: enviados, followsParaVendedor: paraVendedor }
}

export interface ItemFilaFollow { conversaId: string; nome: string; vendedor: string; fluxo: SituacaoFollow; passo: number; total: number; devidoEm: Date; texto: string; foto: string | null }

/** Próximos follows (para a tela), sem enviar nada. */
export async function filaDeFollow(usuarioId: string, vendedorId: string | null, agora = new Date()): Promise<ItemFilaFollow[]> {
  const loja = await prisma.assistenteLoja.findUnique({ where: { usuarioId } })
  const cfgF = lerConfigFollow(loja?.followConfig)
  const assistentes = await prisma.assistenteComercial.findMany({
    where: { vendedor: { usuarioId, ...(vendedorId && { id: vendedorId }) } },
    include: { vendedor: { select: { id: true, nome: true, usuarioId: true } } },
  })
  if (!assistentes.length) return []
  const { motos } = await vitrineDaLoja(usuarioId)
  const porId = new Map(assistentes.map(a => [a.id, a]))
  const fila: ItemFilaFollow[] = []
  for (const c of await conversasDoFollow(assistentes.map(a => a.id), agora, fluxoDa(cfgF, 'REATIVACAO').ativo)) {
    const plano = planoDoFollow(cfgF, c)
    if (!plano) continue
    const devidoEm = quandoDevido({ passos: plano.fluxo.passos, passo: plano.passo, parado: null, baseEm: plano.baseEm, ultimoFollowEm: c.followUltimoEm })
    if (!devidoEm) continue
    const a = porId.get(c.assistenteId)!
    const cfg = lerConfig(a.configuracao)
    const { texto, foto } = textoDoFollow(plano.fluxo.passos[plano.passo], cfg, { nomeContato: c.nomeContato, vendedor: a.vendedor.nome }, motoDoFollow(cfg, c, motos))
    fila.push({ conversaId: c.id, nome: c.nomeContato, vendedor: a.vendedor.nome, fluxo: plano.fluxo.situacao, passo: plano.passo + 1, total: plano.fluxo.passos.length, devidoEm, texto, foto })
  }
  return fila.sort((x, y) => x.devidoEm.getTime() - y.devidoEm.getTime()).slice(0, 40)
}

/**
 * Rodada do cron: as etiquetas de todos os leads abertos com conversa no
 * WhatsApp, as mais antigas primeiro (cobre lead que veio antes de uma
 * etiqueta nova existir).
 */
export async function recalcularEtiquetasAbertas(limite = 300, agora = new Date()): Promise<{ etiquetasAbertas: number }> {
  const conversas = await prisma.assistenteConversa.findMany({
    where: {
      tipo: 'LEAD', leadId: { not: null }, lead: { estagio: { notIn: ['FECHADO', 'PERDIDO'] } },
      OR: [{ etiquetasEm: null }, { etiquetasEm: { lt: new Date(agora.getTime() - DIA_MS) } }],
    },
    select: { id: true }, take: limite, orderBy: [{ etiquetasEm: { sort: 'asc', nulls: 'first' } }],
  })
  for (const c of conversas) await avaliarJornada(c.id, { avancar: false, agora }).catch(e => logger.warn({ err: e }, 'assistente: falha nas etiquetas'))
  return { etiquetasAbertas: conversas.length }
}

/**
 * Leads antigos com CPF, data de nascimento ou e-mail escritos na observação
 * (primeira mensagem do cliente): os dados vão para os campos do lead e o
 * texto fica mascarado. Idempotente.
 */
export async function higienizarObservacoes(limite = 300): Promise<{ observacoesLimpas: number }> {
  const leads = await prisma.$queryRaw<Array<{ id: string; observacao: string; cpf: string | null; email: string | null }>>`
    SELECT id, observacao, cpf, email FROM "pro_labore_leads"
    WHERE observacao ~* '([0-9]{3}\\.[0-9]{3}\\.[0-9]{3}-[0-9]{2}|cpf[^0-9]{0,5}[0-9]{11}|@[a-z0-9.-]+\\.[a-z]{2,}|[0-9]{1,2}/[0-9]{1,2}/(19[0-9]{2}|20[01][0-9]))'
    LIMIT ${limite}`
  let limpas = 0
  for (const l of leads) {
    const mascarada = mascararDadosPessoais(l.observacao)
    const dados = lerDadosDoCliente(l.observacao)
    const data = {
      ...(mascarada !== l.observacao && { observacao: mascarada }),
      ...(dados?.cpf && !l.cpf && { cpf: formatarCpf(dados.cpf) }),
      ...(dados?.email && !l.email && { email: dados.email }),
    }
    if (!Object.keys(data).length) continue
    await prisma.lead.update({ where: { id: l.id }, data })
    limpas++
  }
  return { observacoesLimpas: limpas }
}

// ---------- Varredura: leads cujo aviso de mensagem não chegou ----------

/**
 * A cada rodada do cron, olha as conversas que tiveram mensagem desde a
 * última varredura em cada WhatsApp conectado e passa pelo mesmo caminho do
 * aviso (webhook) o que não foi registrado: o lead entra mesmo se o aviso se
 * perdeu. Só mensagens com mais de 2 min (o aviso pode estar a caminho); o
 * robô só responde as que ainda não passaram de 10 min.
 */
export async function varrerConversasRecentes(agora = new Date(), orcamentoMs = 6000): Promise<{ varreduras: number; mensagensVarridas: number }> {
  const inicio = Date.now()
  const assistentes = await prisma.assistenteComercial.findMany({
    where: { status: 'CONECTADO', instancia: { not: null }, OR: [{ cadastroAutomatico: true }, { atendimentoAutomatico: true }] },
    include: { vendedor: { select: { id: true, nome: true, usuarioId: true } } },
    orderBy: [{ varreduraEm: { sort: 'asc', nulls: 'first' } }], take: 10,
  })
  let varreduras = 0
  let mensagensVarridas = 0
  for (const a of assistentes) {
    if (Date.now() - inicio > orcamentoMs) break
    const desde = new Date(Math.max(agora.getTime() - MAX_IDADE_CADASTRO_MS, (a.varreduraEm?.getTime() ?? 0) - 15 * 60_000))
    const ate = agora.getTime() - 2 * 60_000
    try {
      for (const c of await conversasRecentes(a.instancia!, desde, agora, 60)) {
        if (Date.now() - inicio > orcamentoMs) break
        if (c.atualizadaEm !== null && c.atualizadaEm < desde.getTime()) continue
        const { registros } = await mensagensDoContato(a.instancia!, c.jid, 10)
        const doContato = lerMensagens(registros)
          .filter(m => !m.deMim && m.instanteMs !== null && m.instanteMs >= desde.getTime() && m.instanteMs <= ate)
          .sort((x, y) => (x.instanteMs ?? 0) - (y.instanteMs ?? 0))
        for (const m of doContato) {
          if (await jaRegistrada(m.id)) continue
          await tratarMensagem(a, m).catch(e => logger.error({ err: e, assistenteId: a.id }, 'assistente: falha na varredura'))
          mensagensVarridas++
        }
      }
      await prisma.assistenteComercial.update({ where: { id: a.id }, data: { varreduraEm: agora } })
      varreduras++
    } catch (e) {
      logger.warn({ err: e, assistenteId: a.id }, 'assistente: varredura das conversas indisponível')
    }
  }
  return { varreduras, mensagensVarridas }
}

/** Rodada do cron: "sumiu há 24h" muda com o tempo, sem mensagem nova. */
export async function atualizarEtiquetasRecentes(limite = 300, agora = new Date()): Promise<{ etiquetasConversas: number }> {
  const conversas = await prisma.assistenteConversa.findMany({
    where: { tipo: 'LEAD', leadId: { not: null }, ultimaMensagemEm: { gte: new Date(agora.getTime() - 3 * DIA_MS), lte: new Date(agora.getTime() - 23 * 3600e3) } },
    select: { id: true }, take: limite, orderBy: { ultimaMensagemEm: 'desc' },
  })
  for (const c of conversas) await avaliarJornada(c.id, { avancar: false, agora }).catch(e => logger.warn({ err: e }, 'assistente: falha nas etiquetas'))
  return { etiquetasConversas: conversas.length }
}

// Nota do lead recalculada a cada mensagem do cliente: fica na conversa
// (com os motivos) e no card do CRM.
export async function atualizarNota(cfg: ConfigAssistente, conversaId: string) {
  const conversa = await prisma.assistenteConversa.findUnique({
    where: { id: conversaId },
    select: { origem: true, respostas: true, resultado: true, leadId: true, simulacao: true, ficha: { select: { analises: { select: { status: true } } } }, mensagens: { where: { remetente: 'CONTATO' }, orderBy: { criadoEm: 'desc' }, take: 40, select: { texto: true } } },
  })
  if (!conversa) return
  const { nota, sinais } = calcularNota({
    cfg, origem: conversa.origem, resultado: conversa.resultado, simulacao: avaliacaoDa(conversa.simulacao), credito: leituraCredito(conversa.ficha),
    respostas: (conversa.respostas ?? {}) as Record<string, string>,
    textosDoContato: conversa.mensagens.map(m => m.texto),
  })
  await prisma.assistenteConversa.update({ where: { id: conversaId }, data: { nota, sinais: sinais as unknown as Prisma.InputJsonValue } })
  if (conversa.leadId) {
    await prisma.lead.updateMany({ where: { id: conversa.leadId, OR: [{ pontuacao: null }, { pontuacao: { not: nota } }] }, data: { pontuacao: nota } })
  }
}

// A mensagem do contato só é resposta da última pergunta se essa pergunta já
// tinha chegado no celular dele (o WhatsApp devolveu o ID do envio) e veio
// depois da última mensagem dele. Enquanto o assistente ainda está
// "digitando", o que o contato manda é continuação da resposta anterior.
function perguntaJaEntregue(recentes: Array<{ remetente: string; providerId: string | null; criadoEm: Date }>): boolean {
  const limiteFalha = Date.now() - 30_000 // envio que falhou não trava a conversa pra sempre
  const pergunta = recentes.find(m => m.remetente === 'ASSISTENTE' && (m.providerId || m.criadoEm.getTime() < limiteFalha))
  if (!pergunta) return false
  const ultimaDoContato = recentes.find(m => m.remetente === 'CONTATO')
  return !ultimaDoContato || pergunta.criadoEm > ultimaDoContato.criadoEm
}

// Ficha da pré-análise colhida pelo robô: o CPF chega num passo e a data de
// nascimento no seguinte. Cada banco parceiro começa como "a enviar".
async function salvarFichaDoPasso(tx: Prisma.TransactionClient, conversaId: string, usuarioId: string, ficha: NonNullable<PassoRoteiro['ficha']>, bancos: string[]) {
  if (ficha.cpf) {
    const consentimento = (ficha.consentimento ?? {}) as Prisma.InputJsonValue
    const f = await tx.assistenteFichaCredito.upsert({
      where: { conversaId },
      create: { conversaId, usuarioId, cpf: ficha.cpf, consentimento, origem: 'ROBO' },
      update: { cpf: ficha.cpf, consentimento, nascimento: null },
      select: { id: true },
    })
    for (const banco of bancos) {
      await tx.assistenteAnaliseCredito.upsert({ where: { fichaId_banco: { fichaId: f.id, banco } }, create: { fichaId: f.id, usuarioId, banco }, update: {} })
    }
  }
  if (ficha.nascimento) await tx.assistenteFichaCredito.updateMany({ where: { conversaId }, data: { nascimento: ficha.nascimento } })
}

const avaliacaoDa = (simulacao: Prisma.JsonValue | null) => (simulacao as { avaliacao?: string } | null)?.avaliacao ?? null

// Respostas do roteiro + a simulação de financiamento, para o CRM e o aviso.
function linhasDaConversa(cfg: ConfigAssistente, conversa: { respostas: Prisma.JsonValue; simulacao?: Prisma.JsonValue | null }) {
  const linhas = linhasResumo(cfg, (conversa.respostas ?? {}) as Record<string, string>).map(l => ({ ...l, valor: mascararDadosPessoais(l.valor) }))
  const sim = conversa.simulacao as unknown as ResultadoSimulacao | null | undefined
  if (sim?.opcoes?.length) linhas.push({ rotulo: 'Simulação', valor: resumoSimulacao(sim) })
  // Só o andamento: CPF e nascimento ficam na ficha, nunca no aviso nem no CRM.
  const ficha = ((conversa.respostas ?? {}) as Record<string, string>)._ficha
  const PRE_ANALISE: Record<string, string> = {
    COMPLETA: 'autorizada ✅ — ficha pronta na conversa para lançar nos bancos',
    CPF: 'autorizada, falta confirmar a data de nascimento (ficha na conversa)',
    RECUSOU: 'o cliente preferiu não fazer agora',
  }
  if (ficha && PRE_ANALISE[ficha]) linhas.push({ rotulo: 'Pré-análise', valor: PRE_ANALISE[ficha] })
  return linhas
}

function dadosDoPasso(passo: PassoRoteiro) {
  const agora = new Date()
  return {
    etapaRoteiro: passo.estado.etapa,
    respostas: passo.estado.respostas as Prisma.InputJsonValue,
    // `em`: quando a simulação saiu (o follow "depois da simulação" conta dali).
    ...(passo.simulacao && { simulacao: { ...(passo.simulacao as object), em: agora.toISOString() } as Prisma.InputJsonValue }),
    ...(passo.desfecho === 'DESISTIU' && { status: 'ENCERRADA', resultado: 'DESISTIU', encerradaEm: agora }),
    ...((passo.desfecho === 'QUALIFICADO' || passo.desfecho === 'PEDIU_ATENDENTE') && { status: 'AGUARDANDO_VENDEDOR', resultado: passo.desfecho as Desfecho, aguardandoVendedorEm: agora }),
  }
}

// "Nunca falou com o vendedor": nenhuma conversa registrada aqui e nada no
// histórico do servidor além da própria mensagem. Se o servidor não
// responder, assume que NÃO é novo — melhor perder um lead do que o
// assistente responder um amigo/cliente antigo do vendedor.
// Sem conversa com a loja há este tempo, quem escreve volta a contar como contato novo (vira lead e o robô
// responde). Antes, qualquer conversa antiga — de anos atrás — bloqueava para sempre.
const CONTATO_ESQUECIDO_MS = 90 * 86_400_000

/** Marca de "conversa pessoal" antiga: não bloqueia mais, quem decide é o histórico recente. */
export function pessoalAntigo(ignorado: { motivo: string; criadoEm: Date } | null, agoraMs = Date.now()): boolean {
  return !!ignorado && ignorado.motivo === 'CONVERSA_PESSOAL' && agoraMs - ignorado.criadoEm.getTime() > CONTATO_ESQUECIDO_MS
}

async function contatoSemHistorico(a: AssistenteCompleto, m: MensagemWhatsapp): Promise<boolean> {
  const agoraMs = m.instanteMs ?? Date.now()
  const limite = new Date(agoraMs - CONTATO_ESQUECIDO_MS)
  const [anteriores, ignorado] = await Promise.all([
    // Só conta conversa registrada aqui nos últimos 90 dias.
    prisma.assistenteConversa.count({ where: { assistenteId: a.id, numeroContato: m.numero, ultimaMensagemEm: { gte: limite } } }),
    prisma.assistenteContatoIgnorado.findUnique({ where: { assistenteId_numero: { assistenteId: a.id, numero: m.numero } }, select: { motivo: true, criadoEm: true } }),
  ])
  if (anteriores > 0 || (ignorado && !pessoalAntigo(ignorado, agoraMs))) return false
  if (!a.instancia) return true
  try {
    // "Oi" + "vi o anúncio" + foto chegam juntas: só conta como histórico o
    // que veio antes desta leva (mais de 3 min antes da mensagem).
    const { total, instantes } = await historicoDoContato(a.instancia, m.jid)
    if (!instantes.length) return total <= 1
    const corte = agoraMs - 3 * 60_000
    const antes = instantes.filter(t => t < corte)
    if (!antes.length) return total <= instantes.length
    // Já conversou, mas a última troca foi há mais de 90 dias: conta como contato novo.
    return Math.max(...antes) < limite.getTime()
  } catch (e) {
    // Antes: na falha, o contato era tratado como conhecido e o lead se perdia (nem cadastro nem resposta).
    // Agora entra: se não for lead, o vendedor marca "não é lead" e o número não volta.
    logger.warn({ err: e, numero: m.numero.slice(-4) }, 'assistente: histórico do contato indisponível — tratando como contato novo')
    return true
  }
}

function tempoDigitando(cfg: ConfigAssistente, texto: string): number {
  if (cfg.atrasoSegundos <= 0) return 0
  return Math.min(cfg.atrasoSegundos * 1000, 800 + texto.length * 30)
}

export async function enviarDoAssistente(a: { id: string; instancia: string | null }, cfg: ConfigAssistente, conversaId: string, destino: string, textos: string[], midias: MidiaPasso[] = []) {
  const fotosAntes = async (i: number) => {
    for (const f of midias.filter(x => x.antesDe === i || (i === textos.length && x.antesDe > i))) {
      await enviarFotoNaConversa(a.instancia, conversaId, destino, f, 'ASSISTENTE', tempoDigitando(cfg, f.legenda))
        .catch(e => logger.error({ err: e, conversaId }, 'assistente: falha ao enviar foto'))
    }
  }
  for (const [i, texto] of textos.entries()) {
    await fotosAntes(i)
    // Grava antes de enviar: o eco (fromMe) pode chegar antes da resposta
    // do envio e precisa ser reconhecido como mensagem do assistente.
    const registro = await prisma.assistenteMensagem.create({ data: { conversaId, remetente: 'ASSISTENTE', texto } })
    try {
      if (!a.instancia) throw new Error('Assistente sem instância conectada')
      const id = await enviarTexto(a.instancia, destino, texto, tempoDigitando(cfg, texto))
      // A hora da mensagem passa a ser a da entrega — o que o contato
      // escreveu enquanto o assistente "digitava" fica antes dela.
      if (id) await prisma.assistenteMensagem.update({ where: { id: registro.id }, data: { providerId: id, criadoEm: new Date() } }).catch(() => undefined)
    } catch (e) {
      logger.error({ err: e, conversaId }, 'assistente: falha ao enviar mensagem')
    }
  }
  await fotosAntes(textos.length)
  await prisma.assistenteConversa.update({ where: { id: conversaId }, data: { ultimaMensagemEm: new Date() } })
}

/**
 * Foto do estoque na conversa (robô ou botão "Enviar moto"). Grava antes de
 * enviar, como o texto, para o eco ser reconhecido; sem foto válida, vai só
 * a legenda. Falhou o envio: apaga o registro e repassa o erro.
 */
export async function enviarFotoNaConversa(instancia: string | null, conversaId: string, destino: string, foto: { url: string; legenda: string }, remetente: 'ASSISTENTE' | 'VENDEDOR', digitandoMs = 0, origem: string | null = null, followFluxo: string | null = null) {
  const img = await lerImagem(foto.url)
  const valida = !!img && (img.mime === 'image/jpeg' || img.mime === 'image/png')
  if (!valida && !foto.legenda) return null
  const registro = await prisma.assistenteMensagem.create({ data: { conversaId, remetente, texto: foto.legenda || '[imagem]', midiaUrl: valida ? foto.url : null, origem, followFluxo } })
  try {
    if (!instancia) throw new Error('Assistente sem instância conectada')
    const id = valida ? await enviarImagem(instancia, destino, img!, foto.legenda, digitandoMs) : await enviarTexto(instancia, destino, foto.legenda, digitandoMs)
    if (id) await prisma.assistenteMensagem.update({ where: { id: registro.id }, data: { providerId: id, criadoEm: new Date() } }).catch(() => undefined)
    return registro.id
  } catch (e) {
    await prisma.assistenteMensagem.delete({ where: { id: registro.id } }).catch(() => undefined)
    throw e
  }
}

// ---------- Fim do roteiro: CRM + aviso ----------

const ROTULO_ORIGEM: Record<string, string> = { ANUNCIO: 'anúncio', GATILHO: 'mensagem de campanha', CONTATO_NOVO: 'contato novo', INTENCAO: 'contato que já conversava e falou em compra', DISPARO: 'resposta a uma campanha do Disparo', RESPOSTA_AUTOMATICA: 'mensagem no comercial (resposta automática p/ todo mundo, v26)' }

async function concluirAtendimento(a: AssistenteCompleto, cfg: ConfigAssistente, conversaId: string) {
  const conversa = await prisma.assistenteConversa.findUnique({ where: { id: conversaId } })
  if (!conversa) return
  let leadId = conversa.leadId
  if (leadId) {
    await completarLead(leadId, cfg, conversa).catch(e => logger.error({ err: e, conversaId }, 'assistente: falha ao completar lead no CRM'))
  } else if (cfg.criarLeadNoCrm) {
    try {
      leadId = await vincularOuCriarLead(a.vendedor.usuarioId, a.vendedorId, cfg, conversa)
      await prisma.assistenteConversa.update({ where: { id: conversaId }, data: { leadId } })
    } catch (e) {
      logger.error({ err: e, conversaId }, 'assistente: falha ao criar lead no CRM')
    }
  }
  // CPF da ficha autorizada completa o lead (se ainda não tinha).
  const ficha = await prisma.assistenteFichaCredito.findUnique({ where: { conversaId }, select: { cpf: true } })
  if (ficha && leadId) await prisma.lead.updateMany({ where: { id: leadId, OR: [{ cpf: null }, { cpf: '' }] }, data: { cpf: formatarCpf(ficha.cpf) } })
  // Pré-venda (Ajuste 3): a ficha vai para o lead e o vendedor recebe o bastão (atividade + aviso).
  const fichaPv = leadId ? await sincronizarLevantamento(conversaId).catch(() => null) : null
  if (leadId && fichaPv && conversa.resultado !== 'DESISTIU') {
    await criarAtividadeDoBastao(leadId, fichaPv).catch(e => logger.warn({ err: e }, 'pré-venda: falha ao criar a atividade do bastão'))
    await prisma.assistenteConversa.update({ where: { id: conversaId }, data: { prontoEm: new Date() } })
    await prisma.lead.update({ where: { id: leadId }, data: { levantamento: { ...((await prisma.lead.findUnique({ where: { id: leadId }, select: { levantamento: true } }))?.levantamento as object ?? {}), prontoEm: new Date().toISOString() } } })
  }
  if (cfg.avisarVendedor && a.numeroWhatsapp) {
    const respostas = (conversa.respostas ?? {}) as Record<string, string>
    const linhas = fichaPv ? linhasDaFicha(fichaPv).map(l => { const [rotulo, ...v] = l.split(': '); return { rotulo, valor: v.join(': ') } }) : linhasDaConversa(cfg, conversa)
    const pronta = !!fichaPv && !fichaPv.falta.length
    const texto = [
      conversa.resultado === 'PEDIU_ATENDENTE' ? '🔔 *Lead pediu pra falar com você*' : pronta ? (fichaPv!.levantamento.formaPagamento === 'A_VISTA' ? '🏁 *Pronto para a proposta à vista*' : '🏁 *Pronto para simular*') : '🔔 *Novo lead qualificado*',
      `*${conversa.nomeContato}* · wa.me/${conversa.numeroContato}`,
      conversa.origem ? `Origem: ${ROTULO_ORIGEM[conversa.origem] ?? conversa.origem}` : null,
      respostas._inicial ? `Primeira mensagem: "${mascararDadosPessoais(respostas._inicial).slice(0, 140)}"` : null,
      linhas.length ? '' : null,
      ...linhas.map(l => `• ${l.rotulo}: ${l.valor}`),
      fichaPv?.falta.length ? `• Falta: ${fichaPv.falta.join(', ')}` : null,
      '',
      leadId ? (pronta ? 'A ficha está no CRM e a atividade "Simular" já está no seu dia. ' : 'Já está no CRM como lead. ') : '',
      'Responda direto na conversa dele — o assistente sai de cena assim que você escrever.',
    ].filter(l => l !== null).join('\n').replace(/\n{3,}/g, '\n\n')
    const suporte = await conversaDeSuporte(a)
    await enviarDoAssistente(a, cfg, suporte.id, a.numeroWhatsapp, [texto])
  }
}

export async function vincularOuCriarLead(
  usuarioId: string,
  vendedorId: string,
  cfg: ConfigAssistente,
  conversa: { numeroContato: string; nomeContato: string; respostas: Prisma.JsonValue; origem: string | null; simulacao?: Prisma.JsonValue | null; anuncioId?: string | null; anuncioTitulo?: string | null },
): Promise<string> {
  // Item 7: candidatos pelo final 8, confirmação pela chave DDD+8 — lead de
  // outro DDD com mesmo final não é a mesma pessoa.
  const chave = chaveTelefone(conversa.numeroContato)
  const existentes = chave ? await prisma.$queryRaw<Array<{ id: string; telefone: string | null }>>`
    SELECT id, "telefone" FROM "pro_labore_leads"
    WHERE "usuarioId" = ${usuarioId} AND "estagio" NOT IN ('FECHADO', 'PERDIDO')
      AND right(regexp_replace(coalesce("telefone", ''), '\\D', '', 'g'), 8) = ${conversa.numeroContato.slice(-8)}
    ORDER BY "criadoEm" DESC LIMIT 10` : []
  const mesmo = existentes.find(l => chaveTelefone(l.telefone) === chave)
  if (mesmo) return mesmo.id

  const respostas = (conversa.respostas ?? {}) as Record<string, string>
  const resumo = linhasDaConversa(cfg, conversa).map(l => `${l.rotulo}: ${l.valor}`)
  const observacao = [
    `Pré-atendido pelo ARIES no WhatsApp${conversa.origem ? ` (origem: ${ROTULO_ORIGEM[conversa.origem] ?? conversa.origem})` : ''}.`,
    respostas._inicial ? `Primeira mensagem: "${mascararDadosPessoais(respostas._inicial)}"` : null,
    ...resumo,
  ].filter(Boolean).join('\n')
  // Mensagem do link rastreado ("Oi! Vi a XRE 300 no Instagram (#P-0917-XRE)"):
  // o lead já nasce ligado ao post (seção 3.5).
  const origemPost = conversa.origem === 'ANUNCIO' ? null : await origemPorCodigo(usuarioId, respostas._inicial)
  const lead = await prisma.lead.create({
    data: {
      usuarioId,
      vendedorId,
      ...origemPost,
      nomeCliente: respostaDoCampo(cfg, respostas, 'nomeCompleto') ?? conversa.nomeContato,
      telefone: formatarTelefone(conversa.numeroContato),
      modeloInteresse: respostaDoCampo(cfg, respostas, 'modeloInteresse'),
      observacao,
      origemCadastro: 'WHATSAPP',
      // Anúncio e frase de campanha = tráfego pago. Contato novo sem sinal
      // de campanha fica sem canal — o vendedor classifica.
      tipoLead: origemPost ? 'ORGANICO' : conversa.origem === 'ANUNCIO' || conversa.origem === 'GATILHO' ? 'TRAFEGO' : null,
      ...(conversa.origem === 'ANUNCIO' && !origemPost ? { origemTipo: 'ANUNCIO', origemAnuncio: conversa.anuncioId, origemTituloAnuncio: conversa.anuncioTitulo, origemAutomatica: true } : {}),
    },
  })
  await prisma.leadEstagioHistorico.create({ data: { leadId: lead.id, estagioAnterior: null, estagioNovo: 'LEAD' } })
  await aplicarCadenciasDoLeadNovo(prisma, { ...lead, veioDeAnuncio: conversa.origem === 'ANUNCIO' }).catch(e => logger.warn({ err: e }, 'ligações: falha ao aplicar cadência no lead novo'))
  return lead.id
}

// ---------- Cadastro automático no CRM ----------

interface LeadDoTelefone { id: string; estagio: string; vendedorId: string | null; nomeCliente: string; fechadoEm: Date | null; telefone: string | null }

const trecho = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}…` : t)
const dataBR = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const DIAS_ENTRE_SINAIS_DE_RETORNO = 7
const primeiroNome = (nome: string) => { const n = nome.trim().split(/\s+/)[0] ?? ''; return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() }

/**
 * Chamado na 1ª mensagem de um contato sem conversa aberta. Devolve o lead
 * ligado ao telefone (aberto, perdido que voltou ou recém-criado) ou null.
 * `origem` null = não é contato novo: só procura o que já existe.
 */
export interface LeadCapturado {
  id: string
  criado: boolean
  /** ABERTO = já existia aberto; PERDIDO = voltou; FECHADO = já é cliente
   *  (só quando naoCriarSeCliente); NOVO = criado agora. */
  situacao: 'ABERTO' | 'PERDIDO' | 'FECHADO' | 'NOVO'
  vendedorId: string | null
}

async function capturarLead(
  tx: Prisma.TransactionClient, a: AssistenteCompleto, m: MensagemWhatsapp, origem: string | null,
  dados: DadosDoCliente | null = null,
  opcoes: {
    origemCadastro?: string; modeloInteresse?: string | null; naoCriarSeCliente?: boolean
    /** Motor Fase 0 (planoCapturaMotor): já-comprou/pós-venda só vincula o
     *  que existe — sem lead nenhum devolve null e NUNCA cria lead de venda. */
    somenteVincularExistente?: boolean
    /** Ambíguo/contato novo/já-comprou: lead nasce sem cadência automática. */
    semCadencia?: boolean
    /** Sem follow de "voltou a chamar" (a fila do vendedor já é o sinal). */
    semSinalRetorno?: boolean
  } = {},
): Promise<LeadCapturado | null> {
  const usuarioId = a.vendedor.usuarioId
  const chaveContato = m.semTelefone ? null : chaveTelefone(m.numero)
  const candidatos = !chaveContato ? [] : await tx.$queryRaw<LeadDoTelefone[]>`
    SELECT id, estagio, "vendedorId", "nomeCliente", "fechadoEm", "telefone" FROM "pro_labore_leads"
    WHERE "usuarioId" = ${usuarioId}
      AND right(regexp_replace(coalesce("telefone", ''), '\\D', '', 'g'), 8) = ${m.numero.slice(-8)}
    ORDER BY "criadoEm" DESC LIMIT 20`
  // Item 7: só é o mesmo telefone com DDD igual (chave DDD+8).
  const doTelefone = candidatos.filter(l => chaveTelefone(l.telefone) === chaveContato)
  const aberto = doTelefone.find(l => l.estagio !== 'FECHADO' && l.estagio !== 'PERDIDO')
  if (aberto) return { id: aberto.id, criado: false, situacao: 'ABERTO', vendedorId: aberto.vendedorId }
  const perdido = doTelefone.find(l => l.estagio === 'PERDIDO')
  if (perdido) {
    if (!opcoes.semSinalRetorno) await sinalizarRetorno(tx, a, perdido, m)
    return { id: perdido.id, criado: false, situacao: 'PERDIDO', vendedorId: perdido.vendedorId }
  }
  if (!origem) return null

  const cliente = doTelefone.find(l => l.estagio === 'FECHADO')
  // Motor (Fase 0): pós-venda/já-comprou não cria lead de venda nem pitch —
  // devolve o lead fechado p/ a fila do vendedor decidir; sem lead nenhum
  // (somenteVincularExistente) devolve null e a fila nasce sem lead.
  if (cliente && (opcoes.naoCriarSeCliente || opcoes.somenteVincularExistente)) {
    return { id: cliente.id, criado: false, situacao: 'FECHADO', vendedorId: cliente.vendedorId }
  }
  if (opcoes.somenteVincularExistente) return null
  // Link rastreado do Instagram ("Vi a XRE 300 (#P-0917-XRE)") liga o lead ao post.
  const origemPost = origem === 'ANUNCIO' ? null : await origemPorCodigo(usuarioId, m.texto)
  const nomePerfil = m.nomePerfil?.trim()
  const observacao = [
    `Cadastrado automaticamente pelo WhatsApp de ${primeiroNome(a.vendedor.nome)} (origem: ${ROTULO_ORIGEM[origem] ?? origem}${m.tituloAnuncio ? ` "${m.tituloAnuncio}"` : ''}).`,
    m.texto ? `Primeira mensagem: "${trecho(mascararDadosPessoais(m.texto), 300)}"` : null,
    dados ? `Dados enviados pelo cliente: ${resumoDosDados(dados)}.` : null,
    cliente ? `Já é cliente: comprou${cliente.fechadoEm ? ` em ${dataBR(cliente.fechadoEm)}` : ''}.` : null,
    // Recompra não troca de dono em silêncio: fica com quem vendeu antes.
    cliente?.vendedorId && cliente.vendedorId !== a.vendedorId
      ? 'Recompra: lead mantido com o vendedor da compra anterior (não trocou de dono).' : null,
    m.semTelefone ? 'O WhatsApp não mostrou o número deste contato (privacidade): pegue o telefone na conversa.' : null,
  ].filter(Boolean).join('\n')
  const vendedorLeadId = donoRecompra(cliente?.vendedorId, a.vendedorId)
  const lead = await tx.lead.create({
    data: {
      usuarioId,
      vendedorId: vendedorLeadId,
      ...origemPost,
      nomeCliente: dados?.nome && nomeFraco(nomePerfil) ? nomeProprio(dados.nome) : nomePerfil && nomePerfil.length >= 2 ? nomePerfil.slice(0, 120) : m.semTelefone ? 'Contato do WhatsApp' : formatarTelefone(m.numero),
      telefone: m.semTelefone ? null : formatarTelefone(m.numero),
      ...(dados?.cpf && { cpf: formatarCpf(dados.cpf) }),
      ...(dados?.email && { email: dados.email }),
      observacao,
      ...(opcoes.modeloInteresse ? { modeloInteresse: opcoes.modeloInteresse } : {}),
      origemCadastro: opcoes.origemCadastro ?? 'WHATSAPP',
      tipoLead: origemPost ? 'ORGANICO' : origem === 'ANUNCIO' || origem === 'GATILHO' ? 'TRAFEGO' : null,
      // Origem (PDF 02): capturada da mensagem do anúncio quando a Meta manda.
      ...(origem === 'ANUNCIO' && !origemPost ? { origemTipo: 'ANUNCIO', origemAnuncio: m.anuncioId, origemTituloAnuncio: m.tituloAnuncio, origemAutomatica: true } : {}),
    },
  })
  await tx.leadEstagioHistorico.create({ data: { leadId: lead.id, estagioAnterior: null, estagioNovo: 'LEAD' } })
  // Ambíguo/contato novo/já-comprou (motor Fase 0): sem cadência automática
  // até o vendedor assumir — humano no comando, robô não persegue.
  if (!opcoes.semCadencia) await aplicarCadenciasDoLeadNovo(tx, { ...lead, veioDeAnuncio: origem === 'ANUNCIO' })
  logger.info({ leadId: lead.id, vendedorId: vendedorLeadId, origem }, 'assistente: lead cadastrado automaticamente pelo WhatsApp')
  return { id: lead.id, criado: true, situacao: 'NOVO', vendedorId: vendedorLeadId }
}

/**
 * Fase 0 (lead único do motor Baileys): mesma captura do assistente —
 * dedupe DDD+8, histórico — exposta p/ o endpoint lead-motor, sem duplicar
 * a lógica. O plano por motivo (planoCapturaMotor) decide criar/vincular,
 * cadência e sinal de retorno: já-comprou/pós-venda nunca cria lead de
 * venda nem cadência; ambíguo nasce sem cadência. Lead nasce marcado
 * origemCadastro WHATSAPP_MOTOR (auditável; rollback não apaga).
 */
export async function capturarLeadMotor(
  tx: Prisma.TransactionClient,
  entrada: {
    usuarioId: string; vendedorId: string; vendedorNome: string
    numero: string; nomePerfil: string | null; texto: string
    origem: 'ANUNCIO' | 'CONTATO_NOVO'
    anuncioId: string | null; tituloAnuncio: string | null
    modeloInteresse: string | null; naoCriarSeCliente: boolean
    somenteVincularExistente: boolean; semCadencia: boolean; semSinalRetorno: boolean
  },
): Promise<LeadCapturado | null> {
  const a = {
    vendedorId: entrada.vendedorId,
    vendedor: { id: entrada.vendedorId, nome: entrada.vendedorNome, usuarioId: entrada.usuarioId },
  } as unknown as AssistenteCompleto
  const m: MensagemWhatsapp = {
    id: null, jid: '', numero: entrada.numero, deMim: false, texto: entrada.texto,
    ehTexto: true, nomePerfil: entrada.nomePerfil, instanteMs: null,
    veioDeAnuncio: entrada.origem === 'ANUNCIO', tituloAnuncio: entrada.tituloAnuncio,
    anuncioId: entrada.anuncioId, semTelefone: false, midia: null,
  }
  return capturarLead(tx, a, m, entrada.origem, null, {
    origemCadastro: 'WHATSAPP_MOTOR',
    modeloInteresse: entrada.modeloInteresse,
    naoCriarSeCliente: entrada.naoCriarSeCliente,
    somenteVincularExistente: entrada.somenteVincularExistente,
    semCadencia: entrada.semCadencia,
    semSinalRetorno: entrada.semSinalRetorno,
  })
}

// Lead aberto do mesmo telefone (últimos 8 dígitos), se houver.
async function leadAbertoDoTelefone(usuarioId: string, numero: string): Promise<{ id: string; nomeCliente: string } | null> {
  const chave = chaveTelefone(numero)
  if (!chave) return null
  const r = await prisma.$queryRaw<Array<{ id: string; nomeCliente: string; telefone: string | null }>>`
    SELECT id, "nomeCliente", "telefone" FROM "pro_labore_leads"
    WHERE "usuarioId" = ${usuarioId} AND "estagio" NOT IN ('FECHADO', 'PERDIDO')
      AND right(regexp_replace(coalesce("telefone", ''), '\\D', '', 'g'), 8) = ${numero.slice(-8)}
    ORDER BY "criadoEm" DESC LIMIT 10`
  const mesmo = r.find(l => chaveTelefone(l.telefone) === chave)
  return mesmo ? { id: mesmo.id, nomeCliente: mesmo.nomeCliente } : null
}

// Contato antigo que escreveu sem falar de compra: fica na lista "WhatsApp
// fora do CRM" (só nome, número e quando) para o vendedor decidir.
async function registrarForaDoCrm(tx: Prisma.TransactionClient, a: AssistenteCompleto, m: MensagemWhatsapp) {
  const agora = new Date()
  await tx.assistenteContatoForaCrm.upsert({
    where: { assistenteId_numero: { assistenteId: a.id, numero: m.numero } },
    create: { assistenteId: a.id, numero: m.numero, jid: m.jid, nome: m.nomePerfil, semTelefone: m.semTelefone, ultimaEm: agora },
    update: { mensagens: { increment: 1 }, ultimaEm: agora, ...(m.nomePerfil && { nome: m.nomePerfil }) },
  })
}

// O cliente mandou os próprios dados ("DADOS PARA SIMULAÇÃO: CPF..."): vão
// para os campos do lead e para a ficha da pré-análise (ele mandou para
// isso); no texto do CRM ficam mascarados.
async function aplicarDadosDoCliente(tx: Prisma.TransactionClient, d: { usuarioId: string; conversaId: string; leadId: string | null; bancos: string[]; dados: DadosDoCliente }) {
  const { dados } = d
  if (d.leadId) {
    const lead = await tx.lead.findUnique({ where: { id: d.leadId }, select: { nomeCliente: true, cpf: true, email: true } })
    if (lead) {
      const data = {
        ...(dados.cpf && !lead.cpf && { cpf: formatarCpf(dados.cpf) }),
        ...(dados.email && !lead.email && { email: dados.email }),
        ...(dados.nome && nomeFraco(lead.nomeCliente) && { nomeCliente: nomeProprio(dados.nome) }),
      }
      if (Object.keys(data).length) await tx.lead.update({ where: { id: d.leadId }, data })
    }
  }
  if (!dados.cpf) return
  const existente = await tx.assistenteFichaCredito.findUnique({ where: { conversaId: d.conversaId }, select: { id: true, nascimento: true } })
  if (existente) {
    if (!existente.nascimento && dados.nascimento) await tx.assistenteFichaCredito.update({ where: { id: existente.id }, data: { nascimento: dados.nascimento } })
    return
  }
  const ficha = await tx.assistenteFichaCredito.create({
    data: {
      conversaId: d.conversaId, usuarioId: d.usuarioId, cpf: dados.cpf, nascimento: dados.nascimento, origem: 'CLIENTE',
      consentimento: { em: new Date().toISOString(), pergunta: 'O cliente mandou os próprios dados para a simulação', resposta: 'dados enviados pelo cliente na conversa' },
    },
    select: { id: true },
  })
  for (const banco of d.bancos) await tx.assistenteAnaliseCredito.create({ data: { fichaId: ficha.id, usuarioId: d.usuarioId, banco } })
}

// Lead perdido escreveu de novo: fica quente na Reativação com um follow pra
// hoje. No máximo um aviso por semana, e nada se já houver follow pendente.
async function sinalizarRetorno(tx: Prisma.TransactionClient, a: AssistenteCompleto, lead: LeadDoTelefone, m: MensagemWhatsapp) {
  const recente = await tx.leadFollow.findFirst({
    where: { leadId: lead.id, tipo: 'CONTATO', OR: [{ status: 'PENDENTE' }, { criadoEm: { gte: new Date(Date.now() - DIAS_ENTRE_SINAIS_DE_RETORNO * 86_400_000) } }] },
    select: { id: true },
  })
  if (recente) return
  const outroVendedor = lead.vendedorId && lead.vendedorId !== a.vendedorId ? ` de ${primeiroNome(a.vendedor.nome)}` : ''
  await tx.lead.update({ where: { id: lead.id }, data: { temperatura: 'QUENTE' } })
  await tx.leadFollow.create({
    data: {
      usuarioId: a.vendedor.usuarioId,
      leadId: lead.id,
      vendedorId: lead.vendedorId ?? a.vendedorId,
      agendadoPara: new Date(),
      canal: 'WHATSAPP',
      nota: `Voltou a chamar no WhatsApp${outroVendedor}: "${trecho(m.texto, 160)}"`,
      criadoPor: 'WhatsApp (automático)',
    },
  })
}

// Fim do roteiro com o lead já no CRM: acrescenta o que o assistente apurou
// sem apagar o que o vendedor já tenha preenchido.
async function completarLead(leadId: string, cfg: ConfigAssistente, conversa: { numeroContato: string; nomeContato: string; respostas: Prisma.JsonValue; simulacao?: Prisma.JsonValue | null }) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { nomeCliente: true, modeloInteresse: true, observacao: true } })
  if (!lead) return
  const respostas = (conversa.respostas ?? {}) as Record<string, string>
  const resumo = linhasDaConversa(cfg, conversa).map(l => `${l.rotulo}: ${l.valor}`)
  const nome = respostaDoCampo(cfg, respostas, 'nomeCompleto')
  const nomeAutomatico = [conversa.nomeContato, formatarTelefone(conversa.numeroContato)].includes(lead.nomeCliente)
  const jaTemResumo = lead.observacao?.includes('Pré-atendido pelo ARIES')
  await prisma.lead.update({
    where: { id: leadId },
    data: {
      ...(nome && nomeAutomatico && { nomeCliente: nome }),
      ...(!lead.modeloInteresse && { modeloInteresse: respostaDoCampo(cfg, respostas, 'modeloInteresse') }),
      ...(!jaTemResumo && resumo.length && {
        observacao: [lead.observacao, 'Pré-atendido pelo ARIES no WhatsApp:', ...resumo].filter(Boolean).join('\n'),
      }),
    },
  })
}

// Pediu pra parar no meio do roteiro: o lead (já cadastrado na 1ª mensagem)
// fica no CRM, mas o vendedor sabe o que aconteceu antes de abordar.
async function anotarDesistencia(conversaId: string) {
  const c = await prisma.assistenteConversa.findUnique({ where: { id: conversaId }, select: { lead: { select: { id: true, observacao: true } } } })
  const NOTA = 'Pediu para parar o atendimento automático do WhatsApp.'
  if (!c?.lead || c.lead.observacao?.includes(NOTA)) return
  await prisma.lead.update({ where: { id: c.lead.id }, data: { observacao: [c.lead.observacao, NOTA].filter(Boolean).join('\n') } })
}

// ---------- Suporte ao vendedor pelo chat "Você" ----------

export async function conversaDeSuporte(a: { id: string; numeroWhatsapp: string | null; vendedor: { nome: string } }) {
  const numero = a.numeroWhatsapp ?? ''
  const existente = await prisma.assistenteConversa.findFirst({ where: { assistenteId: a.id, tipo: 'SUPORTE' }, orderBy: { criadoEm: 'asc' } })
  if (existente) return existente
  return prisma.assistenteConversa.create({
    data: { assistenteId: a.id, tipo: 'SUPORTE', nomeContato: a.vendedor.nome, numeroContato: numero, jid: numero ? `${numero}@s.whatsapp.net` : null, status: 'ATIVA' },
  })
}

async function tratarSuporte(a: AssistenteCompleto, m: MensagemWhatsapp) {
  if (await jaRegistrada(m.id)) return
  const comando = interpretarComando(m.texto)
  // Fora os comandos, só responde pergunta clara ("? ..." / "...?" de um
  // assunto conhecido): anotação comum no chat "Você" continua ignorada.
  const pergunta = comando ? null : interpretarPergunta(m.texto)
  if ((!comando && !pergunta) || !a.numeroWhatsapp) return
  const cfg = lerConfig(a.configuracao)
  const conversa = await conversaDeSuporte(a)
  try {
    await prisma.assistenteMensagem.create({ data: { conversaId: conversa.id, remetente: 'CONTATO', texto: m.texto, providerId: m.id, tipoMidia: m.midia?.tipo ?? null, enviadaEm: m.instanteMs ? new Date(m.instanteMs) : undefined } })
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return // webhook repetido
    throw e
  }
  const resposta = comando ? await responderComando(a, comando) : await responderPergunta(a, pergunta!)
  await enviarDoAssistente(a, { ...cfg, atrasoSegundos: 0 }, conversa.id, a.numeroWhatsapp, [resposta])
}

// ---------- Assistente pessoal: avisos no chat "Você" ----------

// Avisos para o vendedor: segunda a sábado, das 8h às 20h (Brasília).
function horarioDeAviso(agora: Date): boolean {
  const brt = new Date(agora.getTime() - 3 * 3600e3)
  const dia = brt.getUTCDay(), hora = brt.getUTCHours()
  return dia >= 1 && dia <= 6 && hora >= 8 && hora < 20
}

async function assistentesParaAvisar() {
  return prisma.assistenteComercial.findMany({
    where: { status: 'CONECTADO', instancia: { not: null }, numeroWhatsapp: { not: null } },
    include: { vendedor: { select: { id: true, nome: true, usuarioId: true } } },
  })
}

/**
 * Rodada de 15 em 15 min: lead esperando há N min (config do vendedor) sem
 * resposta vira um aviso no chat "Você" — um só por mensagem do cliente,
 * juntando todos que estão esperando.
 */
export async function avisarLeadsEsperando(agora = new Date()): Promise<{ avisosEspera: number }> {
  if (!horarioDeAviso(agora)) return { avisosEspera: 0 }
  let avisos = 0
  for (const a of await assistentesParaAvisar()) {
    const cfg = lerConfig(a.configuracao)
    if (!cfg.avisarVendedor || cfg.alertaEsperaMin <= 0) continue
    const limite = cfg.alertaEsperaMin * 60_000
    const esperando = (await leadsEsperando(a.id, agora)).filter(e => agora.getTime() - e.desde.getTime() >= limite && agora.getTime() - e.desde.getTime() <= 3 * 3600e3)
    if (!esperando.length) continue
    const jaAvisados = new Map((await prisma.assistenteConversa.findMany({ where: { id: { in: esperando.map(e => e.conversaId) } }, select: { id: true, alertaEsperaEm: true } })).map(c => [c.id, c.alertaEsperaEm]))
    const novos = esperando.filter(e => { const em = jaAvisados.get(e.conversaId); return !em || em < e.desde })
    if (!novos.length) continue
    const texto = [
      `⏰ *${novos.length === 1 ? '1 lead esperando' : `${novos.length} leads esperando`} você:*`,
      '',
      ...novos.slice(0, 6).map(e => `• ${e.nome} — ${tempoDesdePessoal(e.desde, agora)}${e.ultima ? `: "${e.ultima}"` : ''}\n  wa.me/${e.numero}`),
    ].join('\n')
    await prisma.assistenteConversa.updateMany({ where: { id: { in: novos.map(e => e.conversaId) } }, data: { alertaEsperaEm: agora } })
    // Quem conversa com o Aries recebe o aviso por ele, em outra conversa; senão, no chat "Você".
    const aries = await agenteDaPessoa(a.vendedor.id, 'alertas')
    if (aries) {
      await enviarComoPessoa(aries.agente, aries.numero, `${texto}\n\nManda *quem atendo agora* para ver a fila completa.`, { vinculoId: aries.vinculoId, intencao: 'ALERTA' })
        .catch(e => logger.warn({ err: e }, 'assistente: falha ao avisar lead esperando pelo Aries'))
    } else {
      const suporte = await conversaDeSuporte(a)
      await enviarDoAssistente(a, { ...cfg, atrasoSegundos: 0 }, suporte.id, a.numeroWhatsapp!, [texto])
        .catch(e => logger.warn({ err: e }, 'assistente: falha ao avisar lead esperando'))
    }
    avisos += 1
  }
  return { avisosEspera: avisos }
}

/** Rodada de hora em hora: o resumo da manhã (8h–11h, segunda a sábado), uma vez por dia. */
export async function enviarResumosDaManha(agora = new Date()): Promise<{ resumosManha: number }> {
  const brt = new Date(agora.getTime() - 3 * 3600e3)
  const dia = brt.getUTCDay(), hora = brt.getUTCHours()
  if (dia < 1 || dia > 6 || hora < 8 || hora >= 11) return { resumosManha: 0 }
  const hoje = inicioDoDiaBrt(agora)
  let n = 0
  for (const a of await assistentesParaAvisar()) {
    const cfg = lerConfig(a.configuracao)
    if (!cfg.avisarVendedor || !cfg.resumoManha || (a.resumoManhaEm && a.resumoManhaEm >= hoje)) continue
    // Quem recebe o resumo da manhã pelo Aries não recebe o do chat "Você" (seriam dois).
    if (await agenteDaPessoa(a.vendedor.id, 'manha')) continue
    // Marca antes: duas rodadas juntas não mandam dois resumos.
    const marcado = await prisma.assistenteComercial.updateMany({ where: { id: a.id, OR: [{ resumoManhaEm: null }, { resumoManhaEm: { lt: hoje } }] }, data: { resumoManhaEm: agora } })
    if (!marcado.count) continue
    const texto = await resumoDoDia(a, agora, `☀️ *Bom dia, ${primeiroNomeVendedor(a.vendedor.nome)}!* Seu dia até agora:`)
    // A pauta do Daily saía aqui para o supervisor; a aba Daily foi desativada em 19/11.
    const suporte = await conversaDeSuporte(a)
    await enviarDoAssistente(a, { ...cfg, atrasoSegundos: 0 }, suporte.id, a.numeroWhatsapp!, [`${texto}\n\nPergunte o que precisar: mande *? ajuda*.`])
      .catch(e => logger.warn({ err: e }, 'assistente: falha no resumo da manhã'))
    n += 1
  }
  return { resumosManha: n }
}

async function responderComando(a: AssistenteCompleto, comando: NonNullable<ReturnType<typeof interpretarComando>>): Promise<string> {
  if (comando === 'MENU') return TEXTO_MENU
  if (comando === 'PAUSAR' || comando === 'ATIVAR') {
    const ativo = comando === 'ATIVAR'
    await prisma.assistenteComercial.update({ where: { id: a.id }, data: { atendimentoAutomatico: ativo } })
    return ativo
      ? '▶️ Assistente ativado — volto a responder leads novos.'
      : '⏸️ Assistente pausado — não vou responder ninguém até você mandar *ativar*. Conversas em andamento ficam com você.'
  }
  if (comando === 'PENDENTES') {
    const pendentes = await prisma.assistenteConversa.findMany({
      where: { assistenteId: a.id, tipo: 'LEAD', status: 'AGUARDANDO_VENDEDOR' },
      orderBy: { aguardandoVendedorEm: 'asc' },
      take: 8,
    })
    if (pendentes.length === 0) return '✅ Nenhum lead esperando resposta sua agora.'
    return [
      `⏳ *${pendentes.length} lead${pendentes.length > 1 ? 's' : ''} esperando você:*`,
      '',
      ...pendentes.map(p => `• ${p.nomeContato} — wa.me/${p.numeroContato} (${tempoDesde(p.aguardandoVendedorEm ?? p.ultimaMensagemEm)})`),
    ].join('\n')
  }
  // RESUMO — dia corrente no horário de Brasília
  const inicio = inicioDoDiaBrasilia(diaBrasilia(new Date()))
  const [novos, qualificados, aguardando, assumidos] = await Promise.all([
    prisma.assistenteConversa.count({ where: { assistenteId: a.id, tipo: 'LEAD', robo: true, criadoEm: { gte: inicio } } }),
    prisma.assistenteConversa.count({ where: { assistenteId: a.id, tipo: 'LEAD', aguardandoVendedorEm: { gte: inicio } } }),
    prisma.assistenteConversa.count({ where: { assistenteId: a.id, tipo: 'LEAD', status: 'AGUARDANDO_VENDEDOR' } }),
    prisma.assistenteConversa.count({ where: { assistenteId: a.id, tipo: 'LEAD', assumidaEm: { gte: inicio } } }),
  ])
  return [
    '📊 *Resumo de hoje*',
    '',
    `• Leads atendidos pelo assistente: ${novos}`,
    `• Concluíram as perguntas / pediram você: ${qualificados}`,
    `• Conversas que você assumiu: ${assumidos}`,
    `• Esperando sua resposta agora: ${aguardando}`,
    '',
    a.atendimentoAutomatico ? 'Assistente ativo. Mande *pausar* pra parar.' : 'Assistente pausado. Mande *ativar* pra voltar.',
  ].join('\n')
}

function tempoDesde(d: Date): string {
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000))
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h}h`
  return `há ${pl(Math.round(h / 24), 'dia', 'dias')}`
}

// ---------- Pré-venda (Ajuste 3): cadência escolhida pelo vendedor e retomada do roteiro ----------

const HORA_MS = 3_600_000

/** O cliente respondeu: a cadência do vendedor para e ele é avisado (no CRM e no chat "Você"). */
export async function pararCadenciaPorResposta(a: AssistenteCompleto, cfg: ConfigAssistente, conversaId: string) {
  const c = await prisma.assistenteConversa.findUnique({ where: { id: conversaId }, select: { id: true, cadencia: true, leadId: true, nomeContato: true, mensagens: { orderBy: { criadoEm: 'desc' }, take: 1, select: { remetente: true, texto: true } } } })
  const cad = lerCadenciaDaConversa(c?.cadencia)
  if (!c || !cad || (cad.status !== 'ATIVO' && cad.status !== 'PAUSADO')) return
  const ultima = c.mensagens[0]
  if (ultima?.remetente !== 'CONTATO') return
  const parou = desiste(ultima.texto)
  const fim: CadenciaDaConversa = { ...cad, status: parou ? 'CANCELADO' : 'PAROU_RESPOSTA', proximoEm: null, motivoFim: parou ? 'Cliente pediu para parar' : 'Cliente respondeu' }
  await prisma.assistenteConversa.update({ where: { id: c.id }, data: { cadencia: fim as unknown as Prisma.InputJsonValue } })
  if (parou || !c.leadId) return
  const lead = await prisma.lead.findUnique({ where: { id: c.leadId }, select: { id: true, usuarioId: true, vendedorId: true } })
  if (lead) await prisma.leadFollow.create({ data: { usuarioId: lead.usuarioId, leadId: lead.id, vendedorId: lead.vendedorId, agendadoPara: new Date(), tipo: 'JORNADA', canal: 'WHATSAPP', nota: `Respondeu ao follow do robô (${cad.nome}): "${mascararDadosPessoais(ultima.texto).slice(0, 160)}"`, contexto: { atividade: 'RESPOSTA_CADENCIA' } } })
  if (cfg.avisarVendedor && a.numeroWhatsapp) {
    const suporte = await conversaDeSuporte(a)
    await enviarDoAssistente(a, { ...cfg, atrasoSegundos: 0 }, suporte.id, a.numeroWhatsapp, [`💬 *${c.nomeContato}* respondeu ao follow do robô (${cad.nome}). Parei a cadência: é com você!`]).catch(() => undefined)
  }
}

/**
 * Rodada do cron: manda o passo devido das cadências escolhidas pelo vendedor,
 * no horário e no teto diário da loja, no máximo 1 mensagem por dia por cliente.
 */
export async function rodarCadencias(agora = new Date(), prazoMs = 6000): Promise<{ cadenciasEnviadas: number; cadenciasConcluidas: number }> {
  const inicio = Date.now()
  let enviadas = 0, concluidas = 0
  const assistentes = await prisma.assistenteComercial.findMany({
    where: { status: 'CONECTADO', instancia: { not: null }, conversas: { some: { cadencia: { path: ['status'], equals: 'ATIVO' } } } },
    include: { vendedor: { select: { id: true, nome: true, usuarioId: true } } },
  })
  for (const a of assistentes) {
    const loja = await prisma.assistenteLoja.findUnique({ where: { usuarioId: a.vendedor.usuarioId } })
    const cfgF = lerConfigFollow(loja?.followConfig)
    if (!dentroDoHorario(agora, cfgF)) continue
    const cfg = lerConfig(a.configuracao)
    const { motos } = await vitrineDaLoja(a.vendedor.usuarioId).catch(() => ({ motos: [] as MotoVitrine[] }))
    let hoje = await prisma.assistenteMensagem.count({ where: { origem: 'FOLLOW', criadoEm: { gte: inicioDoDiaBrt(agora) }, conversa: { assistenteId: a.id } } })
    const conversas = await prisma.assistenteConversa.findMany({
      where: { assistenteId: a.id, tipo: 'LEAD', followParado: null, cadencia: { path: ['status'], equals: 'ATIVO' }, lead: { is: { estagio: { notIn: ['FECHADO', 'PERDIDO'] }, vendaId: null, ...SEM_CLIENTE_BLOQUEADO } } },
      select: { ...SELECT_CONVERSA_FOLLOW, status: true, pausadoEm: true },
      take: 300,
    })
    for (const c of conversas) {
      if (hoje >= cfgF.tetoDiario || Date.now() - inicio > prazoMs) break
      const cad = lerCadenciaDaConversa(c.cadencia)
      if (!cad || !cad.proximoEm || new Date(cad.proximoEm) > agora) continue
      // O robô ainda está no roteiro com o cliente: espera.
      if (c.status === 'ATIVA' && !c.pausadoEm) continue
      if (c.followUltimoEm && c.followUltimoEm >= inicioDoDiaBrt(agora)) continue
      const passo = cad.passos[cad.passo]
      const proximo = cad.passo + 1
      const novo: CadenciaDaConversa = { ...cad, passo: proximo, enviados: [...cad.enviados, { passo: cad.passo, em: agora.toISOString() }], proximoEm: quandoDoPasso(cad, proximo), status: proximo >= cad.passos.length ? 'CONCLUIDO' : 'ATIVO', ...(proximo >= cad.passos.length && { motivoFim: 'Sem resposta' }) }
      if (!passo) continue
      // Trava: só uma rodada manda este passo.
      const marcado = await prisma.assistenteConversa.updateMany({ where: { id: c.id, followUltimoEm: c.followUltimoEm }, data: { followUltimoEm: agora, cadencia: novo as unknown as Prisma.InputJsonValue } })
      if (!marcado.count) continue
      const { texto, foto } = textoDoFollow(passo, cfg, { nomeContato: c.nomeContato, vendedor: a.vendedor.nome }, motoDoFollow(cfg, c, motos))
      const destino = c.jid ?? c.numeroContato
      try {
        if (foto) await enviarFotoNaConversa(a.instancia, c.id, destino, { url: foto, legenda: texto }, 'ASSISTENTE', 1500, 'FOLLOW', 'CADENCIA')
        else {
          const registro = await prisma.assistenteMensagem.create({ data: { conversaId: c.id, remetente: 'ASSISTENTE', texto, origem: 'FOLLOW', followFluxo: 'CADENCIA' } })
          try {
            const id = await enviarTexto(a.instancia!, destino, texto, 1500)
            if (id) await prisma.assistenteMensagem.update({ where: { id: registro.id }, data: { providerId: id, criadoEm: new Date() } }).catch(() => undefined)
          } catch (e) { await prisma.assistenteMensagem.delete({ where: { id: registro.id } }).catch(() => undefined); throw e }
        }
        await prisma.assistenteConversa.update({ where: { id: c.id }, data: { ultimaMensagemEm: new Date() } })
        hoje += 1; enviadas += 1
        if (c.lead) {
          // Cada mensagem fica no histórico do lead; terminou sem resposta, vira tarefa do vendedor.
          await prisma.leadFollow.create({ data: { usuarioId: c.lead.usuarioId, leadId: c.lead.id, vendedorId: c.lead.vendedorId, agendadoPara: agora, tipo: 'JORNADA', canal: 'WHATSAPP', status: 'FEITO', feitoEm: agora, resultado: 'Enviado pelo robô', nota: `Robô: passo ${cad.passo + 1} de ${cad.passos.length} da cadência "${cad.nome}"`, contexto: { atividade: 'CADENCIA_ROBO' } } })
          if (novo.status === 'CONCLUIDO') {
            concluidas += 1
            await prisma.leadFollow.create({ data: { usuarioId: c.lead.usuarioId, leadId: c.lead.id, vendedorId: c.lead.vendedorId, agendadoPara: new Date(agora.getTime() + 2 * 24 * HORA_MS), tipo: 'JORNADA', canal: 'LIGACAO', nota: `Não respondeu à cadência do robô ("${cad.nome}"). Tente uma ligação ou um áudio.`, contexto: { atividade: 'FIM_CADENCIA' } } })
          }
        }
      } catch (e) {
        await prisma.assistenteConversa.updateMany({ where: { id: c.id, followUltimoEm: agora }, data: { followUltimoEm: c.followUltimoEm, cadencia: cad as unknown as Prisma.InputJsonValue } })
        logger.warn({ err: e, conversaId: c.id }, 'pré-venda: passo da cadência não saiu')
      }
    }
  }
  return { cadenciasEnviadas: enviadas, cadenciasConcluidas: concluidas }
}

/**
 * Cliente parou no meio do roteiro: o robô repete a pergunta que faltou
 * (2 h e 20 h depois, no máximo 2 vezes, no horário da loja). Passadas 24 h
 * da segunda sem resposta, entrega ao vendedor o que já coletou.
 */
export async function retomarRoteiros(agora = new Date(), prazoMs = 5000): Promise<{ retomadas: number; entreguesPorSilencio: number }> {
  const inicio = Date.now()
  let retomadas = 0, entregues = 0
  const conversas = await prisma.assistenteConversa.findMany({
    where: { tipo: 'LEAD', status: 'ATIVA', robo: true, pausadoEm: null, ultimaMensagemEm: { lte: new Date(agora.getTime() - 2 * HORA_MS), gte: new Date(agora.getTime() - 7 * 24 * HORA_MS) }, assistente: { status: 'CONECTADO', instancia: { not: null }, atendimentoAutomatico: true } },
    include: { assistente: { include: { vendedor: true } }, mensagens: { orderBy: { criadoEm: 'desc' }, take: 1, select: { remetente: true, criadoEm: true } } },
    take: 100,
  })
  for (const c of conversas) {
    if (Date.now() - inicio > prazoMs) break
    // v25: agente executando agora (sessão saudável) = retomada do robô cede.
    if (await agenteRespondeSozinhoAgora(c.assistente.vendedor.usuarioId, c.assistente.vendedorId, agora).catch(() => false)) continue
    if (c.mensagens[0]?.remetente === 'CONTATO') continue // o cliente falou por último: o roteiro responde na hora, não aqui
    const a = c.assistente as unknown as AssistenteCompleto
    const cfg = lerConfig(a.configuracao)
    const ultimaNossa = c.mensagens[0]?.criadoEm ?? c.ultimaMensagemEm
    const desde = agora.getTime() - ultimaNossa.getTime()
    if (c.retomadas >= 2) {
      if (desde < 24 * HORA_MS) continue
      const passou = await prisma.assistenteConversa.updateMany({ where: { id: c.id, status: 'ATIVA' }, data: { status: 'AGUARDANDO_VENDEDOR', aguardandoVendedorEm: agora, resultado: 'SUMIU' } })
      if (passou.count) { entregues += 1; await concluirAtendimento(a, cfg, c.id).catch(e => logger.warn({ err: e }, 'pré-venda: falha ao entregar o lead que sumiu')) }
      continue
    }
    if (desde < (c.retomadas === 0 ? 2 : 20) * HORA_MS) continue
    const loja = await prisma.assistenteLoja.findUnique({ where: { usuarioId: a.vendedor.usuarioId } })
    if (!dentroDoHorario(agora, lerConfigFollow(loja?.followConfig))) continue
    const pergunta = cfg.perguntas[c.etapaRoteiro]
    if (!pergunta) continue
    const marcado = await prisma.assistenteConversa.updateMany({ where: { id: c.id, retomadas: c.retomadas }, data: { retomadas: c.retomadas + 1, retomadaEm: agora } })
    if (!marcado.count) continue
    const ctx = contexto(a, cfg, c.nomeContato)
    const abertura = c.retomadas === 0 ? `Oi, ${primeiroNome(c.nomeContato) || 'tudo bem'}! Só pra eu deixar tudo pronto pra ${ctx.vendedor}:` : `${primeiroNome(c.nomeContato) || 'Oi'}, falta só isso pra ${ctx.vendedor} te mandar a melhor condição:`
    await enviarDoAssistente(a, cfg, c.id, c.jid ?? c.numeroContato, [`${abertura}\n\n${textoPergunta(pergunta, ctx)}`]).then(() => { retomadas += 1 }).catch(e => logger.warn({ err: e, conversaId: c.id }, 'pré-venda: retomada não saiu'))
  }
  return { retomadas, entreguesPorSilencio: entregues }
}

export { rotuloCadencia }

/**
 * Robô retomado pelo vendedor no CRM: responde o que o cliente mandou
 * enquanto ele estava pausado (senão essa mensagem ficaria sem resposta).
 */
export async function responderAoRetomar(conversaId: string, pausadoDesde: Date) {
  const c = await prisma.assistenteConversa.findUnique({
    where: { id: conversaId },
    include: { assistente: { include: { vendedor: true } }, mensagens: { where: { criadoEm: { gte: pausadoDesde } }, orderBy: { criadoEm: 'asc' }, select: { remetente: true, texto: true } } },
  })
  if (!c || c.status !== 'ATIVA' || c.pausadoEm) return
  const pendente = c.mensagens.filter(m => m.remetente === 'CONTATO').map(m => m.texto).join(' ').trim()
  if (!pendente || c.mensagens.at(-1)?.remetente !== 'CONTATO') return
  const a = c.assistente as unknown as AssistenteCompleto
  if (!a.atendimentoAutomatico) return
  // v25: agente executando agora (sessão saudável) = robô não retoma por cima.
  if (await agenteRespondeSozinhoAgora(a.vendedor.usuarioId, a.vendedorId).catch(() => false)) return
  const cfg = lerConfig(a.configuracao)
  const ctx = contexto(a, cfg, c.nomeContato)
  const respostas = (c.respostas ?? {}) as Record<string, string>
  const [ativos, vitrine] = await Promise.all([
    respostasAtivas(a.vendedor.usuarioId, a.vendedorId).catch(() => [] as ItemAtivo[]),
    vitrineDaLoja(a.vendedor.usuarioId).catch(() => undefined),
  ])
  const passo = avancarRoteiro(cfg, { etapa: c.etapaRoteiro, respostas }, pendente, ctx, baseParaRobo(ativos, { ...ctx, moto: respostaDoCampo(cfg, respostas, 'modeloInteresse') }, vitrine))
  await prisma.assistenteConversa.update({ where: { id: c.id }, data: dadosDoPasso(passo) })
  await enviarDoAssistente(a, cfg, c.id, c.jid ?? c.numeroContato, passo.mensagens, passo.midias)
  if (passo.desfecho === 'DESISTIU') await anotarDesistencia(c.id).catch(() => undefined)
  else if (passo.desfecho) await concluirAtendimento(a, cfg, c.id)
  await sincronizarLevantamento(c.id).catch(() => undefined)
}
