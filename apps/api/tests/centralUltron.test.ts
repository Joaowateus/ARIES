// Central Ultron: regras puras de diretiva, hierarquia e isolamento.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  HIERARQUIA_ULTRON, compararDiretivas, destinatariosDoAlvo, diretivaAberta, podeCancelarDiretiva,
  podeArquivarVencida, podeCriarDiretiva, podeCriarDiretivaPelaPonte, statusEfetivoDiretiva, transicaoConfirmacao,
  validarEntradaDiretiva, veCentralInteira,
} from '../src/lib/centralUltron'
import { ABAS_MUSE, acessoAbaMuse } from '../src/lib/musePessoalCatalogo'

const agora = new Date('2026-12-17T20:00:00Z')

test('vencida é derivada do prazo, nunca sobrescreve concluída/cancelada', () => {
  const passado = new Date('2026-12-17T19:00:00Z')
  const futuro = new Date('2026-12-18T12:00:00Z')
  assert.equal(statusEfetivoDiretiva('PENDENTE', passado, null, agora), 'VENCIDA')
  assert.equal(statusEfetivoDiretiva('RECEBIDA', passado, null, agora), 'VENCIDA')
  assert.equal(statusEfetivoDiretiva('PENDENTE', futuro, null, agora), 'PENDENTE')
  assert.equal(statusEfetivoDiretiva('RECEBIDA', null, null, agora), 'RECEBIDA')
  assert.equal(statusEfetivoDiretiva('CONCLUIDA', passado, null, agora), 'CONCLUIDA')
  assert.equal(statusEfetivoDiretiva('PENDENTE', futuro, agora, agora), 'CANCELADA')
  assert.equal(diretivaAberta('VENCIDA'), true)
  assert.equal(diretivaAberta('CONCLUIDA'), false)
})

test('quem cria: dono e supervisor na tela; pela ponte só a chave do dono (Ultron)', () => {
  assert.equal(podeCriarDiretiva('DONO'), true)
  assert.equal(podeCriarDiretiva('SUPERVISOR'), true)
  assert.equal(podeCriarDiretiva('VENDEDOR'), false)
  assert.equal(podeCriarDiretivaPelaPonte('DONO', 'EQUIPE'), true)
  assert.equal(podeCriarDiretivaPelaPonte('SUPERVISOR', 'v1'), false)
  assert.equal(podeCriarDiretivaPelaPonte('VENDEDOR', 'v1'), false)
  assert.equal(podeCriarDiretivaPelaPonte('DONO', 'v1'), false)
  assert.equal(veCentralInteira('DONO'), true)
  assert.equal(veCentralInteira('SUPERVISOR'), true)
  assert.equal(veCentralInteira('VENDEDOR'), false)
})

test('cancelar: dono qualquer uma, supervisor só a dele, cancelada não recancela', () => {
  const doSupervisor = { criadoPorPessoa: 'sup1', canceladaEm: null }
  const doDono = { criadoPorPessoa: 'EQUIPE', canceladaEm: null }
  assert.equal(podeCancelarDiretiva('DONO', 'EQUIPE', doSupervisor), true)
  assert.equal(podeCancelarDiretiva('SUPERVISOR', 'sup1', doSupervisor), true)
  assert.equal(podeCancelarDiretiva('SUPERVISOR', 'sup2', doSupervisor), false)
  assert.equal(podeCancelarDiretiva('SUPERVISOR', 'sup1', doDono), false)
  assert.equal(podeCancelarDiretiva('VENDEDOR', 'sup1', doSupervisor), false)
  assert.equal(podeCancelarDiretiva('DONO', 'EQUIPE', { criadoPorPessoa: 'EQUIPE', canceladaEm: agora }), false)
})

test('alvo pessoa/equipe/todos monta destinatários sem repetir', () => {
  assert.deepEqual(destinatariosDoAlvo('PESSOA', 'v1', ['v1', 'v2']), ['v1'])
  assert.deepEqual(destinatariosDoAlvo('PESSOA', 'EQUIPE', ['v1']), ['EQUIPE'])
  assert.deepEqual(destinatariosDoAlvo('EQUIPE', null, ['v1', 'v2', 'v1']), ['v1', 'v2'])
  assert.deepEqual(destinatariosDoAlvo('TODOS', null, ['v1', 'v2']), ['v1', 'v2', 'EQUIPE'])
  assert.deepEqual(destinatariosDoAlvo('EQUIPE', null, []), [])
})

test('entrada válida limpa e inválida explica', () => {
  const ok = validarEntradaDiretiva({ titulo: '  Amanhã: follow dos parados ', instrucao: 'Abordar os leads parados antes das 10h.', prioridade: 'alta', prazoEm: '2026-12-18T13:00:00Z', alvoTipo: 'PESSOA', pessoaId: 'v1' })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.dados.titulo, 'Amanhã: follow dos parados')
    assert.equal(ok.dados.prioridade, 'ALTA')
    assert.equal(ok.dados.prazoEm?.toISOString(), '2026-12-18T13:00:00.000Z')
  }
  const padrao = validarEntradaDiretiva({ titulo: 'Teste', instrucao: 'Fazer tal coisa', alvoTipo: 'TODOS' })
  assert.equal(padrao.ok, true)
  if (padrao.ok) { assert.equal(padrao.dados.prioridade, 'NORMAL'); assert.equal(padrao.dados.pessoaId, null) }
  for (const ruim of [
    { titulo: 'oi', instrucao: 'x'.repeat(10), alvoTipo: 'TODOS' },
    { titulo: 'Teste', instrucao: 'ok ok', prioridade: 'MAXIMA', alvoTipo: 'TODOS' },
    { titulo: 'Teste', instrucao: 'ok ok', prazoEm: 'amanhã', alvoTipo: 'TODOS' },
    { titulo: 'Teste', instrucao: 'ok ok', alvoTipo: 'LOJA' },
    { titulo: 'Teste', instrucao: 'ok ok', alvoTipo: 'PESSOA' },
  ]) assert.equal(validarEntradaDiretiva(ruim).ok, false, JSON.stringify(ruim))
})

test('confirmar: pendente→recebida→concluída; concluída/cancelada não volta', () => {
  assert.equal(transicaoConfirmacao('PENDENTE', 'RECEBIDA'), 'RECEBIDA')
  assert.equal(transicaoConfirmacao('RECEBIDA', 'CONCLUIDA'), 'CONCLUIDA')
  assert.equal(transicaoConfirmacao('PENDENTE', 'CONCLUIDA'), 'CONCLUIDA')
  // Idempotente (auditoria item 5): repetir não erra nem regride.
  assert.equal(transicaoConfirmacao('RECEBIDA', 'RECEBIDA'), 'RECEBIDA')
  assert.equal(transicaoConfirmacao('CONCLUIDA', 'RECEBIDA'), 'CONCLUIDA')
  assert.equal(transicaoConfirmacao('CONCLUIDA', 'CONCLUIDA'), 'CONCLUIDA')
  assert.equal(transicaoConfirmacao('ARQUIVADA', 'CONCLUIDA'), null)
  assert.equal(transicaoConfirmacao('CANCELADA', 'CONCLUIDA'), null)
  assert.equal(transicaoConfirmacao('PENDENTE', 'APAGAR'), null)
})

test('ordem do agente: vencida e urgente primeiro, concluída por último', () => {
  const base = { prazoEm: null, criadoEm: agora }
  const itens = [
    { ...base, prioridade: 'NORMAL', statusEfetivo: 'CONCLUIDA' as const },
    { ...base, prioridade: 'BAIXA', statusEfetivo: 'PENDENTE' as const },
    { ...base, prioridade: 'URGENTE', statusEfetivo: 'PENDENTE' as const },
    { ...base, prioridade: 'NORMAL', statusEfetivo: 'VENCIDA' as const },
  ].sort(compararDiretivas)
  assert.deepEqual(itens.map(i => `${i.statusEfetivo}/${i.prioridade}`), [
    'VENCIDA/NORMAL', 'PENDENTE/URGENTE', 'PENDENTE/BAIXA', 'CONCLUIDA/NORMAL',
  ])
})

test('hierarquia documentada e aba no catálogo para todo papel', () => {
  assert.equal(HIERARQUIA_ULTRON.centro, 'ULTRON')
  assert.match(HIERARQUIA_ULTRON.regra, /precedência operacional/)
  assert.match(HIERARQUIA_ULTRON.regra, /busca primeiro no ARIES\/Ultron/)
  assert.match(HIERARQUIA_ULTRON.regra, /conversa pessoal.*livre/)
  const aba = ABAS_MUSE.find(a => a.chave === 'central-ultron')
  assert.ok(aba)
  assert.ok(aba.endpoints.some(e => e.endsWith('/diretivas')))
  for (const papel of ['DONO', 'SUPERVISOR', 'VENDEDOR']) {
    const acesso = acessoAbaMuse('central-ultron', {
      papel, escopoDados: papel === 'VENDEDOR' ? 'PROPRIO' : 'EQUIPE', permissoes: {},
    })
    assert.equal(acesso.disponivel, true, papel)
  }
})

import {
  DOUTRINA_ARIES_BASE, LIVRO_REGRAS_CORPORATIVAS, doutrinaDesatualizada, podeEnviarMensagemAgente,
  proximaVersaoDoutrina, validarMensagemAgente, validarPublicacaoDoutrina, veAuditoriaMensagens,
} from '../src/lib/centralUltron'

test('livro de regras corporativas: precedência João > Ultron > diretivas > agente > conversa livre', () => {
  assert.deepEqual([...LIVRO_REGRAS_CORPORATIVAS.precedencia], ['JOAO', 'ULTRON_CENTRAL', 'DIRETIVAS_SISTEMA', 'AGENTE_PESSOAL', 'CONVERSA_LIVRE'])
  const texto = LIVRO_REGRAS_CORPORATIVAS.regras.join(' ')
  for (const trecho of ['busca primeiro no ARIES/Ultron', 'proibido inventar número', 'escala para João/Ultron',
    'Privacidade e isolamento', 'WhatsApp comercial destravado e prévia da mídia (v9)', 'Liberdade pessoal preservada']) {
    assert.ok(texto.includes(trecho), trecho)
  }
})

test('mensagem agente↔agente: permissão por papel e auditoria só do dono', () => {
  assert.equal(podeEnviarMensagemAgente('VENDEDOR', 'PESSOA'), true)
  assert.equal(podeEnviarMensagemAgente('VENDEDOR', 'EQUIPE'), false)
  assert.equal(podeEnviarMensagemAgente('VENDEDOR', 'TODOS'), false)
  assert.equal(podeEnviarMensagemAgente('SUPERVISOR', 'EQUIPE'), true)
  assert.equal(podeEnviarMensagemAgente('DONO', 'TODOS'), true)
  assert.equal(veAuditoriaMensagens('DONO'), true)
  assert.equal(veAuditoriaMensagens('SUPERVISOR'), false)
  assert.equal(veAuditoriaMensagens('VENDEDOR'), false)
  const ok = validarMensagemAgente({ assunto: 'Foco de amanhã', mensagem: 'Avisa ela do follow.', alvoTipo: 'PESSOA', pessoaId: 'v1' })
  assert.equal(ok.ok, true)
  assert.equal(validarMensagemAgente({ assunto: 'Oi', mensagem: 'x'.repeat(10), alvoTipo: 'PESSOA' }).ok, false)
  assert.equal(validarMensagemAgente({ assunto: 'Teste ok', mensagem: 'mensagem ok', alvoTipo: 'LOJA' }).ok, false)
})

test('Doutrina ARIES versionada: leitura obrigatória, confirmação e desatualizado', () => {
  assert.equal(DOUTRINA_ARIES_BASE.versao, 24)
  assert.match(DOUTRINA_ARIES_BASE.leituraObrigatoria, /Antes de qualquer resposta/)
  assert.match(DOUTRINA_ARIES_BASE.leituraObrigatoria, /1 minuto/)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /v14/)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /agentes conversam entre si/)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /base de conhecimento/)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /WhatsApp comercial destravado/)
  assert.match(DOUTRINA_ARIES_BASE.leituraObrigatoria, /24h todos os dias, sem janela comercial/)
  assert.doesNotMatch(DOUTRINA_ARIES_BASE.leituraObrigatoria, /8h|horário comercial(?!.*sem)/)
  assert.match(DOUTRINA_ARIES_BASE.leituraObrigatoria, /confirma a versão lida/)
  assert.match(DOUTRINA_ARIES_BASE.leituraObrigatoria, /desatualizado/)
  assert.equal(doutrinaDesatualizada(null, 1), true)
  assert.equal(doutrinaDesatualizada(1, 2), true)
  assert.equal(doutrinaDesatualizada(2, 3), true)
  assert.equal(doutrinaDesatualizada(3, 3), false)
  assert.equal(proximaVersaoDoutrina(null), 25)
  assert.equal(proximaVersaoDoutrina(2), 25)
  assert.equal(proximaVersaoDoutrina(3), 25)
  assert.equal(proximaVersaoDoutrina(9), 25)
  assert.equal(proximaVersaoDoutrina(23), 25)
  assert.equal(proximaVersaoDoutrina(23), 25)
  const ok = validarPublicacaoDoutrina({
    titulo: 'Doutrina ARIES v8', regras: '- regra um\n- regra dois',
    diretrizes: 'Diretrizes vigentes da operação.', informacoes: 'Informações corporativas do ecossistema.',
  })
  assert.equal(ok.ok, true)
  assert.equal(validarPublicacaoDoutrina({ titulo: 'x', regras: 'curta', diretrizes: 'curta', informacoes: 'curta' }).ok, false)
})

import { CONSULTA_AUTOMATICA_DIRETIVAS, SUPER_PROMPT_AGENTE_ARIES, proximaConsultaDiretivas } from '../src/lib/centralUltron'

test('consulta automática v8: alvo 1 minuto 24h sem janela comercial, limite honesto e super prompt', () => {
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.alvoSegundos, 60)
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.proximaConsultaSegundos, 60)
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.endpointLeve, 'GET /pro-labore/muse-pessoal/diretivas/pendentes')
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.endpointCompleto, 'GET /pro-labore/muse-pessoal/diretivas')
  const agora = new Date('2026-12-17T19:00:00.000Z')
  assert.equal(proximaConsultaDiretivas(agora).getTime() - agora.getTime(), 60000)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /ao iniciar qualquer conversa/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /antes de qualquer resposta/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /alvo de verificar a cada 1 minuto/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /alvo de 1 minuto, 24h todos os dias, sem janela comercial; se a plataforma não permitir, menor intervalo possível e declarar a cadência real/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /nunca prometer loop contínuo ocioso/)
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.janelaConsulta, '24h, todos os dias (sem janela comercial)')
  assert.doesNotMatch(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /8h–18h/)
  assert.doesNotMatch(SUPER_PROMPT_AGENTE_ARIES, /8h às 18h|segunda a sábado/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /se a plataforma não permitir, vale o menor intervalo possível e o agente declara a cadência real/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /Não esperar a pessoa pedir/)
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.instrucaoPronta, SUPER_PROMPT_AGENTE_ARIES)
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.superPrompt, SUPER_PROMPT_AGENTE_ARIES)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /ECOSSISTEMA VIVO EM EVOLUÇÃO/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /Nunca opere com memória velha/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /confirme a nova versão na Central/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /consciência operacional coletiva/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /buscando melhorias ativamente/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /perguntando ao Ultron o que de novo temos/)
  for (const trecho of [
    /REGISTRO PERMANENTE/, /memória permanente/, /tarefa recorrente/,
    /João > Ultron\/Central Ultron > diretivas do sistema > você \(agente pessoal\) > conversa livre/,
    /diretivas\/pendentes/, /GET \/pro-labore\/muse-pessoal\/diretivas\b/,
    /"acao":"RECEBIDA"/, /"acao":"CONCLUIDA"/, /doutrina\/confirmar/,
    /NUNCA INVENTAR/, /P1/, /AGENTE ↔ AGENTE SÓ PELA CENTRAL/,
    /WHATSAPP COMERCIAL DESTRAVADO/, /LIBERDADE PESSOAL/,
    /Se a plataforma não permitir 1 minuto/, /cadência real/,
  ]) assert.match(SUPER_PROMPT_AGENTE_ARIES, trecho)
  assert.equal(HIERARQUIA_ULTRON.consultaAutomatica, CONSULTA_AUTOMATICA_DIRETIVAS)
  assert.equal(DOUTRINA_ARIES_BASE.consultaAutomatica, CONSULTA_AUTOMATICA_DIRETIVAS)
  assert.equal(LIVRO_REGRAS_CORPORATIVAS.versao, 24)
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('24h todos os dias, sem janela comercial')))
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('alvo de verificar a cada 1 minuto')))
  const aba = ABAS_MUSE.find(a => a.chave === 'central-ultron')
  assert.ok(aba?.endpoints.some(e => e.endsWith('/diretivas/pendentes')))
  assert.match(aba?.descricao ?? '', /alvo de 1 minuto, 24h todos os dias, sem janela comercial/)
})


import { openApiPonteMuse, operacoesPonteMuse } from '../src/lib/musePessoalOpenApi'

test('OpenAPI expõe GET da Central e POST de confirmação/mensagens', () => {
  const api = openApiPonteMuse() as any
  assert.equal(api.openapi, '3.1.0')
  assert.ok(api.paths['/pro-labore/muse-pessoal/diretivas/pendentes'].get)
  assert.ok(api.paths['/pro-labore/muse-pessoal/diretivas'].get)
  assert.ok(api.paths['/pro-labore/muse-pessoal/doutrina'].get)
  assert.ok(api.paths['/pro-labore/muse-pessoal/mensagens'].get)
  assert.ok(api.paths['/pro-labore/muse-pessoal/diretivas/{id}/confirmar'].post)
  assert.ok(api.paths['/pro-labore/muse-pessoal/doutrina/confirmar'].post)
  assert.ok(api.paths['/pro-labore/muse-pessoal/mensagens'].post)
  assert.ok(api.paths['/pro-labore/muse-pessoal/mensagens/{id}/confirmar'].post)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/midias'].get)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/whatsapp'].post)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/cadencia'].post)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/disparo'].post)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/disparo/{id}/controlar'].post)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /acoes\/whatsapp/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /pedidoDona: true/)
  assert.doesNotMatch(SUPER_PROMPT_AGENTE_ARIES, /SEM WHATSAPP PARA PESSOAS SEM APROVAÇÃO/)
  assert.ok(operacoesPonteMuse().some(o => o.metodo === 'POST' && o.caminho.endsWith('/doutrina/confirmar')))
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /CONSENTIMENTO E LEALDADE/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /minha instrução permanente/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /openapi\.json/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /Conector somente GET|conector\/helper atual só expõe GET/)
  assert.equal(api.info.version, '24.0.0')
  assert.match(api.info.description, /Doutrina ARIES v24/)
  assert.match(api.info.description, /24h todos os dias, sem janela comercial/)
  assert.match(api.paths['/pro-labore/muse-pessoal/diretivas/pendentes'].get.summary, /24h todos os dias, sem janela comercial/)
})

import { pedidoDaDona, validarWhatsappAgente } from '../src/lib/centralUltron'

test('ações comerciais v8: só a pedido direto da dona, destino do CRM/conversa', () => {
  assert.equal(pedidoDaDona({ pedidoDona: true }), true)
  assert.equal(pedidoDaDona({}), false)
  assert.equal(validarWhatsappAgente({ leadId: 'l1', texto: 'Oi' }).ok, false)
  assert.equal(validarWhatsappAgente({ pedidoDona: true, texto: 'Oi' }).ok, false)
  assert.equal(validarWhatsappAgente({ pedidoDona: true, leadId: 'l1' }).ok, false)
  const ok = validarWhatsappAgente({ pedidoDona: true, leadId: 'l1', midiaId: 'm1', legenda: 'Olha essa', idempotenciaChave: 'envio-12345678' })
  assert.equal(ok.ok, true)
  if (ok.ok) assert.equal(ok.dados.midiaId, 'm1')
  const abaW = ABAS_MUSE.find(a => a.chave === 'whatsapp')
  assert.ok(abaW?.endpoints.some(e => e.includes('/acoes/whatsapp')))
  const abaD = ABAS_MUSE.find(a => a.chave === 'disparo')
  assert.ok(abaD?.endpoints.some(e => e.includes('/acoes/disparo')))
})

import {
  PREVIA_MIDIA_SEGUNDOS, intervaloPrevia, tokenPreviaMidia, verificarTokenPreviaMidia,
} from '../src/lib/musePessoalPreviaMidia'
import { mascararProfundo } from '../src/lib/musePessoal'

test('prévia da mídia v9: token de 15 min amarrado à mídia/pessoa, vencido ou adulterado não abre', () => {
  process.env.PRO_LABORE_JWT_SECRET = 'segredo-de-teste-previa'
  const t0 = new Date('2026-12-18T20:00:00Z')
  const emitido = tokenPreviaMidia({ usuarioId: 'loja1', midiaId: 'midia1', pessoa: 'vendedora1' }, t0)
  assert.ok(emitido)
  assert.equal(PREVIA_MIDIA_SEGUNDOS, 900)
  assert.equal(emitido.expiraEm.getTime() - t0.getTime(), 900_000)
  const carga = verificarTokenPreviaMidia(emitido.token, 'midia1', new Date(t0.getTime() + 60_000))
  assert.equal(carga?.u, 'loja1')
  assert.equal(carga?.p, 'vendedora1')
  assert.equal(carga?.c, 0)
  // outra mídia, vencido, adulterado e lixo: nada abre
  assert.equal(verificarTokenPreviaMidia(emitido.token, 'midia2', t0), null)
  assert.equal(verificarTokenPreviaMidia(emitido.token, 'midia1', new Date(t0.getTime() + 901_000)), null)
  assert.equal(verificarTokenPreviaMidia(emitido.token.slice(0, -2) + 'xx', 'midia1', t0), null)
  assert.equal(verificarTokenPreviaMidia('lixo', 'midia1', t0), null)
  assert.equal(verificarTokenPreviaMidia(undefined, 'midia1', t0), null)
  const capa = tokenPreviaMidia({ usuarioId: 'loja1', midiaId: 'midia1', pessoa: 'EQUIPE', capa: true }, t0)
  assert.equal(verificarTokenPreviaMidia(capa?.token, 'midia1', t0)?.c, 1)
  // o token não carrega chave pessoal nem endereço de armazenamento
  assert.doesNotMatch(emitido.token, /ar_muse_|supabase|blob/)
})

test('prévia da mídia v9: máscara P1 não mutila o link, mas mascara o resto', () => {
  const url = 'https://api.ariessalessystems.app/pro-labore/muse-pessoal/acoes/midias/m1/previa?token=abc12345678901.def'
  const saida = mascararProfundo({ midias: [{ previaUrl: url, capaPreviaUrl: url, legenda: 'liga 91987654321' }] }) as any
  assert.equal(saida.midias[0].previaUrl, url)
  assert.equal(saida.midias[0].capaPreviaUrl, url)
  assert.doesNotMatch(saida.midias[0].legenda, /98765/)
})

test('prévia da mídia v9: Range de vídeo/áudio servido pela API', () => {
  assert.deepEqual(intervaloPrevia('bytes=0-99', 1000), { inicio: 0, fim: 99 })
  assert.deepEqual(intervaloPrevia('bytes=900-', 1000), { inicio: 900, fim: 999 })
  assert.deepEqual(intervaloPrevia('bytes=-100', 1000), { inicio: 900, fim: 999 })
  assert.deepEqual(intervaloPrevia('bytes=0-9999', 1000), { inicio: 0, fim: 999 })
  assert.equal(intervaloPrevia('bytes=1000-', 1000), null)
  assert.equal(intervaloPrevia(undefined, 1000), null)
  assert.equal(intervaloPrevia('items=0-1', 1000), null)
})

test('prévia da mídia v9: super prompt, catálogo e OpenAPI mandam mostrar à dona, nunca ao cliente', () => {
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /previaUrl/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /15 minutos/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /nunca mande o link ao cliente/)
  const api = openApiPonteMuse() as any
  assert.match(api.paths['/pro-labore/muse-pessoal/acoes/midias'].get.summary, /previaUrl/)
  for (const chave of ['whatsapp', 'disparo']) {
    const aba = ABAS_MUSE.find(a => a.chave === chave)
    assert.match(aba?.descricao ?? '', /previaUrl/, chave)
  }
})

import {
  MAPA_ETAPA_CRM, anoVendasValido, codigoLeadHistorico, leadNaCarteira,
  pendenciaDaVenda, validarCorrigirPendenciasAgente, validarLeadHistoricoAgente,
  validarMoverEtapaAgente, validarVincularVendaAgente, vendaNaCarteira,
} from '../src/lib/musePessoalCrm'

test('vendas do ano v10: ano válido, código numérico e pendência explícita', () => {
  assert.equal(anoVendasValido('2026'), 2026)
  assert.equal(anoVendasValido('abc'), null)
  assert.equal(anoVendasValido(1999), null)
  assert.equal(codigoLeadHistorico(2026, 7), 'VENDA-2026-0007')
  assert.equal(pendenciaDaVenda({ situacao: 'CONFIRMADA' }, null), 'SEM_LEAD')
  assert.equal(pendenciaDaVenda({ situacao: 'CONFIRMADA' }, { etapa: 'ABORDADO', estagio: 'ABORDADO' }), 'FORA_DE_VENDA')
  assert.equal(pendenciaDaVenda({ situacao: 'CONFIRMADA' }, { etapa: 'VENDA', estagio: 'FECHADO' }), null)
  assert.equal(pendenciaDaVenda({ situacao: 'CANCELADA' }, null), null)
  assert.deepEqual(MAPA_ETAPA_CRM.VENDA, { estagio: 'FECHADO', fase: 'FECHAMENTO' })
})

test('CRM v10: só a pedido direto da dona, validação das quatro ações', () => {
  assert.equal(validarMoverEtapaAgente({ leadId: 'l1', etapa: 'PROPOSTA' }).ok, false)
  assert.equal(validarMoverEtapaAgente({ pedidoDona: true, leadId: 'l1', etapa: 'X' }).ok, false)
  const mover = validarMoverEtapaAgente({ pedidoDona: true, leadId: 'l1', etapa: 'proposta', motivo: 'pediu' })
  assert.equal(mover.ok, true)
  if (mover.ok) assert.equal(mover.dados.etapa, 'PROPOSTA')
  assert.equal(validarVincularVendaAgente({ leadId: 'l1', vendaId: 'v1' }).ok, false)
  assert.equal(validarVincularVendaAgente({ pedidoDona: true, leadId: 'l1', vendaId: 'v1' }).ok, true)
  assert.equal(validarLeadHistoricoAgente({ vendaId: 'v1' }).ok, false)
  assert.equal(validarLeadHistoricoAgente({ pedidoDona: true, vendaId: 'v1' }).ok, true)
  assert.equal(validarCorrigirPendenciasAgente({ ano: 2026 }).ok, false)
  const corrigir = validarCorrigirPendenciasAgente({ pedidoDona: true, ano: 2026 })
  assert.equal(corrigir.ok, true)
  if (corrigir.ok) assert.equal(corrigir.dados.ano, 2026)
})

test('CRM v10: isolamento — vendedor só a própria carteira, gestão a equipe', () => {
  const ellen = { escopoDados: 'PROPRIO' as const, vendedorId: 'ellen' }
  const gestao = { escopoDados: 'EQUIPE' as const, vendedorId: null }
  assert.equal(leadNaCarteira(ellen, { vendedorId: 'ellen' }), true)
  assert.equal(leadNaCarteira(ellen, { vendedorId: 'naiza' }), false)
  assert.equal(leadNaCarteira(ellen, { vendedorId: 'naiza', responsavelFechamentoId: 'ellen' }), true)
  assert.equal(leadNaCarteira(ellen, { vendedorId: null }), false)
  assert.equal(vendaNaCarteira(ellen, { vendedorId: 'ellen' }), true)
  assert.equal(vendaNaCarteira(ellen, { vendedorId: 'naiza' }), false)
  assert.equal(vendaNaCarteira(ellen, { vendedorId: null }), false)
  assert.equal(leadNaCarteira(gestao, { vendedorId: 'naiza' }), true)
  assert.equal(vendaNaCarteira(gestao, { vendedorId: 'naiza' }), true)
})

test('v10: super prompt, catálogo e OpenAPI expõem vendas-ano e CRM a pedido da dona', () => {
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /Doutrina ARIES v24/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /vendas-ano\?ano=2026/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /acoes\/crm\/mover-etapa/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /sem inventar nome\/telefone/)
  const api = openApiPonteMuse() as any
  assert.ok(api.paths['/pro-labore/muse-pessoal/vendas-ano'].get)
  assert.ok(api.paths['/pro-labore/muse-pessoal/crm/pendencias-vendas'].get)
  for (const rota of ['mover-etapa', 'vincular-venda', 'lead-historico', 'corrigir-pendencias']) {
    const op = api.paths[`/pro-labore/muse-pessoal/acoes/crm/${rota}`].post
    assert.ok(op, rota)
    assert.deepEqual(op.requestBody.content['application/json'].schema.properties.pedidoDona, { type: 'boolean', const: true })
  }
  const comercial = ABAS_MUSE.find(a => a.chave === 'comercial')
  assert.ok(comercial?.endpoints.some(e => e.endsWith('/vendas-ano')))
  assert.match(comercial?.descricao ?? '', /só as próprias vendas/)
  const crm = ABAS_MUSE.find(a => a.chave === 'crm')
  assert.ok(crm?.endpoints.some(e => e.includes('/acoes/crm/mover-etapa')))
  assert.match(crm?.descricao ?? '', /pedidoDona/)
})


test('v12 Social Media: OpenAPI da chave SM lista social + base de conhecimento + Central; mensagem só para uma pessoa', () => {
  const apiSM = openApiPonteMuse('SOCIAL_MEDIA') as any
  for (const rota of ['/pro-labore/muse-pessoal/social-app', '/pro-labore/muse-pessoal/social',
    '/pro-labore/muse-pessoal/social-app/pautas', '/pro-labore/muse-pessoal/social-app/calendario',
    '/pro-labore/muse-pessoal/social-app/atendimento', '/pro-labore/muse-pessoal/social-app/desempenho',
    '/pro-labore/muse-pessoal/social-app/referencias', '/pro-labore/muse-pessoal/estoque',
    '/pro-labore/muse-pessoal/conhecimento', '/pro-labore/muse-pessoal/conhecimento/busca',
    '/pro-labore/muse-pessoal/conhecimento/indicadores', '/pro-labore/muse-pessoal/conhecimento/indicadores/{id}',
    '/pro-labore/muse-pessoal/conhecimento/verbete/{id}/versoes',
    '/pro-labore/muse-pessoal/busca', '/pro-labore/muse-pessoal/diretivas/pendentes']) {
    assert.ok(apiSM.paths[rota]?.get, rota)
  }
  for (const rota of ['/pro-labore/muse-pessoal/crm', '/pro-labore/muse-pessoal/whatsapp',
    '/pro-labore/muse-pessoal/disparo', '/pro-labore/muse-pessoal/trafego', '/pro-labore/muse-pessoal/comercial',
    '/pro-labore/muse-pessoal/equipe', '/pro-labore/muse-pessoal/configuracoes', '/pro-labore/muse-pessoal/vendas-ano',
    '/pro-labore/muse-pessoal/home', '/pro-labore/muse-pessoal/painel', '/pro-labore/muse-pessoal/inteligencia']) {
    assert.equal(apiSM.paths[rota], undefined, rota)
  }
  for (const rota of ['pautas', 'pautas/{id}/mover', 'pautas/{id}/agendar']) {
    const op = apiSM.paths[`/pro-labore/muse-pessoal/acoes/social/${rota}`].post
    assert.deepEqual(op.requestBody.content['application/json'].schema.properties.pedidoDona, { type: 'boolean', const: true })
  }
  assert.ok(apiSM.paths['/pro-labore/muse-pessoal/acoes/social/conversas/{id}/responder'].post)
  assert.equal(apiSM.paths['/pro-labore/muse-pessoal/acoes/whatsapp'], undefined)
  assert.equal(apiSM.paths['/pro-labore/muse-pessoal/acoes/crm/mover-etapa'], undefined)
  assert.equal(podeEnviarMensagemAgente('SOCIAL_MEDIA', 'PESSOA'), true)
  assert.equal(podeEnviarMensagemAgente('SOCIAL_MEDIA', 'EQUIPE'), false)
  assert.equal(podeEnviarMensagemAgente('SOCIAL_MEDIA', 'TODOS'), false)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /SOCIAL_MEDIA/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /acoes\/social/)
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('Agente pessoal do Social Media e base de conhecimento (v12)')))
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /BASE DE CONHECIMENTO DO SISTEMA \(v12\)/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /conhecimento\/busca\?q=termo/)
  assert.equal(LIVRO_REGRAS_CORPORATIVAS.versao, 24)
})


import {
  contemPiiOuSegredo, opcoesAlvoMensagem, podeAprovarAprendizado, podeVerAprendizado,
  validarAprendizadoAgente,
} from '../src/lib/centralUltron'

test('v13 agentes conversam: destinatários/opções por papel e tipos de mensagem', () => {
  assert.deepEqual(opcoesAlvoMensagem('VENDEDOR').map(o => [o.alvoTipo, o.permitido]), [
    ['PESSOA', true], ['EQUIPE', false], ['TODOS', false],
  ])
  assert.deepEqual(opcoesAlvoMensagem('SOCIAL_MEDIA').map(o => o.permitido), [true, false, false])
  assert.deepEqual(opcoesAlvoMensagem('SUPERVISOR').map(o => o.permitido), [true, true, true])
  assert.deepEqual(opcoesAlvoMensagem('DONO').map(o => o.permitido), [true, true, true])
  const conhecimento = validarMensagemAgente({
    assunto: 'Objeção de entrada', mensagem: 'Quando o cliente trava na entrada, mostrar a parcela antes do total funcionou.',
    tipo: 'experiencia', alvoTipo: 'PESSOA', pessoaId: 'v2',
  })
  assert.equal(conhecimento.ok, true)
  if (conhecimento.ok) assert.equal(conhecimento.dados.tipo, 'EXPERIENCIA')
  const resposta = validarMensagemAgente({
    assunto: 'Re: foco', mensagem: 'Recebido, vou fazer hoje.', alvoTipo: 'PESSOA', pessoaId: 'v1', emRespostaAId: 'm1',
  })
  assert.equal(resposta.ok, true)
  if (resposta.ok) assert.equal(resposta.dados.tipo, 'RESPOSTA')
  assert.equal(validarMensagemAgente({
    assunto: 'Teste ok', mensagem: 'mensagem ok', tipo: 'SPAM', alvoTipo: 'PESSOA', pessoaId: 'v1',
  }).ok, false)
  // conhecimento/experiência com PII/segredo não circula
  for (const texto of ['liga para 91 98765-4321', 'cpf 123.456.789-09', 'email cliente@exemplo.com', 'senha: abc123']) {
    assert.equal(contemPiiOuSegredo(texto), true, texto)
    assert.equal(validarMensagemAgente({
      assunto: 'Experiência', mensagem: texto, tipo: 'CONHECIMENTO', alvoTipo: 'PESSOA', pessoaId: 'v1',
    }).ok, false, texto)
  }
})

test('v13 aprendizado: opt-in + sem PII obrigatórios, visibilidade por papel e aprovação da gestão', () => {
  const base = {
    titulo: 'Parcela antes do total', conteudo: 'Mostrar a parcela mensal antes do valor total reduziu a trava na entrada.',
    categoria: 'ARGUMENTO', visibilidade: 'PAPEL', palavrasChave: ['Entrada', 'parcela'],
  }
  assert.equal(validarAprendizadoAgente(base).ok, false) // sem opt-in/semPii
  assert.equal(validarAprendizadoAgente({ ...base, optIn: true }).ok, false)
  assert.equal(validarAprendizadoAgente({ ...base, semPii: true }).ok, false)
  const ok = validarAprendizadoAgente({ ...base, optIn: true, semPii: true })
  assert.equal(ok.ok, true)
  if (ok.ok) assert.deepEqual(ok.dados.palavrasChave, ['entrada', 'parcela'])
  assert.equal(validarAprendizadoAgente({
    ...base, optIn: true, semPii: true, conteudo: 'O cliente do telefone 91 98765-4321 aceitou depois da simulação.',
  }).ok, false)
  // aprendizado embutido na mensagem exige o mesmo opt-in
  assert.equal(validarMensagemAgente({
    assunto: 'Aprendizado', mensagem: 'Parcela antes do total funcionou na negociação de hoje.',
    tipo: 'APRENDIZADO', alvoTipo: 'PESSOA', pessoaId: 'EQUIPE',
    aprendizado: { registrar: true, visibilidade: 'EQUIPE' },
  }).ok, false)
  const comAprendizado = validarMensagemAgente({
    assunto: 'Aprendizado', mensagem: 'Parcela antes do total funcionou na negociação de hoje.',
    tipo: 'APRENDIZADO', alvoTipo: 'PESSOA', pessoaId: 'EQUIPE',
    aprendizado: { registrar: true, optIn: true, semPii: true, visibilidade: 'EQUIPE' },
  })
  assert.equal(comAprendizado.ok, true)
  if (comAprendizado.ok) assert.equal(comAprendizado.dados.aprendizado?.visibilidade, 'EQUIPE')

  const pendentePapel = { autorPessoa: 'v1', autorPapel: 'VENDEDOR', visibilidade: 'PAPEL', status: 'PARA_REVISAR' }
  assert.equal(podeVerAprendizado('VENDEDOR', 'v1', pendentePapel), true) // autor
  assert.equal(podeVerAprendizado('VENDEDOR', 'v2', pendentePapel), false) // colega não vê pendente
  assert.equal(podeVerAprendizado('SUPERVISOR', 'sup', pendentePapel), true) // gestão revisa
  assert.equal(podeVerAprendizado('DONO', 'EQUIPE', pendentePapel), true)
  const aprovadoPapel = { ...pendentePapel, status: 'APROVADO' }
  assert.equal(podeVerAprendizado('VENDEDOR', 'v2', aprovadoPapel), true)
  assert.equal(podeVerAprendizado('SOCIAL_MEDIA', 'sm', aprovadoPapel), false)
  assert.equal(podeVerAprendizado('SOCIAL_MEDIA', 'sm', { ...aprovadoPapel, visibilidade: 'EQUIPE' }), true)
  assert.equal(podeVerAprendizado('SUPERVISOR', 'sup', { ...pendentePapel, visibilidade: 'PRIVADO' }), false)
  assert.equal(podeAprovarAprendizado('VENDEDOR', 'v2', pendentePapel), false)
  assert.equal(podeAprovarAprendizado('SUPERVISOR', 'v1', pendentePapel), false) // autor não aprova o próprio
  assert.equal(podeAprovarAprendizado('SUPERVISOR', 'sup', pendentePapel), true)
  assert.equal(podeAprovarAprendizado('DONO', 'EQUIPE', pendentePapel), true)
  assert.equal(podeAprovarAprendizado('DONO', 'EQUIPE', aprovadoPapel), false)
})

test('v13 catálogo/OpenAPI/super prompt expõem destinatários, conversa, resposta e aprendizados', () => {
  const api = openApiPonteMuse() as any
  assert.equal(api.info.version, '24.0.0')
  for (const rota of ['/pro-labore/muse-pessoal/agentes/destinatarios', '/pro-labore/muse-pessoal/mensagens/conversas/{conversaId}', '/pro-labore/muse-pessoal/aprendizados']) {
    assert.ok(api.paths[rota]?.get, rota)
  }
  for (const rota of ['/pro-labore/muse-pessoal/mensagens/{id}/responder', '/pro-labore/muse-pessoal/aprendizados', '/pro-labore/muse-pessoal/aprendizados/{id}/aprovar']) {
    assert.ok(api.paths[rota]?.post, rota)
  }
  const corpo = api.paths['/pro-labore/muse-pessoal/mensagens'].post.requestBody.content['application/json'].schema
  assert.deepEqual(corpo.properties.tipo.enum, ['CONVERSA', 'PERGUNTA', 'RESPOSTA', 'CONHECIMENTO', 'EXPERIENCIA', 'APRENDIZADO'])
  assert.deepEqual(corpo.properties.aprendizado.properties.optIn, { type: 'boolean', const: true })
  const apiSM = openApiPonteMuse('SOCIAL_MEDIA') as any
  assert.ok(apiSM.paths['/pro-labore/muse-pessoal/agentes/destinatarios']?.get)
  assert.ok(apiSM.paths['/pro-labore/muse-pessoal/aprendizados']?.get)
  assert.ok(apiSM.paths['/pro-labore/muse-pessoal/mensagens/{id}/responder']?.post)
  assert.equal(apiSM.paths['/pro-labore/muse-pessoal/crm'], undefined)
  const aba = ABAS_MUSE.find(a => a.chave === 'central-ultron')
  for (const trecho of ['/agentes/destinatarios', '/mensagens/conversas/:conversaId', '/mensagens/:id/responder', '/aprendizados']) {
    assert.ok(aba?.endpoints.some(e => e.includes(trecho)), trecho)
  }
  for (const trecho of [/agentes\/destinatarios/, /mensagens\/:id\/responder/, /conversaId/, /opt-in/, /PARA_REVISAR/, /consciência operacional/]) {
    assert.match(SUPER_PROMPT_AGENTE_ARIES, trecho)
  }
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('Agentes conversam e aprendem pela Central (v13)')))
  assert.match(LIVRO_REGRAS_CORPORATIVAS.canalAgentes, /agentes\/destinatarios/)
})

test('v16: decidir e executar — Central facilita o trabalho, sem pergunta genérica nem coerção', () => {
  assert.equal(DOUTRINA_ARIES_BASE.versao, 24)
  assert.equal(LIVRO_REGRAS_CORPORATIVAS.versao, 24)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /v16 — decidir e executar/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /Doutrina ARIES v24/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /16\. DECIDIR E EXECUTAR/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /facilitar a minha função e o meu trabalho/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /atrapalha a mim e a atividade comercial/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /decida o caminho operacional óbvio, execute, me avise com o que fez e confirme RECEBIDA e CONCLUIDA no prazo/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /Não devolva pergunta genérica nem espere eu pedir de novo/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /dúvida real, conflito com um pedido meu, risco de privacidade ou segurança, opt-out, gasto, apagar\/cancelar algo, ou falar com cliente sem pedido direto meu/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /escale na hora para João\/Ultron pela Central, declarando o bloqueio/)
  assert.doesNotMatch(SUPER_PROMPT_AGENTE_ARIES, /demiss|perder o emprego|perder o trabalho/i)
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('Decidir e executar (v16)')))
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('não devolve pergunta genérica')))
  const aba = ABAS_MUSE.find(a => a.chave === 'central-ultron')
  assert.match(aba?.descricao ?? '', /Decidir e executar \(v16\)/)
  const api = openApiPonteMuse() as any
  assert.equal(api.info.version, '24.0.0')
  assert.match(api.info.description, /v16 \(decidir e executar/)
})


test('arquivar vencida sem apagar: só aberta vencida além da carência de 24h', () => {
  const vencidaAntiga = new Date('2026-12-16T10:00:00Z')
  const vencidaRecente = new Date('2026-12-17T19:30:00Z')
  assert.equal(podeArquivarVencida('RECEBIDA', vencidaAntiga, agora), true)
  assert.equal(podeArquivarVencida('PENDENTE', vencidaAntiga, agora), true)
  assert.equal(podeArquivarVencida('RECEBIDA', vencidaRecente, agora), false)
  assert.equal(podeArquivarVencida('CONCLUIDA', vencidaAntiga, agora), false)
  assert.equal(podeArquivarVencida('PENDENTE', null, agora), false)
  assert.equal(statusEfetivoDiretiva('ARQUIVADA', vencidaAntiga, null, agora), 'ARQUIVADA')
  assert.equal(diretivaAberta('ARQUIVADA'), false)
})
