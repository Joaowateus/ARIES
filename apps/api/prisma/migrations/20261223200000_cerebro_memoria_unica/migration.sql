-- Segundo Cérebro · Fase 1: memória única (só tabelas novas, nada existente é alterado).
-- CreateTable
CREATE TABLE "pro_labore_cerebro_fontes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "nota" TEXT,
    "criterios" JSONB,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pro_labore_cerebro_fontes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pro_labore_cerebro_afirmacoes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "enunciado" TEXT NOT NULL,
    "explicacao" TEXT,
    "tipo" TEXT NOT NULL,
    "escopo" TEXT NOT NULL DEFAULT 'EMPRESA',
    "nucleo" TEXT,
    "estado" TEXT NOT NULL,
    "confianca" DOUBLE PRECISION,
    "confiancaMotivo" TEXT,
    "revisarEm" TIMESTAMP(3),
    "fonteId" TEXT,
    "origemTabela" TEXT NOT NULL,
    "origemId" TEXT NOT NULL,
    "origemHash" TEXT NOT NULL,
    "visibilidade" TEXT NOT NULL DEFAULT 'EQUIPE',
    "papelAutor" TEXT,
    "pessoaAutor" TEXT,
    "autor" TEXT,
    "aprovadoPor" TEXT,
    "aprovadoEm" TIMESTAMP(3),
    "palavrasChave" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "versao" INTEGER NOT NULL DEFAULT 1,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pro_labore_cerebro_afirmacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pro_labore_cerebro_afirmacoes_versoes" (
    "id" TEXT NOT NULL,
    "afirmacaoId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "versao" INTEGER NOT NULL,
    "enunciado" TEXT NOT NULL,
    "explicacao" TEXT,
    "tipo" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "confianca" DOUBLE PRECISION,
    "motivo" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pro_labore_cerebro_afirmacoes_versoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pro_labore_cerebro_relacoes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "deId" TEXT NOT NULL,
    "paraId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "motivo" TEXT,
    "criadoPor" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pro_labore_cerebro_relacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pro_labore_cerebro_fontes_usuarioId_chave_key" ON "pro_labore_cerebro_fontes"("usuarioId", "chave");

-- CreateIndex
CREATE INDEX "pro_labore_cerebro_afirmacoes_usuarioId_estado_idx" ON "pro_labore_cerebro_afirmacoes"("usuarioId", "estado");

-- CreateIndex
CREATE INDEX "pro_labore_cerebro_afirmacoes_usuarioId_tipo_idx" ON "pro_labore_cerebro_afirmacoes"("usuarioId", "tipo");

-- CreateIndex
CREATE UNIQUE INDEX "pro_labore_cerebro_afirmacoes_origemTabela_origemId_key" ON "pro_labore_cerebro_afirmacoes"("origemTabela", "origemId");

-- CreateIndex
CREATE UNIQUE INDEX "pro_labore_cerebro_afirmacoes_versoes_afirmacaoId_versao_key" ON "pro_labore_cerebro_afirmacoes_versoes"("afirmacaoId", "versao");

-- CreateIndex
CREATE INDEX "pro_labore_cerebro_relacoes_usuarioId_paraId_idx" ON "pro_labore_cerebro_relacoes"("usuarioId", "paraId");

-- CreateIndex
CREATE UNIQUE INDEX "pro_labore_cerebro_relacoes_deId_paraId_tipo_key" ON "pro_labore_cerebro_relacoes"("deId", "paraId", "tipo");

-- Mesmo padrão das tabelas novas recentes: sem acesso pela API pública do Supabase (o servidor usa o dono do banco).
ALTER TABLE "pro_labore_cerebro_fontes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_afirmacoes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_afirmacoes_versoes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_relacoes" ENABLE ROW LEVEL SECURITY;
