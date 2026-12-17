-- Ponte ARIES <-> Muse pessoal (aditiva): chave pessoal somente leitura,
-- guardada só como SHA-256, com escopos, validade, revogação e auditoria
-- sem PII. Nenhuma tabela existente é alterada.
CREATE TABLE "pro_labore_muse_pessoal_tokens" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "pessoa" TEXT NOT NULL,
    "papel" TEXT NOT NULL,
    "nome" TEXT,
    "tokenHash" TEXT NOT NULL,
    "prefixoVisivel" TEXT NOT NULL,
    "escopos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "revogadoEm" TIMESTAMP(3),
    "ultimoUsoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_muse_pessoal_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pro_labore_muse_pessoal_tokens_tokenHash_key" ON "pro_labore_muse_pessoal_tokens"("tokenHash");
CREATE INDEX "pro_labore_muse_pessoal_tokens_usuarioId_pessoa_idx" ON "pro_labore_muse_pessoal_tokens"("usuarioId", "pessoa");
CREATE TABLE "pro_labore_muse_pessoal_auditoria" (
    "id" TEXT NOT NULL,
    "tokenId" TEXT,
    "usuarioId" TEXT,
    "pessoa" TEXT,
    "rota" TEXT NOT NULL,
    "escopo" TEXT,
    "resultado" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pro_labore_muse_pessoal_auditoria_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pro_labore_muse_pessoal_auditoria_tokenId_criadoEm_idx" ON "pro_labore_muse_pessoal_auditoria"("tokenId", "criadoEm");
CREATE INDEX "pro_labore_muse_pessoal_auditoria_usuarioId_pessoa_criadoEm_idx" ON "pro_labore_muse_pessoal_auditoria"("usuarioId", "pessoa", "criadoEm");
