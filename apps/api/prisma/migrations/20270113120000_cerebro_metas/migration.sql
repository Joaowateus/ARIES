-- Big Meta e micrometas em camadas (tabela nova; nenhum dado existente muda).
CREATE TABLE "pro_labore_cerebro_metas" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "mes" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "camada" INTEGER NOT NULL,
    "etapa" TEXT NOT NULL,
    "alvo" INTEGER NOT NULL,
    "paiId" TEXT,
    "norte" TEXT,
    "comoServe" TEXT,
    "criadaPor" TEXT NOT NULL,
    "agenteCarta" TEXT,
    "confirmadaPor" TEXT,
    "estado" TEXT NOT NULL,
    "conta" JSONB,
    "motivo" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_cerebro_metas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pro_labore_cerebro_metas_usuarioId_mes_estado_idx" ON "pro_labore_cerebro_metas"("usuarioId", "mes", "estado");
CREATE INDEX "pro_labore_cerebro_metas_paiId_idx" ON "pro_labore_cerebro_metas"("paiId");
