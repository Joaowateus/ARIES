-- Questionamento entre departamentos com número (tabela nova; nenhum dado existente muda).
CREATE TABLE "pro_labore_cerebro_questionamentos" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "de" TEXT NOT NULL,
    "para" TEXT NOT NULL,
    "agenteDe" TEXT NOT NULL,
    "agentePara" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ABERTO',
    "falas" JSONB NOT NULL,
    "acordoProposto" TEXT,
    "acordoPor" TEXT,
    "acordo" TEXT,
    "ondeNaoFecha" TEXT,
    "contaMeta" JSONB,
    "decididoPor" TEXT,
    "decisaoJoao" TEXT,
    "decididoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_cerebro_questionamentos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pro_labore_cerebro_questionamentos_usuarioId_estado_idx" ON "pro_labore_cerebro_questionamentos"("usuarioId", "estado");
