// Ligação-sinal para qualquer número do sistema (v20: dono/Ultron amplo;
// vendedora só WhatsApp de emergência para a própria carteira).
// Núcleo do serviço (sem Prisma, testável isolado): aplica kill-switch +
// tetos duros + idempotência sob trava,
// registra tudo (inclusive bloqueio) e só então simula (MOCK, padrão) ou
// disca pelo Twilio quando a env completa existe. Sem env completa nunca
// há ligação real nem custo; erro do provedor vira FALHA, sem retry.
import { mascararNome } from './musePessoalCatalogo'
import {
  ESTADOS_QUE_CONTAM, ESTADOS_TRIAL, TETOS_LIGACAO_SINAL, TETOS_WHATSAPP_SINAL,
  avaliarTetosLigacaoSinal,
  configTwilio, corpoChamadaTwilio, estadoDoStatusTwilio, hashTelefoneSinal,
  inicioDiaBelemSinal, killSwitchLigacaoSinal, killSwitchWhatsappSinal,
  mascararTelefoneSinal,
  podeLigacaoSinalPelaPonte, podeSinalWhatsappVendedora, proximoEstadoLigacaoSinal,
  provedorDoCanal, provedorLigacaoSinal, sanitizarErroProvedor, validarEntradaLigacaoSinal,
  type CanalLigacaoSinal, type ConfigTwilio, type ContadoresLigacaoSinal,
  type EstadoLigacaoSinal, type ProvedorLigacaoSinal, type TipoDestinoSinal,
} from './ligacaoSinalRegras'

export interface RegistroLigacaoSinal {
  id: string
  usuarioId: string
  pessoaDestino: string
  nomeDestino: string
  telefoneMascarado: string
  telefoneHash: string | null
  motivo: string
  provedor: string
  estado: string
  idempotenciaChave: string
  custoEstimadoCentavos: number
  provedorRefId: string | null
  criadoPorPessoa: string
  criadoPorPapel: string
  detalhe: unknown
  criadoEm: Date
  atualizadoEm: Date
}

export interface DestinoLigacaoSinal {
  pessoaDestino: string // vendedorId, EQUIPE (dono), leadId, clienteId ou conversaId
  tipoDestino: TipoDestinoSinal
  nomeDestino: string
  telefoneE164: string
  fonteNumero: 'AGENTE_VINCULO' | 'ASSISTENTE_COMERCIAL' | 'LEAD_CRM' | 'CLIENTE_CRM' | 'CONVERSA_WHATSAPP'
  /** Vendedor dono do registro (carteira); null p/ equipe/dono. V20 confere. */
  vendedorCarteiraId?: string | null
}

export type ResultadoDestino =
  | { ok: true; destino: DestinoLigacaoSinal }
  | { ok: false; status: number; erro: string }

/** Repositório injetável: produção usa Prisma; teste usa memória. */
export interface RepoLigacaoSinal {
  comTrava<T>(usuarioId: string, fn: (repo: RepoLigacaoSinal) => Promise<T>): Promise<T>
  buscarPorIdempotencia(usuarioId: string, chave: string): Promise<RegistroLigacaoSinal | null>
  lerConfigDesligada(usuarioId: string): Promise<boolean | null>
  gravarConfigDesligada(usuarioId: string, desligada: boolean, atualizadoPor: string): Promise<void>
  contadores(usuarioId: string, pessoaDestino: string, motivo: string, inicioDia: Date): Promise<ContadoresLigacaoSinal>
  criar(dados: Omit<RegistroLigacaoSinal, 'id' | 'criadoEm' | 'atualizadoEm'>): Promise<RegistroLigacaoSinal>
  atualizar(id: string, dados: Partial<Pick<RegistroLigacaoSinal, 'estado' | 'provedorRefId' | 'detalhe'>>): Promise<RegistroLigacaoSinal>
  historico(usuarioId: string, limite: number): Promise<RegistroLigacaoSinal[]>
  buscarPorProvedorRef(provedorRefId: string): Promise<RegistroLigacaoSinal | null>
}

export interface ResultadoWhatsappSinal {
  ok: boolean
  refId?: string | null
  mensagemEnviada?: boolean
  erro?: string
}

export interface DepsLigacaoSinal {
  repo: RepoLigacaoSinal
  resolverDestino: (usuarioId: string, pessoaId: string, tipoDestino: TipoDestinoSinal, carteiraVendedorId?: string | null) => Promise<ResultadoDestino>
  env: Record<string, string | undefined>
  agora: () => Date
  fetchFn: typeof fetch
  /** Canal WhatsApp de emergência (Evolution): oferta + mensagem de alerta. */
  dispararWhatsappEmergencia?: (usuarioId: string, destino: DestinoLigacaoSinal, origem?: { pessoaChave: string; papel: string }) => Promise<ResultadoWhatsappSinal>
  whatsappEmergenciaConfigurado?: () => boolean
}

export type ResultadoAcaoSinal =
  | { ok: true; status: number; dados: Record<string, unknown> }
  | { ok: false; status: number; erro: string }

const dtoSinal = (r: RegistroLigacaoSinal) => ({
  id: r.id,
  pessoaDestino: r.pessoaDestino,
  nomeDestino: mascararNome(r.nomeDestino),
  telefoneMascarado: r.telefoneMascarado,
  motivo: r.motivo,
  provedor: r.provedor,
  estado: r.estado,
  custoEstimadoCentavos: r.custoEstimadoCentavos,
  provedorRefId: r.provedorRefId,
  criadoPorPessoa: r.criadoPorPessoa,
  criadoPorPapel: r.criadoPorPapel,
  detalhe: r.detalhe ?? null,
  criadoEm: r.criadoEm,
  atualizadoEm: r.atualizadoEm,
})

const detalheBase = (
  destino: DestinoLigacaoSinal, provedor: ProvedorLigacaoSinal, canal: CanalLigacaoSinal = 'TWILIO',
  origem?: { pessoaChave: string; papel: string },
) => ({
  fonteNumero: destino.fonteNumero,
  tipoDestino: destino.tipoDestino,
  carteiraVendedorId: destino.vendedorCarteiraId ?? null,
  disparadoPorPessoa: origem?.pessoaChave ?? 'EQUIPE',
  disparadoPorPapel: origem?.papel ?? 'DONO',
  simulado: provedor === 'MOCK',
  canal,
  emergencia: canal === 'WHATSAPP_EVOLUTION',
  timeoutSegundos: canal === 'WHATSAPP_EVOLUTION'
    ? TETOS_WHATSAPP_SINAL.duracaoSegundos : TETOS_LIGACAO_SINAL.timeoutSegundos,
})

async function discarTwilio(
  cfg: ConfigTwilio, destinoE164: string, fetchFn: typeof fetch,
): Promise<{ ok: true; refId: string | null; estado: EstadoLigacaoSinal } | { ok: false; erro: string; codigo: string | null }> {
  try {
    const resposta = await fetchFn(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}/Calls.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: corpoChamadaTwilio(cfg, destinoE164).toString(),
        signal: AbortSignal.timeout(15_000),
      },
    )
    const corpo = (await resposta.json().catch(() => ({}))) as Record<string, unknown>
    if (!resposta.ok) {
      const mensagem = typeof corpo.message === 'string' ? corpo.message : `Twilio respondeu HTTP ${resposta.status}.`
      return { ok: false, erro: sanitizarErroProvedor(mensagem), codigo: corpo.code != null ? String(corpo.code) : null }
    }
    return {
      ok: true,
      refId: typeof corpo.sid === 'string' ? corpo.sid : null,
      estado: estadoDoStatusTwilio(typeof corpo.status === 'string' ? corpo.status : null) ?? 'DISCANDO',
    }
  } catch (e) {
    return { ok: false, erro: sanitizarErroProvedor(e instanceof Error ? e.message : 'Falha de rede ao falar com o Twilio.'), codigo: null }
  }
}

/**
 * Dispara (ou simula/bloqueia) um sinal. Ordem das travas: papel (dono
 * amplo; vendedora só WhatsApp de emergência p/ própria carteira — v20),
 * entrada estrita, destino do sistema com número e sem opt-out e, para a
 * vendedora, conferência de carteira, idempotência, kill-switch, tetos —
 * tudo registrado com quem disparou; discagem só no fim e só Twilio
 * com env completa (e só para o dono).
 */
export async function dispararLigacaoSinal(
  ctx: { usuarioId: string; pessoaChave: string; papel: string },
  body: unknown,
  deps: DepsLigacaoSinal,
): Promise<ResultadoAcaoSinal> {
  const ehDono = podeLigacaoSinalPelaPonte(ctx.papel, ctx.pessoaChave)
  const ehVendedora = !ehDono && podeSinalWhatsappVendedora(ctx.papel, ctx.pessoaChave)
  if (!ehDono && !ehVendedora) {
    return { ok: false, status: 403, erro: 'Ligação-sinal: dono/Ultron dispara amplo; vendedora só sinal WhatsApp de emergência para a própria carteira (v20). Este papel não dispara.' }
  }
  if (ehVendedora) {
    const b = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>
    if (b.canal !== 'WHATSAPP_EVOLUTION' || b.emergencia !== true) {
      return { ok: false, status: 403, erro: 'Vendedora só dispara sinal pelo WhatsApp de emergência (canal WHATSAPP_EVOLUTION com emergencia: true) para lead/cliente/conversa da própria carteira. Twilio/telefone é só do dono/Ultron.' }
    }
  }
  const entrada = validarEntradaLigacaoSinal(body)
  if (!entrada.ok) return { ok: false, status: 400, erro: entrada.erro }
  const { pessoaId, tipoDestino, motivo, idempotenciaChave, canal } = entrada.dados
  if (ehVendedora && tipoDestino === 'EQUIPE') {
    return { ok: false, status: 403, erro: 'Vendedora não sinaliza equipe/dono/colega: só lead/cliente/conversa da própria carteira, pelo WhatsApp de emergência.' }
  }

  const resolvido = await deps.resolverDestino(
    ctx.usuarioId, pessoaId, tipoDestino, ehVendedora ? ctx.pessoaChave : null,
  )
  if (!resolvido.ok) return resolvido
  const destino = resolvido.destino
  if (ehVendedora && destino.vendedorCarteiraId !== ctx.pessoaChave) {
    return { ok: false, status: 403, erro: 'Destino fora da sua carteira: vendedora só sinaliza lead/cliente/conversa próprios. Nada foi ofertado.' }
  }
  const agora = deps.agora()
  const provedor = provedorDoCanal(canal, deps.env)
  const cfgTwilio = canal === 'TWILIO' ? configTwilio(deps.env) : null

  type Decisao =
    | { tipo: 'existente'; registro: RegistroLigacaoSinal }
    | { tipo: 'conflito' }
    | { tipo: 'registrado'; registro: RegistroLigacaoSinal; discar: boolean }

  const decisao = await deps.repo.comTrava<Decisao>(ctx.usuarioId, async repo => {
    const existente = await repo.buscarPorIdempotencia(ctx.usuarioId, idempotenciaChave)
    if (existente) {
      const canalExistente = (existente.detalhe as { canal?: string } | null)?.canal ?? 'TWILIO'
      const mesmoPedido = existente.pessoaDestino === destino.pessoaDestino
        && existente.motivo === motivo && canalExistente === canal
        && existente.criadoPorPessoa === ctx.pessoaChave && existente.criadoPorPapel === ctx.papel
      return mesmoPedido ? { tipo: 'existente', registro: existente } : { tipo: 'conflito' }
    }
    const base = {
      usuarioId: ctx.usuarioId,
      pessoaDestino: destino.pessoaDestino,
      nomeDestino: destino.nomeDestino,
      telefoneMascarado: mascararTelefoneSinal(destino.telefoneE164),
      telefoneHash: hashTelefoneSinal(destino.telefoneE164, deps.env.LIGACAO_SINAL_HASH_SEGREDO),
      motivo,
      provedor,
      idempotenciaChave,
      custoEstimadoCentavos: 0,
      provedorRefId: null,
      criadoPorPessoa: ctx.pessoaChave,
      criadoPorPapel: ctx.papel,
    }
    const kill = killSwitchLigacaoSinal(deps.env, await repo.lerConfigDesligada(ctx.usuarioId))
    const killWhatsapp = canal === 'WHATSAPP_EVOLUTION' && killSwitchWhatsappSinal(deps.env)
    if (kill.desligada || killWhatsapp) {
      const registro = await repo.criar({
        ...base, estado: 'BLOQUEADA_KILLSWITCH',
        detalhe: { ...detalheBase(destino, provedor, canal, ctx), killSwitchFonte: killWhatsapp ? 'ENV_WHATSAPP' : kill.fonte },
      })
      return { tipo: 'registrado', registro, discar: false }
    }
    const contadores = await repo.contadores(
      ctx.usuarioId, destino.pessoaDestino, motivo, inicioDiaBelemSinal(agora),
    )
    const teto = avaliarTetosLigacaoSinal(contadores, provedor, agora)
    if (teto.bloqueado) {
      const registro = await repo.criar({
        ...base, estado: teto.estado,
        detalhe: { ...detalheBase(destino, provedor, canal, ctx), teto: teto.teto, contadores: { pessoaDia: contadores.pessoaDia, totalDia: contadores.totalDia, trialTotal: contadores.trialTotal } },
      })
      return { tipo: 'registrado', registro, discar: false }
    }
    if (provedor === 'MOCK') {
      const registro = await repo.criar({
        ...base, estado: 'SIMULADA',
        detalhe: { ...detalheBase(destino, provedor, canal, ctx), aviso: 'Mock: nenhuma ligação real foi feita e nenhum custo foi gerado.' },
      })
      return { tipo: 'registrado', registro, discar: false }
    }
    // Twilio/WhatsApp emergência: registra DISCANDO sob a trava e
    // disca/oferta fora dela (WhatsApp sem teto desde a v21).
    const registro = await repo.criar({
      ...base, estado: 'DISCANDO', detalhe: detalheBase(destino, provedor, canal, ctx),
    })
    return { tipo: 'registrado', registro, discar: true }
  })

  if (decisao.tipo === 'conflito') {
    return { ok: false, status: 409, erro: 'idempotenciaChave já usada para outra pessoa/motivo. Use uma chave nova para um sinal novo.' }
  }
  if (decisao.tipo === 'existente') {
    return { ok: true, status: 200, dados: { ...dtoSinal(decisao.registro), idempotente: true, aviso: 'Chave de idempotência repetida: nenhum sinal novo foi disparado.' } }
  }

  let registro = decisao.registro
  if (decisao.discar && canal === 'WHATSAPP_EVOLUTION') {
    const r = deps.dispararWhatsappEmergencia
      ? await deps.dispararWhatsappEmergencia(ctx.usuarioId, destino, ctx).catch(e => ({
          ok: false, erro: sanitizarErroProvedor(e instanceof Error ? e.message : 'Falha no canal WhatsApp.'),
        } as ResultadoWhatsappSinal))
      : { ok: false, erro: 'Canal WhatsApp de emergência não configurado neste servidor.' } as ResultadoWhatsappSinal
    registro = r.ok
      ? await deps.repo.atualizar(registro.id, {
          estado: 'OFERTADA', provedorRefId: r.refId ?? null,
          detalhe: {
            ...detalheBase(destino, provedor, canal, ctx),
            confirmacao: 'NAO_CONFIRMADA_EVOLUTION',
            mensagemAlertaEnviada: r.mensagemEnviada === true,
            aviso: 'Evolution aceitou a oferta, mas não confirma que tocou nem que atenderam (implementação não confiável). Mensagem de alerta enviada em seguida.',
          },
        })
      : await deps.repo.atualizar(registro.id, {
          estado: 'FALHA',
          detalhe: { ...detalheBase(destino, provedor, canal, ctx), erroProvedor: sanitizarErroProvedor(r.erro ?? 'Falha no canal WhatsApp.'), retryAutomatico: false },
        })
  } else if (decisao.discar && cfgTwilio) {
    const chamada = await discarTwilio(cfgTwilio, destino.telefoneE164, deps.fetchFn)
    registro = chamada.ok
      ? await deps.repo.atualizar(registro.id, { estado: chamada.estado, provedorRefId: chamada.refId })
      : await deps.repo.atualizar(registro.id, {
          estado: 'FALHA',
          detalhe: { ...detalheBase(destino, provedor, canal, ctx), erroProvedor: chamada.erro, codigoProvedor: chamada.codigo, retryAutomatico: false },
        })
  }
  const bloqueado = registro.estado.startsWith('BLOQUEADA_')
  return {
    ok: true,
    status: bloqueado ? 200 : 201,
    dados: {
      ...dtoSinal(registro),
      idempotente: false,
      aviso: registro.estado === 'SIMULADA'
        ? 'Sinal SIMULADO (mock): nenhuma ligação real, custo zero. Ligação real grátis exige conta Twilio trial verificada e envs configuradas.'
        : bloqueado
          ? 'Sinal bloqueado e registrado; nada foi discado.'
          : registro.estado === 'FALHA'
            ? 'Provedor falhou; registrado como FALHA, sem retry automático.'
            : registro.estado === 'OFERTADA'
              ? 'Sinal WhatsApp de EMERGÊNCIA ofertado via Evolution (não confiável: não confirma que tocou/atenderam) + mensagem de alerta. Canal oficial continua Twilio. Sinal não confirma nada: confirmação é RECEBIDA/CONCLUIDA na Central.'
              : 'Sinal discado para número do sistema. Sinal não confirma nada.',
    },
  }
}

/** Status + histórico (só dono): kill-switch, provedor, tetos e últimos sinais. */
export async function statusLigacaoSinal(
  ctx: { usuarioId: string; pessoaChave: string; papel: string },
  limite: number,
  deps: DepsLigacaoSinal,
): Promise<ResultadoAcaoSinal> {
  if (!podeLigacaoSinalPelaPonte(ctx.papel, ctx.pessoaChave)) {
    return { ok: false, status: 403, erro: 'Status/histórico de ligação-sinal só a chave do dono (Ultron) lê.' }
  }
  const agora = deps.agora()
  const [configDesligada, contadores, historico] = await Promise.all([
    deps.repo.lerConfigDesligada(ctx.usuarioId),
    deps.repo.contadores(ctx.usuarioId, '', '', inicioDiaBelemSinal(agora)),
    deps.repo.historico(ctx.usuarioId, limite),
  ])
  const kill = killSwitchLigacaoSinal(deps.env, configDesligada)
  const provedor = provedorLigacaoSinal(deps.env)
  return {
    ok: true, status: 200,
    dados: {
      provedorAtivo: provedor,
      canalOficial: 'TWILIO',
      twilioConfigurado: provedor === 'TWILIO',
      whatsappEmergencia: {
        configurado: deps.whatsappEmergenciaConfigurado?.() ?? false,
        killSwitchEnv: killSwitchWhatsappSinal(deps.env),
        tetos: { ...TETOS_WHATSAPP_SINAL },
        contadores: {
          pessoaDia: contadores.whatsappPessoaDia ?? 0,
          totalDia: contadores.whatsappTotalDia ?? 0,
        },
        aviso: 'Sem teto de quantidade/intervalo (v21); exige emergencia:true e opt-out barra. Evolution não confirma que tocou/atenderam; estado OFERTADA nunca é ATENDIDA.',
      },
      aviso: provedor === 'MOCK'
        ? 'Mock ativo: simula e registra, zero ligação real e zero custo. Twilio só ativa com TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e TWILIO_FROM_NUMBER completos.'
        : 'Twilio configurado: sinais discam de verdade para números do sistema (equipe, lead, cliente, conversa), dentro dos tetos e do opt-out. Trial só alcança número verificado.',
      killSwitch: { desligada: kill.desligada, fonte: kill.fonte, configDesligada: configDesligada ?? false },
      tetos: {
        maxPessoaDia: TETOS_LIGACAO_SINAL.maxPessoaDia,
        maxTotalDia: TETOS_LIGACAO_SINAL.maxTotalDia,
        maxTrialTotal: TETOS_LIGACAO_SINAL.maxTrialTotal,
        intervaloMinimoMinutos: TETOS_LIGACAO_SINAL.intervaloMinimoMinutos,
        timeoutSegundos: TETOS_LIGACAO_SINAL.timeoutSegundos,
      },
      contadores: { totalDia: contadores.totalDia, trialTotal: contadores.trialTotal },
      historico: historico.map(dtoSinal),
    },
  }
}

/** Liga/desliga o kill-switch persistido (só dono). Env desligada vence. */
export async function definirKillSwitchLigacaoSinal(
  ctx: { usuarioId: string; pessoaChave: string; papel: string },
  body: unknown,
  deps: DepsLigacaoSinal,
): Promise<ResultadoAcaoSinal> {
  if (!podeLigacaoSinalPelaPonte(ctx.papel, ctx.pessoaChave)) {
    return { ok: false, status: 403, erro: 'Kill-switch de ligação-sinal só a chave do dono (Ultron) mexe.' }
  }
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (typeof b.desligada !== 'boolean' || Object.keys(b).some(k => k !== 'desligada')) {
    return { ok: false, erro: 'Informe { "desligada": true|false }.', status: 400 }
  }
  await deps.repo.gravarConfigDesligada(ctx.usuarioId, b.desligada, 'EQUIPE')
  const kill = killSwitchLigacaoSinal(deps.env, b.desligada)
  return {
    ok: true, status: 200,
    dados: {
      killSwitch: { desligada: kill.desligada, fonte: kill.fonte, configDesligada: b.desligada },
      aviso: kill.fonte === 'ENV'
        ? 'Env LIGACAO_SINAL_DESLIGADA/LIGACAO_SINAL_ATIVA está bloqueando: a config foi gravada, mas o bloqueio do ambiente vence até a env mudar.'
        : b.desligada ? 'Ligação-sinal desligada: novos sinais viram BLOQUEADA_KILLSWITCH.' : 'Ligação-sinal ligada (mock sem env Twilio completa).',
    },
  }
}

/** Webhook de status do Twilio: atualiza o estado sem regredir. */
export async function atualizarStatusTwilioSinal(
  callSid: string, statusTwilio: string, deps: Pick<DepsLigacaoSinal, 'repo'>,
): Promise<{ ok: boolean; estado?: string }> {
  const novo = estadoDoStatusTwilio(statusTwilio)
  if (!callSid || !novo) return { ok: false }
  const registro = await deps.repo.buscarPorProvedorRef(callSid)
  if (!registro || registro.provedor !== 'TWILIO') return { ok: false }
  const estado = proximoEstadoLigacaoSinal(registro.estado, novo)
  if (estado !== registro.estado) await deps.repo.atualizar(registro.id, { estado })
  return { ok: true, estado }
}
