// Doutrina ARIES v27: resposta rápida imediata do servidor (segundos,
// alvo 5-15s), escopo seguro, escalação sem inventar preço/condição.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gerarRespostaRapida, lerContextoProcesso, type ContextoProcesso, type RespostaRapida } from '../src/lib/respostaRapidaRegras'
import { avaliarEscopoSeguro } from '../src/lib/respostaAutomaticaRegras'

// Sábado 19/12/2026 16:04 em Belém (-03) = 19:04Z.
const TARDE = new Date('2026-12-19T19:04:00Z')
const base = { nomeVendedor: 'João Mateus Costa da Silva', conversaNova: true, agora: TARDE }

test('saudação pura acolhe na hora e pergunta o que procura', () => {
  const r = gerarRespostaRapida({ ...base, texto: 'Opa! Boa tarde', nomeContato: 'Carlos' })
  assert.equal(r.tipo, 'SAUDACAO')
  assert.equal(r.escalar, false)
  assert.match(r.texto, /Boa tarde, Carlos!/)
  assert.equal(avaliarEscopoSeguro(r.texto).seguro, true)
})

test('modelo citado qualifica em cima dele, sem preço', () => {
  const r = gerarRespostaRapida({ ...base, texto: 'quero saber da Fazer 250', nomeContato: null })
  assert.equal(r.tipo, 'QUALIFICACAO')
  assert.match(r.texto, /FAZER 250/)
  assert.equal(avaliarEscopoSeguro(r.texto).seguro, true)
})

test('preço/parcela acolhe e escala, nunca inventa valor', () => {
  const r = gerarRespostaRapida({ ...base, texto: 'qual o preço e a parcela dela?', nomeContato: 'Ana' })
  assert.equal(r.tipo, 'ESCALACAO')
  assert.equal(r.escalar, true)
  assert.equal(r.motivoEscalacao, 'PRECO_OU_CONDICAO')
  assert.doesNotMatch(r.texto, /R\$|\d+\s*(reais|mil)/i)
  assert.match(r.texto, /Mateus/)
})

test('agradecimento responde curto sem escalar', () => {
  const r = gerarRespostaRapida({ ...base, conversaNova: false, texto: 'obrigado!', nomeContato: 'Ana' })
  assert.equal(r.tipo, 'AGRADECIMENTO')
  assert.equal(r.escalar, false)
})

test('nome de perfil que é telefone não vira vocativo', () => {
  const r = gerarRespostaRapida({ ...base, texto: 'oi', nomeContato: '91999998888' })
  assert.doesNotMatch(r.texto, /91999998888/)
})

test('continuacao: quais opcoes lista a vitrine real, sem preco', () => {
  const r = gerarRespostaRapida({ ...base, conversaNova: false, texto: 'Quais opções você tem?', nomeContato: 'João', opcoesEstoque: ['FAN 160 2024 VERMELHA', 'BIZ 110 2022 BRANCA'] })
  assert.equal(r.tipo, 'OPCOES')
  assert.equal(r.escalar, false)
  assert.match(r.texto, /FAN 160 2024 VERMELHA/)
  assert.doesNotMatch(r.texto, /R\$|preço/i)
  assert.equal(avaliarEscopoSeguro(r.texto).seguro, true)
})

test('continuacao: ??? cobra e recebe resposta, nao silencio', () => {
  const r = gerarRespostaRapida({ ...base, conversaNova: false, texto: '???', nomeContato: 'João' })
  assert.equal(r.escalar, false)
  assert.match(r.texto, /Estou aqui/)
})

test('opcoes com preco na mesma mensagem escala', () => {
  const r = gerarRespostaRapida({ ...base, conversaNova: false, texto: 'quais opções e qual o preço?', nomeContato: 'João', opcoesEstoque: ['FAN 160 2024 VERMELHA'] })
  assert.equal(r.tipo, 'ESCALACAO')
  assert.equal(r.escalar, true)
})

// ---------- Processo de atendimento de venda (19/12/2026) ----------
// Uma pergunta por mensagem, memória de contexto entre mensagens,
// nunca repetir, nunca perder o modelo. O helper encadeia o contexto
// como o servidor faz (respostas._processo) e confere em TODAS as
// respostas: escopo seguro aprovado e no máximo uma pergunta.
function conversa(nomeVendedor: string, opcoesEstoque?: string[]) {
  let contexto: ContextoProcesso | undefined
  const respostas: RespostaRapida[] = []
  return {
    respostas,
    get contexto() { return contexto as ContextoProcesso },
    enviar(texto: string): RespostaRapida {
      const r = gerarRespostaRapida({
        texto, nomeVendedor, nomeContato: 'Carlos', agora: TARDE,
        conversaNova: respostas.length === 0, opcoesEstoque, contexto,
      })
      contexto = r.contexto
      respostas.push(r)
      assert.equal(avaliarEscopoSeguro(r.texto).seguro, true, `fora do escopo seguro: ${r.texto}`)
      assert.ok((r.texto.match(/\?/g) ?? []).length <= 1, `mais de uma pergunta: ${r.texto}`)
      return r
    },
  }
}

function conversaCompleta(nomeVendedor: string) {
  const c = conversa(nomeVendedor, ['FZ25 2024 PRETA', 'FAN 160 2024 VERMELHA', 'BIZ 110 2022 BRANCA'])
  assert.equal(c.enviar('oi').tipo, 'SAUDACAO')
  const opcoes = c.enviar('quais opções você tem?')
  assert.equal(opcoes.tipo, 'OPCOES')
  assert.match(opcoes.texto, /FZ25 2024 PRETA/)
  assert.match(c.enviar('FZ25').texto, /trabalho/)
  assert.equal(c.contexto.modelo, 'FZ25')
  assert.match(c.enviar('pra tudo').texto, /primeira/)
  // Moto atual guardada SEM trocar o modelo de interesse.
  assert.match(c.enviar('tenho uma Fan 160 2022').texto, /cidade/)
  assert.equal(c.contexto.modelo, 'FZ25')
  assert.equal(c.contexto.motoAtual, 'FAN 160 2022')
  assert.match(c.enviar('Belém').texto, /essa semana/)
  assert.match(c.enviar('essa semana').texto, /de perto/)
  const resumo = c.enviar('sábado de manhã')
  assert.equal(resumo.tipo, 'ESCALACAO')
  assert.equal(resumo.escalar, true)
  assert.equal(resumo.motivoEscalacao, 'PROCESSO_COMPLETO')
  assert.match(resumo.texto, /interesse na FZ25/)
  assert.match(resumo.texto, /uso pra tudo/)
  assert.match(resumo.texto, /troca da FAN 160 2022/)
  assert.match(resumo.texto, /cidade Belém/)
  assert.match(resumo.texto, /prazo essa semana/)
  assert.match(resumo.texto, /visita sábado de manhã/)
  assert.match(resumo.texto, /detalhes e condições/)
  assert.equal(c.contexto.resumoEnviado, true)
  assert.equal(c.contexto.ultimaPergunta, null)
  // Nunca repetir a mesma resposta na conversa inteira.
  assert.equal(new Set(c.respostas.map(r => r.texto)).size, c.respostas.length)
  return c
}

test('processo completo Naiza: oi→opções→FZ25→pra tudo→troca→Belém→essa semana→sábado→resumo escalado', () => {
  const c = conversaCompleta('Naiza')
  assert.match(c.respostas[c.respostas.length - 1].texto, /pra Naiza/)
})

test('processo completo João: resumo vai pro Mateus', () => {
  const c = conversaCompleta('João Mateus Costa da Silva')
  assert.match(c.respostas[c.respostas.length - 1].texto, /pro Mateus/)
})

test('variação Ellen: primeira moto, pesquisando, por aqui', () => {
  const c = conversa('Ellen Cardoso')
  c.enviar('oi')
  c.enviar('quero a Biz 110')
  c.enviar('pro dia a dia')
  assert.match(c.enviar('é minha primeira moto').texto, /cidade/)
  assert.equal(c.contexto.temMoto, false)
  c.enviar('Ananindeua')
  assert.match(c.enviar('tô só pesquisando').texto, /de perto/)
  const resumo = c.enviar('prefiro por aqui')
  assert.equal(resumo.motivoEscalacao, 'PROCESSO_COMPLETO')
  assert.match(resumo.texto, /primeira moto/)
  assert.match(resumo.texto, /prazo pesquisando/)
  assert.match(resumo.texto, /visita por aqui/)
  assert.match(resumo.texto, /pra Ellen/)
})

test('vou pensar acolhe sem pressionar e pergunta o que falta decidir', () => {
  const c = conversa('Naiza')
  c.enviar('quero a FZ25')
  const r = c.enviar('vou pensar')
  assert.equal(r.escalar, false)
  assert.match(r.texto, /sem pressa/)
  assert.match(r.texto, /falta tu decidires/)
  assert.equal(c.contexto.modelo, 'FZ25')
  assert.equal(c.contexto.ultimaPergunta, 'uso')
  // E o processo continua de onde parou.
  assert.match(c.enviar('pra trabalho').texto, /primeira/)
  assert.equal(c.contexto.uso, 'trabalho')
})

test('pedido de atendente escala com resumo parcial', () => {
  const c = conversa('Ellen Cardoso')
  c.enviar('quero a Biz 110')
  c.enviar('pro dia a dia')
  const r = c.enviar('quero falar com um atendente')
  assert.equal(r.tipo, 'ESCALACAO')
  assert.equal(r.escalar, true)
  assert.equal(r.motivoEscalacao, 'PEDIDO_ATENDENTE')
  assert.match(r.texto, /interesse na BIZ 110/)
  assert.match(r.texto, /uso dia a dia/)
  assert.match(r.texto, /pra Ellen/)
  assert.match(r.texto, /A Ellen te responde/)
})

test('preço no meio escala na hora mas segue coletando a etapa que falta', () => {
  const c = conversa('João Mateus Costa da Silva')
  c.enviar('quero a Fazer 250')
  const r = c.enviar('qual o preço dela?')
  assert.equal(r.tipo, 'ESCALACAO')
  assert.equal(r.escalar, true)
  assert.equal(r.motivoEscalacao, 'PRECO_OU_CONDICAO')
  assert.match(r.texto, /pro Mateus/)
  assert.match(r.texto, /trabalho/) // segue perguntando o uso
  assert.equal(c.contexto.modelo, 'FAZER 250')
  assert.match(c.enviar('pra passeio').texto, /primeira/)
})

test('documento no meio escala e segue coletando (cidade)', () => {
  const c = conversa('Naiza')
  c.enviar('quero a Pop 110')
  c.enviar('pra trabalho')
  c.enviar('é minha primeira moto')
  const r = c.enviar('preciso mandar algum documento?')
  assert.equal(r.escalar, true)
  assert.equal(r.motivoEscalacao, 'DOCUMENTO_OU_DADO')
  assert.match(r.texto, /cidade/)
  assert.match(c.enviar('Belém').texto, /essa semana/)
})

test('declaração de forma de compra registra e segue, sem promessa', () => {
  const c = conversa('Naiza')
  c.enviar('quero a FZ25')
  const r = c.enviar('quero financiar')
  assert.equal(r.escalar, false)
  assert.equal(c.contexto.formaCompra, 'financiar')
  assert.match(r.texto, /trabalho/) // segue o processo (uso)
  const c2 = conversa('Ellen Cardoso')
  const r2 = c2.enviar('quero a Pop 110 à vista')
  assert.equal(r2.escalar, false)
  assert.equal(c2.contexto.formaCompra, 'à vista')
  assert.equal(c2.contexto.modelo, 'POP 110')
})

test('genérico depois do resumo não reinicia; novo modelo reinicia mantendo a cidade', () => {
  const c = conversaCompleta('Naiza')
  const generico = c.enviar('beleza')
  assert.equal(generico.escalar, false)
  assert.doesNotMatch(generico.texto, /trabalho|opções/)
  assert.equal(c.contexto.modelo, 'FZ25')
  assert.equal(c.contexto.resumoEnviado, true)
  assert.equal(c.enviar('obrigado').tipo, 'AGRADECIMENTO')
  const troca = c.enviar('na verdade quero a Crosser 150')
  assert.match(troca.texto, /CROSSER 150/)
  assert.match(troca.texto, /trabalho/) // processo do novo modelo: uso
  assert.equal(c.contexto.modelo, 'CROSSER 150')
  assert.equal(c.contexto.cidade, 'Belém') // cidade mantida
  assert.equal(c.contexto.resumoEnviado, false)
  assert.equal(c.contexto.uso, null)
  c.enviar('pra passeio')
  // Cidade já anotada: pula direto pro prazo.
  const prazo = c.enviar('não tenho moto')
  assert.match(prazo.texto, /essa semana/)
  assert.doesNotMatch(prazo.texto, /qual cidade|em qual cidade/)
  c.enviar('esse mês')
  const resumo = c.enviar('domingo de manhã')
  assert.equal(resumo.motivoEscalacao, 'PROCESSO_COMPLETO')
  assert.match(resumo.texto, /interesse na CROSSER 150/)
  assert.match(resumo.texto, /cidade Belém/)
  assert.match(resumo.texto, /prazo esse mês/)
})

test('resposta genérica repetida nunca repete o mesmo texto', () => {
  const c = conversa('Naiza')
  c.enviar('quero a FZ25')
  c.enviar('sei lá')
  c.enviar('sei lá')
  c.enviar('sei lá')
  assert.equal(new Set(c.respostas.map(r => r.texto)).size, c.respostas.length)
  assert.equal(c.contexto.ultimaPergunta, 'uso')
})

test('contexto persiste em JSON (respostas._processo) e lixo não quebra', () => {
  const c = conversa('Naiza')
  c.enviar('quero a FZ25')
  c.enviar('pra tudo')
  const lido = lerContextoProcesso(JSON.stringify(c.contexto))
  assert.deepEqual(lido, c.contexto)
  assert.equal(lerContextoProcesso('não é json').modelo, null)
  assert.equal(lerContextoProcesso(undefined).modelo, null)
  // Sem contexto na entrada, o retorno já traz o contexto inicial.
  const r = gerarRespostaRapida({ ...base, texto: 'quero a FZ25' })
  assert.equal(r.contexto.modelo, 'FZ25')
  assert.equal(r.contexto.ultimaPergunta, 'uso')
})
