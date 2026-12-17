CREATE TABLE "pro_labore_copiloto_playbooks_semanais" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "pessoa" TEXT NOT NULL,
    "semana" TEXT NOT NULL,
    "foco" TEXT NOT NULL,
    "gargalo" TEXT NOT NULL,
    "conteudo" JSONB NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'MODELO',
    "indiceAntes" INTEGER,
    "indiceDepois" INTEGER,
    "geradoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_copiloto_playbooks_semanais_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pro_labore_copiloto_playbooks_semanais_usuarioId_pessoa_semana_key" ON "pro_labore_copiloto_playbooks_semanais"("usuarioId", "pessoa", "semana");
CREATE INDEX "pro_labore_copiloto_playbooks_semanais_usuarioId_pessoa_idx" ON "pro_labore_copiloto_playbooks_semanais"("usuarioId", "pessoa");
