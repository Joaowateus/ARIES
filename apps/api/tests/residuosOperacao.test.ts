// Resíduos de operação (22/12/2026): cortes de expiração, flag,
// diagnóstico do 403-vínculo e trava RLS em migration. Só regras puras
// + script em fixture temporária; nenhum banco, nenhuma mensagem.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  analisarMigrationRls, avaliarVinculoNumeroDono, classificarClaim,
  classificarLigacaoSinal, cortesResiduos, residuosExpiracaoAtiva,
} from '../src/lib/residuosOperacaoRegras'

const AGORA = new Date('2026-12-22T22:42:00Z')
const minAtras = (m: number) => new Date(AGORA.getTime() - m * 60_000)

test('flag: desligada por padrão, só 1/true/sim/on liga', () => {
  assert.equal(residuosExpiracaoAtiva({}), false)
  assert.equal(residuosExpiracaoAtiva({ RESIDUOS_EXPIRACAO_ATIVA: '0' }), false)
  assert.equal(residuosExpiracaoAtiva({ RESIDUOS_EXPIRACAO_ATIVA: '1' }), true)
})

test('claim: só REIVINDICADA vencida há mais de 1h expira', () => {
  assert.equal(classificarClaim({ status: 'REIVINDICADA', expiraEm: minAtras(61) }, AGORA), 'EXPIRAR_CLAIM')
  assert.equal(classificarClaim({ status: 'REIVINDICADA', expiraEm: minAtras(59) }, AGORA), 'MANTER')
  assert.equal(classificarClaim({ status: 'ENVIADA', expiraEm: minAtras(9999) }, AGORA), 'MANTER')
  assert.equal(classificarClaim({ status: 'REIVINDICADA', expiraEm: null }, AGORA), 'MANTER')
})

test('ligação: PENDENTE_MOTOR >30min expira; OFERTADA legada só conta', () => {
  assert.equal(classificarLigacaoSinal({ estado: 'PENDENTE_MOTOR', criadoEm: minAtras(31) }, AGORA), 'EXPIRAR_PENDENTE_MOTOR')
  assert.equal(classificarLigacaoSinal({ estado: 'PENDENTE_MOTOR', criadoEm: minAtras(5) }, AGORA), 'MANTER')
  assert.equal(classificarLigacaoSinal({ estado: 'OFERTADA', criadoEm: minAtras(99999) }, AGORA), 'SO_CONTAR_OFERTADA_LEGADA')
  assert.equal(classificarLigacaoSinal({ estado: 'TOCANDO', criadoEm: minAtras(99999) }, AGORA), 'MANTER')
})

test('cortes são relativos ao agora injetado (determinístico)', () => {
  const c = cortesResiduos(AGORA)
  assert.equal(c.claimExpiraEmAntesDe.toISOString(), '2026-12-22T21:42:00.000Z')
  assert.equal(c.pendenteMotorCriadoAntesDe.toISOString(), '2026-12-22T22:12:00.000Z')
})

test('403-vínculo: papel DONO ou mesmo e-mail; cadastro atual = SEM_VINCULO', () => {
  assert.equal(avaliarVinculoNumeroDono({ papel: 'DONO', emailVendedor: 'a@x', emailDono: 'b@x' }).ok, true)
  assert.equal(avaliarVinculoNumeroDono({ papel: 'VENDEDOR', emailVendedor: 'Dono@X', emailDono: 'dono@x' }).motivo, 'MESMO_EMAIL')
  // Estado provado em 22/12/2026 p/ o número do João: VENDEDOR + e-mail diverso.
  const atual = avaliarVinculoNumeroDono({ papel: 'VENDEDOR', emailVendedor: 'v@x', emailDono: 'dono@x' })
  assert.deepEqual([atual.ok, atual.motivo, atual.emailConfere], [false, 'SEM_VINCULO', false])
  assert.equal(avaliarVinculoNumeroDono({ papel: null, emailVendedor: null, emailDono: 'dono@x' }).ok, false)
})

test('trava RLS: tabela nova sem RLS na mesma migration é achado', () => {
  const sem = 'CREATE TABLE IF NOT EXISTS "nova" ("id" TEXT);'
  assert.deepEqual(analisarMigrationRls('20261223000000_x', sem), [{ tabela: 'nova', problema: 'CREATE_TABLE_SEM_RLS' }])
  const com = sem + '\nALTER TABLE "nova" ENABLE ROW LEVEL SECURITY;'
  assert.deepEqual(analisarMigrationRls('20261223000000_x', com), [])
  // Nome na baseline (migration que já existia, mesmo com data futura
  // fictícia tipo 20270109) não trava o passado.
  assert.deepEqual(
    analisarMigrationRls('20270109120000_claim_motor_v28', sem, new Set(['20270109120000_claim_motor_v28'])),
    [],
  )
  // Schema qualificado também é reconhecido dos dois lados.
  assert.deepEqual(analisarMigrationRls('20261223000000_x',
    'CREATE TABLE public."nova" ("id" TEXT); ALTER TABLE public."nova" ENABLE ROW LEVEL SECURITY;'), [])
})

test('script verificar-rls-migrations: limpo=0, achado=1 (fixture)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rls-mig-'))
  const mig = join(dir, '20261223000000_teste')
  mkdirSync(mig)
  const script = join(__dirname, '..', 'scripts', 'verificar-rls-migrations.mjs')
  writeFileSync(join(mig, 'migration.sql'),
    'CREATE TABLE "t1" ("id" TEXT);\nALTER TABLE "t1" ENABLE ROW LEVEL SECURITY;\n')
  execFileSync('node', [script, dir]) // não lança = saída 0
  writeFileSync(join(mig, 'migration.sql'), 'CREATE TABLE "t2" ("id" TEXT);\n')
  assert.throws(() => execFileSync('node', [script, dir], { stdio: 'pipe' }))
})

// ---------- ERR-2026-12-22-025: torneira da Central ----------
import {
  centralAutoLogConcluidoAtivo, statusMensagemCentralRespostaAutomatica,
} from '../src/lib/centralAutoLogRegras'
import { cronResiduosAutorizado, dryRunExplicito } from '../src/lib/residuosOperacaoRegras'

test('torneira: ENVIADA com flag nasce CONCLUIDA (não aumenta PENDENTE)', () => {
  const env = { CENTRAL_AUTO_LOG_CONCLUIDO: '1' }
  assert.equal(statusMensagemCentralRespostaAutomatica('ENVIADA', env), 'CONCLUIDA')
})

test('torneira: desfecho que exige atenção segue PENDENTE mesmo com flag', () => {
  const env = { CENTRAL_AUTO_LOG_CONCLUIDO: '1' }
  for (const estado of ['ESCALADA', 'FALHA', 'BLOQUEADA', 'POLITICA'] as const) {
    assert.equal(statusMensagemCentralRespostaAutomatica(estado, env), 'PENDENTE', estado)
  }
})

test('torneira: flag desligada = comportamento anterior (rollback)', () => {
  assert.equal(centralAutoLogConcluidoAtivo({}), false)
  assert.equal(centralAutoLogConcluidoAtivo({ CENTRAL_AUTO_LOG_CONCLUIDO: '0' }), false)
  assert.equal(statusMensagemCentralRespostaAutomatica('ENVIADA', {}), 'PENDENTE')
  assert.equal(
    statusMensagemCentralRespostaAutomatica('ENVIADA', { CENTRAL_AUTO_LOG_CONCLUIDO: '0' }),
    'PENDENTE',
  )
})

test('cron resíduos: segredo confere, errado/curto/ausente fecha', () => {
  const env = { SOCIAL_MEDIA_CRON_SECRET: 'segredo-de-teste-123456' }
  assert.equal(cronResiduosAutorizado('segredo-de-teste-123456', env), true)
  assert.equal(cronResiduosAutorizado('segredo-de-teste-123457', env), false)
  assert.equal(cronResiduosAutorizado(undefined, env), false)
  assert.equal(cronResiduosAutorizado('curto', { SOCIAL_MEDIA_CRON_SECRET: 'curto' }), false)
  assert.equal(cronResiduosAutorizado('qualquer-coisa-123456', {}), false)
})

test('dryRun: só valor explícito reconhecido sai do padrão', () => {
  assert.equal(dryRunExplicito(false), false)
  assert.equal(dryRunExplicito('false'), false)
  assert.equal(dryRunExplicito(true), true)
  assert.equal(dryRunExplicito('1'), true)
  assert.equal(dryRunExplicito(undefined), null)
  assert.equal(dryRunExplicito('sim'), null)
})
