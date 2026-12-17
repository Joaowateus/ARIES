// Central Ultron: regras puras de diretiva, hierarquia e isolamento.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  HIERARQUIA_ULTRON, compararDiretivas, destinatariosDoAlvo, diretivaAberta, podeCancelarDiretiva,
  podeCriarDiretiva, podeCriarDiretivaPelaPonte, statusEfetivoDiretiva, transicaoConfirmacao,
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
  assert.equal(transicaoConfirmacao('RECEBIDA', 'RECEBIDA'), null)
  assert.equal(transicaoConfirmacao('CONCLUIDA', 'RECEBIDA'), null)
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
    'Privacidade e isolamento', 'Sem WhatsApp para pessoas sem aprovação', 'Liberdade pessoal preservada']) {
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
  assert.equal(DOUTRINA_ARIES_BASE.versao, 2)
  assert.match(DOUTRINA_ARIES_BASE.leituraObrigatoria, /Antes de responder qualquer coisa sobre o sistema/)
  assert.match(DOUTRINA_ARIES_BASE.leituraObrigatoria, /confirma a versão lida/)
  assert.match(DOUTRINA_ARIES_BASE.leituraObrigatoria, /desatualizado/)
  assert.equal(doutrinaDesatualizada(null, 1), true)
  assert.equal(doutrinaDesatualizada(1, 2), true)
  assert.equal(doutrinaDesatualizada(2, 2), false)
  assert.equal(proximaVersaoDoutrina(null), 3)
  assert.equal(proximaVersaoDoutrina(1), 3)
  assert.equal(proximaVersaoDoutrina(2), 3)
  assert.equal(proximaVersaoDoutrina(5), 6)
  const ok = validarPublicacaoDoutrina({
    titulo: 'Doutrina ARIES v3', regras: '- regra um\n- regra dois',
    diretrizes: 'Diretrizes vigentes da operação.', informacoes: 'Informações corporativas do ecossistema.',
  })
  assert.equal(ok.ok, true)
  assert.equal(validarPublicacaoDoutrina({ titulo: 'x', regras: 'curta', diretrizes: 'curta', informacoes: 'curta' }).ok, false)
})

import { CONSULTA_AUTOMATICA_DIRETIVAS } from '../src/lib/centralUltron'

test('consulta automática das diretivas: gatilhos, cadência e instrução pronta', () => {
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.cadenciaMinutos, 15)
  assert.equal(CONSULTA_AUTOMATICA_DIRETIVAS.endpointLeve, 'GET /pro-labore/muse-pessoal/diretivas/pendentes')
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /ao iniciar qualquer conversa/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /antes de responder qualquer coisa sobre o sistema/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /15 em 15 minutos em horário comercial/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.regra, /Não esperar a pessoa pedir/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.instrucaoPronta, /tarefa agendada/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.instrucaoPronta, /diretivas\/pendentes/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.instrucaoPronta, /RECEBIDA/)
  assert.match(CONSULTA_AUTOMATICA_DIRETIVAS.instrucaoPronta, /CONCLUIDA/)
  assert.equal(HIERARQUIA_ULTRON.consultaAutomatica, CONSULTA_AUTOMATICA_DIRETIVAS)
  assert.equal(DOUTRINA_ARIES_BASE.consultaAutomatica, CONSULTA_AUTOMATICA_DIRETIVAS)
  assert.equal(LIVRO_REGRAS_CORPORATIVAS.versao, 2)
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('Consulta automática das diretivas')))
  const aba = ABAS_MUSE.find(a => a.chave === 'central-ultron')
  assert.ok(aba?.endpoints.some(e => e.endsWith('/diretivas/pendentes')))
})
