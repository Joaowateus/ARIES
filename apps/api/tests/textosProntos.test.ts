// IA sem custo novo · etapa 4 — textos prontos melhores (IA paga desligada, o padrão).
// Sugestão de resposta do WhatsApp com as respostas aprovadas da loja e o estoque real;
// sugestão do Instagram com as respostas rápidas e o histórico da loja; resumo do dia que
// varia por dia sem inventar número; frases das abas sem "0% planejado".
// Parte pura sempre roda; a parte de banco precisa de DATABASE_URL (cria uma loja nova, nada é apagado).
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import { prisma } from '../src/lib/prisma'
import { preencherModelo, sugestaoModelo } from '../src/lib/copilotoModelos'
import { assuntosDa, rapidaDoAssunto, respostaReaproveitavel, sugestaoPelaLoja } from '../src/lib/respostaPelaLoja'
import { RESPOSTAS_RAPIDAS_PADRAO } from '../src/lib/smAtendimento'
import { modeloDeResumo, preencherResumo, type Fato } from '../src/lib/resumoHoje'
import { fatosDaConversa } from '../src/lib/smPerguntas'

const daLoja = [
  { id: '1', tipo: 'DUVIDA', titulo: 'Aceita troca?', texto: 'Aceitamos sim, Ana! Me manda o modelo, o ano e fotos da sua moto que eu já peço a avaliação.', motivo: 'Cliente: "vocês aceitam troca?"', usos: 7, avancos: 3 },
  { id: '2', tipo: 'ARGUMENTO', titulo: 'Revisão grátis', texto: 'A primeira revisão é por nossa conta.', motivo: 'Argumento da loja', usos: 0, avancos: 0 },
]

test('WhatsApp sem IA: a resposta aprovada da loja vem primeiro, com o motivo; argumentos não entram como resposta', () => {
  const s = sugestaoModelo('vocês aceitam troca na minha moto?', 'Ana', null, { respostasDaLoja: daLoja })
  assert.equal(s.opcoes[0].texto, daLoja[0].texto)
  assert.match(s.opcoes[0].quando, /Resposta aprovada da loja: "Aceita troca\?" \(usada 7 vezes, 3 com avanço\)/)
  assert.ok(!s.opcoes.some(o => o.texto.includes('revisão é por nossa conta')))
  assert.ok(s.opcoes.length >= 2 && s.opcoes.length <= 3)
  assert.match(s.tecnica, /resposta aprovada da loja/)
})

test('WhatsApp sem IA: disponibilidade vem do estoque real; nada de "[confirmar disponibilidade]" nem "Oi, !"', () => {
  const vendida = sugestaoModelo('ainda tem a CG 160?', 'Bruno', null, { motosCitadas: [{ nome: 'Honda CG 160', situacao: 'VENDIDA' }] })
  assert.equal(vendida.opcoes[0].texto, 'A Honda CG 160 já foi vendida, mas tenho opções parecidas. Quer que eu te mande fotos?')
  assert.match(String(vendida.cuidado), /vendida: ofereça uma parecida/)
  const livre = sugestaoModelo('ainda tem a CG 160?', 'Bruno', null, { motosCitadas: [{ nome: 'Honda CG 160', situacao: 'DISPONIVEL' }] })
  assert.equal(livre.opcoes[0].texto, 'Tenho sim, a Honda CG 160 está disponível! Quer que eu te mande um vídeo dela agora ou prefere vir ver pessoalmente?')
  const semNome = sugestaoModelo('oi', '', null)
  for (const o of semNome.opcoes) assert.ok(!/\[nome\]|Oi, !|^, /.test(o.texto), o.texto)
  assert.equal(preencherModelo('Oi, [nome]! Tudo bem?', { nome: '' }), 'Oi! Tudo bem?')
  assert.equal(preencherModelo('[nome], separei um vídeo da [moto].', { nome: '', moto: 'Fazer 250' }), 'separei um vídeo da Fazer 250.')
  // Sem a IA e sem a loja, segue igual ao modelo de antes (compatível).
  assert.equal(sugestaoModelo('quanto custa?', 'Ana', null).opcoes.length, 3)
})

test('Instagram: assuntos e respostas rápidas da loja; resposta antiga só serve sem número, link, @ ou nome de outro cliente', () => {
  assert.deepEqual(assuntosDa('Aceita troca? E financia?'), ['troca', 'financiamento'])
  assert.equal(rapidaDoAssunto('financiamento', RESPOSTAS_RAPIDAS_PADRAO)?.titulo, 'Simular financiamento')
  assert.equal(rapidaDoAssunto('troca', RESPOSTAS_RAPIDAS_PADRAO)?.titulo, 'Aceita troca')
  assert.equal(rapidaDoAssunto('visita', RESPOSTAS_RAPIDAS_PADRAO)?.titulo, 'Agendar visita')
  assert.equal(respostaReaproveitavel('Oi, Carla! Tem garantia de fábrica e a primeira revisão é aqui na loja.', 'Carla Souza'), 'Tem garantia de fábrica e a primeira revisão é aqui na loja.')
  assert.equal(respostaReaproveitavel('Sai por R$ 15.900 à vista.', null), null)
  assert.equal(respostaReaproveitavel('Chama no 91 99999-0000 que eu te passo.', null), null)
  assert.equal(respostaReaproveitavel('Veja em https://loja.exemplo/moto', null), null)
  assert.equal(respostaReaproveitavel('A Carla já levou a dela, recomendo muito.', 'Carla'), null)
})

const fatos: Fato[] = [
  { id: 'f1', tipo: 'COMO_ESTAMOS', area: 'sua meta do mês', valor: '62% da meta (abaixo do ritmo)', hipotese: false },
  { id: 'f2', tipo: 'BOM', area: 'Atendimento', valor: 'respostas em até 15 minutos em 9 de 10 leads', hipotese: false },
  { id: 'f3', tipo: 'ATENCAO', area: 'Funil', valor: '4 leads sem próxima atividade', hipotese: false },
  { id: 'f4', tipo: 'COMECAR', area: 'fila', valor: 'ligar para os 4 leads sem atividade', hipotese: false },
  { id: 'f5', tipo: 'INCENTIVO', area: 'Vendas', valor: '3 vendas a mais que no mesmo período do mês passado', hipotese: false },
]

test('resumo do dia: sem semente é o texto de antes; com semente varia por dia, fica igual no mesmo dia e só tem número dos fatos', () => {
  assert.equal(modeloDeResumo(fatos, true), 'Você está com {{f1}}. O que está indo bem em atendimento: {{f2}}. O ponto que merece mais atenção hoje está em funil: {{f3}}. Por onde começar: {{f4}}. E um bom motivo para seguir firme: {{f5}}.')
  const dias = Array.from({ length: 14 }, (_, i) => modeloDeResumo(fatos, true, `2026-12-${String(i + 1).padStart(2, '0')}:pessoa-1`))
  assert.ok(new Set(dias).size >= 4, `variou pouco: ${new Set(dias).size}`)
  assert.equal(modeloDeResumo(fatos, true, '2026-12-24:pessoa-1'), modeloDeResumo(fatos, true, '2026-12-24:pessoa-1'))
  for (const m of dias) {
    assert.equal(m.replace(/\{\{f\d\}\}/g, '').match(/\d/), null, m)
    for (const id of ['f1', 'f2', 'f3', 'f4', 'f5']) assert.equal(m.split(`{{${id}}}`).length, 2, `${id} uma vez: ${m}`)
    const texto = preencherResumo(m, fatos)
    assert.ok(texto.includes('62% da meta') && texto.includes('3 vendas a mais'), texto)
  }
  const liderança = modeloDeResumo(fatos, false, '2026-12-03:gestor')
  assert.ok(!/\bvocê\b|\bseu\b|\bsua\b/i.test(liderança.replace('sua meta do mês', '')), liderança)
  const pouco = modeloDeResumo([fatos[0]], true, '2026-12-05:pessoa-1')
  assert.equal(pouco.split(/(?<=\.)\s/).length, 2)
})

let temBanco = false
const loja = { id: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Textos Prontos', email: `textos-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  await prisma.smRespostaRapida.createMany({ data: RESPOSTAS_RAPIDAS_PADRAO.map((r, i) => ({ usuarioId: u.id, ...r, ordem: i })) })
})

async function conversa(nome: string, msgs: Array<[direcao: 'IN' | 'OUT', autor: string, texto: string, minutos: number]>) {
  const agora = Date.now()
  const c = await prisma.smConversa.create({ data: { usuarioId: loja.id, canal: 'DIRECT', chave: randomUUID(), clienteIgId: randomUUID(), clienteNome: nome, ultimaMsgEm: new Date(agora) } })
  for (const [direcao, autor, texto, min] of msgs) await prisma.smMensagem.create({ data: { conversaId: c.id, direcao, autor, texto, enviadaEm: new Date(agora - min * 60_000) } })
  return c
}

test('Instagram com banco: resposta rápida da loja > o que a loja já respondeu > texto-base; a automação não conta', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  // Histórico: duas pessoas da loja responderam igual sobre garantia; uma automação respondeu outra coisa.
  await conversa('Carla Souza', [['IN', 'CLIENTE', 'Tem garantia?', 300], ['OUT', 'HUMANO', 'Oi, Carla! Tem garantia de fábrica e a primeira revisão é aqui na loja.', 290]])
  await conversa('Diego', [['IN', 'CLIENTE', 'e a revisão, como funciona?', 200], ['OUT', 'HUMANO', 'Boa tarde, Diego! Tem garantia de fábrica e a primeira revisão é aqui na loja.', 195]])
  await conversa('Eva', [['IN', 'CLIENTE', 'garantia de quanto tempo?', 100], ['OUT', 'AUTOMACAO', 'Recebemos sua mensagem, já respondemos.', 99]])
  const bruno = await conversa('Bruno Lima', [['IN', 'CLIENTE', 'E a garantia, como fica?', 1]])
  const r = await sugestaoPelaLoja({ usuarioId: loja.id, conversaId: bruno.id, nome: 'Bruno', ultima: 'E a garantia, como fica?', moto: null, rapidas: RESPOSTAS_RAPIDAS_PADRAO })
  assert.equal(r.origem, 'HISTORICO')
  assert.match(r.base!, /já deu 2 vezes sobre garantia/)
  assert.ok(r.texto.startsWith('Oi, Bruno! Tem garantia de fábrica e a primeira revisão é aqui na loja.'), r.texto)
  assert.ok(!/Carla|Diego|Recebemos/.test(r.texto), r.texto)
  // Com resposta rápida cadastrada para o assunto, ela vence.
  const troca = await sugestaoPelaLoja({ usuarioId: loja.id, conversaId: bruno.id, nome: 'Bruno', ultima: 'aceita troca?', moto: null, rapidas: RESPOSTAS_RAPIDAS_PADRAO })
  assert.equal(troca.origem, 'RESPOSTA_RAPIDA'); assert.match(troca.base!, /Aceita troca/)
  assert.equal(troca.texto, 'Oi, Bruno! Aceitamos sim! Me manda o modelo, o ano e umas fotos da sua moto que eu faço a avaliação. Se preferir, me passa seu WhatsApp que o consultor fala com você.')
  // Assunto sem rápida e sem histórico: texto-base.
  const cnh = await sugestaoPelaLoja({ usuarioId: loja.id, conversaId: bruno.id, nome: null, ultima: 'precisa de CNH?', moto: null, rapidas: RESPOSTAS_RAPIDAS_PADRAO })
  assert.equal(cnh.origem, 'PADRAO'); assert.ok(cnh.texto.startsWith('Oi! Posso te explicar o que precisa.'))
  // A conversa da tela usa a mesma montagem.
  const f = await fatosDaConversa(loja.id, bruno.id)
  assert.equal(f!.semIAOrigem, 'HISTORICO'); assert.equal(f!.semIA, r.texto)
})
