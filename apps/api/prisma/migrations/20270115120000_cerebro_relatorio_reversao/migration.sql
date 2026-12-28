-- Etapa 5: métrica de efeito e cálculo da reversão no consenso (colunas novas, opcionais) e o relatório dos agentes
-- que passa pelo Ultron (tabela nova). Nenhum dado existente muda.
ALTER TABLE "pro_labore_cerebro_consensos" ADD COLUMN "metricaEfeito" TEXT;
ALTER TABLE "pro_labore_cerebro_consensos" ADD COLUMN "calculoReversao" JSONB;

CREATE TABLE "pro_labore_cerebro_relatorios_agentes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "desde" TIMESTAMP(3) NOT NULL,
    "ate" TIMESTAMP(3) NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'RASCUNHO',
    "itens" JSONB NOT NULL,
    "explicacoes" JSONB,
    "resumo" TEXT,
    "enviadoPor" TEXT,
    "enviadoEm" TIMESTAMP(3),
    "lidoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_cerebro_relatorios_agentes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pro_labore_cerebro_relatorios_agentes_usuarioId_estado_idx" ON "pro_labore_cerebro_relatorios_agentes"("usuarioId", "estado");
