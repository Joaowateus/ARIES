-- Autonomia dos agentes: consenso Ultron + Claude (tabela nova; nenhum dado existente muda).
CREATE TABLE "pro_labore_cerebro_consensos" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "afirmacaoId" TEXT NOT NULL,
    "proposta" TEXT NOT NULL,
    "prova" TEXT NOT NULL,
    "teste" TEXT NOT NULL,
    "reversao" TEXT NOT NULL,
    "propostoPor" TEXT NOT NULL,
    "posicaoUltron" TEXT,
    "motivoUltron" TEXT,
    "posicaoClaude" TEXT,
    "motivoClaude" TEXT,
    "rodadas" INTEGER NOT NULL DEFAULT 1,
    "estado" TEXT NOT NULL DEFAULT 'ABERTO',
    "estadoAnterior" TEXT,
    "decididoPor" TEXT,
    "decisaoJoao" TEXT,
    "aplicadoEm" TIMESTAMP(3),
    "revertidoEm" TIMESTAMP(3),
    "revertidoPor" TEXT,
    "motivoReversao" TEXT,
    "relatorioLidoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_cerebro_consensos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pro_labore_cerebro_consensos_usuarioId_estado_idx" ON "pro_labore_cerebro_consensos"("usuarioId", "estado");
CREATE INDEX "pro_labore_cerebro_consensos_afirmacaoId_idx" ON "pro_labore_cerebro_consensos"("afirmacaoId");
