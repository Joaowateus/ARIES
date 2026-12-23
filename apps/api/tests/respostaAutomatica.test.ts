// Doutrina ARIES v25 (base v24): política global do dono p/ todos com
// WhatsApp comercial sem autorização individual (opt-in v24 continua
// válido), ativa mas pendente com sessão stale, horário/tetos,
// kill-switch, escopo seguro, claim único e aprovação amarrada.
import { test } from 'node:test'
import assert from 'node:assert/strict'
process.env.PRO_LABORE_JWT_SECRET = 'segredo-teste-resposta-automatica'
import {
  POLITICA_RESPOSTA_AUTO_PADRAO, agentePrioritarioAgora, avaliarEscopoSeguro,
  avaliarRespostaAutomatica, claimLiberadoParaNovoAtor, dentroDoHorarioPolitica,
  estadoExecucaoRespostaAuto, podeExecutarAgoraRespostaAuto, politicaGlobalJaAplicada,
  validarAtivacaoGlobalRespostaAuto, validarConclusaoMotorRespostaAuto,
  candidataUnicaConversaMotor, claimMotorConversaResolveAtivo, conversaIdClaimMotor,
  destinoHashConfere, validarPoliticaRespostaAuto, validarRegistroMotorRespostaAuto,
  validarRespostaAutomatica, type PoliticaRespostaAuto,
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

test('política: ativar exige opt-in da dona OU política do dono; parar nunca exige', () => {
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
  // v25: política do dono ativa sem opt-in individual (canal DONO_GLOBAL).
  const dono = validarPoliticaRespostaAuto({
    ativo: true, autorizacaoDono: true, canalAutorizacao: 'DONO_GLOBAL',
  })
  assert.equal(dono.ok, true)
  if (dono.ok) assert.equal(dono.dados.autorizacaoDona, false)
  // Dono sem canal DONO_GLOBAL e opt-in fingindo DONO_GLOBAL: recusados.
  assert.equal(validarPoliticaRespostaAuto({
    ativo: true, autorizacaoDono: true, canalAutorizacao: 'CENTRAL',
  }).ok, false)
  assert.equal(validarPoliticaRespostaAuto({
    ativo: true, autorizacaoDona: true, canalAutorizacao: 'DONO_GLOBAL',
  }).ok, false)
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

test('lote do dono (v25): exige autorizacaoDono, campos informados e idempotência', () => {
  assert.equal(validarAtivacaoGlobalRespostaAuto({}).ok, false)
  assert.equal(validarAtivacaoGlobalRespostaAuto({ autorizacaoDona: true }).ok, false)
  const lote = validarAtivacaoGlobalRespostaAuto({
    autorizacaoDono: true, idempotenciaChave: 'lote-2026-12-19',
  })
  assert.equal(lote.ok, true)
  if (lote.ok) {
    assert.equal(lote.dados.ativo, true)
    assert.equal(lote.dados.canalAutorizacao, 'DONO_GLOBAL')
    assert.deepEqual(lote.dados.camposInformados, [])
    assert.equal(lote.dados.tetoDia, 60)
  }
  const comTetos = validarAtivacaoGlobalRespostaAuto({
    autorizacaoDono: true, tetoHora: 10, horarioFimMin: 19 * 60,
  })
  assert.equal(comTetos.ok, true)
  if (comTetos.ok) assert.deepEqual(comTetos.dados.camposInformados, ['horarioFimMin', 'tetoHora'])
  assert.equal(validarAtivacaoGlobalRespostaAuto({
    autorizacaoDono: true, tetoHora: 500,
  }).ok, false)
  // Idempotência do lote: já aplicada igual = não regrava; qualquer
  // divergência (pendência, kill-switch, evidência) = aplica de novo.
  const desejada = {
    ...politicaAtiva, pendenteAtivacao: true, autorizadoPor: 'EQUIPE',
    evidenciaRef: 'lote-dono:lote-2026-12-19',
  }
  const gravada = {
    ...desejada, canalAutorizacao: 'DONO_GLOBAL', revogadoEm: null,
  }
  assert.equal(politicaGlobalJaAplicada(gravada, desejada), true)
  assert.equal(politicaGlobalJaAplicada(null, desejada), false)
  assert.equal(politicaGlobalJaAplicada({ ...gravada, pendenteAtivacao: false }, desejada), false)
  assert.equal(politicaGlobalJaAplicada({ ...gravada, killSwitch: true }, desejada), false)
  assert.equal(politicaGlobalJaAplicada({ ...gravada, canalAutorizacao: 'CENTRAL' }, desejada), false)
  assert.equal(politicaGlobalJaAplicada({ ...gravada, revogadoEm: new Date() }, desejada), false)
})

test('ativa mas stale (v25): pendente não executa, robô não cede, estado honesto', () => {
  const pendente: PoliticaRespostaAuto = { ...politicaAtiva, pendenteAtivacao: true }
  // Robô interno não cede p/ política pendente (cliente não fica sem resposta).
  assert.equal(agentePrioritarioAgora(pendente, SABADO_TARDE, {}), false)
  assert.equal(agentePrioritarioAgora(politicaAtiva, SABADO_TARDE, {}), true)
  // Execução bloqueada com sessão não saudável mesmo com política ativa.
  const r = avaliarRespostaAutomatica({ ...base, politica: pendente, sessaoSaudavel: false })
  assert.equal(r.permitido, false)
  assert.equal(r.motivo, 'SESSAO_NAO_SAUDAVEL')
  assert.match(r.detalhe, /pendente/i)
  // Estado de execução distingue ativa-executando de ativa-pendente.
  assert.equal(estadoExecucaoRespostaAuto(politicaAtiva, true, {}), 'EXECUTANDO')
  assert.equal(estadoExecucaoRespostaAuto(pendente, false, {}), 'PENDENTE_SESSAO')
  assert.equal(estadoExecucaoRespostaAuto(politicaAtiva, false, {}), 'PENDENTE_SESSAO')
  assert.equal(estadoExecucaoRespostaAuto({ ...politicaAtiva, killSwitch: true }, true, {}), 'KILL_SWITCH')
  assert.equal(estadoExecucaoRespostaAuto(politicaAtiva, true, { RESPOSTA_AUTOMATICA_DESLIGADA: '1' }), 'KILL_SWITCH')
  assert.equal(estadoExecucaoRespostaAuto({ ...politicaAtiva, ativo: false }, true, {}), 'INATIVA')
  assert.equal(estadoExecucaoRespostaAuto(null, true, {}), 'SEM_POLITICA')
})

test('Doutrina v28 publicada no código, super prompt e OpenAPI', () => {
  assert.equal(DOUTRINA_ARIES_BASE.versao, 28)
  assert.equal(LIVRO_REGRAS_CORPORATIVAS.versao, 28)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /v26/)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /sem limitador de carteira/)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /sem autorização individual/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /Doutrina ARIES v28/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /sem limitador de carteira/i)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /qualquer remetente/i)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /resposta-automatica\/ativar-todos/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /sem autorização individual/i)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /PENDENTE_SESSAO/)
  const api = openApiPonteMuse() as {
    info: { version: string; description: string }
    paths: Record<string, unknown>
  }
  assert.equal(api.info.version, '28.0.0')
  assert.match(api.info.description, /Doutrina ARIES v28/)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica'])
  // ativar-todos é somenteDono: só aparece no OpenAPI da chave do dono.
  const apiDono = openApiPonteMuse('DONO') as { paths: Record<string, unknown> }
  const apiVendedora = openApiPonteMuse('VENDEDOR') as { paths: Record<string, unknown> }
  assert.ok(apiDono.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica/ativar-todos'])
  assert.equal(apiVendedora.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica/ativar-todos'], undefined)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica/politica'])
  // motor-registro é somenteDono (registro do motor reserva, sem envio).
  assert.ok(apiDono.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica/motor-registro'])
  assert.equal(apiVendedora.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica/motor-registro'], undefined)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /motor-registro/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /60 minutos/)
  assert.ok(api.paths['/pro-labore/muse-pessoal/acoes/whatsapp/resposta-automatica/kill-switch'])
})

test('podeExecutarAgora (v28): reflete janela/dias/fuso, não é 24h', () => {
  // Sábado 14:26 Belém dentro de 8h-18h seg-sáb: executa.
  assert.equal(podeExecutarAgoraRespostaAuto(politicaAtiva, true, SABADO_TARDE, {}), true)
  // Sábado 19h Belém (22Z): EXECUTANDO mas fora da janela — não executa agora.
  assert.equal(estadoExecucaoRespostaAuto(politicaAtiva, true, {}), 'EXECUTANDO')
  assert.equal(podeExecutarAgoraRespostaAuto(politicaAtiva, true, new Date('2026-12-19T22:00:00Z'), {}), false)
  // Domingo 14:26 Belém: fora dos dias.
  assert.equal(podeExecutarAgoraRespostaAuto(politicaAtiva, true, new Date('2026-12-20T17:26:00Z'), {}), false)
  // Madrugada de sábado 03h Belém (06Z): fora da janela.
  assert.equal(podeExecutarAgoraRespostaAuto(politicaAtiva, true, new Date('2026-12-19T06:00:00Z'), {}), false)
  // Fuso da política manda: 21:30Z é 18:30 em Belém (fora) e 17:30 em Manaus (dentro).
  assert.equal(podeExecutarAgoraRespostaAuto(politicaAtiva, true, new Date('2026-12-19T21:30:00Z'), {}), false)
  const manaus = { ...politicaAtiva, fusoHorario: 'America/Manaus' }
  assert.equal(podeExecutarAgoraRespostaAuto(manaus, true, new Date('2026-12-19T21:30:00Z'), {}), true)
  // Sessão não saudável / kill-switch / sem política: nunca.
  assert.equal(podeExecutarAgoraRespostaAuto(politicaAtiva, false, SABADO_TARDE, {}), false)
  assert.equal(podeExecutarAgoraRespostaAuto({ ...politicaAtiva, killSwitch: true }, true, SABADO_TARDE, {}), false)
  assert.equal(podeExecutarAgoraRespostaAuto(null, true, SABADO_TARDE, {}), false)
})

test('registro do motor (v28): claim idempotente sem envio livre, destino/texto só hash', () => {
  const ok = validarRegistroMotorRespostaAuto({
    pessoaId: 'joao', mensagemExternaId: '3EB0ABC123456789', status: 'ENVIADA',
    tipo: 'SAUDACAO', destinoFinal: '5591987654321', textoHash: 'a'.repeat(32),
  })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.dados.tipo, 'SAUDACAO')
    assert.equal(ok.dados.status, 'ENVIADA')
  }
  // Mascarado+hash prontos também valem; padrão é REIVINDICADA (claim antes).
  const pre = validarRegistroMotorRespostaAuto({
    pessoaId: 'joao', mensagemExternaId: '3EB0ABC123456789',
    destinoMascarado: '** ****-**4321', destinoHash: 'b'.repeat(32), texto: 'Oi! Tudo bem?',
  })
  assert.equal(pre.ok, true)
  if (pre.ok) assert.equal(pre.dados.status, 'REIVINDICADA')
  // Recusas: sem id externo, sem destino, sem hash, tipo/status inválidos,
  // e qualquer campo de envio/aprovação (registro não é envio livre).
  const baseMotor = {
    pessoaId: 'joao', mensagemExternaId: '3EB0ABC123456789',
    destinoFinal: '5591987654321', textoHash: 'a'.repeat(32),
  }
  for (const extra of [
    { mensagemExternaId: 'curto' }, { destinoFinal: null }, { textoHash: 'nao-hex' },
    { tipo: 'DISPARO' }, { status: 'PENDENTE' }, { pedidoDona: true },
    { aprovacaoToken: 'x' }, { assinatura: 'Ultron' }, { pessoaId: '' },
  ]) {
    assert.equal(validarRegistroMotorRespostaAuto({ ...baseMotor, ...extra }).ok, false, JSON.stringify(extra))
  }
  assert.equal(validarConclusaoMotorRespostaAuto({ status: 'ENVIADA' }).ok, true)
  assert.equal(validarConclusaoMotorRespostaAuto({ status: 'REIVINDICADA' }).ok, false)
})

test('ERR-2026-12-23-001: conversaId do claim do motor nunca nulo com a flag ligada', () => {
  assert.equal(claimMotorConversaResolveAtivo({} as NodeJS.ProcessEnv), false)
  assert.equal(claimMotorConversaResolveAtivo({ CLAIM_MOTOR_CONVERSA_RESOLVE: '1' } as NodeJS.ProcessEnv), true)
  // Informado pelo motor vence; resolvida única vem depois.
  assert.equal(conversaIdClaimMotor({ informado: 'conv1', resolvida: 'conv2', destinoHash: 'a'.repeat(32) }), 'conv1')
  assert.equal(conversaIdClaimMotor({ informado: null, resolvida: 'conv2', destinoHash: 'a'.repeat(32) }), 'conv2')
  // Sem conversa real: sintético estável por contato, nunca nulo.
  assert.equal(conversaIdClaimMotor({ informado: null, resolvida: null, destinoHash: 'abcdef0123456789' + 'f'.repeat(16) }), 'motor:abcdef0123456789')
  assert.equal(conversaIdClaimMotor({ informado: null, resolvida: null, destinoHash: null }), null)
  // Candidata só quando inequívoca: 0 ou 2+ não chuta.
  assert.equal(candidataUnicaConversaMotor([]), null)
  assert.equal(candidataUnicaConversaMotor(['c1']), 'c1')
  assert.equal(candidataUnicaConversaMotor(['c1', 'c2']), null)
  // Replay cruzando deploy: hash16 antigo confere com hash32 novo (prefixo).
  assert.equal(destinoHashConfere('abcdef0123456789', 'abcdef0123456789' + 'f'.repeat(16)), true)
  assert.equal(destinoHashConfere('abcdef0123456789', '1234567890abcdef' + 'f'.repeat(16)), false)
  assert.equal(destinoHashConfere(null, 'a'.repeat(32)), false)
})
