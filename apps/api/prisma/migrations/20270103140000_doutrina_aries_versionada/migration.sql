-- Doutrina ARIES versionada (aditiva): dono publica nova versão na Central
-- Ultron; agente confirma a versão lida e desatualizado fica sinalizado.
-- Sem publicação, vale a base v1 do código (nenhum seed necessário).
CREATE TABLE "pro_labore_ultron_doutrina_versoes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "versao" INTEGER NOT NULL,
    "titulo" TEXT NOT NULL,
    "regras" TEXT NOT NULL,
    "diretrizes" TEXT NOT NULL,
    "informacoes" TEXT NOT NULL,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "publicadaPorPessoa" TEXT NOT NULL,
    "publicadaPorPapel" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pro_labore_ultron_doutrina_versoes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pro_labore_ultron_doutrina_versoes_usuarioId_versao_key" ON "pro_labore_ultron_doutrina_versoes"("usuarioId", "versao");
CREATE INDEX "pro_labore_ultron_doutrina_versoes_usuarioId_ativa_idx" ON "pro_labore_ultron_doutrina_versoes"("usuarioId", "ativa");
CREATE TABLE "pro_labore_ultron_doutrina_confirmacoes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "pessoa" TEXT NOT NULL,
    "versao" INTEGER NOT NULL,
    "confirmadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_ultron_doutrina_confirmacoes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pro_labore_ultron_doutrina_confirmacoes_usuarioId_pessoa_key" ON "pro_labore_ultron_doutrina_confirmacoes"("usuarioId", "pessoa");
CREATE INDEX "pro_labore_ultron_doutrina_confirmacoes_usuarioId_versao_idx" ON "pro_labore_ultron_doutrina_confirmacoes"("usuarioId", "versao");
