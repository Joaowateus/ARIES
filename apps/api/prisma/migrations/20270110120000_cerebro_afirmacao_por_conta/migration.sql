-- Segundo Cérebro: a origem de uma afirmação é única POR CONTA, não no sistema inteiro.
-- Fichas que o próprio Cérebro origina (conhecimento externo e metodologia USE) têm a mesma chave em todas as
-- contas; com o índice antigo só a primeira conta as recebia e a sincronia das outras parava nelas.
-- Só índice: nenhum dado muda. O novo é criado antes de o antigo sair (as linhas atuais já o satisfazem).
CREATE UNIQUE INDEX "pro_labore_cerebro_afirmacoes_usuarioId_origemTabela_origem_key" ON "pro_labore_cerebro_afirmacoes"("usuarioId", "origemTabela", "origemId");
DROP INDEX "pro_labore_cerebro_afirmacoes_origemTabela_origemId_key";
