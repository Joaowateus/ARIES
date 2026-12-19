// Tempo real da ponte (Doutrina v14): regras puras de recibo, escopo de
// eventos, cursor do histórico integral, prévia da conversa e transcrição.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  avancarRecibo, codificarCursorHistorico, compararHistorico, decodificarCursorHistorico,
  estadoInicialTranscricao, eventoVisivel, filtroCursorHistorico, normalizarRecibo,
} from '../src/lib/ponteEventosRegras'
import { tokenPreviaConversa, verificarTokenPreviaConversa } from '../src/lib/musePessoalPreviaMidia'
import { DOUTRINA_ARIES_BASE, LIVRO_REGRAS_CORPORATIVAS, SUPER_PROMPT_AGENTE_ARIES } from '../src/lib/centralUltron'
import { ABAS_MUSE } from '../src/lib/musePessoalCatalogo'
import { openApiPonteMuse } from '../src/lib/musePessoalOpenApi'

test('recibo: normaliza Evolution e avança monotônico (duplicado/fora de ordem não regride)', () => {
  assert.equal(normalizarRecibo(2), 'ACEITA')
  assert.equal(normalizarRecibo('SERVER_ACK'), 'ACEITA')
  assert.equal(normalizarRecibo(3), 'ENTREGUE')
  assert.equal(normalizarRecibo('DELIVERY_ACK'), 'ENTREGUE')
  assert.equal(normalizarRecibo(4), 'LIDA')
  assert.equal(normalizarRecibo('READ'), 'LIDA')
  assert.equal(normalizarRecibo(5), 'REPRODUZIDA')
  assert.equal(normalizarRecibo('PLAYED'), 'REPRODUZIDA')
  // Desconhecido nunca vira recibo inventado.
  assert.equal(normalizarRecibo('ERROR'), null)
  assert.equal(normalizarRecibo(0), null)
  assert.equal(normalizarRecibo(null), null)
  assert.equal(avancarRecibo(null, 'ACEITA'), 'ACEITA')
  assert.equal(avancarRecibo('ACEITA', 'ENTREGUE'), 'ENTREGUE')
  assert.equal(avancarRecibo('ENTREGUE', 'ENTREGUE'), null) // duplicado
  assert.equal(avancarRecibo('LIDA', 'ENTREGUE'), null) // fora de ordem
  assert.equal(avancarRecibo('LIDA', 'REPRODUZIDA'), 'REPRODUZIDA')
  assert.equal(avancarRecibo('REPRODUZIDA', 'ACEITA'), null)
  assert.equal(avancarRecibo('ENTREGUE', null), null)
})

test('eventos: isolamento de carteira, gestão conforme papel e Social Media sem WhatsApp', () => {
  const ellen = { papel: 'VENDEDOR', pessoaChave: 'ellen', escopoDados: 'PROPRIO' as const }
  const naiza = { papel: 'VENDEDOR', pessoaChave: 'naiza', escopoDados: 'PROPRIO' as const }
  const gestao = { papel: 'SUPERVISOR', pessoaChave: 'sup', escopoDados: 'EQUIPE' as const }
  const dono = { papel: 'DONO', pessoaChave: 'EQUIPE', escopoDados: 'EQUIPE' as const }
  const sm = { papel: 'SOCIAL_MEDIA', pessoaChave: 'sm1', escopoDados: 'SOCIAL' as const }
  const msgEllen = { tipo: 'WHATSAPP_MENSAGEM_NOVA', pessoaAlvo: 'ellen' }
  assert.equal(eventoVisivel(ellen, msgEllen), true)
  assert.equal(eventoVisivel(naiza, msgEllen), false) // outra carteira não vaza
  assert.equal(eventoVisivel(gestao, msgEllen), true)
  assert.equal(eventoVisivel(dono, msgEllen), true)
  assert.equal(eventoVisivel(sm, msgEllen), false)
  assert.equal(eventoVisivel(sm, { tipo: 'WHATSAPP_RECIBO', pessoaAlvo: 'sm1' }), false)
  assert.equal(eventoVisivel(sm, { tipo: 'DIRETIVA_NOVA', pessoaAlvo: 'sm1' }), true)
  assert.equal(eventoVisivel(sm, { tipo: 'MENSAGEM_AGENTE_NOVA', pessoaAlvo: 'ellen' }), false)
  assert.equal(eventoVisivel(ellen, { tipo: 'DIRETIVA_NOVA', pessoaAlvo: 'naiza' }), false)
  assert.equal(eventoVisivel(dono, { tipo: 'MENSAGEM_AGENTE_NOVA', pessoaAlvo: 'EQUIPE' }), true)
})

test('histórico: cursor estável com timestamps iguais, sem duplicar nem pular', () => {
  const t = Date.parse('2026-12-18T22:29:00Z')
  const msgs = [
    { criadoEmMs: t, id: 'a' }, { criadoEmMs: t, id: 'b' }, { criadoEmMs: t, id: 'c' },
    { criadoEmMs: t + 1000, id: 'd' }, { criadoEmMs: t - 1000, id: 'z' },
  ]
  const ordenadas = [...msgs].sort(compararHistorico).map(m => m.id)
  assert.deepEqual(ordenadas, ['z', 'a', 'b', 'c', 'd'])
  // Paginação anterior a partir de 'c' (mesmo timestamp): só a/b/z, nunca c de novo.
  const cursorC = { criadoEmMs: t, id: 'c' }
  const anteriores = msgs.filter(m => compararHistorico(m, cursorC) < 0).sort(compararHistorico).map(m => m.id)
  assert.deepEqual(anteriores, ['z', 'a', 'b'])
  const posteriores = msgs.filter(m => compararHistorico(m, cursorC) > 0).sort(compararHistorico).map(m => m.id)
  assert.deepEqual(posteriores, ['d'])
  // Codifica/decodifica e rejeita cursor inválido.
  const cod = codificarCursorHistorico(cursorC)
  assert.deepEqual(decodificarCursorHistorico(cod), cursorC)
  assert.equal(decodificarCursorHistorico(''), null)
  assert.equal(decodificarCursorHistorico('nao-e-cursor!!'), 'invalido')
  assert.equal(decodificarCursorHistorico(42), 'invalido')
  // Filtro Prisma cobre o desempate por id nos dois sentidos.
  const fAnt = filtroCursorHistorico(cursorC, 'anterior') as { OR: unknown[] }
  const fPos = filtroCursorHistorico(cursorC, 'posterior') as { OR: unknown[] }
  assert.equal(fAnt.OR.length, 2)
  assert.equal(fPos.OR.length, 2)
  assert.match(JSON.stringify(fAnt), /"lt":"c"/)
  assert.match(JSON.stringify(fPos), /"gt":"c"/)
})

test('prévia da conversa: token amarrado a mídia/conversa/pessoa, expira e não troca de pessoa', () => {
  const agora = new Date('2026-12-18T22:00:00Z')
  const t = tokenPreviaConversa(
    { usuarioId: 'loja1', midiaId: 'midia1', conversaId: 'conv1', pessoa: 'ellen' }, agora,
  )
  assert.ok(t)
  const carga = verificarTokenPreviaConversa(t!.token, 'midia1', agora)
  assert.equal(carga?.p, 'ellen')
  assert.equal(carga?.cv, 'conv1')
  assert.equal(carga?.u, 'loja1')
  // Outra mídia não abre com este token.
  assert.equal(verificarTokenPreviaConversa(t!.token, 'midia2', agora), null)
  // Expirado (16 min depois) não abre.
  assert.equal(verificarTokenPreviaConversa(t!.token, 'midia1', new Date(agora.getTime() + 16 * 60_000)), null)
  // Token adulterado não abre.
  assert.equal(verificarTokenPreviaConversa(`${t!.token}x`, 'midia1', agora), null)
  assert.equal(verificarTokenPreviaConversa(null, 'midia1', agora), null)
  // Token de outra pessoa carrega a outra pessoa (a rota revalida carteira).
  const outra = tokenPreviaConversa(
    { usuarioId: 'loja1', midiaId: 'midia1', conversaId: 'conv1', pessoa: 'naiza' }, agora,
  )
  assert.equal(verificarTokenPreviaConversa(outra!.token, 'midia1', agora)?.p, 'naiza')
  assert.notEqual(outra!.token, t!.token)
})

test('transcrição: estado inicial honesto sem provedor; não-áudio não se aplica', () => {
  const provedor = process.env.TRANSCRICAO_PROVEDOR
  const chave = process.env.TRANSCRICAO_API_KEY
  delete process.env.TRANSCRICAO_PROVEDOR
  delete process.env.TRANSCRICAO_API_KEY
  try {
    assert.equal(estadoInicialTranscricao('AUDIO'), 'INDISPONIVEL')
    assert.equal(estadoInicialTranscricao('IMAGEM'), 'NAO_APLICAVEL')
    assert.equal(estadoInicialTranscricao('VIDEO'), 'NAO_APLICAVEL')
    process.env.TRANSCRICAO_PROVEDOR = 'provedor-x'
    process.env.TRANSCRICAO_API_KEY = 'chave-x'
    assert.equal(estadoInicialTranscricao('AUDIO'), 'PENDENTE')
  } finally {
    if (provedor === undefined) delete process.env.TRANSCRICAO_PROVEDOR; else process.env.TRANSCRICAO_PROVEDOR = provedor
    if (chave === undefined) delete process.env.TRANSCRICAO_API_KEY; else process.env.TRANSCRICAO_API_KEY = chave
  }
})

test('retomada de eventos: sequência só avança e lacunas não quebram a ordem', () => {
  // Simula o contrato do outbox: desde=<última> devolve só sequências maiores,
  // em ordem, mesmo com lacunas (rollback) e tipos misturados.
  const outbox = [1, 2, 5, 6, 11, 12].map(sequencia => ({ sequencia }))
  const retomar = (desde: number, limite: number) => outbox.filter(e => e.sequencia > desde).slice(0, limite)
  assert.deepEqual(retomar(0, 3).map(e => e.sequencia), [1, 2, 5])
  assert.deepEqual(retomar(5, 10).map(e => e.sequencia), [6, 11, 12])
  assert.deepEqual(retomar(12, 10), [])
})

test('v14: Doutrina, livro, catálogo, OpenAPI e super prompt expõem tempo real', () => {
  assert.equal(DOUTRINA_ARIES_BASE.versao, 14)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /tempo real/)
  assert.equal(LIVRO_REGRAS_CORPORATIVAS.versao, 14)
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('Tempo real na ponte (v14)')))
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /TEMPO REAL/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /eventos\?desde=/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /não acorda agente parado/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /DESCONHECIDO/)
  const whatsapp = ABAS_MUSE.find(a => a.chave === 'whatsapp')
  assert.ok(whatsapp?.endpoints.some(e => e.endsWith('/eventos')))
  assert.ok(whatsapp?.endpoints.some(e => e.includes('/mensagens')))
  assert.match(whatsapp?.descricao ?? '', /histórico integral paginado/)
  const api = openApiPonteMuse() as any
  assert.equal(api.info.version, '14.0.0')
  assert.ok(api.paths['/pro-labore/muse-pessoal/eventos']?.get)
  assert.ok(api.paths['/pro-labore/muse-pessoal/whatsapp/conversas/{id}/mensagens']?.get)
  const apiSM = openApiPonteMuse('SOCIAL_MEDIA') as any
  assert.equal(apiSM.paths['/pro-labore/muse-pessoal/whatsapp/conversas/{id}/mensagens'], undefined)
})
