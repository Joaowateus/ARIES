// Central Ultron: hierarquia do sistema (decisão do João, 17/12/2026).
// O Ultron é o centro/principal na relação com o sistema: ele envia
// diretivas pela Central, o sistema entrega a cada pessoa (e ao Muse
// pessoal dela, pela ponte) e o agente da pessoa obedece a diretiva.
// A conversa pessoal com o próprio agente continua livre; informação DO
// SISTEMA, porém, o agente busca primeiro no sistema/Ultron (ponte Muse
// pessoal), nunca de memória solta. Regras puras aqui; banco nas rotas.

export const HIERARQUIA_ULTRON = {
  centro: 'ULTRON',
  regra: 'Diretivas da Central Ultron têm precedência operacional sobre sugestões do agente pessoal. Para qualquer informação do sistema (números, funil, metas, tarefas, diretivas), o agente busca primeiro no ARIES/Ultron pela ponte Muse pessoal; sem dado do sistema, diz que não sabe em vez de inventar. A conversa pessoal com o próprio agente continua livre.',
  ordem: [
    '1. Diretiva da Central Ultron (pendente/recebida, por prioridade e prazo)',
    '2. Informação do sistema lida na ponte Muse pessoal (aba por aba, conforme o papel)',
    '3. Conversa pessoal e memória do próprio agente',
  ],
  confirmar: 'Ao ler uma diretiva pendente, o agente avisa a pessoa e confirma recebimento (POST /pro-labore/muse-pessoal/diretivas/:id/confirmar {"acao":"RECEBIDA"}); ao cumprir, confirma conclusão ({"acao":"CONCLUIDA"}).',
} as const

export const PRIORIDADES_DIRETIVA = ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'] as const
export type PrioridadeDiretiva = (typeof PRIORIDADES_DIRETIVA)[number]
export const PESO_PRIORIDADE: Record<string, number> = { URGENTE: 0, ALTA: 1, NORMAL: 2, BAIXA: 3 }

export const ALVOS_DIRETIVA = ['PESSOA', 'EQUIPE', 'TODOS'] as const
export type AlvoDiretiva = (typeof ALVOS_DIRETIVA)[number]
// PESSOA = uma pessoa (vendedorId ou EQUIPE=dono); EQUIPE = toda a equipe
// ativa (sem o dono); TODOS = equipe ativa + dono.

export const STATUS_DESTINATARIO = ['PENDENTE', 'RECEBIDA', 'CONCLUIDA', 'CANCELADA'] as const
export type StatusDestinatario = (typeof STATUS_DESTINATARIO)[number]
export type StatusEfetivo = StatusDestinatario | 'VENCIDA'

/** Vencida é derivada: pendente/recebida com prazo já passado. Nunca gravada. */
export function statusEfetivoDiretiva(
  status: string,
  prazoEm: Date | string | null | undefined,
  canceladaEm?: Date | string | null,
  agora = new Date(),
): StatusEfetivo {
  if (canceladaEm || status === 'CANCELADA') return 'CANCELADA'
  if (status === 'CONCLUIDA') return 'CONCLUIDA'
  const prazo = prazoEm ? new Date(prazoEm) : null
  if (prazo && !Number.isNaN(prazo.getTime()) && prazo.getTime() < agora.getTime()) return 'VENCIDA'
  return status === 'RECEBIDA' ? 'RECEBIDA' : 'PENDENTE'
}

export const diretivaAberta = (statusEfetivo: StatusEfetivo) =>
  statusEfetivo === 'PENDENTE' || statusEfetivo === 'RECEBIDA' || statusEfetivo === 'VENCIDA'

/** Quem cria/cancela pela tela: dono sempre; supervisor conforme o papel. */
export const podeCriarDiretiva = (papel: string) => papel === 'DONO' || papel === 'SUPERVISOR'
/** Pela ponte, só a chave do dono (o Ultron do João) insere diretiva. */
export const podeCriarDiretivaPelaPonte = (papel: string, pessoaChave: string) =>
  papel === 'DONO' && pessoaChave === 'EQUIPE'
/** Dono cancela qualquer uma da loja; supervisor só as que ele criou. */
export function podeCancelarDiretiva(
  papel: string,
  pessoaSessao: string,
  diretiva: { criadoPorPessoa: string; canceladaEm: Date | string | null },
): boolean {
  if (diretiva.canceladaEm) return false
  if (papel === 'DONO') return true
  return papel === 'SUPERVISOR' && diretiva.criadoPorPessoa === pessoaSessao
}
/** Gestão (dono/supervisor) vê a central inteira; vendedor só as dele. */
export const veCentralInteira = (papel: string) => papel === 'DONO' || papel === 'SUPERVISOR'

export interface EntradaDiretiva {
  titulo: string
  instrucao: string
  prioridade: PrioridadeDiretiva
  prazoEm: Date | null
  alvoTipo: AlvoDiretiva
  pessoaId: string | null
}

/** Valida a entrada (tela ou ponte). Retorna a entrada limpa ou o erro. */
export function validarEntradaDiretiva(entrada: unknown): { ok: true; dados: EntradaDiretiva } | { ok: false; erro: string } {
  const e = (entrada && typeof entrada === 'object' ? entrada : {}) as Record<string, unknown>
  const titulo = typeof e.titulo === 'string' ? e.titulo.trim() : ''
  if (titulo.length < 3 || titulo.length > 140) return { ok: false, erro: 'Título deve ter de 3 a 140 caracteres.' }
  const instrucao = typeof e.instrucao === 'string' ? e.instrucao.trim() : ''
  if (instrucao.length < 3 || instrucao.length > 4000) return { ok: false, erro: 'Instrução deve ter de 3 a 4000 caracteres.' }
  const prioridadeBruta = typeof e.prioridade === 'string' ? e.prioridade.toUpperCase() : 'NORMAL'
  if (!(PRIORIDADES_DIRETIVA as readonly string[]).includes(prioridadeBruta)) {
    return { ok: false, erro: 'Prioridade deve ser BAIXA, NORMAL, ALTA ou URGENTE.' }
  }
  let prazoEm: Date | null = null
  if (e.prazoEm !== undefined && e.prazoEm !== null && e.prazoEm !== '') {
    prazoEm = new Date(String(e.prazoEm))
    if (Number.isNaN(prazoEm.getTime())) return { ok: false, erro: 'Prazo inválido; use data/hora ISO.' }
  }
  const alvoBruto = typeof e.alvoTipo === 'string' ? e.alvoTipo.toUpperCase() : 'PESSOA'
  if (!(ALVOS_DIRETIVA as readonly string[]).includes(alvoBruto)) {
    return { ok: false, erro: 'Alvo deve ser PESSOA, EQUIPE ou TODOS.' }
  }
  const alvoTipo = alvoBruto as AlvoDiretiva
  const pessoaId = typeof e.pessoaId === 'string' && e.pessoaId.trim() ? e.pessoaId.trim() : null
  if (alvoTipo === 'PESSOA' && !pessoaId) return { ok: false, erro: 'Informe pessoaId (id da pessoa ou EQUIPE para o dono).' }
  return { ok: true, dados: { titulo, instrucao, prioridade: prioridadeBruta as PrioridadeDiretiva, prazoEm, alvoTipo, pessoaId: alvoTipo === 'PESSOA' ? pessoaId : null } }
}

/**
 * Destinatários de um alvo, sem repetição. `equipeAtiva` são os vendedorId
 * ativos da loja; o dono entra como 'EQUIPE' (mesma convenção da ponte).
 */
export function destinatariosDoAlvo(alvoTipo: AlvoDiretiva, pessoaId: string | null, equipeAtiva: string[]): string[] {
  if (alvoTipo === 'PESSOA') return pessoaId ? [pessoaId] : []
  const base = [...new Set(equipeAtiva.filter(Boolean))]
  return alvoTipo === 'TODOS' ? [...new Set([...base, 'EQUIPE'])] : base
}

/** Ordena para leitura do agente: vencida/urgente primeiro, prazo mais perto. */
export function compararDiretivas(
  a: { prioridade: string; prazoEm: Date | string | null; statusEfetivo: StatusEfetivo; criadoEm: Date | string },
  b: { prioridade: string; prazoEm: Date | string | null; statusEfetivo: StatusEfetivo; criadoEm: Date | string },
): number {
  const aberta = (s: StatusEfetivo) => (diretivaAberta(s) ? 0 : 1)
  if (aberta(a.statusEfetivo) !== aberta(b.statusEfetivo)) return aberta(a.statusEfetivo) - aberta(b.statusEfetivo)
  const vencida = (s: StatusEfetivo) => (s === 'VENCIDA' ? 0 : 1)
  if (vencida(a.statusEfetivo) !== vencida(b.statusEfetivo)) return vencida(a.statusEfetivo) - vencida(b.statusEfetivo)
  const peso = (PESO_PRIORIDADE[a.prioridade] ?? 2) - (PESO_PRIORIDADE[b.prioridade] ?? 2)
  if (peso) return peso
  const prazo = (x: Date | string | null) => (x ? new Date(x).getTime() : Number.POSITIVE_INFINITY)
  if (prazo(a.prazoEm) !== prazo(b.prazoEm)) return prazo(a.prazoEm) - prazo(b.prazoEm)
  return new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime()
}

/** Transição de confirmação válida: PENDENTE→RECEBIDA→CONCLUIDA (ou direto). */
export function transicaoConfirmacao(atual: string, acao: string): StatusDestinatario | null {
  if (atual === 'CANCELADA' || atual === 'CONCLUIDA') return null
  if (acao === 'RECEBIDA') return atual === 'PENDENTE' ? 'RECEBIDA' : null
  if (acao === 'CONCLUIDA') return atual === 'PENDENTE' || atual === 'RECEBIDA' ? 'CONCLUIDA' : null
  return null
}
