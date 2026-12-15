// npm run seed:home-exemplo — cria a "Loja Exemplo (home)" com os dados de exemplo da home de produção.
// Segurança: só roda contra banco LOCAL (localhost/127.0.0.1) e nunca apaga nada. Se a loja já existe,
// só mostra os logins. Para recomeçar do zero, use um banco local novo.
import { prisma } from '../src/lib/prisma'
import { semearHomeExemplo } from '../src/lib/homeProducao/exemplo'

async function main() {
  const url = process.env.DATABASE_URL ?? ''
  let host = ''
  try { host = new URL(url).hostname } catch { /* sem URL válida */ }
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.error(`Recusado: os dados de exemplo só entram em banco local (DATABASE_URL aponta para "${host || 'nada'}").`)
    process.exit(1)
  }
  const existente = await prisma.proLaboreUsuario.findUnique({ where: { email: 'dono.exemplo@aries.local' }, select: { id: true } })
  if (existente) {
    console.log('A Loja Exemplo (home) já existe neste banco; nada foi alterado.')
  } else {
    await semearHomeExemplo(prisma)
    console.log('Loja Exemplo (home) criada.')
  }
  console.log('Logins (senha demo1234):')
  console.log('  dono.exemplo@aries.local     → dono, abre na visão Equipe')
  console.log('  gestor.exemplo@aries.local   → gestor, alterna Eu | Equipe')
  console.log('  paula.exemplo@aries.local    → vendedora do cenário de referência (score ≈ 61)')
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
