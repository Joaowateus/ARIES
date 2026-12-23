// Resíduos de operação (22/12/2026): expiração idempotente de claim
// REIVINDICADA vencida e de solicitação PENDENTE_MOTOR travada, atrás de
// flag e dry-run por padrão. OFERTADA legada (stub Evolution pré-v22) e
// mensagem PENDENTE da Central são só CONTADAS, nunca mutadas aqui:
// OFERTADA é histórico honesto (nunca tocou) e mensagem da Central pode
// ser aviso ainda válido — quem decide arquivar é o João, não a limpeza.
// Origem: auditoria 22/12/2026 04:00 America/Belem + inventário 19:42 do
// mesmo dia (claims REIVINDICADA expiradas 32 -> 51; 1 PENDENTE_MOTOR
// desde 19/12; 8 OFERTADA; mensagens PENDENTE 491 no banco).
// Rollback: flag RESIDUOS_EXPIRACAO_ATIVA desligada (padrão) = nada muda;
// claim EXPIRADA já é estado reconhecido (claimLiberadoParaNovoAtor) e
// FALHA_MOTOR já é terminal do motor — nenhum estado novo nasce aqui.

/** Claim só expira 1h DEPOIS do expiraEm: folga p/ conclusão tardia do motor. */
export const CLAIM_EXPIRACAO_FOLGA_MIN = 60
/** Solicitação de ligação sem reivindicação há 30min não vai tocar: expira. */
export const PENDENTE_MOTOR_EXPIRA_MIN = 30

export const residuosExpiracaoAtiva = (env: Record<string, string | undefined>) =>
  ['1', 'true', 'sim', 'on'].includes((env.RESIDUOS_EXPIRACAO_ATIVA ?? '').trim().toLowerCase())

// ---------- Ligação ao cron (22/12/2026, ordem do João) ----------
// Mesmo padrão das rotinas sm/cron: POST com x-cron-secret igual a
// SOCIAL_MEDIA_CRON_SECRET (o adaptador cronVercel traduz o GET da
// Vercel com Bearer CRON_SECRET para esse POST). Sem segredo no
// ambiente ou segredo curto = fechado (fail-closed), nunca aberto.
export function cronResiduosAutorizado(
  segredoRecebido: string | undefined,
  env: Record<string, string | undefined>,
): boolean {
  const esperado = env.SOCIAL_MEDIA_CRON_SECRET ?? ''
  if (esperado.length < 16 || !segredoRecebido) return false
  if (segredoRecebido.length !== esperado.length) return false
  let dif = 0
  for (let i = 0; i < esperado.length; i++) dif |= esperado.charCodeAt(i) ^ segredoRecebido.charCodeAt(i)
  return dif === 0
}

/** dryRun só sai do padrão com valor explícito reconhecido. */
export function dryRunExplicito(valor: unknown): boolean | null {
  if (valor === true || valor === 'true' || valor === '1' || valor === 1) return true
  if (valor === false || valor === 'false' || valor === '0' || valor === 0) return false
  return null
}

export interface CortesResiduos {
  /** REIVINDICADA com expiraEm < este instante pode virar EXPIRADA. */
  claimExpiraEmAntesDe: Date
  /** PENDENTE_MOTOR com criadoEm < este instante pode virar FALHA_MOTOR. */
  pendenteMotorCriadoAntesDe: Date
}

export function cortesResiduos(agora: Date): CortesResiduos {
  return {
    claimExpiraEmAntesDe: new Date(agora.getTime() - CLAIM_EXPIRACAO_FOLGA_MIN * 60_000),
    pendenteMotorCriadoAntesDe: new Date(agora.getTime() - PENDENTE_MOTOR_EXPIRA_MIN * 60_000),
  }
}

export type ClasseResiduo =
  | 'EXPIRAR_CLAIM' | 'EXPIRAR_PENDENTE_MOTOR'
  | 'SO_CONTAR_OFERTADA_LEGADA' | 'SO_CONTAR_MENSAGEM_CENTRAL' | 'MANTER'

export function classificarClaim(
  claim: { status: string; expiraEm: Date | string | null }, agora: Date,
): ClasseResiduo {
  if (claim.status !== 'REIVINDICADA' || !claim.expiraEm) return 'MANTER'
  return new Date(claim.expiraEm).getTime() < cortesResiduos(agora).claimExpiraEmAntesDe.getTime()
    ? 'EXPIRAR_CLAIM' : 'MANTER'
}

export function classificarLigacaoSinal(
  ligacao: { estado: string; criadoEm: Date | string }, agora: Date,
): ClasseResiduo {
  if (ligacao.estado === 'OFERTADA') return 'SO_CONTAR_OFERTADA_LEGADA'
  if (ligacao.estado !== 'PENDENTE_MOTOR') return 'MANTER'
  return new Date(ligacao.criadoEm).getTime() < cortesResiduos(agora).pendenteMotorCriadoAntesDe.getTime()
    ? 'EXPIRAR_PENDENTE_MOTOR' : 'MANTER'
}

// ---------- ERR-2026-12-20-403-vinculo: diagnóstico puro ----------
// Causa provada 22/12/2026 (leitura): a conversa do 403 é do número
// comercial do próprio João (final 0303), mas o vendedor dono desse
// número está cadastrado papel=VENDEDOR e e-mail diferente do dono da
// loja; nenhum vendedor tem papel DONO nem e-mail igual ao dono. Logo o
// check atual (papel DONO OU mesmo e-mail) barra a chave do dono em
// QUALQUER conversa. A correção é de cadastro (papel DONO ou e-mail do
// dono no vendedor do número dele), decisão do João — não afrouxar o
// check. Esta função só nomeia o motivo p/ o 403 deixar de ser cego.
export interface VinculoNumeroDono {
  ok: boolean
  motivo: 'PAPEL_DONO' | 'MESMO_EMAIL' | 'SEM_VINCULO'
  papel: string | null
  emailConfere: boolean
}

export function avaliarVinculoNumeroDono(args: {
  papel: string | null | undefined
  emailVendedor: string | null | undefined
  emailDono: string | null | undefined
}): VinculoNumeroDono {
  const papel = args.papel ?? null
  const emailConfere = !!args.emailVendedor && !!args.emailDono
    && args.emailVendedor.toLowerCase() === args.emailDono.toLowerCase()
  if (papel === 'DONO') return { ok: true, motivo: 'PAPEL_DONO', papel, emailConfere }
  if (emailConfere) return { ok: true, motivo: 'MESMO_EMAIL', papel, emailConfere }
  return { ok: false, motivo: 'SEM_VINCULO', papel, emailConfere }
}

// ---------- Trava RLS em migration (ERR-LEGADO-002) ----------
// Tabela nova só entra com RLS ligado na MESMA migration. Os nomes de
// migration do repo são uma sequência fictícia que avança p/ o futuro
// (ex.: 20270109 já existia em 22/12/2026), então corte por data NÃO
// separa passado de futuro: a trava usa baseline nominal das migrations
// que já existiam (scripts/rls-migrations-baseline.txt, 175 nomes no
// head 1cf47d6c). Migration fora da baseline é nova e tem que cumprir.
export interface AchadoRlsMigration { tabela: string; problema: 'CREATE_TABLE_SEM_RLS' }

export function analisarMigrationRls(
  nomeMigration: string, sql: string, baseline: ReadonlySet<string> = new Set(),
): AchadoRlsMigration[] {
  if (baseline.has(nomeMigration)) return []
  const criadas = [...sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\.)?"?([A-Za-z0-9_]+)"?/gi)]
    .map(m => m[1])
  const comRls = new Set(
    [...sql.matchAll(/ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:"?public"?\.)?"?([A-Za-z0-9_]+)"?\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi)]
      .map(m => m[1]),
  )
  return criadas.filter(t => !comRls.has(t)).map(tabela => ({ tabela, problema: 'CREATE_TABLE_SEM_RLS' as const }))
}
