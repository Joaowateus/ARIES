// Ligação para qualquer número do sistema (v22: WhatsApp REAL por fila do
// motor Baileys na VM do Ultron — a Vercel não alcança a VM, então o agente
// cria a solicitação PENDENTE_MOTOR e o worker do Ultron reivindica pela
// chave do dono, disca no motor da vendedora/dono e reporta o estado real:
// CONECTANDO/TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR + states/
// endReason/tocou. O stub Evolution (/call/offer -> OFERTADA + mensagem)
// foi desativado: canal legado WHATSAPP_EVOLUTION migra para a mesma fila,
// sem ofertar e sem mensagem substituindo o toque. Mensagem pós-ligação só
// se pedida explicitamente e só depois do resultado terminal do motor.
// Núcleo sem Prisma, testável: kill-switch + tetos (Twilio) + idempotência
// sob trava; WhatsApp real sem teto (v21), opt-out barra, própria carteira
// da vendedora, dono qualquer registro, telefone livre recusado.
import { mascararNome } from './musePessoalCatalogo'
import {
  ESTADOS_REPORT_MOTOR, ESTADOS_TERMINAIS_MOTOR, LEASE_MOTOR_SEGUNDOS,
  TETOS_LIGACAO_SINAL, TETOS_WHATSAPP_SINAL,
  avaliarTetosLigacaoSinal, canalWhatsappReal,
  configTwilio, corpoChamadaTwilio, estadoDoStatusTwilio, hashTelefoneSinal,
  inicioDiaBelemSinal, killSwitchLigacaoSinal, killSwitchWhatsappSinal,
  mascararTelefoneSinal,
  classificacaoLigacao, podeLigacaoSinalPelaPonte, podeSinalWhatsappVendedora, proximoEstadoLigacaoSinal,
  reportMotorConsistente,
  proximoEstadoMotor, provedorDoCanal, provedorLigacaoSinal, sanitizarErroProvedor,
  validarEntradaLigacaoSinal,
  type CanalLigacaoSinal, type ConfigTwilio, type ContadoresLigacaoSinal,
  type EstadoLigacaoSinal, type EstadoReportMotor, type ProvedorLigacaoSinal,
  type TipoDestinoSinal,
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
  buscarPorId(usuarioId: string, id: string): Promise<RegistroLigacaoSinal | null>
  /** Fila do motor (v22): candidatos PENDENTE_MOTOR ou lease vencida,
   * mais antigos primeiro; motores = motorPessoa aceitos (vazio = todos). */
  candidatosMotor(usuarioId: string, motores: string[], agora: Date, limite: number): Promise<RegistroLigacaoSinal[]>
  contarFilaMotor(usuarioId: string): Promise<Record<string, number>>
  /** Heartbeat do worker (auditoria item 2): prova de vida + motores. */
  registrarHeartbeatWorker?(usuarioId: string, workerId: string, motores: string[], agora: Date): Promise<void>
  lerHeartbeatWorker?(usuarioId: string): Promise<{ workerId: string; motores: string[]; em: Date } | null>
  reivindicadasDoWorker?(usuarioId: string, workerId: string): Promise<RegistroLigacaoSinal[]>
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
  /** @deprecated v22: stub Evolution desativado; nunca é chamado. */
  dispararWhatsappEmergencia?: (usuarioId: string, destino: DestinoLigacaoSinal, origem?: { pessoaChave: string; papel: string }) => Promise<ResultadoWhatsappSinal>
  whatsappEmergenciaConfigurado?: () => boolean
  /** Mensagem pós-ligação explícita, enviada só após resultado terminal
   * do motor (texto já aprovado por quem pediu). */
  enviarMensagemPosLigacao?: (usuarioId: string, destino: DestinoLigacaoSinal, texto: string, origem?: { pessoaChave: string; papel: string }) => Promise<ResultadoWhatsappSinal>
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
  // Sucesso só ATENDIDA com toque provado; OFERTADA nunca é sucesso.
  ...classificacaoLigacao(r.estado, r.detalhe),
  detalhe: detalhePublico(r),
  criadoEm: r.criadoEm,
  atualizadoEm: r.atualizadoEm,
})

const detalheBase = (
  destino: DestinoLigacaoSinal, provedor: ProvedorLigacaoSinal, canal: CanalLigacaoSinal = 'TWILIO',
  origem?: { pessoaChave: string; papel: string },
  mensagemPosLigacao?: string | null,
) => ({
  fonteNumero: destino.fonteNumero,
  tipoDestino: destino.tipoDestino,
  carteiraVendedorId: destino.vendedorCarteiraId ?? null,
  disparadoPorPessoa: origem?.pessoaChave ?? 'EQUIPE',
  disparadoPorPapel: origem?.papel ?? 'DONO',
  simulado: provedor === 'MOCK',
  canal,
  emergencia: canal === 'WHATSAPP_EVOLUTION',
  // v22: motor que disca = quem pediu (vendedora no motor dela; dono=EQUIPE).
  motorPessoa: origem?.pessoaChave ?? 'EQUIPE',
  motorPapel: origem?.papel ?? 'DONO',
  filaMotor: canalWhatsappReal(canal),
  mensagemPosLigacaoSolicitada: !!mensagemPosLigacao,
  ...(mensagemPosLigacao ? { mensagemPosLigacaoTexto: mensagemPosLigacao } : {}),
  mensagemPosLigacaoEnviada: false,
  timeoutSegundos: canalWhatsappReal(canal)
    ? TETOS_WHATSAPP_SINAL.duracaoSegundos : TETOS_LIGACAO_SINAL.timeoutSegundos,
})

type Detalhe = Record<string, unknown>
const detalheDe = (r: RegistroLigacaoSinal): Detalhe =>
  (r.detalhe && typeof r.detalhe === 'object' ? r.detalhe : {}) as Detalhe
/** DTO nunca expõe o texto da mensagem pós-ligação nem telefone puro. */
const detalhePublico = (r: RegistroLigacaoSinal) => {
  const { mensagemPosLigacaoTexto: _omitido, ...resto } = detalheDe(r)
  return resto
}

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
    return { ok: false, status: 403, erro: 'Ligação: dono/Ultron dispara amplo; vendedora só ligação WhatsApp real (fila do motor) para a própria carteira (v22). Este papel não dispara.' }
  }
  if (ehVendedora) {
    const b = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>
    const legadoOk = b.canal === 'WHATSAPP_EVOLUTION' && b.emergencia === true
    if (b.canal !== 'WHATSAPP_REAL' && !legadoOk) {
      return { ok: false, status: 403, erro: 'MOTOR_REAL_NAO_INTEGRADO: vendedora só pede ligação WhatsApp real com canal WHATSAPP_REAL (fila PENDENTE_MOTOR do motor dela) para lead/cliente/conversa da própria carteira. O canal WHATSAPP_EVOLUTION sem emergencia:true foi desativado (stub que não tocava); Twilio/telefone é só do dono/Ultron.' }
    }
  }
  const entrada = validarEntradaLigacaoSinal(body)
  if (!entrada.ok) return { ok: false, status: 400, erro: entrada.erro }
  const { pessoaId, tipoDestino, motivo, idempotenciaChave, canal, mensagemPosLigacao } = entrada.dados
  if (ehVendedora && tipoDestino === 'EQUIPE') {
    return { ok: false, status: 403, erro: 'Vendedora não liga para equipe/dono/colega: só lead/cliente/conversa da própria carteira, pelo WhatsApp real.' }
  }

  const resolvido = await deps.resolverDestino(
    ctx.usuarioId, pessoaId, tipoDestino, ehVendedora ? ctx.pessoaChave : null,
  )
  if (!resolvido.ok) return resolvido
  const destino = resolvido.destino
  if (ehVendedora && destino.vendedorCarteiraId !== ctx.pessoaChave) {
    return { ok: false, status: 403, erro: 'Destino fora da sua carteira: vendedora só liga para lead/cliente/conversa próprios. Nada foi enfileirado.' }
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
      const mesmoCanal = canalExistente === canal
        || (canalWhatsappReal(canalExistente as CanalLigacaoSinal) && canalWhatsappReal(canal))
      const mesmoPedido = existente.pessoaDestino === destino.pessoaDestino
        && existente.motivo === motivo && mesmoCanal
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
    const killWhatsapp = canalWhatsappReal(canal) && killSwitchWhatsappSinal(deps.env)
    if (kill.desligada || killWhatsapp) {
      const registro = await repo.criar({
        ...base, estado: 'BLOQUEADA_KILLSWITCH',
        detalhe: { ...detalheBase(destino, provedor, canal, ctx, mensagemPosLigacao), killSwitchFonte: killWhatsapp ? 'ENV_WHATSAPP' : kill.fonte },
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
        detalhe: { ...detalheBase(destino, provedor, canal, ctx, mensagemPosLigacao), teto: teto.teto, contadores: { pessoaDia: contadores.pessoaDia, totalDia: contadores.totalDia, trialTotal: contadores.trialTotal } },
      })
      return { tipo: 'registrado', registro, discar: false }
    }
    if (provedor === 'MOCK') {
      const registro = await repo.criar({
        ...base, estado: 'SIMULADA',
        detalhe: { ...detalheBase(destino, provedor, canal, ctx, mensagemPosLigacao), aviso: 'Mock: nenhuma ligação real foi feita e nenhum custo foi gerado.' },
      })
      return { tipo: 'registrado', registro, discar: false }
    }
    if (provedor === 'WHATSAPP_REAL') {
      // v22: NUNCA oferta Evolution, NUNCA OFERTADA, NUNCA mensagem no
      // lugar do toque. Nasce PENDENTE_MOTOR; o worker do Ultron (VM)
      // reivindica pela chave do dono e disca no motor real.
      const registro = await repo.criar({
        ...base, estado: 'PENDENTE_MOTOR',
        detalhe: {
          ...detalheBase(destino, provedor, canal, ctx, mensagemPosLigacao),
          canalSolicitado: canal,
          aviso: 'Solicitação na fila do motor WhatsApp real (PENDENTE_MOTOR). Ainda não tocou: o worker do Ultron reivindica e reporta CONECTANDO/TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR.',
        },
      })
      return { tipo: 'registrado', registro, discar: false }
    }
    // Twilio: registra DISCANDO sob a trava e disca fora dela.
    const registro = await repo.criar({
      ...base, estado: 'DISCANDO', detalhe: detalheBase(destino, provedor, canal, ctx, mensagemPosLigacao),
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
  if (decisao.discar && cfgTwilio) {
    const chamada = await discarTwilio(cfgTwilio, destino.telefoneE164, deps.fetchFn)
    registro = chamada.ok
      ? await deps.repo.atualizar(registro.id, { estado: chamada.estado, provedorRefId: chamada.refId })
      : await deps.repo.atualizar(registro.id, {
          estado: 'FALHA',
          detalhe: { ...detalheBase(destino, provedor, canal, ctx, mensagemPosLigacao), erroProvedor: chamada.erro, codigoProvedor: chamada.codigo, retryAutomatico: false },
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
            : registro.estado === 'PENDENTE_MOTOR'
              ? 'Ligação WhatsApp real enfileirada (PENDENTE_MOTOR): ainda NÃO tocou. O worker do Ultron reivindica, disca no motor e reporta o estado real (TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR). Nenhuma mensagem foi enviada no lugar do toque; mensagem pós-ligação só se pedida explicitamente e após o resultado. Consulte GET /acoes/ligacao-sinal/:id.'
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
  const [configDesligada, contadores, historico, filaMotor] = await Promise.all([
    deps.repo.lerConfigDesligada(ctx.usuarioId),
    deps.repo.contadores(ctx.usuarioId, '', '', inicioDiaBelemSinal(agora)),
    deps.repo.historico(ctx.usuarioId, limite),
    deps.repo.contarFilaMotor(ctx.usuarioId).catch(() => ({} as Record<string, number>)),
  ])
  const kill = killSwitchLigacaoSinal(deps.env, configDesligada)
  const provedor = provedorLigacaoSinal(deps.env)
  const heartbeat = await deps.repo.lerHeartbeatWorker?.(ctx.usuarioId).catch(() => null) ?? null
  const heartbeatIdadeSegundos = heartbeat ? Math.max(0, Math.round((agora.getTime() - heartbeat.em.getTime()) / 1000)) : null
  const workerOnline = heartbeatIdadeSegundos !== null && heartbeatIdadeSegundos <= 60
  return {
    ok: true, status: 200,
    dados: {
      provedorAtivo: provedor,
      canalOficial: 'TWILIO',
      twilioConfigurado: provedor === 'TWILIO',
      whatsappReal: {
        canal: 'WHATSAPP_REAL',
        filaMotor,
        killSwitchEnv: killSwitchWhatsappSinal(deps.env),
        tetos: { ...TETOS_WHATSAPP_SINAL },
        contadores: {
          pessoaDia: contadores.whatsappPessoaDia ?? 0,
          totalDia: contadores.whatsappTotalDia ?? 0,
        },
        worker: {
          claim: 'POST /pro-labore/muse-pessoal/acoes/ligacao-sinal/worker/claim',
          report: 'POST /pro-labore/muse-pessoal/acoes/ligacao-sinal/worker/:id/report',
          heartbeat: 'POST /pro-labore/muse-pessoal/acoes/ligacao-sinal/worker/heartbeat',
          autenticacao: 'Chave do dono (papel DONO/EQUIPE).',
          online: workerOnline,
          ultimoHeartbeatEm: heartbeat?.em ?? null,
          heartbeatIdadeSegundos,
          workerId: heartbeat?.workerId ?? null,
          motores: heartbeat?.motores ?? [],
          aviso: workerOnline
            ? 'Worker do motor vivo (heartbeat <=60s).'
            : 'WORKER_SEM_HEARTBEAT: fila PENDENTE_MOTOR nao prova toque nem andamento; worker da VM parado/sem heartbeat comprovado.',
        },
        aviso: 'v22: ligação WhatsApp real por fila do motor (PENDENTE_MOTOR -> REIVINDICADA_MOTOR -> CONECTANDO/TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR). Stub Evolution desativado: OFERTADA nunca mais nasce e nenhuma mensagem substitui o toque. Sem teto (v21); opt-out barra.',
      },
      // Compat de leitura p/ cliente antigo; sem oferta Evolution.
      whatsappEmergencia: {
        configurado: false,
        desativado: true,
        codigo: 'MOTOR_REAL_NAO_INTEGRADO',
        aviso: 'Canal WHATSAPP_EVOLUTION desativado na v22; use WHATSAPP_REAL (fila do motor).',
      },
      aviso: provedor === 'MOCK'
        ? 'Mock ativo: simula e registra, zero ligação real e zero custo. Twilio só ativa com TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e TWILIO_FROM_NUMBER completos.'
        : 'Twilio configurado: sinais discam de verdade para a equipe, dentro dos tetos e do opt-out. WhatsApp real vai pela fila do motor (v22).',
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

// ---------- v22: fila do motor WhatsApp real (worker do Ultron) ----------

const workerIdValidoMotor = (bruto: unknown): string | null => {
  if (typeof bruto !== 'string') return null
  const v = bruto.trim()
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v) ? v : null
}
const corpoObj = (body: unknown): Record<string, unknown> =>
  (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>

/** Consulta de uma solicitação: dono qualquer; vendedora só as dela. */
export async function consultarLigacaoSinal(
  ctx: { usuarioId: string; pessoaChave: string; papel: string },
  id: string,
  deps: DepsLigacaoSinal,
): Promise<ResultadoAcaoSinal> {
  const ehDono = podeLigacaoSinalPelaPonte(ctx.papel, ctx.pessoaChave)
  const ehVendedora = !ehDono && podeSinalWhatsappVendedora(ctx.papel, ctx.pessoaChave)
  if (!ehDono && !ehVendedora) return { ok: false, status: 403, erro: 'Consulta de ligação só dono ou a vendedora que pediu.' }
  const registro = await deps.repo.buscarPorId(ctx.usuarioId, id)
  if (!registro || (ehVendedora && registro.criadoPorPessoa !== ctx.pessoaChave)) {
    return { ok: false, status: 404, erro: 'Solicitação de ligação não encontrada.' }
  }
  return { ok: true, status: 200, dados: { ...dtoSinal(registro) } }
}

/**
 * Claim do worker (só chave do dono/Ultron): reivindica a solicitação
 * PENDENTE_MOTOR mais antiga (ou lease vencida) dos motores informados,
 * revalida destino/opt-out/carteira na hora e devolve o telefone resolvido
 * SÓ para o worker do dono discar no motor da vendedora/dono. Kill-switch
 * ligado = não reivindica (fica na fila, nada disca).
 */
export async function reivindicarLigacaoMotor(
  ctx: { usuarioId: string; pessoaChave: string; papel: string },
  body: unknown,
  deps: DepsLigacaoSinal,
): Promise<ResultadoAcaoSinal> {
  if (!podeLigacaoSinalPelaPonte(ctx.papel, ctx.pessoaChave)) {
    return { ok: false, status: 403, erro: 'Worker do motor só reivindica com a chave do dono/Ultron.' }
  }
  const b = corpoObj(body)
  const workerId = workerIdValidoMotor(b.workerId)
  if (!workerId) return { ok: false, status: 400, erro: 'Informe workerId válido (até 64: letras, números, ponto, hífen, sublinhado).' }
  const motoresBrutos = Array.isArray(b.motores) ? b.motores : (b.motorPessoa ? [b.motorPessoa] : [])
  const motores = motoresBrutos.filter((m): m is string => typeof m === 'string' && !!m.trim()).map(m => m.trim()).slice(0, 20)
  const agora = deps.agora()
  await deps.repo.registrarHeartbeatWorker?.(ctx.usuarioId, workerId, motores, agora).catch(() => undefined)
  const kill = killSwitchLigacaoSinal(deps.env, await deps.repo.lerConfigDesligada(ctx.usuarioId))
  if (kill.desligada || killSwitchWhatsappSinal(deps.env)) {
    return { ok: true, status: 200, dados: { trabalho: null, killSwitch: true, aviso: 'Kill-switch ligado: nada foi reivindicado nem discado; a fila fica PENDENTE_MOTOR.' } }
  }
  // Sob a trava: escolhe candidato e marca REIVINDICADA_MOTOR com lease.
  const reivindicado = await deps.repo.comTrava<RegistroLigacaoSinal | null>(ctx.usuarioId, async repo => {
    const candidatos = await repo.candidatosMotor(ctx.usuarioId, motores, agora, 5)
    for (const candidato of candidatos) {
      const d = detalheDe(candidato)
      const leaseAte = typeof d.leaseAte === 'string' ? new Date(d.leaseAte) : null
      const elegivel = candidato.estado === 'PENDENTE_MOTOR'
        || (candidato.estado === 'REIVINDICADA_MOTOR' && leaseAte !== null && leaseAte.getTime() <= agora.getTime())
      if (!elegivel) continue
      return repo.atualizar(candidato.id, {
        estado: 'REIVINDICADA_MOTOR',
        detalhe: {
          ...d,
          workerId,
          reivindicadaEm: agora.toISOString(),
          leaseAte: new Date(agora.getTime() + LEASE_MOTOR_SEGUNDOS * 1000).toISOString(),
          tentativasMotor: (typeof d.tentativasMotor === 'number' ? d.tentativasMotor : 0) + 1,
        },
      })
    }
    return null
  })
  if (!reivindicado) {
    return { ok: true, status: 200, dados: { trabalho: null, aviso: 'Fila do motor vazia para os motores informados.' } }
  }
  const d = detalheDe(reivindicado)
  const tipoDestino = (typeof d.tipoDestino === 'string' ? d.tipoDestino : 'EQUIPE') as TipoDestinoSinal
  const carteira = typeof d.carteiraVendedorId === 'string' ? d.carteiraVendedorId : null
  // Revalida na hora de discar: opt-out/carteira podem ter mudado na fila.
  const resolvido = await deps.resolverDestino(
    ctx.usuarioId, reivindicado.pessoaDestino, tipoDestino,
    reivindicado.criadoPorPapel === 'VENDEDOR' ? reivindicado.criadoPorPessoa : null,
  )
  if (!resolvido.ok) {
    const bloqueado = await deps.repo.atualizar(reivindicado.id, {
      estado: resolvido.status === 403 ? 'BLOQUEADA_OPTOUT' : 'FALHA_MOTOR',
      detalhe: { ...d, tocou: false, endReason: resolvido.status === 403 ? 'OPTOUT' : 'DESTINO_INVALIDO', erroMotor: sanitizarErroProvedor(resolvido.erro), reportadoEm: agora.toISOString() },
    })
    return { ok: true, status: 200, dados: { trabalho: null, bloqueado: dtoSinal(bloqueado), aviso: 'Destino revalidado e barrado (opt-out/carteira/inválido): nada foi discado.' } }
  }
  const destino = resolvido.destino
  return {
    ok: true, status: 200,
    dados: {
      trabalho: {
        id: reivindicado.id,
        estado: reivindicado.estado,
        motorPessoa: typeof d.motorPessoa === 'string' ? d.motorPessoa : reivindicado.criadoPorPessoa,
        motorPapel: typeof d.motorPapel === 'string' ? d.motorPapel : reivindicado.criadoPorPapel,
        criadoPorPessoa: reivindicado.criadoPorPessoa,
        criadoPorPapel: reivindicado.criadoPorPapel,
        tipoDestino,
        pessoaDestino: reivindicado.pessoaDestino,
        nomeDestino: mascararNome(reivindicado.nomeDestino),
        telefoneDestinoE164: destino.telefoneE164,
        telefoneMascarado: reivindicado.telefoneMascarado,
        motivo: reivindicado.motivo,
        duracaoSegundos: typeof d.timeoutSegundos === 'number' ? d.timeoutSegundos : TETOS_WHATSAPP_SINAL.duracaoSegundos,
        leaseAte: typeof d.leaseAte === 'string' ? d.leaseAte : null,
        mensagemPosLigacaoSolicitada: d.mensagemPosLigacaoSolicitada === true,
        criadoEm: reivindicado.criadoEm,
      },
    },
  }
}

/**
 * Report do worker (só chave do dono): grava o estado REAL do motor
 * (CONECTANDO/TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR) com
 * states/endReason/tocou sanitizados, sem regredir. No terminal, e só
 * nele, envia a mensagem pós-ligação SE ela foi pedida explicitamente.
 */
export async function reportarLigacaoMotor(
  ctx: { usuarioId: string; pessoaChave: string; papel: string },
  id: string,
  body: unknown,
  deps: DepsLigacaoSinal,
): Promise<ResultadoAcaoSinal> {
  if (!podeLigacaoSinalPelaPonte(ctx.papel, ctx.pessoaChave)) {
    return { ok: false, status: 403, erro: 'Worker do motor só reporta com a chave do dono/Ultron.' }
  }
  const b = corpoObj(body)
  const workerId = workerIdValidoMotor(b.workerId)
  if (!workerId) return { ok: false, status: 400, erro: 'Informe workerId válido.' }
  const estadoBruto = typeof b.estado === 'string' ? b.estado.trim().toUpperCase() : ''
  if (!(ESTADOS_REPORT_MOTOR as readonly string[]).includes(estadoBruto)) {
    return { ok: false, status: 400, erro: `estado do motor deve ser ${ESTADOS_REPORT_MOTOR.join('/')}. OFERTADA não existe mais (v22).` }
  }
  const estadoReport = estadoBruto as EstadoReportMotor
  const registro = await deps.repo.buscarPorId(ctx.usuarioId, id)
  if (!registro || registro.provedor !== 'WHATSAPP_REAL') {
    return { ok: false, status: 404, erro: 'Solicitação da fila do motor não encontrada.' }
  }
  const d = detalheDe(registro)
  if (typeof d.workerId === 'string' && d.workerId !== workerId
    && !ESTADOS_TERMINAIS_MOTOR.includes(registro.estado as EstadoLigacaoSinal)) {
    return { ok: false, status: 409, erro: 'Solicitação reivindicada por outro worker (lease vigente).' }
  }
  const agora = deps.agora()
  if (ESTADOS_TERMINAIS_MOTOR.includes(registro.estado as EstadoLigacaoSinal)) {
    return { ok: true, status: 200, dados: { ...dtoSinal(registro) } }
  }
  const estado = proximoEstadoMotor(registro.estado, estadoReport)
  const states = Array.isArray(b.states)
    ? b.states.filter((x): x is string => typeof x === 'string')
      .map(x => sanitizarErroProvedor(x.trim()).slice(0, 40)).filter(Boolean).slice(0, 50)
    : []
  const endReason = typeof b.endReason === 'string' && b.endReason.trim()
    ? sanitizarErroProvedor(b.endReason.trim()).slice(0, 80) : null
  const consistencia = reportMotorConsistente(
    estadoReport, typeof b.tocou === 'boolean' ? b.tocou : undefined, states)
  if (!consistencia.ok) return { ok: false, status: 400, erro: consistencia.erro }
  const tocou = consistencia.tocou || d.tocou === true && estado !== 'FALHA_MOTOR'
  const terminal = ESTADOS_TERMINAIS_MOTOR.includes(estado)
  let atualizado = await deps.repo.atualizar(registro.id, {
    estado,
    provedorRefId: typeof b.callId === 'string' && b.callId.trim() ? b.callId.trim().slice(0, 120) : registro.provedorRefId,
    detalhe: {
      ...d,
      states: states.length ? states : (Array.isArray(d.states) ? d.states : []),
      endReason: endReason ?? (typeof d.endReason === 'string' ? d.endReason : null),
      tocou,
      ...(typeof b.erro === 'string' && b.erro.trim() ? { erroMotor: sanitizarErroProvedor(b.erro.trim()) } : {}),
      ...(typeof b.duracaoSegundos === 'number' && Number.isFinite(b.duracaoSegundos)
        ? { duracaoReportadaSegundos: Math.max(0, Math.min(3600, Math.round(b.duracaoSegundos))) } : {}),
      reportadoEm: agora.toISOString(),
      ...(terminal ? { concluidaEm: agora.toISOString(), leaseAte: null } : {}),
    },
  })
  // Mensagem pós-ligação: só explícita, só após terminal, só uma vez.
  const dd = detalheDe(atualizado)
  if (terminal && dd.mensagemPosLigacaoSolicitada === true
    && typeof dd.mensagemPosLigacaoTexto === 'string' && dd.mensagemPosLigacaoEnviada !== true) {
    const tipoDestino = (typeof dd.tipoDestino === 'string' ? dd.tipoDestino : 'EQUIPE') as TipoDestinoSinal
    const resolvido = await deps.resolverDestino(
      ctx.usuarioId, atualizado.pessoaDestino, tipoDestino,
      atualizado.criadoPorPapel === 'VENDEDOR' ? atualizado.criadoPorPessoa : null,
    ).catch(() => null)
    if (resolvido?.ok && deps.enviarMensagemPosLigacao) {
      const envio = await deps.enviarMensagemPosLigacao(
        ctx.usuarioId, resolvido.destino, dd.mensagemPosLigacaoTexto,
        { pessoaChave: atualizado.criadoPorPessoa, papel: atualizado.criadoPorPapel },
      ).catch(e => ({ ok: false, erro: e instanceof Error ? e.message : 'Falha ao enviar.' } as ResultadoWhatsappSinal))
      atualizado = await deps.repo.atualizar(atualizado.id, {
        detalhe: {
          ...detalheDe(atualizado),
          mensagemPosLigacaoEnviada: envio.ok === true,
          ...(envio.ok ? { mensagemPosLigacaoEnviadaEm: deps.agora().toISOString() }
            : { mensagemPosLigacaoErro: sanitizarErroProvedor(envio.erro ?? 'Falha ao enviar mensagem pós-ligação.') }),
        },
      })
    } else {
      atualizado = await deps.repo.atualizar(atualizado.id, {
        detalhe: { ...detalheDe(atualizado), mensagemPosLigacaoEnviada: false, mensagemPosLigacaoErro: 'Destino/opt-out revalidado barrou a mensagem pós-ligação.' },
      })
    }
  }
  return { ok: true, status: 200, dados: { ...dtoSinal(atualizado) } }
}

/**
 * Heartbeat do worker (só chave do dono): prova de vida a cada ~20s,
 * motores conectados e extensão da lease dos trabalhos reivindicados.
 * Sem heartbeat <=60s, status declara WORKER_SEM_HEARTBEAT e a fila
 * PENDENTE_MOTOR nunca é lida como ligação em andamento/sucesso.
 */
export async function heartbeatLigacaoMotor(
  ctx: { usuarioId: string; pessoaChave: string; papel: string },
  body: unknown,
  deps: DepsLigacaoSinal,
): Promise<ResultadoAcaoSinal> {
  if (!podeLigacaoSinalPelaPonte(ctx.papel, ctx.pessoaChave)) {
    return { ok: false, status: 403, erro: 'Heartbeat do worker só com a chave do dono/Ultron.' }
  }
  const b = corpoObj(body)
  const workerId = workerIdValidoMotor(b.workerId)
  if (!workerId) return { ok: false, status: 400, erro: 'Informe workerId válido.' }
  const motores = (Array.isArray(b.motores) ? b.motores : [])
    .filter((m): m is string => typeof m === 'string' && !!m.trim()).map(m => m.trim()).slice(0, 20)
  const agora = deps.agora()
  await deps.repo.registrarHeartbeatWorker?.(ctx.usuarioId, workerId, motores, agora)
  let leasesRenovadas = 0
  const reivindicadas = await deps.repo.reivindicadasDoWorker?.(ctx.usuarioId, workerId).catch(() => []) ?? []
  for (const r of reivindicadas) {
    if (ESTADOS_TERMINAIS_MOTOR.includes(r.estado as EstadoLigacaoSinal)) continue
    await deps.repo.atualizar(r.id, {
      detalhe: {
        ...detalheDe(r), heartbeatEm: agora.toISOString(),
        leaseAte: new Date(agora.getTime() + LEASE_MOTOR_SEGUNDOS * 1000).toISOString(),
      },
    }).then(() => { leasesRenovadas++ }).catch(() => undefined)
  }
  return { ok: true, status: 200, dados: { workerId, motores, heartbeatEm: agora, leasesRenovadas } }
}
