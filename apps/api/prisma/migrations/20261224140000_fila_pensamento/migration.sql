-- IA sem custo novo · etapa 2: fila de pensamento (só tabela nova, nada existente é alterado).
-- CreateTable
CREATE TABLE "pro_labore_fila_pensamento" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "pedidoPor" TEXT NOT NULL,
    "papel" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "pedido" TEXT NOT NULL,
    "pacote" JSONB NOT NULL,
    "pacoteHash" TEXT NOT NULL,
    "numerosDe" TIMESTAMP(3) NOT NULL,
    "origem" TEXT,
    "situacao" TEXT NOT NULL DEFAULT 'ABERTA',
    "prazoEm" TIMESTAMP(3) NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "atrasoAvisadoEm" TIMESTAMP(3),
    "assumidoPor" TEXT,
    "assumidoEm" TIMESTAMP(3),
    "respondidoPor" TEXT,
    "respondidoEm" TIMESTAMP(3),
    "resposta" TEXT,
    "recusas" JSONB NOT NULL DEFAULT '[]',
    "expiradoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pro_labore_fila_pensamento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pro_labore_fila_pensamento_situacao_prazoEm_idx" ON "pro_labore_fila_pensamento"("situacao", "prazoEm");

-- CreateIndex
CREATE INDEX "pro_labore_fila_pensamento_usuarioId_pedidoPor_criadoEm_idx" ON "pro_labore_fila_pensamento"("usuarioId", "pedidoPor", "criadoEm");
