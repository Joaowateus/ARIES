// Resposta comercial automática do agente pessoal (Doutrina ARIES v25,
// decisão do João 19/12/2026; base v24). Regras puras, sem banco/envio.
//
// Arquitetura segura: NÃO é o motor livre de mensagens. A política pode
// nascer de duas autorizações registradas no servidor: (a) v25, política
// do DONO para TODOS os usuários com WhatsApp comercial (inclusive o
// próprio João), sem autorização individual de cada pessoa; ou (b) v24,
// opt-in expresso da própria pessoa. Autorização não é execução: a
// política fica ATIVA para todos, mas só EXECUTA com a sessão comercial
// saudável/comprovada — sessão stale/caída fica pendenteAtivacao, nunca
// finge saudável, o robô interno não cede e nada sai sozinho. Dentro do
// horário/tetos, sem kill-switch, sem opt-out e no escopo seguro. A
// aprovação de cada envio é automática, mas amarrada no servidor à
// política (id+versão), à mensagem-gatilho e ao hash do conteúdo — o
// token assinado da v23 carrega esse vínculo e replay não reenvia.
// Um responde só: claim único por mensagem-gatilho coordena agente
// pessoal × robô interno (atendimentoAutomatico); com a política ativa
// no horário, o robô interno cede e o agente pessoal é o respondedor.

export const CANAIS_AUTORIZACAO_RESPOSTA_AUTO = [
  'AGENTE_PESSOAL', 'CENTRAL', 'WHATSAPP_PESSOAL', 'SESSAO',
  // v25: política global do dono (autorizadoPor=EQUIPE), sem opt-in individual.
  'DONO_GLOBAL',
] as const
export type CanalAutorizacaoRespostaAuto = (typeof CANAIS_AUTORIZACAO_RESPOSTA_AUTO)[number]

// MOTOR (v28): motor Baileys reserva do Ultron, que responde fora do ARIES
// quando a Evolution está morta. Ele não envia pelo servidor — só REGISTRA
// o claim (ator MOTOR) p/ histórico/aviso/tetos; envio livre continua fora.
export const ATORES_RESPOSTA_AUTO = ['AGENTE_PESSOAL', 'ROBO_INTERNO', 'MOTOR'] as const
export type AtorRespostaAuto = (typeof ATORES_RESPOSTA_AUTO)[number]

export const STATUS_CLAIM_RESPOSTA_AUTO = [
  'REIVINDICADA', 'ENVIADA', 'ESCALADA', 'BLOQUEADA', 'FALHA', 'EXPIRADA',
] as const
export type StatusClaimRespostaAuto = (typeof STATUS_CLAIM_RESPOSTA_AUTO)[number]

/** Kill-switch global de emergência (env): 1 desliga tudo, sem deploy de código. */
export const respostaAutomaticaDesligadaEnv = (env: NodeJS.ProcessEnv = process.env) =>
  env.RESPOSTA_AUTOMATICA_DESLIGADA === '1'

export interface PoliticaRespostaAuto {
  ativo: boolean
  killSwitch: boolean
  /** v25: política ativa mas sessão não saudável na ativação — execução
   *  pendente de sessão saudável (não finge saudável, robô não cede). */
  pendenteAtivacao?: boolean
  /** Minutos desde a meia-noite no fuso da política (início inclusivo). */
  horarioInicioMin: number
  /** Minutos desde a meia-noite (fim exclusivo; pode ser 1440). */
  horarioFimMin: number
  /** 0=domingo … 6=sábado, no fuso da política. */
  diasSemana: number[]
  fusoHorario: string
  tetoHora: number
  tetoDia: number
  tetoConversaDia: number
}

/** Padrões do piloto: horário comercial seg–sáb, tetos conservadores. */
export const POLITICA_RESPOSTA_AUTO_PADRAO: PoliticaRespostaAuto = {
  ativo: false,
  killSwitch: false,
  horarioInicioMin: 8 * 60,
  horarioFimMin: 18 * 60,
  diasSemana: [1, 2, 3, 4, 5, 6],
  fusoHorario: 'America/Belem',
  tetoHora: 20,
  tetoDia: 60,
  tetoConversaDia: 6,
}

/** Gatilho velho não responde sozinho: conversa já esfriou, escala. */
export const GATILHO_MAX_IDADE_MIN = 60
/** Claim sem conclusão expira e libera a mensagem para novo tratamento. */
export const CLAIM_EXPIRA_MIN = 10
export const TEXTO_RESPOSTA_AUTO_MAX = 1000

const inteiroEntre = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null

export interface EntradaPoliticaRespostaAuto extends PoliticaRespostaAuto {
  pessoaId: string | null
  /** Autorização expressa da dona do número (opt-in v24), registrada no servidor. */
  autorizacaoDona: boolean
  /** v25: autorização do DONO (política global p/ todos). Só a chave do
   *  dono pode usar — conferido na ação, nunca só pelo corpo do pedido. */
  autorizacaoDono: boolean
  canalAutorizacao: CanalAutorizacaoRespostaAuto | null
  /** Referência da evidência (ex.: id da mensagem/diretiva/lote), sem PII. */
  evidenciaRef: string | null
  /** Chave de idempotência do lote global (opcional; lote já é idempotente
   *  por pessoa — repetir sem mudança não grava, não avisa, não sobe versão). */
  idempotenciaChave: string | null
  /** Campos de horário/tetos informados explicitamente (lote global só
   *  sobrescreve o que foi informado; o resto preserva a política da pessoa). */
  camposInformados: string[]
}

/**
 * Valida a definição de política. Ativar exige UMA autorização registrada:
 * opt-in expresso da dona (autorizacaoDona + canal individual, v24) OU
 * autorização do dono (autorizacaoDono + canal DONO_GLOBAL, v25 — a ação
 * confere que quem pede é a chave do dono). Sem nenhuma, nada ativa.
 * Desativar/kill-switch nunca exige — parar tem que ser sempre fácil.
 * Tetos/horário têm limites duros no servidor: política nenhuma libera
 * disparo em massa nem madrugada.
 */
export function validarPoliticaRespostaAuto(
  body: unknown,
): { ok: true; dados: EntradaPoliticaRespostaAuto } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const ativo = b.ativo === true
  const autorizacaoDona = b.autorizacaoDona === true
  const autorizacaoDono = b.autorizacaoDono === true
  const canalBruto = typeof b.canalAutorizacao === 'string' ? b.canalAutorizacao.toUpperCase() : null
  const canalAutorizacao = canalBruto && (CANAIS_AUTORIZACAO_RESPOSTA_AUTO as readonly string[]).includes(canalBruto)
    ? canalBruto as CanalAutorizacaoRespostaAuto : null
  if (ativo && !autorizacaoDona && !autorizacaoDono) {
    return { ok: false, erro: 'AUTORIZACAO_EXIGIDA: ativar resposta automática exige opt-in expresso da dona (autorizacaoDona: true) ou política do dono (autorizacaoDono: true, só chave do dono). Sem autorização registrada, nada responde sozinho.' }
  }
  if (ativo && autorizacaoDono && canalAutorizacao !== 'DONO_GLOBAL') {
    return { ok: false, erro: 'AUTORIZACAO_EXIGIDA: política do dono exige canalAutorizacao: DONO_GLOBAL (auditoria de quem autorizou: o dono).' }
  }
  if (ativo && !autorizacaoDono && (!canalAutorizacao || canalAutorizacao === 'DONO_GLOBAL')) {
    return { ok: false, erro: `OPT_IN_EXIGIDO: informe canalAutorizacao (${CANAIS_AUTORIZACAO_RESPOSTA_AUTO.filter(c => c !== 'DONO_GLOBAL').join(' | ')}) — por onde a dona autorizou.` }
  }
  const idempotenciaChave = typeof b.idempotenciaChave === 'string' && b.idempotenciaChave.trim()
    ? b.idempotenciaChave.trim().slice(0, 80) : null
  if (b.idempotenciaChave !== undefined && (!idempotenciaChave || idempotenciaChave.length < 8)) {
    return { ok: false, erro: 'idempotenciaChave, se informada, tem 8-80 caracteres.' }
  }
  const p = POLITICA_RESPOSTA_AUTO_PADRAO
  const horarioInicioMin = b.horarioInicioMin === undefined ? p.horarioInicioMin : inteiroEntre(b.horarioInicioMin, 0, 1439)
  const horarioFimMin = b.horarioFimMin === undefined ? p.horarioFimMin : inteiroEntre(b.horarioFimMin, 1, 1440)
  if (horarioInicioMin === null || horarioFimMin === null || horarioFimMin <= horarioInicioMin) {
    return { ok: false, erro: 'Horário inválido: horarioInicioMin (0-1439) deve ser menor que horarioFimMin (1-1440), minutos desde a meia-noite.' }
  }
  let diasSemana = p.diasSemana
  if (b.diasSemana !== undefined) {
    if (!Array.isArray(b.diasSemana) || !b.diasSemana.length
      || b.diasSemana.some(d => inteiroEntre(d, 0, 6) === null)) {
      return { ok: false, erro: 'diasSemana deve ser lista não vazia de 0 (domingo) a 6 (sábado).' }
    }
    diasSemana = [...new Set(b.diasSemana as number[])].sort()
  }
  const fusoHorario = typeof b.fusoHorario === 'string' && b.fusoHorario.trim()
    ? b.fusoHorario.trim().slice(0, 60) : p.fusoHorario
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: fusoHorario })
  } catch {
    return { ok: false, erro: `fusoHorario inválido: ${fusoHorario}.` }
  }
  const tetoHora = b.tetoHora === undefined ? p.tetoHora : inteiroEntre(b.tetoHora, 1, 60)
  const tetoDia = b.tetoDia === undefined ? p.tetoDia : inteiroEntre(b.tetoDia, 1, 200)
  const tetoConversaDia = b.tetoConversaDia === undefined ? p.tetoConversaDia : inteiroEntre(b.tetoConversaDia, 1, 20)
  if (tetoHora === null || tetoDia === null || tetoConversaDia === null) {
    return { ok: false, erro: 'Tetos fora do limite do servidor: tetoHora 1-60, tetoDia 1-200, tetoConversaDia 1-20.' }
  }
  return {
    ok: true,
    dados: {
      pessoaId: typeof b.pessoaId === 'string' && b.pessoaId.trim() ? b.pessoaId.trim().slice(0, 40) : null,
      ativo,
      killSwitch: b.killSwitch === true,
      horarioInicioMin, horarioFimMin, diasSemana, fusoHorario,
      tetoHora, tetoDia, tetoConversaDia,
      autorizacaoDona, autorizacaoDono, canalAutorizacao,
      evidenciaRef: typeof b.evidenciaRef === 'string' && b.evidenciaRef.trim()
        ? b.evidenciaRef.trim().slice(0, 120) : null,
      idempotenciaChave,
      camposInformados: ['horarioInicioMin', 'horarioFimMin', 'diasSemana', 'fusoHorario', 'tetoHora', 'tetoDia', 'tetoConversaDia']
        .filter(campo => b[campo] !== undefined),
    },
  }
}

/**
 * Entrada do lote do dono (v25): POST .../resposta-automatica/ativar-todos.
 * Exige autorizacaoDono: true explícita (a rota/ação ainda confere a chave
 * do dono) e aceita horário/tetos/fuso opcionais — o que não vier preserva
 * a política existente da pessoa (nova nasce no padrão conservador).
 */
export function validarAtivacaoGlobalRespostaAuto(
  body: unknown,
): { ok: true; dados: EntradaPoliticaRespostaAuto } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (b.autorizacaoDono !== true) {
    return { ok: false, erro: 'AUTORIZACAO_DONO_EXIGIDA: ativar para todos exige autorizacaoDono: true do dono (política global v25, sem autorização individual de cada pessoa).' }
  }
  return validarPoliticaRespostaAuto({
    ...b, ativo: true, autorizacaoDona: false, autorizacaoDono: true,
    canalAutorizacao: 'DONO_GLOBAL', pessoaId: null,
  })
}

export type EstadoExecucaoRespostaAuto =
  | 'EXECUTANDO' | 'PENDENTE_SESSAO' | 'KILL_SWITCH' | 'INATIVA' | 'SEM_POLITICA'

/** Política ativa ≠ executando: sessão stale = PENDENTE_SESSAO honesto. */
export function estadoExecucaoRespostaAuto(
  p: PoliticaRespostaAuto | null | undefined,
  sessaoSaudavel: boolean,
  env: NodeJS.ProcessEnv = process.env,
): EstadoExecucaoRespostaAuto {
  if (!p) return 'SEM_POLITICA'
  if (p.killSwitch || respostaAutomaticaDesligadaEnv(env)) return 'KILL_SWITCH'
  if (!p.ativo) return 'INATIVA'
  return sessaoSaudavel && !p.pendenteAtivacao ? 'EXECUTANDO' : 'PENDENTE_SESSAO'
}

/**
 * Pode executar AGORA (v28): EXECUTANDO sozinho não basta — fora da
 * janela/dias/fuso da política nada responde sozinho, e o status dizia
 * podeExecutarAgora: true de madrugada/fora do horário (antes "24h").
 * Reflete política ativa + sessão saudável + sem kill-switch + dentro do
 * horário/dias no fuso da política, neste instante.
 */
export function podeExecutarAgoraRespostaAuto(
  p: PoliticaRespostaAuto | null | undefined,
  sessaoSaudavel: boolean,
  agora = new Date(),
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!p) return false
  return estadoExecucaoRespostaAuto(p, sessaoSaudavel, env) === 'EXECUTANDO'
    && dentroDoHorarioPolitica(p, agora)
}

/**
 * Lote idempotente: a política gravada já é exatamente a que o lote
 * gravaria (ativa, mesma pendência de sessão, mesmo kill-switch preservado,
 * mesmos horário/tetos resultantes, mesma autorização do dono/evidência)?
 * Sim = repetir o lote não grava nada (sem subir versão nem reavisar).
 */
export function politicaGlobalJaAplicada(
  existente: (PoliticaRespostaAuto & {
    autorizadoPor: string | null; canalAutorizacao: string | null
    evidenciaRef: string | null; revogadoEm: Date | string | null
  }) | null | undefined,
  desejada: PoliticaRespostaAuto & {
    autorizadoPor: string; evidenciaRef: string | null
  },
): boolean {
  if (!existente) return false
  return existente.ativo === true
    && !!existente.pendenteAtivacao === !!desejada.pendenteAtivacao
    && existente.killSwitch === desejada.killSwitch
    && existente.horarioInicioMin === desejada.horarioInicioMin
    && existente.horarioFimMin === desejada.horarioFimMin
    && existente.diasSemana.length === desejada.diasSemana.length
    && existente.diasSemana.every((d, i) => d === desejada.diasSemana[i])
    && existente.fusoHorario === desejada.fusoHorario
    && existente.tetoHora === desejada.tetoHora
    && existente.tetoDia === desejada.tetoDia
    && existente.tetoConversaDia === desejada.tetoConversaDia
    && existente.autorizadoPor === desejada.autorizadoPor
    && existente.canalAutorizacao === 'DONO_GLOBAL'
    && (existente.evidenciaRef ?? null) === (desejada.evidenciaRef ?? null)
    && !existente.revogadoEm
}

/** Dia da semana (0=dom) e minutos do dia no fuso da política. */
export function relogioNaPolitica(agora: Date, fusoHorario: string): { diaSemana: number; minutos: number } {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fusoHorario, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(agora)
  const get = (t: string) => partes.find(x => x.type === t)?.value ?? ''
  const dias: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  return {
    diaSemana: dias[get('weekday')] ?? 0,
    minutos: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
  }
}

export function dentroDoHorarioPolitica(p: PoliticaRespostaAuto, agora = new Date()): boolean {
  const { diaSemana, minutos } = relogioNaPolitica(agora, p.fusoHorario)
  return p.diasSemana.includes(diaSemana)
    && minutos >= p.horarioInicioMin && minutos < p.horarioFimMin
}

/**
 * O agente pessoal é o respondedor agora? É esta decisão que o robô
 * interno consulta antes de responder: política ativa + SEM pendência de
 * sessão (v25: stale não finge saudável) + sem kill-switch (política e
 * env) + dentro do horário = robô cede, agente responde. Fora disso, o
 * robô interno segue como hoje (um responde, nunca dois, ninguém sem
 * resposta porque a sessão do agente está stale). O serviço ainda confere
 * a saúde viva da sessão antes de ceder.
 */
export function agentePrioritarioAgora(
  p: PoliticaRespostaAuto | null | undefined,
  agora = new Date(),
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!p || !p.ativo || p.pendenteAtivacao || p.killSwitch || respostaAutomaticaDesligadaEnv(env)) return false
  return dentroDoHorarioPolitica(p, agora)
}

export type MotivoBloqueioRespostaAuto =
  | 'SEM_POLITICA' | 'POLITICA_INATIVA' | 'KILL_SWITCH' | 'FORA_DO_HORARIO'
  | 'SESSAO_NAO_SAUDAVEL' | 'OPT_OUT' | 'TETO_HORA' | 'TETO_DIA'
  | 'TETO_CONVERSA_DIA' | 'GATILHO_VELHO' | 'ESCOPO_ESCALAR'

export interface AvaliacaoRespostaAuto {
  permitido: boolean
  motivo: MotivoBloqueioRespostaAuto | null
  detalhe: string
}

/** Decisão completa pré-envio (sem banco): qualquer bloqueio barra e escala. */
export function avaliarRespostaAutomatica(args: {
  politica: PoliticaRespostaAuto | null
  sessaoSaudavel: boolean
  optOut: boolean
  enviadasUltimaHora: number
  enviadasHoje: number
  enviadasConversaHoje: number
  gatilhoIdadeMin: number
  escopo: AvaliacaoEscopo
  agora?: Date
  env?: NodeJS.ProcessEnv
}): AvaliacaoRespostaAuto {
  const agora = args.agora ?? new Date()
  const nao = (motivo: MotivoBloqueioRespostaAuto, detalhe: string): AvaliacaoRespostaAuto =>
    ({ permitido: false, motivo, detalhe })
  if (respostaAutomaticaDesligadaEnv(args.env)) {
    return nao('KILL_SWITCH', 'Kill-switch global ligado (RESPOSTA_AUTOMATICA_DESLIGADA=1): nenhuma resposta automática sai.')
  }
  const p = args.politica
  if (!p) return nao('SEM_POLITICA', 'Sem política registrada no servidor para esta pessoa (nem política global do dono, nem opt-in dela): agente não responde sozinho.')
  if (p.killSwitch) return nao('KILL_SWITCH', 'Kill-switch da política ligado: resposta automática parada até desligarem o kill-switch.')
  if (!p.ativo) return nao('POLITICA_INATIVA', 'Política registrada mas inativa/desativada: agente não responde sozinho.')
  if (!dentroDoHorarioPolitica(p, agora)) {
    return nao('FORA_DO_HORARIO', 'Fora do horário/dias da política: resposta automática não sai agora; escala para a dona.')
  }
  if (!args.sessaoSaudavel) {
    return nao('SESSAO_NAO_SAUDAVEL', 'Política ativa, mas sessão comercial não está saudável/comprovada (stale/caída/sem evento): execução pendente de sessão saudável — não responde sozinho nem finge saudável até confirmar/reparear com a pessoa.')
  }
  if (args.optOut) return nao('OPT_OUT', 'Cliente em opt-out (PEDIU_PARAR/bloqueado/revogado): barra sempre, sem exceção.')
  if (args.gatilhoIdadeMin > GATILHO_MAX_IDADE_MIN) {
    return nao('GATILHO_VELHO', `Mensagem-gatilho com mais de ${GATILHO_MAX_IDADE_MIN} min: não responde sozinho, escala para a dona decidir.`)
  }
  if (!args.escopo.seguro) {
    return nao('ESCOPO_ESCALAR', `Fora do escopo seguro (${args.escopo.motivos.join(', ')}): escala para a dona, sem enviar.`)
  }
  if (args.enviadasUltimaHora >= p.tetoHora) return nao('TETO_HORA', `Teto da política atingido (${p.tetoHora}/hora): escala, não enfileira disparo.`)
  if (args.enviadasHoje >= p.tetoDia) return nao('TETO_DIA', `Teto da política atingido (${p.tetoDia}/dia): escala, não enfileira disparo.`)
  if (args.enviadasConversaHoje >= p.tetoConversaDia) {
    return nao('TETO_CONVERSA_DIA', `Teto por conversa atingido (${p.tetoConversaDia}/dia nesta conversa): a dona assume.`)
  }
  return { permitido: true, motivo: null, detalhe: 'Dentro da política registrada (dono global ou opt-in), horário, tetos, sessão saudável e escopo seguro.' }
}

// ---------- Escopo seguro ----------

export interface AvaliacaoEscopo { seguro: boolean; motivos: string[] }

const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * Escopo seguro da resposta automática: acolher, qualificar e propor
 * próximo passo SEM preço/condição/estoque/compromisso/documento.
 * Qualquer sinal de dinheiro, financiamento, aprovação, desconto,
 * disponibilidade, prazo de entrega, documento, pagamento, link ou
 * contato externo escala para a dona — preço nunca é inventado e
 * condição comercial nunca sai sem a dona/sistema confirmarem.
 */
const REGRAS_ESCOPO: Array<{ motivo: string; padrao: RegExp }> = [
  { motivo: 'PRECO_OU_VALOR', padrao: /r\$|\bpreco\b|\bvalor(es)?\b|\bcusta\b|\bsai por\b|\b\d{1,3}(\.\d{3})+(,\d{2})?\b|\b\d+\s*(reais|mil)\b/ },
  { motivo: 'FINANCIAMENTO_OU_CONDICAO', padrao: /\bfinanci|\bparcela|\bentrada\b|\bjuros\b|\bconsorcio\b|\bcredito aprovado\b|\baprovacao\b|\baprovado\b|\bscore\b|\bbanco\b/ },
  { motivo: 'DESCONTO_OU_PROMOCAO', padrao: /\bdesconto\b|\bpromocao\b|\boferta\b|\babaixo do\b|\bmelhor condicao\b/ },
  { motivo: 'ESTOQUE_OU_DISPONIBILIDADE', padrao: /\bestoque\b|\bdisponivel\b|\btemos (a|o|uma|um|em)\b|\bpronta entrega\b|\breserv(a|o|ar)\b/ },
  { motivo: 'COMPROMISSO_OU_PRAZO', padrao: /\bgaranto\b|\bprometo\b|\bentrego\b|\bentrega (em|ate|no dia)\b|\bcompromisso\b|\bfechado\b|\bnegocio fechado\b/ },
  { motivo: 'DOCUMENTO_OU_DADO_SENSIVEL', padrao: /\bcpf\b|\brg\b|\bcnh\b|\bdocumento(s)?\b|\bcomprovante\b|\bholerite\b|\bdados bancarios\b/ },
  { motivo: 'PAGAMENTO', padrao: /\bpix\b|\bpagamento\b|\bboleto\b|\bcartao\b|\btransferencia\b|\bdeposito\b/ },
  { motivo: 'LINK_OU_CONTATO_EXTERNO', padrao: /https?:\/\/|www\.|\bwhatsapp\.com\b|\(\d{2}\)\s?9?\d{4}-?\d{4}/ },
]

/** Sinais no gatilho que sempre escalam (cliente pedindo parar, conflito). */
const REGRAS_GATILHO_ESCALAR: Array<{ motivo: string; padrao: RegExp }> = [
  { motivo: 'CLIENTE_PEDIU_PARAR', padrao: /\bpara(r)? de (mandar|enviar)\b|\bnao (quero|manda|envia) mais\b|\bme tira\b|\bdescadastr/ },
  { motivo: 'CONFLITO_OU_RECLAMACAO', padrao: /\breclam|\bprocon\b|\badvogado\b|\bprocesso\b|\bgolpe\b|\bfraude\b|\bdenuncia\b/ },
]

export function avaliarEscopoSeguro(textoResposta: string, textoGatilho = ''): AvaliacaoEscopo {
  const motivos: string[] = []
  const resposta = normalizar(textoResposta)
  for (const r of REGRAS_ESCOPO) if (r.padrao.test(resposta)) motivos.push(r.motivo)
  const gatilho = normalizar(textoGatilho)
  for (const r of REGRAS_GATILHO_ESCALAR) if (r.padrao.test(gatilho)) motivos.push(r.motivo)
  return { seguro: motivos.length === 0, motivos }
}

// ---------- Entrada da resposta automática ----------

export interface EntradaRespostaAutomatica {
  conversaId: string
  mensagemGatilhoId: string
  texto: string | null
  /** Agente declara que não deve responder sozinho: escala sem enviar. */
  escalar: boolean
  motivoEscalacao: string | null
  idempotenciaChave: string
}

export function validarRespostaAutomatica(
  body: unknown,
): { ok: true; dados: EntradaRespostaAutomatica } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  // Identidade/assinatura nunca vem do agente; pedidoDona não é o caminho
  // aqui (quem autoriza é a política opt-in registrada no servidor).
  for (const campo of ['assinatura', 'autor', 'remetente', 'de', 'nomeRemetente', 'numeroRemetente', 'pedidoDona', 'telefone', 'numero']) {
    if (b[campo] !== undefined) {
      return { ok: false, erro: `Campo ${campo} recusado na resposta automática: identidade é do servidor e a autorização é a política registrada (dono global v25 ou opt-in v24), não texto livre nem pedido por mensagem.` }
    }
  }
  const limpo = (v: unknown, max: number) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
  const conversaId = limpo(b.conversaId, 40)
  const mensagemGatilhoId = limpo(b.mensagemGatilhoId, 40)
  if (!conversaId || !mensagemGatilhoId) {
    return { ok: false, erro: 'Informe conversaId e mensagemGatilhoId (a mensagem do cliente que disparou a resposta): a aprovação automática é amarrada ao gatilho, sem gatilho não há envio.' }
  }
  const escalar = b.escalar === true
  const texto = limpo(b.texto, TEXTO_RESPOSTA_AUTO_MAX)
  if (!escalar && !texto) {
    return { ok: false, erro: 'Informe texto (só texto, sem mídia, no escopo seguro) ou escalar: true com motivoEscalacao.' }
  }
  if (typeof b.texto === 'string' && b.texto.trim().length > TEXTO_RESPOSTA_AUTO_MAX) {
    return { ok: false, erro: `Texto da resposta automática tem no máximo ${TEXTO_RESPOSTA_AUTO_MAX} caracteres: resposta curta e segura; o resto escala.` }
  }
  const idempotenciaChave = limpo(b.idempotenciaChave, 80)
  if (!idempotenciaChave || idempotenciaChave.length < 8) {
    return { ok: false, erro: 'Informe idempotenciaChave nova (8-80 caracteres): claim/dedupe no servidor, replay não reenvia.' }
  }
  return {
    ok: true,
    dados: {
      conversaId, mensagemGatilhoId, texto: escalar ? null : texto, escalar,
      motivoEscalacao: limpo(b.motivoEscalacao, 300), idempotenciaChave,
    },
  }
}

/**
 * Claim pode ser assumido por outro ator? Só se expirou sem enviar ou
 * falhou tecnicamente sem enviar. ENVIADA/ESCALADA/BLOQUEADA nunca:
 * um respondeu, ou a decisão foi escalar/barrar (opt-out, teto, escopo)
 * — robô não passa por cima da escalação nem do bloqueio.
 */
export function claimLiberadoParaNovoAtor(
  claim: { status: string; expiraEm: Date | string | null },
  agora = new Date(),
): boolean {
  if (claim.status === 'FALHA' || claim.status === 'EXPIRADA') return true
  if (claim.status === 'REIVINDICADA') {
    const expira = claim.expiraEm ? new Date(claim.expiraEm) : null
    return !!expira && expira.getTime() <= agora.getTime()
  }
  return false
}

// ---------- Registro do motor reserva (v28) ----------
// O motor Baileys pareado responde fora do ARIES quando a Evolution está
// morta (a mensagem nem entra no servidor). Sem registro, essa resposta
// ficava sem claim, sem aviso e sem histórico — agente/servidor podiam
// responder de novo por cima. Este endpoint é SÓ registro de claim (ator
// MOTOR): não envia nada, não aceita pedido de envio, não devolve token.
// Idempotente pela mensagem externa (id do WhatsApp da mensagem do
// cliente): replay devolve o mesmo claim, divergência é conflito.
// Destino final entra mascarado/hash (ou cru só p/ o servidor mascarar e
// descartar — nunca gravado); texto entra como hash (ou cru só p/ hash).

export const TIPOS_REGISTRO_MOTOR = [
  'SAUDACAO', 'QUALIFICACAO', 'ESCALACAO', 'AGRADECIMENTO', 'AUDIO', 'MIDIA', 'TEXTO', 'OUTRO', 'OPCOES',
] as const
export type TipoRegistroMotor = (typeof TIPOS_REGISTRO_MOTOR)[number]

export interface EntradaRegistroMotor {
  pessoaId: string
  /** Id externo (WhatsApp) da mensagem do cliente que disparou a resposta. */
  mensagemExternaId: string
  /** REIVINDICADA = claim antes de enviar; ENVIADA/FALHA = registro do fato. */
  status: 'REIVINDICADA' | 'ENVIADA' | 'FALHA'
  tipo: TipoRegistroMotor
  /** Destino final cru (número/JID): servidor mascara+hash e descarta. */
  destinoFinal: string | null
  destinoMascarado: string | null
  destinoHash: string | null
  /** Texto cru só p/ o servidor hashear e descartar; ou textoHash pronto. */
  texto: string | null
  textoHash: string | null
  /** Vínculo opcional quando o motor conhece os ids do ARIES. */
  conversaId: string | null
  mensagemGatilhoId: string | null
  /** Id externo da resposta enviada pelo motor, quando já enviada. */
  respostaExternaId: string | null
  motivo: string | null
}

const HEX = /^[a-f0-9]{16,64}$/i
const ID_EXTERNO = /^[\w.:@-]{8,128}$/

export function validarRegistroMotorRespostaAuto(
  body: unknown,
): { ok: true; dados: EntradaRegistroMotor } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  // Registro nunca é envio: nada de pedido/aprovação/assinatura aqui.
  for (const campo of ['assinatura', 'autor', 'remetente', 'pedidoDona', 'aprovacaoToken', 'midiaId', 'legenda', 'telefoneLivre']) {
    if (b[campo] !== undefined) {
      return { ok: false, erro: `Campo ${campo} recusado no registro do motor: este endpoint só registra claim (ator MOTOR) do que o motor reserva já fez/vai fazer fora do ARIES — não envia, não aprova e não assina nada.` }
    }
  }
  const limpo = (v: unknown, max: number) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
  const pessoaId = limpo(b.pessoaId, 40)
  if (!pessoaId) return { ok: false, erro: 'Informe pessoaId (dona do número que o motor atendeu).' }
  const mensagemExternaId = limpo(b.mensagemExternaId, 128)
  if (!mensagemExternaId || !ID_EXTERNO.test(mensagemExternaId)) {
    return { ok: false, erro: 'Informe mensagemExternaId (id do WhatsApp da mensagem do cliente, 8-128 caracteres): é a chave de idempotência do claim do motor.' }
  }
  const statusBruto = typeof b.status === 'string' ? b.status.toUpperCase() : 'REIVINDICADA'
  if (!['REIVINDICADA', 'ENVIADA', 'FALHA'].includes(statusBruto)) {
    return { ok: false, erro: 'status deve ser REIVINDICADA (claim antes de enviar), ENVIADA ou FALHA (registro do fato).' }
  }
  const tipoBruto = typeof b.tipo === 'string' ? b.tipo.toUpperCase() : 'TEXTO'
  if (!(TIPOS_REGISTRO_MOTOR as readonly string[]).includes(tipoBruto)) {
    return { ok: false, erro: `tipo deve ser um de: ${TIPOS_REGISTRO_MOTOR.join(', ')}.` }
  }
  const destinoFinal = limpo(b.destinoFinal, 40)
  const destinoMascarado = limpo(b.destinoMascarado, 40)
  const destinoHash = limpo(b.destinoHash, 64)
  if (destinoHash && !HEX.test(destinoHash)) {
    return { ok: false, erro: 'destinoHash deve ser hex de 16-64 caracteres (hash do destino final, nunca o número cru gravado).' }
  }
  if (!destinoFinal && !(destinoMascarado && destinoHash)) {
    return { ok: false, erro: 'Informe destinoFinal (o servidor mascara, hasheia e descarta o cru) ou destinoMascarado + destinoHash do destino final.' }
  }
  if (destinoFinal && destinoFinal.replace(/\D/g, '').length < 10) {
    return { ok: false, erro: 'destinoFinal sem dígitos suficientes p/ mascarar/hash com segurança.' }
  }
  const texto = limpo(b.texto, TEXTO_RESPOSTA_AUTO_MAX)
  if (typeof b.texto === 'string' && b.texto.trim().length > TEXTO_RESPOSTA_AUTO_MAX) {
    return { ok: false, erro: `texto de no máximo ${TEXTO_RESPOSTA_AUTO_MAX} caracteres (só p/ hash; o servidor não grava o texto).` }
  }
  const textoHash = limpo(b.textoHash, 64)
  if (textoHash && !HEX.test(textoHash)) {
    return { ok: false, erro: 'textoHash deve ser hex de 16-64 caracteres.' }
  }
  if (!texto && !textoHash) {
    return { ok: false, erro: 'Informe textoHash (preferido) ou texto (o servidor hasheia e descarta): claim sem hash do conteúdo não é auditável.' }
  }
  const respostaExternaId = limpo(b.respostaExternaId, 128)
  if (respostaExternaId && !ID_EXTERNO.test(respostaExternaId)) {
    return { ok: false, erro: 'respostaExternaId inválido (8-128 caracteres).' }
  }
  return {
    ok: true,
    dados: {
      pessoaId, mensagemExternaId,
      status: statusBruto as EntradaRegistroMotor['status'],
      tipo: tipoBruto as TipoRegistroMotor,
      destinoFinal, destinoMascarado, destinoHash,
      texto, textoHash,
      conversaId: limpo(b.conversaId, 40),
      mensagemGatilhoId: limpo(b.mensagemGatilhoId, 40),
      respostaExternaId,
      motivo: limpo(b.motivo, 300),
    },
  }
}

export function validarConclusaoMotorRespostaAuto(
  body: unknown,
): { ok: true; dados: { status: 'ENVIADA' | 'FALHA'; respostaExternaId: string | null; motivo: string | null } } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const statusBruto = typeof b.status === 'string' ? b.status.toUpperCase() : ''
  if (!['ENVIADA', 'FALHA'].includes(statusBruto)) {
    return { ok: false, erro: 'Conclusão do claim do motor exige status ENVIADA ou FALHA.' }
  }
  const respostaExternaId = typeof b.respostaExternaId === 'string' && b.respostaExternaId.trim()
    ? b.respostaExternaId.trim().slice(0, 128) : null
  if (respostaExternaId && !ID_EXTERNO.test(respostaExternaId)) {
    return { ok: false, erro: 'respostaExternaId inválido (8-128 caracteres).' }
  }
  return {
    ok: true,
    dados: {
      status: statusBruto as 'ENVIADA' | 'FALHA', respostaExternaId,
      motivo: typeof b.motivo === 'string' && b.motivo.trim() ? b.motivo.trim().slice(0, 300) : null,
    },
  }
}

/**
 * ERR-2026-12-23-001: claim do motor nascia com conversaId nulo em 100%
 * dos casos (motor nao conhece o id da conversa no ARIES e o servidor
 * gravava o null) — duplicidade por conversa nao era auditavel no banco.
 * Com CLAIM_MOTOR_CONVERSA_RESOLVE=1 o servidor resolve a conversa real
 * (candidata unica por chave DDD+8 no assistente da pessoa) e, sem
 * candidata inequivoca, grava id sintetico estavel por contato
 * (motor:<hash16>): rastreavel por conversa/contato, nunca nulo, sem
 * inventar conversa que nao existe. Flag desligada = comportamento atual.
 */
export const claimMotorConversaResolveAtivo = (env: NodeJS.ProcessEnv = process.env) =>
  env.CLAIM_MOTOR_CONVERSA_RESOLVE === '1'

/** Candidata inequivoca ou nada: 0 ou >1 nunca chuta conversa. */
export const candidataUnicaConversaMotor = (candidatas: string[]): string | null =>
  candidatas.length === 1 ? candidatas[0] : null

export function conversaIdClaimMotor(args: {
  informado: string | null
  resolvida: string | null
  destinoHash: string | null | undefined
}): string | null {
  if (args.informado) return args.informado
  if (args.resolvida) return args.resolvida
  const hash = (args.destinoHash ?? '').toLowerCase().replace(/[^a-f0-9]/g, '')
  return hash.length >= 16 ? `motor:${hash.slice(0, 16)}` : null
}

/**
 * Compat de replay: motor antigo mandava destinoHash de 16 hex; com
 * destinoFinal o servidor grava 32 hex do mesmo numero (mesmo prefixo).
 * Comparar o prefixo de 16 evita 409 falso em replay que cruza o deploy.
 */
export const destinoHashConfere = (
  gravado: string | null | undefined,
  novo: string | null | undefined,
): boolean => !!gravado && !!novo
  && gravado.toLowerCase().slice(0, 16) === novo.toLowerCase().slice(0, 16)
