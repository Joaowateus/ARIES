-- Home de produção: remarcação de follow com motivo e metas/ausências por pessoa. Só acrescenta.
ALTER TABLE "pro_labore_lead_follows" ADD COLUMN IF NOT EXISTS "reagendadoEm" TIMESTAMP(3);
ALTER TABLE "pro_labore_lead_follows" ADD COLUMN IF NOT EXISTS "motivoReagendamento" TEXT;

CREATE TABLE IF NOT EXISTS "pro_labore_home_config_pessoa" (
    "vendedorId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "metaAtividadeDia" INTEGER,
    "slaRespostaMin" INTEGER,
    "scoreEsperado" INTEGER,
    "ausencias" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "atualizadoPor" TEXT,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_home_config_pessoa_pkey" PRIMARY KEY ("vendedorId")
);
CREATE INDEX IF NOT EXISTS "pro_labore_home_config_pessoa_usuarioId_idx" ON "pro_labore_home_config_pessoa"("usuarioId");
