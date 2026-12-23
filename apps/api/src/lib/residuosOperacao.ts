// Serviço de expiração de resíduos de operação (22/12/2026).
// Ligado ao cron horário /pro-labore/sm/cron/residuos e à ação do dono
// na ponte (22/12/2026, ordem do João); a execução real exige
// RESIDUOS_EXPIRACAO_ATIVA=1 no ambiente. Sem a
// flag, qualquer chamada é dry-run (só conta). Idempotente por desenho:
// updateMany condicional no estado+corte — rodar 2x, a 2ª conta 0.
// Nada aqui envia mensagem, disca ou toca atendimento: claim vencido
// vira EXPIRADA (estado já reconhecido) e PENDENTE_MOTOR travado vira
// FALHA_MOTOR (terminal já reconhecido), preservando detalhe/motivo.
import { prisma } from './prisma'
import { cortesResiduos, residuosExpiracaoAtiva } from './residuosOperacaoRegras'

export interface RelatorioResiduos {
  dryRun: boolean
  flagAtiva: boolean
  agora: string
  claimsReivindicadaExpiradas: number
  pendenteMotorTravadas: number
  ofertadaLegadasSoContagem: number
  mensagensCentralPendentesSoContagem: number
  expiradosAgora: { claims: number; pendenteMotor: number }
}

export async function expirarResiduosOperacao(args: {
  agora?: Date
  dryRun?: boolean
  env?: Record<string, string | undefined>
} = {}): Promise<RelatorioResiduos> {
  const agora = args.agora ?? new Date()
  const flagAtiva = residuosExpiracaoAtiva(args.env ?? process.env)
  // Dry-run é o padrão; execução real exige flag E dryRun:false explícito.
  const dryRun = args.dryRun !== false || !flagAtiva
  const cortes = cortesResiduos(agora)

  const [claims, pendentes, ofertadas, mensagens] = await Promise.all([
    prisma.respostaAutomaticaClaim.count({
      where: { status: 'REIVINDICADA', expiraEm: { lt: cortes.claimExpiraEmAntesDe } },
    }),
    prisma.ligacaoSinal.count({
      where: { estado: 'PENDENTE_MOTOR', criadoEm: { lt: cortes.pendenteMotorCriadoAntesDe } },
    }),
    prisma.ligacaoSinal.count({ where: { estado: 'OFERTADA' } }),
    prisma.ultronMensagemAgente.count({ where: { status: 'PENDENTE' } }).catch(() => -1),
  ])

  const expiradosAgora = { claims: 0, pendenteMotor: 0 }
  if (!dryRun) {
    const rClaims = await prisma.respostaAutomaticaClaim.updateMany({
      where: { status: 'REIVINDICADA', expiraEm: { lt: cortes.claimExpiraEmAntesDe } },
      data: { status: 'EXPIRADA' },
    })
    expiradosAgora.claims = rClaims.count
    const rPendentes = await prisma.ligacaoSinal.updateMany({
      where: { estado: 'PENDENTE_MOTOR', criadoEm: { lt: cortes.pendenteMotorCriadoAntesDe } },
      data: { estado: 'FALHA_MOTOR' },
    })
    expiradosAgora.pendenteMotor = rPendentes.count
  }

  return {
    dryRun, flagAtiva, agora: agora.toISOString(),
    claimsReivindicadaExpiradas: claims,
    pendenteMotorTravadas: pendentes,
    ofertadaLegadasSoContagem: ofertadas,
    // -1 = modelo não resolvido neste cliente Prisma; contagem é só
    // relatório, nunca bloqueia a expiração nem muta a Central.
    mensagensCentralPendentesSoContagem: mensagens,
    expiradosAgora,
  }
}
