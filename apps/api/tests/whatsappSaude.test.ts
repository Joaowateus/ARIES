// Item 7 auditoria 19/12/2026: saúde real das sessões WhatsApp (stale
// detection), vínculo conversa→lead só inequívoco e duplicidades reportadas
// sem fundir nada. Casos reais: Brenda caída 01/12, Ellen CONECTADO com
// evento 02/12 anterior à conexão 14/12, 36 conversas sem lead.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  avaliarSaudeSessao, chaveTelefone, decidirVinculoConversa,
  duplicidadesLeads, leadsDaEquipe, pessoasProvavelmenteDuplicadas,
} from '../src/lib/whatsappSaudeRegras'

const AGORA = new Date('2026-12-19T14:40:00Z')

test('Brenda: SESSAO_CAIDA desde 01/12 é alerta crítico de repareamento humano', () => {
  const r = avaliarSaudeSessao({ status: 'SESSAO_CAIDA', conectadoEm: '2026-11-28T12:42:40Z', ultimoEventoEm: '2026-12-01T18:23:59Z' }, AGORA)
  assert.equal(r.saude, 'CAIDA')
  assert.equal(r.alerta?.nivel, 'CRITICO')
  assert.match(r.alerta!.acaoHumana, /reparear/)
})

test('Ellen: CONECTADO com evento anterior à conexão nunca é confiável', () => {
  const r = avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-12-14T21:24:50Z', ultimoEventoEm: '2026-12-02T16:28:37Z' }, AGORA)
  assert.equal(r.saude, 'INCONSISTENTE')
  assert.equal(r.statusEfetivo, 'CONECTADO_STALE')
  assert.equal(r.confiavel, false)
  assert.equal(r.alerta?.codigo, 'EVENTO_ANTERIOR_A_CONEXAO')
})

test('v28: atenção a partir de 60min sem evento, stale crítico >6h (sessão morta não fica SAUDAVEL)', () => {
  // Evento há 24min: saudável e confiável.
  assert.equal(avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-11-26T13:51:06Z', ultimoEventoEm: '2026-12-19T14:16:24Z' }, AGORA).saude, 'SAUDAVEL')
  // 59min de silêncio: ainda comprovado; 61min: ATENCAO não confiável.
  const s59 = avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-12-01T00:00:00Z', ultimoEventoEm: '2026-12-19T13:41:00Z' }, AGORA)
  assert.equal(s59.saude, 'SAUDAVEL'); assert.equal(s59.confiavel, true)
  const s61 = avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-12-01T00:00:00Z', ultimoEventoEm: '2026-12-19T13:39:00Z' }, AGORA)
  assert.equal(s61.saude, 'ATENCAO'); assert.equal(s61.confiavel, false)
  assert.equal(s61.alerta?.codigo, 'SEM_EVENTO_RECENTE')
  // João 9h16 sem evento (caso real 19/12): STALE crítico, nunca SAUDAVEL.
  const joao = avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-10-24T13:49:40Z', ultimoEventoEm: '2026-12-19T05:24:04Z' }, AGORA)
  assert.equal(joao.saude, 'STALE'); assert.equal(joao.confiavel, false)
  assert.equal(joao.statusEfetivo, 'CONECTADO_STALE'); assert.equal(joao.alerta?.nivel, 'CRITICO')
  // Fronteira 6h: 5h59 atenção, 6h01 stale.
  assert.equal(avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-12-01T00:00:00Z', ultimoEventoEm: '2026-12-19T08:41:00Z' }, AGORA).saude, 'ATENCAO')
  assert.equal(avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-12-01T00:00:00Z', ultimoEventoEm: '2026-12-19T08:39:00Z' }, AGORA).saude, 'STALE')
  const semEvento = avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-12-18T00:00:00Z', ultimoEventoEm: null }, AGORA)
  assert.equal(semEvento.saude, 'SEM_EVENTO'); assert.equal(semEvento.confiavel, false)
})

test('chaveTelefone casa DDI/9º dígito mas não DDD diferente', () => {
  assert.equal(chaveTelefone('5591987654321'), chaveTelefone('(91) 8765-4321'))
  assert.equal(chaveTelefone('5591987654321'), '9187654321')
  assert.notEqual(chaveTelefone('5591987654321'), chaveTelefone('5511987654321'))
  assert.equal(chaveTelefone('123'), null)
  assert.equal(chaveTelefone(null), null)
})

const conversa = { tipo: 'LEAD', numeroContato: '5591987654321', vendedorId: 'ellen' }

test('vínculo inequívoco: lead aberto único mesma carteira vincula', () => {
  const r = decidirVinculoConversa(conversa, [{ id: 'l1', vendedorId: 'ellen', estagio: 'LEAD', telefone: '(91) 98765-4321' }], [])
  assert.deepEqual(r, { acao: 'VINCULAR', leadId: 'l1', motivo: 'Match inequívoco DDD+8, lead aberto único na mesma carteira (ou sem dono).' })
})

test('não vincula: ambíguo, outra carteira, equipe, suporte, só fechado, DDD diferente', () => {
  const dois = decidirVinculoConversa(conversa, [
    { id: 'l1', vendedorId: 'ellen', estagio: 'LEAD', telefone: '91987654321' },
    { id: 'l2', vendedorId: 'ellen', estagio: 'ABORDADO', telefone: '559187654321' },
  ], [])
  assert.equal(dois.acao, 'NAO_VINCULAR'); if (dois.acao === 'NAO_VINCULAR') assert.equal(dois.codigo, 'AMBIGUO')

  const cruzado = decidirVinculoConversa(conversa, [{ id: 'l1', vendedorId: 'naiza', estagio: 'LEAD', telefone: '91987654321' }], [])
  if (cruzado.acao === 'NAO_VINCULAR') assert.equal(cruzado.codigo, 'OUTRA_CARTEIRA'); else assert.fail()

  const equipe = decidirVinculoConversa(conversa, [{ id: 'l1', vendedorId: 'ellen', estagio: 'LEAD', telefone: '91987654321' }], ['5591987654321'])
  if (equipe.acao === 'NAO_VINCULAR') assert.equal(equipe.codigo, 'EQUIPE'); else assert.fail()

  const suporte = decidirVinculoConversa({ ...conversa, tipo: 'SUPORTE' }, [], [])
  if (suporte.acao === 'NAO_VINCULAR') assert.equal(suporte.codigo, 'SUPORTE'); else assert.fail()

  const fechado = decidirVinculoConversa(conversa, [{ id: 'l1', vendedorId: 'ellen', estagio: 'FECHADO', telefone: '91987654321' }], [])
  if (fechado.acao === 'NAO_VINCULAR') assert.equal(fechado.codigo, 'SEM_MATCH'); else assert.fail()

  // Mesmo final 8, DDD diferente: o match antigo ligava; o novo não.
  const outroDdd = decidirVinculoConversa(conversa, [{ id: 'l1', vendedorId: 'ellen', estagio: 'LEAD', telefone: '11987654321' }], [])
  if (outroDdd.acao === 'NAO_VINCULAR') assert.equal(outroDdd.codigo, 'SEM_MATCH'); else assert.fail()
})

test('duplicidades: canônico só com um aberto; equipe-como-lead detectado', () => {
  const grupos = duplicidadesLeads([
    { id: 'a', vendedorId: 'ellen', estagio: 'LEAD', telefone: '91987654321' },
    { id: 'b', vendedorId: 'ellen', estagio: 'PERDIDO', telefone: '559187654321' },
    { id: 'c', vendedorId: 'naiza', estagio: 'LEAD', telefone: '91911112222' },
    { id: 'd', vendedorId: 'naiza', estagio: 'LEAD', telefone: '91911112222' },
  ])
  assert.equal(grupos.length, 2)
  assert.equal(grupos.find(g => g.leadIds.includes('a'))?.canonicoSugerido, 'a')
  assert.equal(grupos.find(g => g.leadIds.includes('c'))?.canonicoSugerido, null)
  assert.deepEqual(leadsDaEquipe([{ id: 'x', vendedorId: null, estagio: 'LEAD', telefone: '91987654321' }], ['5591987654321']), ['x'])
})

test('pessoas duplicadas prováveis: nome contido reporta, nomes distintos não', () => {
  const r = pessoasProvavelmenteDuplicadas([
    { id: '1', nome: 'RAFAELA' }, { id: '2', nome: 'RAFAELA RODRIGUES' },
    { id: '3', nome: 'João' }, { id: '4', nome: 'JOÃO MATEUS COSTA DA SILVA' },
    { id: '5', nome: 'NAIZA PINTO' }, { id: '6', nome: 'ELLEN CRISTINA' },
  ])
  assert.equal(r.length, 2)
  assert.deepEqual(r.map(x => x.ids), [['1', '2'], ['3', '4']])
})

test('ERR-LEGADO-005 reaberto: CONECTADO sem prova de vida é fantasma, fonte é o motor', async () => {
  const { ehSessaoFantasma, fonteExecucaoRespostaAuto } = await import('../src/lib/whatsappSaudeRegras')
  // Caso real 23/12/2026: João/Naiza evento 21/12, Ellen evento 02/12
  // anterior à conexão — status gravado CONECTADO nos três.
  const joao = avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-10-24T13:49:40Z', ultimoEventoEm: '2026-12-21T11:20:59Z' }, new Date('2026-12-23T12:27:00Z'))
  assert.equal(joao.saude, 'STALE')
  assert.equal(ehSessaoFantasma('CONECTADO', joao), true)
  assert.equal(fonteExecucaoRespostaAuto(joao.saude === 'SAUDAVEL' && joao.confiavel), 'MOTOR_BAILEYS')
  const ellen = avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-12-14T21:24:50Z', ultimoEventoEm: '2026-12-02T16:28:37Z' }, new Date('2026-12-23T12:27:00Z'))
  assert.equal(ehSessaoFantasma('CONECTADO', ellen), true)
  // Sessão viva de verdade: não é fantasma, fonte é a sessão.
  const viva = avaliarSaudeSessao({ status: 'CONECTADO', conectadoEm: '2026-12-23T10:00:00Z', ultimoEventoEm: '2026-12-23T12:20:00Z' }, new Date('2026-12-23T12:27:00Z'))
  assert.equal(viva.saude, 'SAUDAVEL')
  assert.equal(ehSessaoFantasma('CONECTADO', viva), false)
  assert.equal(fonteExecucaoRespostaAuto(true), 'SESSAO_EVOLUTION')
  // Caída declarada não é fantasma (não mente), mas quem executa é o motor.
  const caida = avaliarSaudeSessao({ status: 'SESSAO_CAIDA', conectadoEm: null, ultimoEventoEm: '2026-12-01T18:23:59Z' }, AGORA)
  assert.equal(ehSessaoFantasma('SESSAO_CAIDA', caida), false)
  assert.equal(ehSessaoFantasma(null, null), false)
})
