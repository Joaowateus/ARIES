// Dados de exemplo da home: o cenário de referência do pacote sai das FÓRMULAS aplicadas aos registros
// brutos (nenhum número escrito pronto). Score ≈ 61 (atenção), esperado 75, follow-up como pior eixo,
// fila com maioria atrasada, gargalo em Lead→Abordado, percentil anônimo e correlação visíveis.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { Server } from 'http'
import type { AddressInfo } from 'net'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { semearHomeExemplo, type ResultadoExemplo } from '../src/lib/homeProducao/exemplo'
import app from '../src/app'

let temBanco = false
let servidor: Server
let base = ''
let ex: ResultadoExemplo

before(async () => {
  try { await prisma.$queryRaw`SELECT 1 FROM pro_labore_home_config_pessoa LIMIT 1`; temBanco = true } catch { return }
  ex = await semearHomeExemplo(prisma, { sufixo: randomUUID().slice(0, 8) })
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/pro-labore`
})
after(async () => { servidor?.close() })

async function home(papel: 'VENDEDOR' | 'DONO' | 'SUPERVISOR', qs = '') {
  const t = signProLaboreToken({ sub: ex.usuarioId, email: 'x@t.local', nome: 'Teste', papel, ...(papel === 'DONO' ? {} : { vendedorId: papel === 'VENDEDOR' ? ex.paulaId : ex.gestorId }) })
  const r = await fetch(`${base}/home${qs}`, { headers: { authorization: `Bearer ${t}` } })
  return await r.json() as Record<string, any>
}

test('cenário de referência calculado dos dados brutos (vendedora)', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  const c = await home('VENDEDOR')
  const e = c.eixos as Record<string, number | null>
  assert.ok(c.comparativo.score >= 58 && c.comparativo.score <= 64, `score ≈ 61 (veio ${c.comparativo.score})`)
  assert.equal(c.comparativo.faixa, 'ATENCAO'); assert.equal(c.comparativo.esperado, 75)
  const pior = Object.entries(e).filter(([, v]) => v != null).sort((a, b) => (a[1] as number) - (b[1] as number))[0][0]
  assert.equal(pior, 'follow_up', 'follow-up é o pior eixo')
  assert.equal(e.follow_up, 42, '5 no prazo de 12 vencidos')
  assert.equal(e.atividade, 74, '22,1 ações por dia útil contra a meta 30')
  assert.equal(e.organizacao, 56)
  assert.ok(e.resposta! >= 50 && e.resposta! <= 65, `resposta com amostra (veio ${e.resposta})`)
  assert.deepEqual(c.eixos_sem_amostra, [], 'todos os eixos com amostra')
  // Fila: maioria atrasada; carga em alerta.
  const atrasados = c.fila_hoje.filter((f: { origem: string; quando: string }) => f.origem !== 'conversa' && new Date(f.quando).getTime() < Date.now() - 864e5).length
  assert.ok(atrasados > c.fila_hoje.length / 2, `fila com maioria atrasada (${atrasados} de ${c.fila_hoje.length})`)
  assert.equal(c.carga.atrasadas, 18); assert.equal(c.carga.alerta, true)
  // Conversão: gargalo em Lead→Abordado (35% contra 70%).
  assert.deepEqual(c.indicadores.conversao.etapas.map((x: { qtd: number }) => x.qtd), [60, 21, 9, 1])
  assert.equal(c.indicadores.conversao.gargalo, 'Lead→Abordado')
  // Percentil anônimo (6 pessoas), correlação visível e histórico.
  assert.equal(typeof c.comparativo.percentil, 'number')
  assert.ok(!c.indicadores.correlacao.sem_padrao && c.indicadores.correlacao.r <= -0.3, `correlação negativa visível (r ${c.indicadores.correlacao.r})`)
  assert.ok(c.indicadores.tendencia.serie_30d.length >= 20 && c.indicadores.tendencia.projecao_ritmo < 75, 'tendência de queda abaixo do esperado')
  assert.ok(c.indicadores.mudanca_semana.follow_up < 0, 'follow-up caiu na semana')
  assert.match(c.insights[0].texto, /^Follow-up é o eixo que mais segura o score/)
  assert.ok(c.indicadores.risco_resumo.alto >= 2, 'negociações de valor alto paradas em risco alto')
  // Vendedora não recebe equipe nem valores.
  assert.equal(c.equipe, undefined)
  assert.ok(!/valorNegociacao|faturamento/.test(JSON.stringify(c)))
})

test('cenário: gestor vê a equipe de 6 pessoas e o dono abre direto na equipe', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  const g = await home('SUPERVISOR', '?visao=equipe')
  assert.equal(g.equipe.pessoas.length, 6)
  const semDados = g.equipe.pessoas.filter((p: { score: number | null }) => p.score == null).map((p: { nome: string }) => p.nome)
  assert.deepEqual(semDados, ['Gustavo Gestor'], 'gestor sem carteira = sem dados (nunca zero); os 5 vendedores com score')
  assert.equal((await home('DONO')).sem_producao_propria, true)
})
