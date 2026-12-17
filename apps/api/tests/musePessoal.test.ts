// Ponte Muse pessoal: regras puras de chave, escopo, isolamento e máscara.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  briefingDaPonte, diasValidadeMuse, funilDaPonte, gargalosDaPonte, gerarTokenMuse, hashConfere,
  hashTokenMuse, indicadoresDaPonte, limparEscoposMuse, mascararProfundo, pessoaDaSessaoMuse,
  pessoaSolicitadaConfere, temEscopoMuse, tokenMuseAtivo, tokenMuseValidoFormato,
} from '../src/lib/musePessoal'

test('chave nasce com prefixo ar_muse_, 32 bytes e só o SHA-256 vai ao banco', () => {
  const a = gerarTokenMuse(); const b = gerarTokenMuse()
  assert.match(a.token, /^ar_muse_[A-Za-z0-9_-]{43}$/)
  assert.notEqual(a.token, b.token)
  assert.match(a.tokenHash, /^[0-9a-f]{64}$/)
  assert.equal(a.tokenHash, hashTokenMuse(a.token))
  assert.ok(!a.tokenHash.includes(a.token.slice(8)))
  assert.ok(a.prefixoVisivel.startsWith('ar_muse_') && a.prefixoVisivel.length < 20)
  assert.equal(tokenMuseValidoFormato(a.token), true)
  assert.equal(tokenMuseValidoFormato('ar_muse_curta'), false)
  assert.equal(tokenMuseValidoFormato(a.token + 'x'), false)
  assert.equal(tokenMuseValidoFormato('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura'), false)
})

test('hash confere só com a chave certa; revogada ou expirada não vale', () => {
  const { token, tokenHash } = gerarTokenMuse()
  assert.equal(hashConfere(tokenHash, token), true)
  assert.equal(hashConfere(tokenHash, gerarTokenMuse().token), false)
  assert.equal(hashConfere('lixo', token), false)
  const agora = new Date('2026-12-17T12:00:00Z')
  assert.equal(tokenMuseAtivo({ revogadoEm: null, expiraEm: new Date('2027-01-01T00:00:00Z') }, agora), true)
  assert.equal(tokenMuseAtivo({ revogadoEm: agora, expiraEm: new Date('2027-01-01T00:00:00Z') }, agora), false)
  assert.equal(tokenMuseAtivo({ revogadoEm: null, expiraEm: agora }, agora), false)
})

test('escopos: só conhecidos, sem repetir; validade limitada', () => {
  assert.deepEqual(limparEscoposMuse(['funil', 'briefing', 'funil', 'admin', 'escrever']), ['briefing', 'funil'])
  assert.deepEqual(limparEscoposMuse('briefing'), [])
  assert.deepEqual(limparEscoposMuse([]), [])
  assert.equal(temEscopoMuse(['briefing'], 'briefing'), true)
  assert.equal(temEscopoMuse(['briefing'], 'anotacoes'), false)
  assert.equal(diasValidadeMuse(undefined), 90)
  assert.equal(diasValidadeMuse(30), 30)
  assert.equal(diasValidadeMuse(0), null)
  assert.equal(diasValidadeMuse(366), null)
  assert.equal(diasValidadeMuse(1.5), null)
})

test('isolamento: dono é equipe, vendedor só ele, pedir outra pessoa é negado', () => {
  assert.equal(pessoaDaSessaoMuse({ papel: 'DONO' }), 'EQUIPE')
  assert.equal(pessoaDaSessaoMuse({ papel: 'VENDEDOR', vendedorId: 'v1' }), 'v1')
  assert.equal(pessoaDaSessaoMuse({ papel: 'SUPERVISOR', vendedorId: 'v2' }), 'v2')
  assert.equal(pessoaDaSessaoMuse({ papel: 'SOCIAL_MEDIA' }), null)
  assert.equal(pessoaSolicitadaConfere('v1', undefined), true)
  assert.equal(pessoaSolicitadaConfere('v1', 'v1'), true)
  assert.equal(pessoaSolicitadaConfere('v1', 'v2'), false)
  assert.equal(pessoaSolicitadaConfere('v1', 'EQUIPE'), false)
})

test('máscara profunda esconde CPF, telefone, nascimento, e-mail e R$', () => {
  const r = mascararProfundo({ a: ['CPF 123.456.789-09', { b: 'tel (91) 99999-1234, 02/04/2002, R$ 5.000, a@b.com' }], n: 3 })
  const s = JSON.stringify(r)
  for (const segredo of ['123.456.789-09', '99999-1234', '02/04/2002', '5.000', 'a@b.com']) assert.ok(!s.includes(segredo), segredo)
  assert.equal(r.n, 3)
})

test('briefing da ponte não leva id de lead nem P1', () => {
  const r = briefingDaPonte(
    { dia: '2026-12-17', indice: 70, origem: 'MODELO', relatorio: { resumo: 'Falar de R$ 9.000 com Ana', atencao: ['x'], dica: { titulo: 't', tecnica: 'y' } }, achados: [{ id: 'a1', tipo: 'ERRO', competencia: 'FOLLOW_UP', texto: 'parados' }] },
    [{ tipo: 'FOLLOW_UP', texto: 'Follow-up da proposta de Ana', porque: 'parada', status: 'PENDENTE' }],
  )
  const s = JSON.stringify(r)
  assert.ok(!s.includes('9.000') && !s.includes('a1'))
  assert.equal(r.plano[0].texto, 'Follow-up da proposta de Ana')
})

test('gargalos e indicadores: agregados sem lista de leads e sem R$', () => {
  const fatos = {
    dia: '2026-12-17', carteira: { LEAD: 2, ABORDADO: 3, NEGOCIACAO: 1, PROPOSTA: 1, total: 7 },
    parados: { total: 4, semAbordar: 2, porEstagio: { LEAD: 2 }, lista: [{ id: 'l1', nome: 'Ana Dias' }] },
    whatsapp: { esperandoAgora: 1, esperaMaisAntigaHoras: 5, semResposta: 2, pendentes: [{ nome: 'Ana' }] },
    agenda: { percentual: 50, previstas7d: 4, concluidas7d: 2 }, vendas: { mes: 3, semana: 1, percentualMeta: 40, percentualMesDecorrido: 55 },
    conversao: { leadParaAbordado: 60 }, equipe: [{ vendedorId: 'v9', nome: 'Bia', carteira: 7, parados: 4, indice: 70 }],
  }
  const g = JSON.stringify(gargalosDaPonte(fatos, [{ tipo: 'FORTE', texto: 'bem' }, { tipo: 'ERRO', texto: 'mal' }]))
  assert.ok(!g.includes('Ana Dias') && !g.includes('l1') && !g.includes('v9') && !g.includes('"bem"'))
  const i = indicadoresDaPonte(fatos, 70)
  assert.equal(i.vendasQuantidade.mes, 3)
  assert.ok(!JSON.stringify(i).includes('R$'))
})

test('funil da ponte soma etapas e estágios só em contagens', () => {
  const r = funilDaPonte([
    { etapa: 'LEAD', estagio: 'LEAD', _count: { _all: 2 } },
    { etapa: null, estagio: 'ABORDADO', _count: { _all: 3 } },
    { etapa: 'VENDA', estagio: 'FECHADO', _count: { _all: 1 } },
    { etapa: 'NEGOCIACAO', estagio: 'PERDIDO', _count: { _all: 1 } },
  ])
  assert.equal(r.total, 7); assert.equal(r.abertos, 5); assert.equal(r.semEtapa, 3)
  assert.equal(r.porEtapa.VENDA, 1); assert.equal(r.porEstagio.PERDIDO, 1)
})
