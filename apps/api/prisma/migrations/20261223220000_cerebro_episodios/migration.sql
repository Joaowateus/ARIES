-- Segundo Cérebro · Fase 4: episódios (só tabela nova, nada existente é alterado).
-- CreateTable
CREATE TABLE "pro_labore_cerebro_episodios" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "origemTabela" TEXT NOT NULL,
    "origemId" TEXT NOT NULL,
    "agente" TEXT NOT NULL,
    "agenteNome" TEXT NOT NULL,
    "pessoaId" TEXT,
    "nucleo" TEXT,
    "contexto" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "afirmacoes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "resultado" TEXT NOT NULL,
    "metrica" TEXT,
    "ocorridoEm" TIMESTAMP(3) NOT NULL,
    "verificadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pro_labore_cerebro_episodios_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pro_labore_cerebro_episodios_usuarioId_ocorridoEm_idx" ON "pro_labore_cerebro_episodios"("usuarioId", "ocorridoEm");

-- CreateIndex
CREATE INDEX "pro_labore_cerebro_episodios_usuarioId_agente_resultado_idx" ON "pro_labore_cerebro_episodios"("usuarioId", "agente", "resultado");

-- CreateIndex
CREATE UNIQUE INDEX "pro_labore_cerebro_episodios_origemTabela_origemId_key" ON "pro_labore_cerebro_episodios"("origemTabela", "origemId");

-- Mesmo padrão das tabelas novas recentes: sem acesso pela API pública do Supabase.
ALTER TABLE "pro_labore_cerebro_episodios" ENABLE ROW LEVEL SECURITY;
