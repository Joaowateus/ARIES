-- Home de produção: retrato diário do score e dos 6 eixos de cada pessoa (tabela nova, só adiciona).
CREATE TABLE "pro_labore_home_score_dia" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "vendedorId" TEXT NOT NULL,
    "dia" TEXT NOT NULL,
    "score" INTEGER,
    "eixos" JSONB NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pro_labore_home_score_dia_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pro_labore_home_score_dia_vendedorId_dia_key" ON "pro_labore_home_score_dia"("vendedorId", "dia");
CREATE INDEX "pro_labore_home_score_dia_usuarioId_dia_idx" ON "pro_labore_home_score_dia"("usuarioId", "dia");
