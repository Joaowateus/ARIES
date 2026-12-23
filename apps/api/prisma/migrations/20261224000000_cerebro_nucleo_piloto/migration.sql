-- Segundo Cérebro · Fase 5: núcleo piloto (só tabelas novas, nada existente é alterado).
-- CreateTable
CREATE TABLE "pro_labore_cerebro_agentes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "nucleo" TEXT NOT NULL,
    "departamento" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "autonomia" INTEGER NOT NULL,
    "responsavel" TEXT NOT NULL,
    "ficha" JSONB NOT NULL,
    "fichaHash" TEXT NOT NULL,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pro_labore_cerebro_agentes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pro_labore_cerebro_pacotes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "agenteChave" TEXT NOT NULL,
    "versao" INTEGER NOT NULL,
    "criterio" TEXT NOT NULL,
    "itens" JSONB NOT NULL,
    "removidos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "estado" TEXT NOT NULL,
    "testes" JSONB,
    "historico" JSONB NOT NULL,
    "criadoPor" TEXT NOT NULL,
    "ativadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pro_labore_cerebro_pacotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pro_labore_cerebro_experimentos" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "agenteChave" TEXT NOT NULL,
    "pacoteId" TEXT NOT NULL,
    "hipotese" TEXT NOT NULL,
    "metrica" TEXT NOT NULL,
    "grupo" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "inicio" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fimPrevisto" TIMESTAMP(3) NOT NULL,
    "estado" TEXT NOT NULL,
    "resultado" JSONB,
    "decisao" TEXT,
    "decididoPor" TEXT,
    "decididoEm" TIMESTAMP(3),

    CONSTRAINT "pro_labore_cerebro_experimentos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pro_labore_cerebro_agentes_usuarioId_chave_key" ON "pro_labore_cerebro_agentes"("usuarioId", "chave");

-- CreateIndex
CREATE INDEX "pro_labore_cerebro_pacotes_usuarioId_agenteChave_estado_idx" ON "pro_labore_cerebro_pacotes"("usuarioId", "agenteChave", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "pro_labore_cerebro_pacotes_usuarioId_agenteChave_versao_key" ON "pro_labore_cerebro_pacotes"("usuarioId", "agenteChave", "versao");

-- CreateIndex
CREATE INDEX "pro_labore_cerebro_experimentos_usuarioId_estado_idx" ON "pro_labore_cerebro_experimentos"("usuarioId", "estado");

-- Sem acesso pela API pública do Supabase (mesmo padrão das tabelas novas recentes).
ALTER TABLE "pro_labore_cerebro_agentes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_pacotes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_experimentos" ENABLE ROW LEVEL SECURITY;
