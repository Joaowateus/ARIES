-- Trava RLS (ERR-LEGADO-002) nas tabelas do cérebro e da fila criadas sem RLS na própria migração
-- (fila_pensamento, consensos, metas, questionamentos, relatórios dos agentes e estudos dos agentes).
-- Mesmo padrão das tabelas do cérebro de 23/12: RLS ligado e sem acesso pela API pública do Supabase.
-- O app conecta como dono das tabelas (Prisma), que não é afetado por RLS sem FORCE: nada muda no sistema.
-- Idempotente: ligar RLS de novo e revogar o que já não existe não falham. Nada é apagado.
-- Rollback (só com ordem do João): ALTER TABLE "<tabela>" DISABLE ROW LEVEL SECURITY; e, se as chaves públicas
-- precisarem voltar, GRANT dos privilégios anteriores a anon/authenticated.
ALTER TABLE "pro_labore_fila_pensamento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_consensos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_metas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_questionamentos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_relatorios_agentes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_cerebro_consultas_agentes" ENABLE ROW LEVEL SECURITY;

-- Os papéis públicos só existem no Supabase; no banco local e no de teste o bloco não faz nada.
DO $$
DECLARE
  papel text;
  tabela text;
BEGIN
  FOREACH papel IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
      FOREACH tabela IN ARRAY ARRAY['pro_labore_fila_pensamento', 'pro_labore_cerebro_consensos', 'pro_labore_cerebro_metas', 'pro_labore_cerebro_questionamentos', 'pro_labore_cerebro_relatorios_agentes', 'pro_labore_cerebro_consultas_agentes'] LOOP
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', tabela, papel);
      END LOOP;
    END IF;
  END LOOP;
END $$;
