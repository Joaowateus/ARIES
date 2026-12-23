// Saúde das sessões WhatsApp + saneamento conversa↔lead (auditoria item 7,
// 19/12/2026). Regras puras, sem banco e sem envio: status gravado NÃO é
// verdade — CONECTADO com último evento velho (Ellen: conectado 14/12,
// evento 02/12) ou anterior à conexão é STALE/inconsistente e não pode ser
// apresentado como conectado confiável. Brenda SESSAO_CAIDA desde 01/12 com
// carteira aberta é alerta crítico de repareamento humano (nunca automático).
// Vínculo conversa→lead e dedupe só no match inequívoco: mesma chave
// DDD+8 dígitos (o match antigo era só últimos 8, colidia entre DDDs),
// exatamente um lead candidato aberto na mesma carteira (ou sem dono).
// Ambíguo, cruzado de carteira ou número da equipe nunca vincula sozinho.

// v28 (19/12/2026): sessão Evolution do João morreu sem evento e ficou
// marcada SAUDAVEL por até 12h — o teste do cliente não respondeu e nada
// avisou. Silêncio >60min já não comprova vida (ATENCAO, não confiável) e
// >6h é STALE crítico. Silêncio não é queda provada: evento novo (mensagem/
// webhook) volta SAUDAVEL na hora, então sessão quieta não perde ativação —
// quem decide execução lê a saúde viva depois do evento que chegou.
export const STALE_ATENCAO_MIN = 60
/** Compat: atenção agora é 60min = 1h (antes 12h). */
export const STALE_ATENCAO_HORAS = STALE_ATENCAO_MIN / 60
export const STALE_CRITICO_HORAS = 6
export const AGUARDANDO_QR_MAX_MIN = 60

export type SaudeSessao = 'SAUDAVEL' | 'ATENCAO' | 'STALE' | 'INCONSISTENTE' | 'CAIDA' | 'DESCONECTADA' | 'AGUARDANDO' | 'SEM_EVENTO'
export interface AlertaSessao { nivel: 'CRITICO' | 'ALTO' | 'MEDIO'; codigo: string; mensagem: string; acaoHumana: string }
export interface AvaliacaoSessao {
  saude: SaudeSessao
  /** Status que pode ser exibido sem mentir: CONECTADO só quando confiável. */
  statusEfetivo: string
  confiavel: boolean
  idadeUltimoEventoMin: number | null
  alerta: AlertaSessao | null
}

const min = (ms: number) => Math.round(ms / 60000)

export function avaliarSaudeSessao(
  s: { status: string; conectadoEm: Date | string | null; ultimoEventoEm: Date | string | null },
  agora: Date = new Date(),
): AvaliacaoSessao {
  const conectado = s.conectadoEm ? new Date(s.conectadoEm) : null
  const evento = s.ultimoEventoEm ? new Date(s.ultimoEventoEm) : null
  const idadeMin = evento ? min(agora.getTime() - evento.getTime()) : null
  const base = { idadeUltimoEventoMin: idadeMin }

  if (s.status === 'SESSAO_CAIDA') {
    return { ...base, saude: 'CAIDA', statusEfetivo: 'SESSAO_CAIDA', confiavel: true, alerta: {
      nivel: 'CRITICO', codigo: 'SESSAO_CAIDA',
      mensagem: `Sessão caída${idadeMin != null ? `, último evento há ${Math.round(idadeMin / 60)}h` : ''}: mensagens não chegam nem saem por este número.`,
      acaoHumana: 'A pessoa precisa reparear (QR/código no celular dela) ou a gestão redistribui a carteira. Nunca reparear sem a pessoa.',
    } }
  }
  if (s.status === 'DESCONECTADO' || s.status === 'NAO_CONECTADO') {
    return { ...base, saude: 'DESCONECTADA', statusEfetivo: s.status, confiavel: true, alerta: {
      nivel: 'ALTO', codigo: 'DESCONECTADA',
      mensagem: 'WhatsApp não conectado neste número.',
      acaoHumana: 'Conectar com a pessoa presente (QR/código) ou redistribuir a carteira.',
    } }
  }
  if (s.status === 'AGUARDANDO_QR' || s.status === 'CONECTANDO') {
    const desde = conectado ?? evento
    const esperaMin = desde ? min(agora.getTime() - desde.getTime()) : null
    const travado = esperaMin != null && esperaMin > AGUARDANDO_QR_MAX_MIN
    return { ...base, saude: 'AGUARDANDO', statusEfetivo: s.status, confiavel: !travado, alerta: travado ? {
      nivel: 'ALTO', codigo: 'AGUARDANDO_TRAVADO',
      mensagem: `Aguardando pareamento há ${esperaMin} min: pareamento não concluído.`,
      acaoHumana: 'Concluir o pareamento com a pessoa ou cancelar a tentativa.',
    } : null }
  }
  if (s.status !== 'CONECTADO') {
    return { ...base, saude: 'INCONSISTENTE', statusEfetivo: s.status, confiavel: false, alerta: {
      nivel: 'MEDIO', codigo: 'STATUS_DESCONHECIDO',
      mensagem: `Status de sessão desconhecido: ${s.status}.`,
      acaoHumana: 'Verificar a instância na Evolution antes de confiar neste número.',
    } }
  }
  // CONECTADO: só é verdade com evento recente e coerente com a conexão.
  if (!evento) {
    return { ...base, saude: 'SEM_EVENTO', statusEfetivo: 'CONECTADO_STALE', confiavel: false, alerta: {
      nivel: 'ALTO', codigo: 'CONECTADO_SEM_EVENTO',
      mensagem: 'Marcado CONECTADO mas nenhum evento jamais registrado: status não comprovado.',
      acaoHumana: 'Confirmar na Evolution/celular da pessoa; até lá, não tratar como conectado.',
    } }
  }
  if (conectado && evento.getTime() < conectado.getTime() - 5 * 60000) {
    return { ...base, saude: 'INCONSISTENTE', statusEfetivo: 'CONECTADO_STALE', confiavel: false, alerta: {
      nivel: 'CRITICO', codigo: 'EVENTO_ANTERIOR_A_CONEXAO',
      mensagem: 'Último evento é anterior à conexão registrada: o CONECTADO não tem prova de vida desde que conectou.',
      acaoHumana: 'Confirmar a sessão com a pessoa/Evolution; se não houver evento novo, reparear com ela presente.',
    } }
  }
  const idadeH = (idadeMin ?? 0) / 60
  if (idadeH > STALE_CRITICO_HORAS) {
    return { ...base, saude: 'STALE', statusEfetivo: 'CONECTADO_STALE', confiavel: false, alerta: {
      nivel: 'CRITICO', codigo: 'CONECTADO_STALE',
      mensagem: `Marcado CONECTADO mas sem evento há ${Math.round(idadeH)}h: status velho, provavelmente caído sem registro.`,
      acaoHumana: 'Confirmar com a pessoa; provável repareamento com ela presente ou redistribuir a carteira.',
    } }
  }
  if ((idadeMin ?? 0) > STALE_ATENCAO_MIN) {
    return { ...base, saude: 'ATENCAO', statusEfetivo: 'CONECTADO', confiavel: false, alerta: {
      nivel: 'MEDIO', codigo: 'SEM_EVENTO_RECENTE',
      mensagem: `Sem evento há ${idadeMin} min: pode ser só silêncio, mas o CONECTADO não está comprovado (atenção a partir de ${STALE_ATENCAO_MIN} min sem evento).`,
      acaoHumana: `Observar; se passar de ${STALE_CRITICO_HORAS}h sem evento, confirmar a sessão com a pessoa/Evolution. Evento novo volta a comprovar na hora.`,
    } }
  }
  return { ...base, saude: 'SAUDAVEL', statusEfetivo: 'CONECTADO', confiavel: true, alerta: null }
}

/**
 * ERR-LEGADO-005 (reaberto 23/12/2026): status gravado CONECTADO sem prova
 * de vida (ultimoEventoEm velho/anterior a conexao) e sessao FANTASMA — a
 * Evolution morreu sem evento de queda e nada reconcilia o status. Quem
 * executa a resposta automatica nesse estado e o motor Baileys pareado
 * (decisao sessao_morta), nunca a sessao gravada. Declarar isso no DTO
 * impede consumidor (tela/auditoria/agente) de ler CONECTADO como verdade
 * e deixa a anti-duplicidade decidindo sobre a fonte real.
 */
export const ehSessaoFantasma = (
  status: string | null | undefined,
  saude: AvaliacaoSessao | null | undefined,
): boolean => status === 'CONECTADO' && !!saude && !saude.confiavel

export type FonteExecucaoRespostaAuto = 'SESSAO_EVOLUTION' | 'MOTOR_BAILEYS'

/** Fonte declarada: sessao saudavel comprovada executa; qualquer outro
 * estado (fantasma, stale, caida, sem sessao) quem executa e o motor. */
export const fonteExecucaoRespostaAuto = (sessaoSaudavel: boolean): FonteExecucaoRespostaAuto =>
  sessaoSaudavel ? 'SESSAO_EVOLUTION' : 'MOTOR_BAILEYS'

/**
 * Chave canônica de telefone BR: DDD + últimos 8 dígitos. Casa com/sem DDI
 * 55 e com/sem o 9º dígito, mas NÃO casa DDDs diferentes (o match antigo
 * por últimos 8 ligava lead de outro DDD e tratava equipe de outro DDD
 * como interna). Null quando não dá para extrair DDD+8 com segurança.
 */
export function chaveTelefone(telefone: string | null | undefined): string | null {
  if (!telefone) return null
  let d = telefone.replace(/\D/g, '')
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2)
  if (d.length === 11) return d.slice(0, 2) + d.slice(3) // DDD + 9 + 8
  if (d.length === 10) return d // DDD + 8
  return null
}

export interface LeadCandidato { id: string; vendedorId: string | null; estagio: string; telefone: string | null }
export type DecisaoVinculo =
  | { acao: 'VINCULAR'; leadId: string; motivo: string }
  | { acao: 'NAO_VINCULAR'; codigo: 'EQUIPE' | 'SEM_MATCH' | 'AMBIGUO' | 'OUTRA_CARTEIRA' | 'SEM_TELEFONE' | 'SUPORTE'; motivo: string; candidatos: string[] }

/**
 * Decide o vínculo de uma conversa sem lead. Inequívoco = número não é da
 * equipe, exatamente um lead ABERTO com a mesma chave DDD+8 e esse lead está
 * na carteira do dono da conversa (ou sem dono). Qualquer outra coisa é
 * decisão humana, nunca chute.
 */
export function decidirVinculoConversa(
  conversa: { tipo: string; numeroContato: string; vendedorId: string },
  candidatos: LeadCandidato[],
  numerosEquipe: Array<string | null | undefined>,
): DecisaoVinculo {
  if (conversa.tipo !== 'LEAD') {
    return { acao: 'NAO_VINCULAR', codigo: 'SUPORTE', motivo: 'Conversa de suporte/interna não vira lead.', candidatos: [] }
  }
  const chave = chaveTelefone(conversa.numeroContato)
  if (!chave) {
    return { acao: 'NAO_VINCULAR', codigo: 'SEM_TELEFONE', motivo: 'Número sem DDD+8 extraível (privacidade/LID): vincular à mão.', candidatos: [] }
  }
  if (numerosEquipe.some(n => chaveTelefone(n) === chave)) {
    return { acao: 'NAO_VINCULAR', codigo: 'EQUIPE', motivo: 'Número é de alguém da equipe (sessão conectada): conversa interna, nunca lead.', candidatos: [] }
  }
  const mesmos = candidatos.filter(l => chaveTelefone(l.telefone) === chave)
  const abertos = mesmos.filter(l => l.estagio !== 'FECHADO' && l.estagio !== 'PERDIDO')
  if (!abertos.length) {
    return { acao: 'NAO_VINCULAR', codigo: 'SEM_MATCH', motivo: mesmos.length
      ? 'Só há lead fechado/perdido com este telefone: reativar é decisão da dona.'
      : 'Nenhum lead com este telefone (DDD+8): criar lead é decisão da dona.', candidatos: mesmos.map(l => l.id) }
  }
  if (abertos.length > 1) {
    return { acao: 'NAO_VINCULAR', codigo: 'AMBIGUO', motivo: `${abertos.length} leads abertos com o mesmo telefone: duplicidade para a gestão decidir o canônico.`, candidatos: abertos.map(l => l.id) }
  }
  const lead = abertos[0]
  if (lead.vendedorId && lead.vendedorId !== conversa.vendedorId) {
    return { acao: 'NAO_VINCULAR', codigo: 'OUTRA_CARTEIRA', motivo: 'Lead único está em outra carteira: vínculo cruzado não é automático.', candidatos: [lead.id] }
  }
  return { acao: 'VINCULAR', leadId: lead.id, motivo: 'Match inequívoco DDD+8, lead aberto único na mesma carteira (ou sem dono).' }
}

const normalizarNome = (nome: string) =>
  nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()

export interface GrupoDuplicado { chave: string; leadIds: string[]; canonicoSugerido: string | null; motivo: string }

/**
 * Duplicidades de lead por telefone (DDD+8). Só sugere canônico quando há
 * exatamente um lead aberto e os demais estão fechados/perdidos; fundir ou
 * apagar nunca é automático — o relatório é para a gestão decidir.
 */
export function duplicidadesLeads(leads: LeadCandidato[]): GrupoDuplicado[] {
  const porChave = new Map<string, LeadCandidato[]>()
  for (const l of leads) {
    const chave = chaveTelefone(l.telefone)
    if (!chave) continue
    porChave.set(chave, [...(porChave.get(chave) ?? []), l])
  }
  const grupos: GrupoDuplicado[] = []
  for (const [chave, lista] of porChave) {
    if (lista.length < 2) continue
    const abertos = lista.filter(l => l.estagio !== 'FECHADO' && l.estagio !== 'PERDIDO')
    grupos.push({
      chave, leadIds: lista.map(l => l.id),
      canonicoSugerido: abertos.length === 1 ? abertos[0].id : null,
      motivo: abertos.length === 1
        ? 'Um aberto e demais fechados/perdidos: canônico é o aberto; histórico dos outros fica.'
        : `${abertos.length} abertos com o mesmo telefone: gestão decide o canônico, nada é fundido sozinho.`,
    })
  }
  return grupos
}

/** Leads cujo telefone é número conectado da equipe: pessoa da equipe cadastrada como lead. */
export function leadsDaEquipe(leads: LeadCandidato[], numerosEquipe: Array<string | null | undefined>): string[] {
  const chaves = new Set(numerosEquipe.map(chaveTelefone).filter(Boolean))
  return leads.filter(l => { const c = chaveTelefone(l.telefone); return !!c && chaves.has(c) }).map(l => l.id)
}

/**
 * Pessoas da equipe provavelmente duplicadas (ex.: RAFAELA × RAFAELA
 * RODRIGUES, João × JOÃO MATEUS...): primeiro nome igual e um nome contido
 * no outro. Sem e-mail/telefone iguais NÃO é inequívoco: só reporta.
 */
export function pessoasProvavelmenteDuplicadas(
  pessoas: Array<{ id: string; nome: string; email?: string | null }>,
): Array<{ ids: [string, string]; nomes: [string, string]; motivo: string }> {
  const saida: Array<{ ids: [string, string]; nomes: [string, string]; motivo: string }> = []
  for (let i = 0; i < pessoas.length; i++) {
    for (let j = i + 1; j < pessoas.length; j++) {
      const a = pessoas[i], b = pessoas[j]
      const na = normalizarNome(a.nome), nb = normalizarNome(b.nome)
      const mesmoEmail = !!a.email && !!b.email && a.email.toLowerCase() === b.email.toLowerCase()
      const contido = na !== nb && (nb.startsWith(na + ' ') || na.startsWith(nb + ' '))
      if (mesmoEmail || contido) {
        saida.push({ ids: [a.id, b.id], nomes: [a.nome, b.nome], motivo: mesmoEmail
          ? 'Mesmo e-mail em dois cadastros de equipe: gestão confirma e funde à mão.'
          : 'Um nome contido no outro (mesma pessoa provável): sem e-mail/telefone iguais não é inequívoco, gestão confirma.' })
      }
    }
  }
  return saida
}
