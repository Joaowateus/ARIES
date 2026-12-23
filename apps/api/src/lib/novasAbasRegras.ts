// Novas abas (23/12/2026): chave por usuário, no servidor, padrão desligada.
// Reusa o piloto das telas (telasApi): só o dono e quem está no piloto ativo
// podem ligar para si; ninguém liga para outra pessoa por aqui. Depois que o
// dono libera as telas novas para todos (liberarParaTodos, com justificativa
// registrada), o piloto acaba — e a chave não pode virar beco: o botão passa
// a existir para todos (menos SOCIAL_MEDIA), mas continua DESLIGADA para cada
// pessoa até ela mesma ligar. Liberar não liga ninguém.
// O estado mora na preferência da pessoa (JSON já existente, sem migration):
// desligar vale na mesma sessão, sem redeploy e sem NEXT_PUBLIC/?abas=.
import type { PapelHoje } from './papelHoje'

export interface EstadoNovasAbas { ativa: boolean; podeAlternar: boolean }

/** Erro com status próprio: 400 pedido inválido, 403 sem permissão. O resto é 500. */
export class ErroNovasAbas extends Error {
  constructor(message: string, readonly status: 400 | 403) { super(message) }
}

/** SOCIAL_MEDIA mantém o espaço próprio: a chave nunca se aplica ao papel. */
export function podeAlternarNovasAbas(papel: PapelHoje, pilotoAtivo: boolean, liberadaParaTodos = false): boolean {
  if (papel === 'SOCIAL_MEDIA') return false
  return papel === 'DONO' || pilotoAtivo || liberadaParaTodos
}

/** Estado efetivo: preferência guardada só vale para quem pode alternar. */
export function estadoNovasAbas(papel: PapelHoje, pilotoAtivo: boolean, preferencia: unknown, liberadaParaTodos = false): EstadoNovasAbas {
  const podeAlternar = podeAlternarNovasAbas(papel, pilotoAtivo, liberadaParaTodos)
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

// Repaginada (23/12/2026, aprovada pelo João): chave por usuário, padrão
// desligada, onda 1 só para o dono. Esconde itens do menu e blocos vazios do
// Hoje; não apaga rota, não mexe em cálculo. Rollback = desligar a chave.
export interface EstadoRepaginada { ativa: boolean; podeAlternar: boolean }
export function estadoRepaginada(papel: PapelHoje, preferencia: unknown): EstadoRepaginada {
  const podeAlternar = papel === 'DONO'
  return { ativa: podeAlternar && preferencia === true, podeAlternar }
}
export function comRepaginada(dados: Record<string, unknown> | null | undefined, ativa: boolean): Record<string, unknown> {
  return { ...(dados ?? {}), repaginada: ativa }
}

/** Corpo do POST: ativa precisa ser boolean — qualquer outra coisa é 400, nunca "desliga". */
export function validarAlternancia(corpo: unknown): boolean {
  const ativa = (corpo as { ativa?: unknown } | null | undefined)?.ativa
  if (typeof ativa !== 'boolean') throw new ErroNovasAbas('Informe ativa: true ou false', 400)
  return ativa
}

/** Status HTTP do erro: o tipado manda; falha de banco/infra é 500, nunca 403 disfarçado. */
export function statusDoErroNovasAbas(e: unknown): number {
  return e instanceof ErroNovasAbas ? e.status : 500
}

/**
 * Degradação do GET telas/versao: se a leitura da chave falhar, a versão das
 * telas continua respondendo com a chave desligada (e sem botão) em vez de
 * derrubar a resposta inteira. Quem chama registra o erro no log.
 */
export async function ouDesligada(p: Promise<EstadoNovasAbas>, aoFalhar?: (e: unknown) => void): Promise<EstadoNovasAbas> {
  try { return await p } catch (e) { aoFalhar?.(e); return { ativa: false, podeAlternar: false } }
}
