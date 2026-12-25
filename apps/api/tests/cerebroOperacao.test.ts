// Segundo Cérebro · conhecimento da operação (25/12): jornada, métricas, fluxos de atendimento, crédito,
// metas do funil, decisões do Daily e respostas do Social Media entram na memória esperando o João; o centro
// lê tudo agrupado e o dono aprova por grupo. Puro + banco (DATABASE_URL; sem banco a parte de banco é pulada).
// Cria uma loja nova; nada é apagado, nenhuma mensagem sai.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import { join } from 'path'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { FICHAS_PADRAO } from '../src/lib/metricas'
import { ETAPAS } from '../src/lib/etapasJornada'
import { FLUXOS_PADRAO, REGRAS_FLUXOS_PADRAO } from '../src/lib/fluxosAtendimentoPadrao'
import { FICHAS_OPERACAO, areaDaChave, semReais } from '../src/lib/cerebroOperacao'
import { deOperacao, sincronizarConta } from '../src/lib/cerebroMemoria'
import app from '../src/app'

test('os fluxos da API são cópia idêntica da leitura da equipe (uma fonte, sem divergência)', () => {
  const web = readFileSync(join(__dirname, '../../web/lib/fluxosAtendimentoPadrao.ts'), 'utf8')
  const api = readFileSync(join(__dirname, '../src/lib/fluxosAtendimentoPadrao.ts'), 'utf8')
  assert.equal(api, web, 'mudou um, mude o outro (cp apps/web/lib/fluxosAtendimentoPadrao.ts apps/api/src/lib/)')
})

test('catálogo da operação: jornada inteira, dicionário inteiro, todos os fluxos e regras, chaves únicas, sem R$', () => {
  const chaves = FICHAS_OPERACAO.map(f => f.chave)
  assert.equal(new Set(chaves).size, chaves.length)
  for (const f of FICHAS_OPERACAO) assert.equal(areaDaChave(f.chave), f.area, f.chave)
  for (const e of ETAPAS) assert.ok(chaves.includes(`jornada-etapa-${e.toLowerCase()}`), e)
  assert.equal(FICHAS_OPERACAO.filter(f => f.area === 'METRICAS').length, FICHAS_PADRAO.length)
  assert.equal(FICHAS_OPERACAO.filter(f => /^atendimento-regra-/.test(f.chave)).length, REGRAS_FLUXOS_PADRAO.length)
  assert.equal(FICHAS_OPERACAO.filter(f => /^atendimento-fluxo-/.test(f.chave)).length, FLUXOS_PADRAO.length)
  assert.ok(FICHAS_OPERACAO.some(f => f.area === 'CREDITO'))
  // P1: nenhum valor em reais entra no cérebro.
  for (const f of FICHAS_OPERACAO) assert.ok(!/R\$\s*\*?\s*\d/.test(f.enunciado + f.explicacao), f.chave)
  assert.equal(semReais('Pop *R$ 596*/mês e R$ 5.000'), 'Pop ‹valor em R$›/mês e ‹valor em R$›')
  // Métrica que a equipe não vê nas telas fica só com o dono no cérebro.
  assert.equal(FICHAS_OPERACAO.find(f => f.chave === 'metricas-custo-por-lead')?.visivel, 'DONO')
  assert.equal(FICHAS_OPERACAO.find(f => f.chave === 'metricas-leads-novos')?.visivel, 'EQUIPE')
})

test('ficha da operação nasce Recebida, com onde vive e a mesma visibilidade das telas', () => {
  const etapa = deOperacao(FICHAS_OPERACAO.find(f => f.chave === 'jornada-etapa-mql')!)
  assert.equal(etapa.estado, 'RECEBIDA'); assert.equal(etapa.tipo, 'FATO'); assert.equal(etapa.escopo, 'EMPRESA'); assert.equal(etapa.confianca, 0.4)
  assert.match(etapa.explicacao ?? '', /Onde vive: lib\/etapasJornada\.ts/)
  assert.match(etapa.explicacao ?? '', /Não autorizou a análise → Reativação · interesse não convertido/)
  const fat = deOperacao(FICHAS_OPERACAO.find(f => f.chave === 'metricas-custo-por-lead')!)
  assert.equal(fat.visibilidade, 'PRIVADO'); assert.equal(fat.papelAutor, 'DONO')
  const fluxo = deOperacao(FICHAS_OPERACAO.find(f => f.chave === 'atendimento-fluxo-1')!)
  assert.equal(fluxo.tipo, 'ENSINAMENTO'); assert.match(fluxo.explicacao ?? '', /Mensagem 1:/)
})

// ---------- Com banco ----------
let temBanco = false
let servidor: Server
let base = ''
const loja = { id: '', ana: '' }

before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Operação', email: `operacao-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  await prisma.metaFunilProLabore.create({ data: { usuarioId: u.id, etapa: 'ABORDADO', metaPct: 0.6, tipoMeta: 'MINIMO' } })
  await prisma.metaFunilProLabore.create({ data: { usuarioId: u.id, etapa: 'LEAD', metaPct: 0, metaCusto: 35, tipoMeta: 'MAXIMO_CUSTO' } })
  await prisma.dailyDecisao.create({ data: { usuarioId: u.id, reuniaoId: 'r1', bloco: 'Funil', texto: 'Responder todo lead do anúncio em até 5 minutos; entrada a partir de R$ 1.500', prazo: new Date('2027-01-10T12:00:00Z'), prioridade: 'ALTA' } })
  await prisma.smRespostaRapida.create({ data: { usuarioId: u.id, titulo: 'Preço', texto: 'Chama no WhatsApp que a gente te passa as condições.' } })
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, vendedorId: string | null, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token(vendedorId)}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}

test('ingestão: catálogo + metas, Daily e respostas da conta entram esperando o João; R$ fica fora', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  await sincronizarConta(loja.id)
  const linhas = await prisma.cerebroAfirmacao.findMany({ where: { usuarioId: loja.id, origemTabela: 'cerebro_operacao' } })
  assert.equal(linhas.length, FICHAS_OPERACAO.length + 4)
  assert.ok(linhas.every(l => l.estado === 'RECEBIDA'))
  const daily = linhas.find(l => l.origemId.startsWith('decisoes-daily-'))!
  assert.match(daily.enunciado, /‹valor em R\$›/); assert.ok(!/1\.500/.test(daily.enunciado))
  assert.equal(daily.tipo, 'DECISAO')
  const custo = linhas.find(l => l.origemId === 'metas-funil-lead')!
  assert.ok(!/35/.test(custo.enunciado + (custo.explicacao ?? '')), 'teto de custo em R$ não entra')
  assert.match(linhas.find(l => l.origemId === 'metas-funil-abordado')!.enunciado, /conversão mínima de 60%/)
  const resposta = linhas.find(l => l.origemId.startsWith('social-resposta-'))!
  assert.equal(resposta.visibilidade, 'PAPEL'); assert.equal(resposta.papelAutor, 'SOCIAL_MEDIA')
  // Sincronia de novo não duplica nada.
  assert.equal((await sincronizarConta(loja.id)).criadas, 0)
})

test('centro: todo o conhecimento agrupado; vendedor não vê o que espera aprovação; o dono aprova por grupo e a aprovação sobrevive', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const r = await pessoa('GET', '/cerebro/conhecimento', null)
  assert.equal(r.status, 200)
  const c = r.corpo
  assert.equal(c.operacao.areas, 7)
  assert.ok(c.grupos.some((g: any) => g.chave === 'fonte:cerebro_metodologia_use'))
  assert.ok(c.grupos.some((g: any) => g.chave === 'fonte:cerebro_conhecimento_externo'))
  const jornada = c.grupos.find((g: any) => g.chave === 'operacao:JORNADA')
  assert.equal(jornada.aguardando, jornada.total); assert.ok(jornada.itens.every((i: any) => i.podeAprovar))
  assert.ok(c.faltando.some((f: string) => /Seções 1 a 8/.test(f)))
  // Vendedor: nada pendente aparece, nem aprova.
  const v = await pessoa('GET', '/cerebro/conhecimento', loja.ana)
  assert.equal(v.status, 200); assert.equal(v.corpo.total, 0); assert.equal(v.corpo.podeAprovar, false)
  assert.equal((await pessoa('POST', '/cerebro/conhecimento/aprovar-grupo', loja.ana, { grupo: 'operacao:METRICAS' })).status, 403)
  assert.equal((await pessoa('POST', '/cerebro/conhecimento/aprovar-grupo', null, { grupo: 'fonte:pro_labore_notas' })).status, 400, 'o que se aprova na origem não entra em lote')
  // Dono aprova as métricas de uma vez: cada ficha ganha versão.
  const ok = await pessoa('POST', '/cerebro/conhecimento/aprovar-grupo', null, { grupo: 'operacao:METRICAS' })
  assert.equal(ok.status, 200); assert.equal(ok.corpo.aprovadas, FICHAS_PADRAO.length)
  const metricas = await prisma.cerebroAfirmacao.findMany({ where: { usuarioId: loja.id, origemTabela: 'cerebro_operacao', origemId: { startsWith: 'metricas-' } }, select: { estado: true, versao: true } })
  assert.ok(metricas.every(m => m.estado === 'APROVADA' && m.versao === 2))
  await sincronizarConta(loja.id)
  assert.equal(await prisma.cerebroAfirmacao.count({ where: { usuarioId: loja.id, origemTabela: 'cerebro_operacao', origemId: { startsWith: 'metricas-' }, estado: 'APROVADA' } }), FICHAS_PADRAO.length)
  // Depois de aprovada, o vendedor vê as métricas da equipe, mas não o custo por lead (só dono e tráfego).
  const v2 = await pessoa('GET', '/cerebro/conhecimento', loja.ana)
  const vm = v2.corpo.grupos.find((g: any) => g.chave === 'operacao:METRICAS')
  assert.ok(vm.itens.some((i: any) => /^Leads novos/.test(i.enunciado)))
  assert.ok(!vm.itens.some((i: any) => /^Custo por lead/.test(i.enunciado)))
  // A jornada continua esperando (aprovação é por grupo, não vaza).
  assert.equal(await prisma.cerebroAfirmacao.count({ where: { usuarioId: loja.id, origemId: { startsWith: 'jornada-' }, estado: 'RECEBIDA' } }), FICHAS_OPERACAO.filter(f => f.area === 'JORNADA').length)
})
