// Torneira da Central (ERR-2026-12-22-025, 22/12/2026): aviso de
// resposta automática ENVIADA é log de fato consumado, não tarefa —
// nascia PENDENTE e ninguém confirmava, acumulando ~170/dia na fila
// (492 PENDENTE limpas em 22/12, 470 eram ENVIADA). Com a flag
// CENTRAL_AUTO_LOG_CONCLUIDO=1, ENVIADA nasce CONCLUIDA; desfecho que
// exige atenção (ESCALADA/FALHA/BLOQUEADA/POLITICA) segue PENDENTE.
// Flag desligada (padrão) = comportamento anterior, rollback sem deploy
// de código: CENTRAL_AUTO_LOG_CONCLUIDO=0 (ou remover a variável).

export type EstadoAvisoRespostaAutomatica =
  | 'ENVIADA' | 'ESCALADA' | 'BLOQUEADA' | 'FALHA' | 'POLITICA'

export const centralAutoLogConcluidoAtivo = (
  env: Record<string, string | undefined>,
): boolean =>
  ['1', 'true', 'sim', 'on'].includes(
    (env.CENTRAL_AUTO_LOG_CONCLUIDO ?? '').trim().toLowerCase(),
  )

/** Status com que o aviso nasce na Central. Só ENVIADA + flag conclui. */
export function statusMensagemCentralRespostaAutomatica(
  estado: EstadoAvisoRespostaAutomatica,
  env: Record<string, string | undefined>,
): 'CONCLUIDA' | 'PENDENTE' {
  return estado === 'ENVIADA' && centralAutoLogConcluidoAtivo(env)
    ? 'CONCLUIDA'
    : 'PENDENTE'
}
