// Doutrina ARIES v24: resposta comercial automática do agente pessoal
// com opt-in da dona registrado, sessão saudável, horário/tetos,
// kill-switch, escopo seguro, claim único e aprovação amarrada.
import { test } from 'node:test'
import assert from 'node:assert/strict'
process.env.PRO_LABORE_JWT_SECRET = 'segredo-teste-resposta-automatica'
import {
  POLITICA_RESPOSTA_AUTO_PADRAO, agentePrioritarioAgora, avaliarEscopoSeguro,
  avaliarRespostaAutomatica, claimLiberadoParaNovoAtor, dentroDoHorarioPolitica,
  validarPoliticaRespostaAuto, validarRespostaAutomatica,
  type PoliticaRespostaAuto,
} from '../src/lib/respostaAutomaticaRegras'
import {
  aprovacaoConfere, emitirTokenAprovacaoEnvio, hashConteudoEnvio,
  hashNumeroRemetente, verificarTokenAprovacaoEnvio,
} from '../src/lib/identidadeEnvio'
import { DOUTRINA_ARIES_BASE, LIVRO_REGRAS_CORPORATIVAS, SUPER_PROMPT_AGENTE_ARIES } from '../src/lib/centralUltron'
import { openApiPonteMuse } from '../src/lib/musePessoalOpenApi'

// Sábado 19/12/2026 14:26 em Belém (-03) = 17:26Z, dentro de 8h-18h seg-sáb.
const SABADO_TARDE = new Date('2026-12-19T17:26:00Z')
const politicaAtiva: PoliticaRespostaAuto = { ...POLITICA_RESPOSTA_AUTO_PADRAO, ativo: true }
const base = {
  politica: politicaAtiva as PoliticaRespostaAuto | null, sessaoSaudavel: true, optOut: false,
  enviadasUltimaHora: 0, enviadasHoje: 0, enviadasConversaHoje: 0,
  gatilhoIdadeMin: 2, escopo: avaliarEscopoSeguro('Oi! Me conta: a moto é pra trabalho ou passeio?'),
  agora: SABADO_TARDE, env: {} as NodeJS.ProcessEnv,
}

test('política: ativar exige opt-in expresso da dona + canal; parar nunca exige', () => {
  assert.equal(validarPoliticaRespostaAuto({ ativo: true }).ok, false)
  assert.equal(validarPoliticaRespostaAuto({ ativo: true, autorizacaoDona: true }).ok, false)
  const ok = validarPoliticaRespostaAuto({
    ativo: true, autorizacaoDona: true, canalAutorizacao: 'AGENTE_PESSOAL',
  })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.dados.horarioInicioMin, 480)
    assert.equal(ok.dados.horarioFimMin, 1080)
    assert.deepEqual(ok.dados.diasSemana, [1, 2, 3, 4, 5, 6])
    assert.equal(ok.dados.fusoHorario, 'America/Belem')
  }
  assert.equal(validarPoliticaRespostaAuto({ ativo: false }).ok, true)
  assert.equal(validarPoliticaRespostaAuto({ ativo: false, killSwitch: true }).ok, true)
  // Tetos/horário têm limite duro do servidor.
  assert.equal(validarPoliticaRespostaAuto({ ativo: false, tetoHora: 500 }).ok, false)
  assert.equal(validarPoliticaRespostaAuto({ ativo: false, horarioInicioMin: 1080, horarioFimMin: 480 }).ok, false)
  assert.equal(validarPoliticaRespostaAuto({ ativo: false, fusoHorario: 'Nao/Existe' }).ok, false)
})

test('horário da política no fuso dela e coordenação com o robô interno', () => {
  assert.equal(dentroDoHorarioPolitica(politicaAtiva, SABADO_TARDE), true)
  // Domingo 20/12/2026 14:26 Belém: fora dos dias seg-sáb.
  assert.equal(dentroDoHorarioPolitica(politicaAtiva, new Date('2026-12-20T17:26:00Z')), false)
  // Sábado 19h Belém: fora da janela 8h-18h.
  assert.equal(dentroDoHorarioPolitica(politicaAtiva, new Date('2026-12-19T22:00:00Z')), false)
  assert.equal(agentePrioritarioAgora(politicaAtiva, SABADO_TARDE, {}), true)
  assert.equal(agentePrioritarioAgora({ ...politicaAtiva, ativo: false }, SABADO_TARDE, {}), false)
  assert.equal(agentePrioritarioAgora({ ...politicaAtiva, killSwitch: true }, SABADO_TARDE, {}), false)
  assert.equal(agentePrioritarioAgora(politicaAtiva, SABADO_TARDE, { RESPOSTA_AUTOMATICA_DESLIGADA: '1' }), false)
  assert.equal(agentePrioritarioAgora(null, SABADO_TARDE, {}), false)
})

test('avaliação completa: cada bloqueio barra com motivo próprio', () => {
  assert.equal(avaliarRespostaAutomatica(base).permitido, true)
  const casos: Array<[Partial<typeof base>, string]> = [
    [{ politica: null }, 'SEM_POLITICA'],
    [{ politica: { ...politicaAtiva, ativo: false } }, 'POLITICA_INATIVA'],
    [{ politica: { ...politicaAtiva, killSwitch: true } }, 'KILL_SWITCH'],
    [{ env: { RESPOSTA_AUTOMATICA_DESLIGADA: '1' } }, 'KILL_SWITCH'],
    [{ agora: new Date('2026-12-20T17:26:00Z') }, 'FORA_DO_HORARIO'],
    [{ sessaoSaudavel: false }, 'SESSAO_NAO_SAUDAVEL'],
    [{ optOut: true }, 'OPT_OUT'],
    [{ gatilhoIdadeMin: 61 }, 'GATILHO_VELHO'],
    [{ escopo: avaliarEscopoSeguro('Sai por R$ 18.900, entrada de 3 mil') }, 'ESCOPO_ESCALAR'],
    [{ enviadasUltimaHora: 20 }, 'TETO_HORA'],
    [{ enviadasHoje: 60 }, 'TETO_DIA'],
    [{ enviadasConversaHoje: 6 }, 'TETO_CONVERSA_DIA'],
  ]
  for (const [extra, motivo] of casos) {
    const r = avaliarRespostaAutomatica({ ...base, ...extra })
    assert.equal(r.permitido, false, motivo)
    assert.equal(r.motivo, motivo)
  }
})

test('escopo seguro: preço/condição/estoque/documento escalam, acolher/qualificar passa', () => {
  assert.equal(avaliarEscopoSeguro('Oi! Tudo bem? Você procura moto pra trabalho ou passeio?').seguro, true)
  assert.equal(avaliarEscopoSeguro('Perfeito. Qual modelo você tem em mente? A Ellen te passa os detalhes.').seguro, true)
  for (const texto of [
    'O preço é R$ 18.900',
    'Consigo parcela de 499 com entrada pequena',
    'Temos em estoque, pronta entrega',
    'Me manda seu CPF e documento pra simular',
    'Te garanto aprovação no banco',
    'Faz o pix pra reservar',
    'Olha aqui https://exemplo.com/oferta',
  ]) {
    assert.equal(avaliarEscopoSeguro(texto).seguro, false, texto)
  }
  // Gatilho de conflito/opt-out escala mesmo com resposta neutra.
  assert.equal(avaliarEscopoSeguro('Entendido, vou verificar.', 'para de mandar mensagem').seguro, false)
  assert.equal(avaliarEscopoSeguro('Entendido.', 'vou no procon reclamar').seguro, false)
})

test('entrada da resposta: gatilho obrigatório, sem pedidoDona/telefone/assinatura', () => {
  const ok = validarRespostaAutomatica({
    conversaId: 'conv1', mensagemGatilhoId: 'msg1',
    texto: 'Oi! Me conta mais do que você procura?', idempotenciaChave: 'auto-12345678',
  })
  assert.equal(ok.ok, true)
  assert.equal(validarRespostaAutomatica({
    conversaId: 'conv1', texto: 'Oi', idempotenciaChave: 'auto-12345678',
  }).ok, false)
  assert.equal(validarRespostaAutomatica({
    conversaId: 'conv1', mensagemGatilhoId: 'msg1', texto: 'Oi',
    idempotenciaChave: 'auto-12345678', pedidoDona: true,
  }).ok, false)
  assert.equal(validarRespostaAutomatica({
    conversaId: 'conv1', mensagemGatilhoId: 'msg1', texto: 'Oi',
    idempotenciaChave: 'auto-12345678', telefone: '91999990001',
  }).ok, false)
  const escalar = validarRespostaAutomatica({
    conversaId: 'conv1', mensagemGatilhoId: 'msg1', escalar: true,
    motivoEscalacao: 'cliente pediu preço', idempotenciaChave: 'auto-87654321',
  })
  assert.equal(escalar.ok, true)
  if (escalar.ok) assert.equal(escalar.dados.texto, null)
})

test('claim: enviada/escalada/bloqueada nunca assumidas; falha/expirada liberam', () => {
  const agora = SABADO_TARDE
  assert.equal(claimLiberadoParaNovoAtor({ status: 'ENVIADA', expiraEm: null }, agora), false)
  assert.equal(claimLiberadoParaNovoAtor({ status: 'ESCALADA', expiraEm: null }, agora), false)
  assert.equal(claimLiberadoParaNovoAtor({ status: 'BLOQUEADA', expiraEm: null }, agora), false)
  assert.equal(claimLiberadoParaNovoAtor({ status: 'FALHA', expiraEm: null }, agora), true)
  assert.equal(claimLiberadoParaNovoAtor(
    { status: 'REIVINDICADA', expiraEm: new Date(agora.getTime() + 60e3) }, agora), false)
  assert.equal(claimLiberadoParaNovoAtor(
    { status: 'REIVINDICADA', expiraEm: new Date(agora.getTime() - 60e3) }, agora), true)
})

test('aprovação automática amarrada a política/versão/gatilho/hash', () => {
  const carga = {
    usuarioId: 'loja1', pessoaChave: 'ellen1', papel: 'VENDEDOR',
    instanciaVendedorId: 'ellen1',
    numeroRemetenteHash: hashNumeroRemetente('5591999990001'),
    conversaId: 'conv1',
    hashConteudo: hashConteudoEnvio({
      conversaId: 'conv1', leadId: 'lead1', texto: 'Oi!', midiaId: null, legenda: null,
    }),
    idempotenciaChave: 'auto-auto-12345678',
    politicaId: 'pol1', politicaVersao: 3, mensagemGatilhoId: 'msg1',
  }
  const emitido = emitirTokenAprovacaoEnvio(carga, SABADO_TARDE)!
  const lida = verificarTokenAprovacaoEnvio(emitido.token, SABADO_TARDE)!
  assert.equal(aprovacaoConfere(lida, carga), true)
  // Token automático não serve no caminho público (sem vínculo) nem trocando gatilho/política.
  const { politicaId, politicaVersao, mensagemGatilhoId, ...semVinculo } = carga
  assert.equal(aprovacaoConfere(lida, semVinculo), false)
  assert.equal(aprovacaoConfere(lida, { ...carga, mensagemGatilhoId: 'msg2' }), false)
  assert.equal(aprovacaoConfere(lida, { ...carga, politicaVersao: 4 }), false)
})

test('Doutrina v24 publicada no código, super prompt e OpenAPI', () => {
  assert.equal(DOUTRINA_ARIES_BASE.versao, 24)
  assert.equal(LIVRO_REGRAS_CORPORATIVAS.versao, 24)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /v24/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /Doutrina ARIES v24/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /resposta-automatica/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /opt-in/i)
  const api = openApiPonteMuse() as {
    info: { version: string; description: string }
    paths: Record<string, unknown>
  }
  assert.equal(api.info.version, '24.0.0')
  assert.match(api.info.description, /v24/)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica'])
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica/politica'])
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica/kill-switch'])
})
