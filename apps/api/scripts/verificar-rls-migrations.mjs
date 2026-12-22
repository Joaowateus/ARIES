#!/usr/bin/env node
// Trava RLS (ERR-LEGADO-002, 22/12/2026): migration NOVA que cria tabela
// sem ENABLE ROW LEVEL SECURITY na mesma migration falha aqui, antes do
// deploy. "Nova" = fora da baseline nominal ao lado deste script
// (rls-migrations-baseline.txt): os nomes do repo são sequência fictícia
// que avança p/ o futuro, corte por data não separa passado de futuro.
// Uso: node scripts/verificar-rls-migrations.mjs [dirMigrations]
// Saída 0 = limpo; 1 = achado (lista tabela+migration); 2 = erro de uso.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = process.argv[2] ?? new URL('../prisma/migrations', import.meta.url).pathname
if (!existsSync(dir)) { console.error(`dir de migrations não encontrado: ${dir}`); process.exit(2) }
const baselinePath = join(dirname(fileURLToPath(import.meta.url)), 'rls-migrations-baseline.txt')
const baseline = new Set(
  existsSync(baselinePath)
    ? readFileSync(baselinePath, 'utf8').split('\n').map(s => s.trim()).filter(Boolean)
    : [],
)

let achados = 0
for (const nome of readdirSync(dir).sort()) {
  if (baseline.has(nome)) continue
  const arquivo = join(dir, nome, 'migration.sql')
  if (!existsSync(arquivo)) continue
  const sql = readFileSync(arquivo, 'utf8')
  const criadas = [...sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\.)?"?([A-Za-z0-9_]+)"?/gi)].map(m => m[1])
  const comRls = new Set(
    [...sql.matchAll(/ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:"?public"?\.)?"?([A-Za-z0-9_]+)"?\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi)].map(m => m[1]),
  )
  for (const tabela of criadas) {
    if (!comRls.has(tabela)) {
      achados++
      console.error(`RLS FALTANDO: ${nome} cria "${tabela}" sem ENABLE ROW LEVEL SECURITY na mesma migration`)
    }
  }
}
console.log(achados ? `verificar-rls-migrations: ${achados} achado(s)` : 'verificar-rls-migrations: limpo')
process.exit(achados ? 1 : 0)
