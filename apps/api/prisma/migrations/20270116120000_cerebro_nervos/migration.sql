-- Etapa 6 (sistemas nervosos): só aditiva.
ALTER TABLE "pro_labore_cerebro_consensos" ADD COLUMN "consultaId" TEXT;
ALTER TABLE "pro_labore_cerebro_consensos" ADD COLUMN "calculoEfeito" JSONB;
ALTER TABLE "pro_labore_cerebro_consensos" ADD COLUMN "efeitoMedidoEm" TIMESTAMP(3);

CREATE TABLE "pro_labore_cerebro_consultas_agentes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "agente" TEXT NOT NULL,
    "tema" TEXT NOT NULL,
    "departamento" TEXT,
    "afirmacoes" TEXT[],
    "licoes" INTEGER NOT NULL DEFAULT 0,
    "cobertura" BOOLEAN NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pro_labore_cerebro_consultas_agentes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pro_labore_cerebro_consultas_agentes_usuarioId_criadoEm_idx" ON "pro_labore_cerebro_consultas_agentes"("usuarioId", "criadoEm");
