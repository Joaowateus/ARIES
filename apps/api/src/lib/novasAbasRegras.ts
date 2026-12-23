// Novas abas (23/12/2026): chave por usuário, no servidor, padrão desligada.
// Reusa o piloto das telas (telasApi): só o dono e quem está no piloto ativo
// podem ligar para si; ninguém liga para outra pessoa por aqui, e a liberação
// para todos continua sendo decisão separada (consenso + João), fora deste PR.
// O estado mora na preferência da pessoa (JSON já existente, sem migration):
// desligar vale na mesma sessão, sem redeploy e sem NEXT_PUBLIC/?abas=.
import type { PapelHoje } from './papelHoje'

export interface EstadoNovasAbas { ativa: boolean; podeAlternar: boolean }

/** SOCIAL_MEDIA mantém o espaço próprio: a chave nunca se aplica ao papel. */
export function podeAlternarNovasAbas(papel: PapelHoje, pilotoAtivo: boolean): boolean {
  if (papel === 'SOCIAL_MEDIA') return false
  return papel === 'DONO' || pilotoAtivo
}

/** Estado efetivo: preferência guardada só vale para quem pode alternar. */
export function estadoNovasAbas(papel: PapelHoje, pilotoAtivo: boolean, preferencia: unknown): EstadoNovasAbas {
  const podeAlternar = podeAlternarNovasAbas(papel, pilotoAtivo)
  return { ativa: podeAlternar && preferencia === true, podeAlternar }
}

/** Mesma chave de pessoa das preferências existentes (dono ou vendedor). */
export function chavePreferencia(usuarioId: string, papel: PapelHoje, vendedorId: string | null): { usuarioId: string; pessoa: string } {
  return { usuarioId, pessoa: papel === 'DONO' || !vendedorId ? `dono:${usuarioId}` : `vendedor:${vendedorId}` }
}

/** Mescla a preferência sem apagar as outras chaves guardadas. */
export function comNovasAbas(dados: Record<string, unknown> | null | undefined, ativa: boolean): Record<string, unknown> {
  return { ...(dados ?? {}), novasAbas: ativa }
}
