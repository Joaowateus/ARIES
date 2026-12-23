// Centro do Segundo Cérebro (23/12/2026, ordem do João: desenho + funções
// dos 3 reels reunidos no centro, aplicado já). Regras puras, testáveis:
// - A esfera/órbita NUNCA depende de chave (intocável, nem atrás de flag).
//   A chave liga só as funções do centro: pulsos, busca e painel de checagem.
// - Rollback das funções: NEXT_PUBLIC_SEGUNDO_CEREBRO=0 (ambiente) ou
//   ?cerebro=0 (só esta URL). Padrão ligado desde 23/12 por ordem dele.
// - Branco = conhecimento bruto/captura; dourado só com prova/aprovação.
// - Estado honesto: sem dado conferido, "não conferido" — nunca verde falso.

export function chaveCerebro(ambiente: string | undefined, url: string | null): boolean {
  if (url === '0') return false
  if (url === '1') return true
  return ambiente !== '0'
}

export type EstadoChecagem = 'em-dia' | 'atencao' | 'falha' | 'nao-conferido'

export const ROTULO_ESTADO: Record<EstadoChecagem, string> = {
  'em-dia': 'em dia',
  atencao: 'atenção',
  falha: 'falha',
  'nao-conferido': 'não conferido',
}

/** Área em órbita: estado só pelo selo de fonte única (barraLateral via menu). */
export function estadoDaArea(pendentes: number): EstadoChecagem {
  return pendentes > 0 ? 'atencao' : 'em-dia'
}

/** Fonte da Central de Conhecimento (centralApi.saude): situação real da fonte. */
export function estadoDaFonte(situacao: string): EstadoChecagem {
  if (situacao === 'EM_DIA') return 'em-dia'
  if (situacao === 'ATRASADA') return 'atencao'
  if (situacao === 'FALHA') return 'falha'
  return 'nao-conferido' // NAO_INTEGRADA ou desconhecida: não finge verde
}

export interface ResumoChecagem {
  total: number
  emDia: number
  atencao: number
  falha: number
  naoConferido: number
  /** Frase final honesta da checagem (reel 1: estado final claro). */
  frase: string
}

export function resumirChecagem(estados: EstadoChecagem[]): ResumoChecagem {
  const r: ResumoChecagem = {
    total: estados.length,
    emDia: estados.filter(e => e === 'em-dia').length,
    atencao: estados.filter(e => e === 'atencao').length,
    falha: estados.filter(e => e === 'falha').length,
    naoConferido: estados.filter(e => e === 'nao-conferido').length,
    frase: '',
  }
  if (r.total === 0) r.frase = 'Nada para conferir agora.'
  else if (r.falha > 0) r.frase = `${r.falha} ${r.falha === 1 ? 'falha' : 'falhas'} na checagem — ver itens marcados.`
  else if (r.atencao > 0) r.frase = `Checagem feita: ${r.emDia} em dia, ${r.atencao} pedindo atenção.`
  else if (r.naoConferido > 0) r.frase = `Checagem feita: ${r.emDia} em dia, ${r.naoConferido} não conferido.`
  else r.frase = `Tudo em dia: ${r.emDia} de ${r.total} conferidos.`
  return r
}

/** Dourado só com aprovação/prova registrada; o resto fica branco (bruto). */
export function aprendizadoDourado(status: string): boolean {
  return /APROV|ATIVO|PUBLIC|VALID/i.test(status)
}

export function rotuloAprendizado(status: string): string {
  return aprendizadoDourado(status) ? 'dourado · aprovado' : 'branco · aguardando aprovação'
}
