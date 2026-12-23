// Segundo Cérebro · Fase 1 — regras puras da memória única (sem banco).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deAprendizado, deAssistente, deDoutrina, deNota, hashDe, podeVerAfirmacao } from '../src/lib/cerebroMemoria'

const base = { id: 'k1', tipo: 'OBJECAO', titulo: 'Achei caro', resposta: null, rascunho: null, rascunhoOrigem: null, status: 'PARA_REVISAR', origem: 'APRENDIDO', usos: 0, avancos: 0, aprovadoPor: null, aprovadoEm: null, validadeAte: null, palavrasChave: ['caro'], criadoPor: null }

test('assistente: pendente aprendido = experiência recebida, confiança 0,30', () => {
  const d = deAssistente(base)
  assert.equal(d.tipo, 'EXPERIENCIA'); assert.equal(d.estado, 'RECEBIDA'); assert.equal(d.confianca, 0.3)
  assert.equal(d.enunciado, 'Objeção: Achei caro'); assert.equal(d.nucleo, '03')
})
test('assistente: ativo sem 10 usos = ensinamento distribuído, 0,60', () => {
  const d = deAssistente({ ...base, status: 'ATIVO', resposta: 'Temos parcela que cabe.', usos: 4, avancos: 3 })
  assert.equal(d.tipo, 'ENSINAMENTO'); assert.equal(d.estado, 'DISTRIBUIDA'); assert.equal(d.confianca, 0.6)
  assert.match(d.explicacao ?? '', /^Resposta aprovada:/)
})
test('assistente: com 10+ usos a confiança vem do resultado medido', () => {
  const d = deAssistente({ ...base, status: 'ATIVO', usos: 20, avancos: 5 })
  assert.equal(d.confianca, 0.63) // 0,5 + 0,5 × 5/20
  assert.match(d.confiancaMotivo, /5 de 20 usos/)
})
test('assistente: arquivado fica sem confiança', () => {
  const d = deAssistente({ ...base, status: 'ARQUIVADO' })
  assert.equal(d.estado, 'ARQUIVADA'); assert.equal(d.confianca, null)
})

const ap = { id: 'a1', titulo: 'Cliente de 125 decide pela parcela', conteudo: 'texto', categoria: 'OBJECAO', autorPessoa: 'v1', autorPapel: 'VENDEDOR', visibilidade: 'PAPEL', status: 'APROVADO', aprovadoPorPessoa: 'EQUIPE', aprovadoEm: new Date('2026-12-20'), palavrasChave: [] }
test('aprendizado: do vendedor aprovado = experiência distribuída 0,50; do dono = ensinamento 0,70', () => {
  const v = deAprendizado(ap)
  assert.equal(v.tipo, 'EXPERIENCIA'); assert.equal(v.estado, 'DISTRIBUIDA'); assert.equal(v.confianca, 0.5); assert.equal(v.visibilidade, 'PAPEL')
  const d = deAprendizado({ ...ap, autorPapel: 'DONO', autorPessoa: 'EQUIPE' })
  assert.equal(d.tipo, 'ENSINAMENTO'); assert.equal(d.confianca, 0.7)
})

test('doutrina: decisão sem confiança numérica; versão inativa arquivada', () => {
  const d = deDoutrina({ id: 'd1', versao: 3, titulo: 'Regras', regras: 'r', diretrizes: '', informacoes: 'i', ativa: true, criadoEm: new Date() })
  assert.equal(d.tipo, 'DECISAO'); assert.equal(d.confianca, null); assert.equal(d.estado, 'DISTRIBUIDA')
  assert.ok(!(d.explicacao ?? '').includes('Diretrizes'))
  assert.equal(deDoutrina({ id: 'd0', versao: 2, titulo: 'x', regras: 'r', diretrizes: '', informacoes: '', ativa: false, criadoEm: new Date() }).estado, 'ARQUIVADA')
})

test('nota do dono: ideia = hipótese privada; aprendizado = ensinamento', () => {
  const i = deNota({ id: 'n1', titulo: null, conteudo: 'Testar consórcio no primeiro contato\nmais', categoria: 'IDEIA', criadoEm: new Date() })
  assert.equal(i.tipo, 'HIPOTESE'); assert.equal(i.visibilidade, 'PRIVADO'); assert.equal(i.enunciado, 'Testar consórcio no primeiro contato')
  assert.equal(deNota({ id: 'n2', titulo: 'T', conteudo: 'c', categoria: 'APRENDIZADO', criadoEm: new Date() }).tipo, 'ENSINAMENTO')
})

test('hash muda quando o conteúdo ou o estado mudam, e só então', () => {
  const a = deAssistente(base)
  assert.equal(hashDe(a), hashDe(deAssistente(base)))
  assert.notEqual(hashDe(a), hashDe(deAssistente({ ...base, titulo: 'Achei muito caro' })))
  assert.notEqual(hashDe(a), hashDe(deAssistente({ ...base, status: 'ATIVO' })))
})

test('permissão: mesma regra dos aprendizados da Central Ultron', () => {
  const aprovadaPapel = { visibilidade: 'PAPEL', papelAutor: 'VENDEDOR', pessoaAutor: 'v1', estado: 'DISTRIBUIDA' }
  assert.equal(podeVerAfirmacao('VENDEDOR', 'v2', aprovadaPapel), true)
  assert.equal(podeVerAfirmacao('SOCIAL_MEDIA', 's1', aprovadaPapel), false)
  const pendente = { visibilidade: 'EQUIPE', papelAutor: null, pessoaAutor: null, estado: 'RECEBIDA' }
  assert.equal(podeVerAfirmacao('VENDEDOR', 'v2', pendente), false)
  assert.equal(podeVerAfirmacao('SUPERVISOR', 's', pendente), true)
  const privadaDoDono = { visibilidade: 'PRIVADO', papelAutor: 'DONO', pessoaAutor: 'EQUIPE', estado: 'RECEBIDA' }
  assert.equal(podeVerAfirmacao('SUPERVISOR', 's', privadaDoDono), false)
  assert.equal(podeVerAfirmacao('DONO', 'EQUIPE', privadaDoDono), true)
  assert.equal(podeVerAfirmacao('VENDEDOR', 'v1', { ...pendente, pessoaAutor: 'v1' }), true) // o autor vê o próprio
})

// ---------- Fase 2: conhecimento externo ----------
import { deExterna, palavrasDaBusca, referenciaDe } from '../src/lib/cerebroMemoria'
import { FICHAS_EXTERNAS, RELACOES_EXTERNAS } from '../src/lib/cerebroExterno'

test('catálogo: chaves únicas e relações apontando para fichas que existem', () => {
  const chaves = FICHAS_EXTERNAS.map(f => f.chave)
  assert.equal(new Set(chaves).size, chaves.length)
  for (const r of RELACOES_EXTERNAS) { assert.ok(chaves.includes(r.de), r.de); assert.ok(chaves.includes(r.para), r.para) }
})
test('catálogo: cobre os 15 autores e os 12 métodos da arquitetura', () => {
  const texto = FICHAS_EXTERNAS.map(f => `${f.autor} ${f.metodos.join(' ')} ${f.obra}`).join(' | ').toLowerCase()
  for (const a of ['kotler', 'dunford', 'christensen', 'hormozi', 'schwartz', 'ogilvy', 'brunson', 'ross', 'rackham', 'holmes', 'roberge', 'blount', 'abraham', 'reichheld', 'moore']) assert.ok(texto.includes(a), a)
  for (const m of ['jobs to be done', 'spin', 'predictable revenue', 'meddpicc', 'revops', 'inbound', 'outbound', 'customer success', 'engenharia de ofertas', 'unit economics', 'bpm', 'lean', 'six sigma', 'bi e analytics']) assert.ok(texto.includes(m), m)
})
test('ficha externa: nasce recebida, universal, com hipótese e proveniência honesta', () => {
  const f = FICHAS_EXTERNAS.find(x => x.chave === 'rackham-spin-selling')!
  const d = deExterna(f)
  assert.equal(d.tipo, 'EXTERNO'); assert.equal(d.escopo, 'UNIVERSAL'); assert.equal(d.estado, 'RECEBIDA'); assert.equal(d.confianca, 0.3)
  assert.equal(d.autor, referenciaDe(f)); assert.match(d.autor ?? '', /Rackham.*1988/)
  assert.match(d.explicacao ?? '', /Hipótese:/); assert.match(d.explicacao ?? '', /sem conferência/)
  for (const x of FICHAS_EXTERNAS) assert.ok(x.hipoteseMM.startsWith('Hipótese:'), x.chave)
  const revops = deExterna(FICHAS_EXTERNAS.find(x => x.chave === 'revops')!)
  assert.equal(revops.confianca, 0.2) // conceito de mercado sem obra única
})
test('busca: tira palavras vazias e aceita várias palavras', () => {
  assert.deepEqual(palavrasDaBusca('o que o SPIN diz sobre implicação'), ['spin', 'implicação'])
  assert.deepEqual(palavrasDaBusca('de'), ['de'])
})
