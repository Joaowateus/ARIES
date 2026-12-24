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

// ---------- Fase 3: ensinamentos do João ----------
import { classificar, detectarConflitos, estadoDoEnsino } from '../src/lib/cerebroEnsinamentos'

test('classificação por regras: decisão, preferência, hipótese, ensinamento', () => {
  assert.equal(classificar('A partir de hoje o cupom tanque cheio vale por 10 dias').tipo, 'DECISAO')
  assert.equal(classificar('Prefiro textos curtos nos posts do Instagram').tipo, 'PREFERENCIA')
  assert.equal(classificar('Acho que oferecer consórcio no primeiro contato aumenta visitas').tipo, 'HIPOTESE')
  const e = classificar('Cliente de 125 cilindradas normalmente decide pela parcela, não pelo preço')
  assert.equal(e.tipo, 'ENSINAMENTO'); assert.equal(e.certeza, 'ALTA'); assert.equal(e.pergunta, null)
})
test('classificação: sem sinal ou com sinais misturados, pergunta em vez de decidir', () => {
  const nada = classificar('Moto vermelha na vitrine da frente')
  assert.equal(nada.certeza, 'BAIXA'); assert.ok(nada.pergunta)
  const misto = classificar('Acho que a partir de hoje o prazo de entrega é de 3 dias')
  assert.equal(misto.certeza, 'BAIXA'); assert.equal(misto.tipo, 'DECISAO'); assert.match(misto.pergunta ?? '', /decisão/)
})
const memoria = [
  { id: 'a1', enunciado: 'Cupom tanque cheio vale 7 dias', fonteNome: 'Doutrina ARIES' },
  { id: 'a2', enunciado: 'Sempre oferecer consórcio no primeiro contato com o cliente', fonteNome: 'Ensinamentos do João' },
  { id: 'a3', enunciado: 'Responder o cliente em até 15 minutos', fonteNome: 'Aprendizados da Central Ultron' },
]
test('contradição plantada: números diferentes no mesmo assunto', () => {
  const r = detectarConflitos('Cupom tanque cheio vale 10 dias', memoria)
  assert.equal(r.conflitos.length, 1); assert.equal(r.conflitos[0].id, 'a1'); assert.match(r.conflitos[0].motivo, /10 × 7/)
})
test('contradição plantada: um diz que sim, o outro que não', () => {
  const r = detectarConflitos('Nunca oferecer consórcio no primeiro contato', memoria)
  assert.equal(r.conflitos.length, 1); assert.equal(r.conflitos[0].id, 'a2')
})
test('mesmo assunto sem oposição é relacionado, não conflito; assunto diferente fica de fora', () => {
  const r = detectarConflitos('Oferecer consórcio logo no primeiro contato', memoria)
  assert.equal(r.conflitos.length, 0); assert.deepEqual(r.relacionadas.map(x => x.id), ['a2'])
  assert.deepEqual(detectarConflitos('Revisão da moto a cada 3000 km', memoria), { conflitos: [], relacionadas: [] })
})
test('estado pelo tipo: dono aprova o que ensina; hipótese precisa de teste; conflito espera', () => {
  assert.deepEqual(estadoDoEnsino('ENSINAMENTO', null).estado, 'APROVADA')
  assert.equal(estadoDoEnsino('DECISAO', null).confianca, null)
  assert.equal(estadoDoEnsino('PREFERENCIA', null).estado, 'APROVADA')
  assert.equal(estadoDoEnsino('HIPOTESE', null).estado, 'HIPOTESE')
  const p = estadoDoEnsino('DECISAO', 'conflito com 1 afirmação da memória.')
  assert.equal(p.estado, 'RECEBIDA'); assert.match(p.motivo, /Aguardando confirmação/)
})

// ---------- Fase 4: episódios ----------
import { resultadoDoAvanco, resultadoDaRecomendacao } from '../src/lib/cerebroEpisodios'

const D = (s: string) => new Date(s)
test('resultado do Assistente: avançou em até 3 dias a partir da etapa em que estava', () => {
  const h = [{ estagioNovo: 'LEAD', criadoEm: D('2026-12-01T10:00:00Z') }, { estagioNovo: 'ABORDADO', criadoEm: D('2026-12-01T11:00:00Z') }, { estagioNovo: 'NEGOCIACAO', criadoEm: D('2026-12-03T09:00:00Z') }]
  assert.equal(resultadoDoAvanco(h, D('2026-12-01T12:00:00Z'), D('2026-12-10T00:00:00Z'), true), 'AVANCOU')
})
test('resultado do Assistente: Lead → Abordado não conta como avanço', () => {
  const h = [{ estagioNovo: 'LEAD', criadoEm: D('2026-12-01T10:00:00Z') }, { estagioNovo: 'ABORDADO', criadoEm: D('2026-12-01T13:00:00Z') }]
  assert.equal(resultadoDoAvanco(h, D('2026-12-01T12:00:00Z'), D('2026-12-10T00:00:00Z'), true), 'NAO_AVANCOU')
})
test('resultado do Assistente: avanço depois de 3 dias não conta; antes do prazo fica aguardando', () => {
  const h = [{ estagioNovo: 'ABORDADO', criadoEm: D('2026-12-01T10:00:00Z') }, { estagioNovo: 'NEGOCIACAO', criadoEm: D('2026-12-06T10:00:00Z') }]
  assert.equal(resultadoDoAvanco(h, D('2026-12-01T12:00:00Z'), D('2026-12-10T00:00:00Z'), true), 'NAO_AVANCOU')
  assert.equal(resultadoDoAvanco([], D('2026-12-09T12:00:00Z'), D('2026-12-10T00:00:00Z'), true), 'AGUARDANDO')
  assert.equal(resultadoDoAvanco([], D('2026-12-01T12:00:00Z'), D('2026-12-10T00:00:00Z'), false), 'SEM_LEAD')
})
test('resultado do Assistente: já estava em negociação; só proposta ou fechamento contam', () => {
  const h = [{ estagioNovo: 'NEGOCIACAO', criadoEm: D('2026-12-01T08:00:00Z') }, { estagioNovo: 'NEGOCIACAO', criadoEm: D('2026-12-02T08:00:00Z') }]
  assert.equal(resultadoDoAvanco(h, D('2026-12-01T12:00:00Z'), D('2026-12-10T00:00:00Z'), true), 'NAO_AVANCOU')
  assert.equal(resultadoDoAvanco([...h, { estagioNovo: 'PROPOSTA', criadoEm: D('2026-12-02T09:00:00Z') }], D('2026-12-01T12:00:00Z'), D('2026-12-10T00:00:00Z'), true), 'AVANCOU')
})
test('resultado das recomendações pela ação registrada', () => {
  assert.equal(resultadoDaRecomendacao('ACEITA', null), 'ACEITA')
  assert.equal(resultadoDaRecomendacao('RECUSADA', null), 'RECUSADA')
  assert.equal(resultadoDaRecomendacao('ENCERRADA_PELO_ARIES', null), 'SEM_RESULTADO')
})

// ---------- Fase 5: núcleo piloto ----------
import { FICHAS_AGENTES, baixoDesempenho, compararGrupos, rodarTestes, type ItemPacote } from '../src/lib/cerebroNucleo'

const it = (id: string, palavras: string[], estado = 'DISTRIBUIDA', revisarEm: Date | null = null): ItemPacote => ({ afirmacaoId: 'af-' + id, origemId: id, versao: 1, enunciado: id, estado, revisarEm, palavrasChave: palavras })
const baseNucleo = [it('parcela', ['parcela', 'cara']), it('troca', ['troca', 'usada']), it('entrega', ['entrega', 'prazo'])]
const frasesReais = [{ texto: 'achei a parcela cara', conhecimentoId: 'parcela' }, { texto: 'aceita moto usada na troca?', conhecimentoId: 'troca' }, { texto: 'qual o prazo de entrega', conhecimentoId: 'entrega' }]

test('testes fixos: retirar um item não derruba o reconhecimento dos outros; perdas viram aviso', () => {
  const r = rodarTestes(baseNucleo, ['entrega'], [], frasesReais, new Set())
  assert.equal(r.aprovado, true); assert.equal(r.regressao.acertoAtual, 100); assert.equal(r.regressao.acertoNovo, 100); assert.equal(r.regressao.perdas, 1)
})
test('testes fixos: item sem aprovação, em conflito ou vencido reprova o pacote', () => {
  const r = rodarTestes([...baseNucleo, it('novo', ['novo'], 'RECEBIDA'), it('velho', ['velho'], 'DISTRIBUIDA', new Date('2020-01-01'))], [], [], frasesReais, new Set(['af-troca']))
  assert.equal(r.aprovado, false)
  assert.deepEqual(r.integridade.naoAprovados, ['novo']); assert.deepEqual(r.integridade.emConflito, ['troca']); assert.deepEqual(r.integridade.vencidos, ['velho'])
})
test('testes fixos: queda de reconhecimento acima da tolerância bloqueia', () => {
  // Sem a palavra "cara" a frase da parcela passa a não casar com nada do pacote novo? Simula retirando a parcela de um pacote
  // que a reconhecia e deixando um item que "rouba" a frase.
  const ladrao = it('ladrao', ['parcela', 'cara', 'achei'])
  const r = rodarTestes([...baseNucleo, ladrao], [], ['ladrao'], frasesReais, new Set())
  assert.equal(r.regressao.ok, false); assert.equal(r.aprovado, false); assert.match(r.motivos.join(' '), /reconhecimento caiu/)
})
test('critério de melhoria: 10+ usos e menos de 15% de avanço', () => {
  assert.deepEqual(baixoDesempenho([{ id: 'a', usos: 12, avancos: 1 }, { id: 'b', usos: 9, avancos: 0 }, { id: 'c', usos: 20, avancos: 5 }]), ['a'])
})
test('experimento: sem amostra mínima é inconclusivo; com amostra mostra ganho ou perda', () => {
  assert.equal(compararGrupos({ n: 5, avancou: 3 }, { n: 40, avancou: 10 }).veredito, 'INCONCLUSIVO')
  const g = compararGrupos({ n: 40, avancou: 16 }, { n: 50, avancou: 10 })
  assert.equal(g.veredito, 'GANHO'); assert.equal(g.ganhoPp, 20)
  assert.equal(compararGrupos({ n: 40, avancou: 4 }, { n: 50, avancou: 10 }).veredito, 'PERDA')
})
test('fichas: três agentes do núcleo 03; nível 3 só com nota de autorização', () => {
  assert.equal(FICHAS_AGENTES.length, 3)
  for (const f of FICHAS_AGENTES) { assert.equal(f.nucleo, '03'); if (f.autonomia === 3) assert.ok(f.ficha.notaAutonomia) }
})

// ---------- Fase 6: pesquisa permanente ----------
import { filtrarFontes, montarPauta, tipoDaLacuna } from '../src/lib/cerebroPesquisa'

test('lacuna: conceito ou método é pesquisa externa; número da loja é dado interno', () => {
  assert.equal(tipoDaLacuna('Como contornar a objeção de preço alto?'), 'PESQUISA_EXTERNA')
  assert.equal(tipoDaLacuna('O que é SPIN selling?'), 'PESQUISA_EXTERNA')
  assert.equal(tipoDaLacuna('Quantas vendas a Paula fez este mês?'), 'DADO_INTERNO')
  assert.equal(tipoDaLacuna('Meta de faturamento'), 'DADO_INTERNO')
})
test('pauta: agrupa pelo assunto, pesa errada 3, não sei 2, busca vazia 1, e mascara R$ e CPF', () => {
  const p = montarPauta({
    naoSei: ['Como contornar a objeção de preço alto?', 'como contornar a objeção de preço alto'],
    erradas: ['Qual a melhor forma de fazer follow-up?'],
    buscasVazias: [{ termo: 'consórcio de moto como funciona', vezes: 4 }, { termo: 'cliente com CPF 123.456.789-00 quer R$ 500 de entrada', vezes: 1 }],
  })
  // Empate de peso: desempata pelo número de vezes (a busca vazia repetida 4 vezes vem antes).
  assert.equal(p[0].termo.includes('consórcio'), true)
  const obj = p.find(x => x.termo.toLowerCase().includes('objeção'))!
  assert.equal(obj.peso, 4); assert.equal(obj.vezes, 2)
  assert.equal(p.find(x => x.termo.includes('consórcio'))!.peso, 4)
  assert.equal(p.find(x => x.termo.includes('follow'))!.peso, 3)
  const sensivel = p.find(x => x.termo.startsWith('cliente'))!
  assert.ok(!/123\.456|500/.test(sensivel.termo), sensivel.termo)
})
test('fontes: só endereços devolvidos pela busca, https, sem repetir, no máximo 4', () => {
  const vistos = new Map([['https://exemplo.org/a', 'https://exemplo.org/a/'], ['http://inseguro.org/b', 'http://inseguro.org/b']])
  assert.deepEqual(filtrarFontes(['https://exemplo.org/a', 'https://EXEMPLO.org/a/', 'https://inventado.org/x', 'http://inseguro.org/b'], vistos), ['https://exemplo.org/a/'])
})

// ---------- Fase 7: núcleo 02 Marketing ----------
import { FICHAS_NUCLEO_02, compararPeriodos, montarBloco, testarDiretrizes } from '../src/lib/cerebroNucleo02'

const dir = (id: string, enunciado: string, estado = 'APROVADA', revisarEm: Date | null = null) => ({ afirmacaoId: id, tipo: 'PREFERENCIA', enunciado, estado, revisarEm, versao: 1 })
test('núcleo 02: diretrizes aprovadas, sem conflito, sem dinheiro e no tamanho passam', () => {
  const r = testarDiretrizes([dir('a', 'Prefiro textos curtos nos posts do Instagram'), dir('b', 'Mostrar a moto em uso real, não só na loja')], new Set())
  assert.equal(r.aprovado, true)
})
test('núcleo 02: dinheiro, conflito, pendente ou vencida reprovam', () => {
  const r = testarDiretrizes([dir('a', 'Sempre anunciar a moto por R$ 12.990'), dir('b', 'Postar todo dia'), dir('c', 'Ideia', 'HIPOTESE'), dir('d', 'Velha', 'APROVADA', new Date('2020-01-01'))], new Set(['b']))
  assert.equal(r.aprovado, false)
  assert.equal(r.integridade.comDinheiro.length, 1); assert.deepEqual(r.integridade.emConflito, ['Postar todo dia'])
  assert.deepEqual(r.integridade.naoAprovados, ['Ideia']); assert.deepEqual(r.integridade.vencidos, ['Velha'])
})
test('núcleo 02: bloco para a IA mascara valores e numera', () => {
  const b = montarBloco(['Prefiro textos curtos', 'Entrada a partir de R$ 1.500'])
  assert.match(b, /1\. Prefiro textos curtos/); assert.ok(!/1\.500/.test(b)); assert.equal(montarBloco([]), '')
})
test('núcleo 02: antes × depois com mínimos de dias e leads', () => {
  assert.equal(compararPeriodos({ dias: 3, leads: 10 }, { dias: 3, leads: 20 }).veredito, 'INCONCLUSIVO')
  const g = compararPeriodos({ dias: 14, leads: 28 }, { dias: 14, leads: 42 })
  assert.equal(g.veredito, 'GANHO'); assert.equal(g.variacaoPct, 50)
  assert.equal(compararPeriodos({ dias: 14, leads: 42 }, { dias: 14, leads: 28 }).veredito, 'PERDA')
})
test('núcleo 02: três fichas, IA do Social Media só prepara (nível 1)', () => {
  assert.equal(FICHAS_NUCLEO_02.length, 3)
  assert.equal(FICHAS_NUCLEO_02.find(f => f.chave === 'social-media-ia')!.autonomia, 1)
  for (const f of FICHAS_NUCLEO_02) assert.equal(f.nucleo, '02')
})

// ---------- Fase 7: núcleo 04 Operações ----------
import { FICHAS_NUCLEO_04, compararRecuperacao, diagnosticarPassos, testarProposta } from '../src/lib/cerebroNucleo04'

const envios = (passo: number, n: number, v: number) => Array.from({ length: n }, (_, i) => ({ passo, respondeu: i < v, voltou: false }))
test('núcleo 04: diagnóstico acha passo fraco e forte só com volume', () => {
  const d = diagnosticarPassos([...envios(1, 40, 12), ...envios(2, 30, 1), ...envios(3, 20, 12), ...envios(4, 5, 0)], ['Oi {nome}, tudo bem?', 'Segunda', 'Terceira por R$ 500', null])
  const l = Object.fromEntries(d.passos.map(p => [p.passo, p.leitura]))
  assert.equal(l[2], 'FRACO'); assert.equal(l[3], 'FORTE'); assert.equal(l[4], 'POUCO_VOLUME')
  assert.ok(!d.passos[2].texto!.includes('500'), 'texto do passo vai mascarado')
})
test('núcleo 04: proposta exige volume, passo fora da média e embasamento aprovado sem dinheiro', () => {
  const d = diagnosticarPassos([...envios(1, 40, 12), ...envios(2, 30, 1)], ['a', 'b'])
  assert.equal(testarProposta(d, [{ enunciado: 'Responder perdido em até 1 dia', estado: 'APROVADA' }]).aprovado, true)
  const r = testarProposta(d, [{ enunciado: 'Ideia', estado: 'HIPOTESE' }, { enunciado: 'Dar desconto de R$ 300', estado: 'APROVADA' }])
  assert.equal(r.aprovado, false); assert.equal(r.motivos.length, 2)
  assert.equal(testarProposta(diagnosticarPassos(envios(1, 10, 2), ['a']), []).aprovado, false)
})
test('núcleo 04: antes × depois por taxa de recuperação com mínimos', () => {
  assert.equal(compararRecuperacao({ envios: 50, recuperou: 10, dias: 7 }, { envios: 50, recuperou: 20, dias: 7 }).veredito, 'INCONCLUSIVO')
  const g = compararRecuperacao({ envios: 100, recuperou: 10, dias: 30 }, { envios: 100, recuperou: 15, dias: 30 })
  assert.equal(g.veredito, 'GANHO'); assert.equal(g.variacaoPp, 5)
  assert.equal(compararRecuperacao({ envios: 100, recuperou: 10, dias: 30 }, { envios: 100, recuperou: 11, dias: 30 }).veredito, 'EMPATE')
})
test('núcleo 04: fichas do núcleo; o resgate executa o configurado (nível 2) e o Cérebro não altera textos', () => {
  assert.equal(FICHAS_NUCLEO_04.length, 2)
  const r = FICHAS_NUCLEO_04.find(f => f.chave === 'resgate-reativacao')!
  assert.equal(r.autonomia, 2); assert.ok(r.ficha.limites.some(l => /Cérebro não altera/.test(l)))
})
import { nucleoDoTexto } from '../src/lib/cerebroEnsinamentos'
test('ensinamento vai ao núcleo pelo assunto', () => {
  assert.equal(nucleoDoTexto('No resgate de perdidos, pergunte o que mudou'), '04')
  assert.equal(nucleoDoTexto('Prefiro textos curtos nos posts do Instagram'), '02')
  assert.equal(nucleoDoTexto('Na objeção de preço, mostre o valor antes do desconto'), '03')
  assert.equal(nucleoDoTexto('Sempre chegar no horário'), null)
})

// ---------- Fase 7: núcleo 05 Gestão ----------
import { FICHAS_NUCLEO_05, compararAproveitamento, proporCalibragem, qualidadePorDetector } from '../src/lib/cerebroNucleo05'

const rec = (detector: string, status: string, pertinencias: boolean[] = []) => ({ detector, status, resultado: null, pertinencias, criadoEm: new Date() })
const varias = (d: string, status: string, n: number, p: boolean[] = []) => Array.from({ length: n }, () => rec(d, status, p))
test('núcleo 05: qualidade separa ruidoso, valioso e pouco volume', () => {
  const q = qualidadePorDetector([...varias('a', 'DESCARTADA', 6), ...varias('a', 'ACEITA', 3), ...varias('b', 'EXECUTADA', 7), ...varias('b', 'DESCARTADA', 2), ...varias('c', 'ACEITA', 3), ...varias('d', 'ACEITA', 4, [false]), ...varias('d', 'ACEITA', 4)], {})
  const l = Object.fromEntries(q.map(x => [x.chave, x.leitura]))
  assert.equal(l.a, 'RUIDOSO'); assert.equal(l.b, 'VALIOSO'); assert.equal(l.c, 'POUCO_VOLUME'); assert.equal(l.d, 'NORMAL')
})
test('núcleo 05: calibragem só sobe o volume, até 3, sem desligado e sem brigar com o ajuste mensal', () => {
  const q = qualidadePorDetector(['a', 'b', 'c', 'd', 'e'].flatMap(k => varias(k, 'DESCARTADA', 9)), {})
  const atuais = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map(k => [k, { volumeMinimo: 10, ativo: k !== 'e' }]))
  const r = proporCalibragem(q, atuais, new Set(['d']), { a: null, b: 12, c: null })
  assert.equal(r.aprovado, true); assert.equal(r.itens.length, 3)
  assert.ok(r.itens.every(i => i.volumeNovo === 15 && i.chave !== 'd' && i.chave !== 'e'))
  assert.equal(r.itens.find(i => i.chave === 'b')!.linhaAnterior, 12, 'guarda o valor gravado para a volta exata')
  assert.equal(proporCalibragem(q, atuais, new Set(['a', 'b', 'c', 'd']), {}).aprovado, false, 'pendentes no mensal e desligado ficam fora')
  assert.equal(proporCalibragem(q, Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map(k => [k, { volumeMinimo: 10, ativo: true }])), new Set(['a', 'b', 'c', 'd', 'e']), {}).aprovado, false)
})
test('núcleo 05: antes × depois do aproveitamento com mínimos', () => {
  assert.equal(compararAproveitamento({ geradas: 20, fechadas: 20, aproveitadas: 5, dias: 7 }, { geradas: 20, fechadas: 20, aproveitadas: 15, dias: 7 }).veredito, 'INCONCLUSIVO')
  const g = compararAproveitamento({ geradas: 20, fechadas: 20, aproveitadas: 5, dias: 30 }, { geradas: 12, fechadas: 12, aproveitadas: 9, dias: 30 })
  assert.equal(g.veredito, 'GANHO'); assert.equal(g.variacaoPp, 50)
})
test('núcleo 05: três fichas; motor e ajuste mensal nível 0; resumo nível 1', () => {
  assert.equal(FICHAS_NUCLEO_05.length, 3)
  assert.deepEqual(FICHAS_NUCLEO_05.map(f => f.autonomia), [0, 0, 1])
})

// ---------- Fase 7: núcleo 01 Estratégia ----------
import { FICHAS_NUCLEO_01, METRICAS_ACOMPANHAVEIS, blocoContexto, compararMetrica, testarContexto } from '../src/lib/cerebroNucleo01'

test('núcleo 01: contexto da leitura só com decisões aprovadas, sem número e sem dinheiro', () => {
  assert.equal(testarContexto([{ enunciado: 'Focar em motos de baixa cilindrada para primeiro veículo', estado: 'APROVADA' }]).aprovado, true)
  const r = testarContexto([{ enunciado: 'Vender 40 motos por mês', estado: 'APROVADA' }, { enunciado: 'Cortar custo de anúncio', estado: 'APROVADA' }, { enunciado: 'Ideia', estado: 'HIPOTESE' }])
  assert.equal(r.aprovado, false); assert.equal(r.motivos.length, 3)
  assert.match(blocoContexto(['Focar em primeira moto']), /1\. Focar em primeira moto/); assert.equal(blocoContexto([]), '')
})
test('núcleo 01: métrica respeita a direção (maior/menor é melhor) e o mínimo de dias', () => {
  assert.equal(compararMetrica(10, 12, 'MAIOR', 30).veredito, 'GANHO')
  assert.equal(compararMetrica(10, 12, 'MENOR', 30).veredito, 'PERDA')
  assert.equal(compararMetrica(10, 12, 'MAIOR', 7).veredito, 'INCONCLUSIVO')
  assert.equal(compararMetrica(null, 12, 'MAIOR', 30).veredito, 'INCONCLUSIVO')
})
test('núcleo 01: sem métricas em R$ para acompanhar; três fichas', () => {
  assert.ok(METRICAS_ACOMPANHAVEIS.length > 5); assert.ok(METRICAS_ACOMPANHAVEIS.every(m => m.unidade !== 'BRL'))
  assert.equal(FICHAS_NUCLEO_01.length, 3)
})
test('ensinamento estratégico vai ao núcleo 01', () => {
  assert.equal(nucleoDoTexto('Nosso posicionamento é ser a loja da primeira moto'), '01')
})
