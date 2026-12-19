// Ligação-sinal (Doutrina v20: dono amplo; vendedora só WhatsApp emergência própria carteira): regras puras +
// serviço com repositório em memória. Nenhum teste disca de verdade:
// Twilio é exercitado só com fetch falso e env de mentira.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  dispararLigacaoSinal, definirKillSwitchLigacaoSinal, statusLigacaoSinal,
  atualizarStatusTwilioSinal, consultarLigacaoSinal, reivindicarLigacaoMotor,
  reportarLigacaoMotor, heartbeatLigacaoMotor, type DepsLigacaoSinal, type RegistroLigacaoSinal,
  type RepoLigacaoSinal, type ResultadoDestino,
} from '../src/lib/ligacaoSinalCore'
import {
  ESTADOS_QUE_CONTAM, ESTADOS_TRIAL, TETOS_LIGACAO_SINAL, assinaturaTwilioValida,
  configTwilio, corpoChamadaTwilio, estadoDoStatusTwilio, killSwitchLigacaoSinal,
  normalizarTelefoneBR, podeLigacaoSinalPelaPonte, podeSinalWhatsappVendedora, provedorLigacaoSinal,
  validarEntradaLigacaoSinal,
} from '../src/lib/ligacaoSinalRegras'
import { DOUTRINA_ARIES_BASE, LIVRO_REGRAS_CORPORATIVAS, SUPER_PROMPT_AGENTE_ARIES } from '../src/lib/centralUltron'
import { ABAS_MUSE, DEFINICOES_MUSE } from '../src/lib/musePessoalCatalogo'
import { escritasPonteMuse, openApiPonteMuse, operacoesPonteMuse } from '../src/lib/musePessoalOpenApi'

const DONO = { usuarioId: 'loja1', pessoaChave: 'EQUIPE', papel: 'DONO' }
const AGORA = new Date('2026-12-18T23:00:00Z') // 20h em Belém

function repoMemoria() {
  const registros: RegistroLigacaoSinal[] = []
  let config: boolean | null = null
  let seq = 0
  const repo: RepoLigacaoSinal = {
    comTrava: async (_usuarioId, fn) => fn(repo),
    buscarPorIdempotencia: async (usuarioId, chave) =>
      registros.find(r => r.usuarioId === usuarioId && r.idempotenciaChave === chave) ?? null,
    lerConfigDesligada: async () => config,
    gravarConfigDesligada: async (_usuarioId, desligada) => { config = desligada },
    contadores: async (usuarioId, pessoaDestino, motivo, inicioDia) => {
      const contam = registros.filter(r => r.usuarioId === usuarioId && ESTADOS_QUE_CONTAM.includes(r.estado as never))
      const doDia = contam.filter(r => r.criadoEm >= inicioDia)
      const ultimo = contam
        .filter(r => r.pessoaDestino === pessoaDestino && r.motivo === motivo)
        .sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime())[0]
      const whats = contam.filter(r => (r.provedor === 'WHATSAPP_REAL' || r.provedor === 'WHATSAPP_EVOLUTION'))
      const ultimoW = whats
        .filter(r => r.pessoaDestino === pessoaDestino && r.motivo === motivo)
        .sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime())[0]
      return {
        pessoaDia: doDia.filter(r => r.pessoaDestino === pessoaDestino).length,
        totalDia: doDia.length,
        whatsappPessoaDia: doDia.filter(r => (r.provedor === 'WHATSAPP_REAL' || r.provedor === 'WHATSAPP_EVOLUTION') && r.pessoaDestino === pessoaDestino).length,
        whatsappTotalDia: doDia.filter(r => (r.provedor === 'WHATSAPP_REAL' || r.provedor === 'WHATSAPP_EVOLUTION')).length,
        whatsappUltimoMesmoMotivoEm: ultimoW?.criadoEm ?? null,
        trialTotal: registros.filter(r =>
          r.usuarioId === usuarioId && r.provedor === 'TWILIO' && ESTADOS_TRIAL.includes(r.estado as never)).length,
        ultimoMesmoMotivoEm: ultimo?.criadoEm ?? null,
      }
    },
    criar: async dados => {
      const registro: RegistroLigacaoSinal = {
        ...dados, id: `sinal-${++seq}`, criadoEm: AGORA, atualizadoEm: AGORA,
      }
      registros.push(registro)
      return registro
    },
    atualizar: async (id, dados) => {
      const registro = registros.find(r => r.id === id)!
      Object.assign(registro, dados)
      return registro
    },
    historico: async (usuarioId, limite) =>
      registros.filter(r => r.usuarioId === usuarioId).slice(-limite).reverse(),
    buscarPorProvedorRef: async ref => registros.find(r => r.provedorRefId === ref) ?? null,
    buscarPorId: async (usuarioId, id) =>
      registros.find(r => r.usuarioId === usuarioId && r.id === id) ?? null,
    candidatosMotor: async (usuarioId, motores, agora, limite) => registros
      .filter(r => r.usuarioId === usuarioId && r.provedor === 'WHATSAPP_REAL'
        && (r.estado === 'PENDENTE_MOTOR'
          || (r.estado === 'REIVINDICADA_MOTOR'
            && new Date(String((r.detalhe as { leaseAte?: string })?.leaseAte ?? 0)).getTime() <= agora.getTime()))
        && (!motores.length || motores.includes(String((r.detalhe as { motorPessoa?: string })?.motorPessoa ?? r.criadoPorPessoa))))
      .slice(0, limite),
    contarFilaMotor: async usuarioId => Object.fromEntries(
      [...new Set(registros.filter(r => r.usuarioId === usuarioId && r.provedor === 'WHATSAPP_REAL').map(r => r.estado))]
        .map(e => [e, registros.filter(r => r.usuarioId === usuarioId && r.provedor === 'WHATSAPP_REAL' && r.estado === e).length])),
  }
  return { repo, registros }
}

const destinoEquipe = async (_usuarioId: string, pessoaId: string, tipoDestino = 'EQUIPE'): Promise<ResultadoDestino> =>
  (tipoDestino === 'EQUIPE' && (pessoaId === 'vendedora1' || pessoaId === 'EQUIPE'))
    ? { ok: true, destino: { pessoaDestino: pessoaId, tipoDestino: 'EQUIPE', nomeDestino: 'Pessoa Equipe', telefoneE164: '+5591987654321', fonteNumero: 'AGENTE_VINCULO' } }
    : tipoDestino === 'LEAD' && pessoaId === 'lead1'
      ? { ok: true, destino: { pessoaDestino: pessoaId, tipoDestino: 'LEAD', nomeDestino: 'Lead Teste', telefoneE164: '+5591987654322', fonteNumero: 'LEAD_CRM', vendedorCarteiraId: 'vendedora1' } }
      : tipoDestino === 'LEAD' && pessoaId === 'lead-outra'
        ? { ok: true, destino: { pessoaDestino: pessoaId, tipoDestino: 'LEAD', nomeDestino: 'Lead Outra', telefoneE164: '+5591987654323', fonteNumero: 'LEAD_CRM', vendedorCarteiraId: 'vendedora2' } }
        : tipoDestino === 'CLIENTE' && pessoaId === 'cliente1'
          ? { ok: true, destino: { pessoaDestino: pessoaId, tipoDestino: 'CLIENTE', nomeDestino: 'Cliente Teste', telefoneE164: '+5591987654324', fonteNumero: 'CLIENTE_CRM', vendedorCarteiraId: 'vendedora1' } }
          : tipoDestino === 'CONVERSA' && pessoaId === 'conversa1'
            ? { ok: true, destino: { pessoaDestino: pessoaId, tipoDestino: 'CONVERSA', nomeDestino: 'Conversa Teste', telefoneE164: '+5591987654325', fonteNumero: 'CONVERSA_WHATSAPP', vendedorCarteiraId: 'vendedora1' } }
            : { ok: false, status: 404, erro: 'Destino não encontrado nos números do sistema.' }

function deps(repo: RepoLigacaoSinal, extra: Partial<DepsLigacaoSinal> = {}): DepsLigacaoSinal {
  return {
    repo,
    resolverDestino: destinoEquipe,
    env: {},
    agora: () => AGORA,
    fetchFn: (async () => { throw new Error('fetch não deveria ser chamado no mock') }) as typeof fetch,
    ...extra,
  }
}

const pedido = (chave: string, motivo = 'TESTE') => ({ pessoaId: 'vendedora1', motivo, idempotenciaChave: chave })

test('v17/v20: Twilio/status/kill só dono; supervisor/social não disparam nada', async () => {
  assert.equal(podeLigacaoSinalPelaPonte('DONO', 'EQUIPE'), true)
  assert.equal(podeLigacaoSinalPelaPonte('DONO', 'vendedora1'), false)
  for (const papel of ['VENDEDOR', 'SUPERVISOR', 'SOCIAL_MEDIA']) {
    assert.equal(podeLigacaoSinalPelaPonte(papel, 'vendedora1'), false, papel)
    const { repo, registros } = repoMemoria()
    const ctx = { usuarioId: 'loja1', pessoaChave: 'vendedora1', papel }
    assert.equal((await dispararLigacaoSinal(ctx, pedido('chave-teste-1'), deps(repo))).status, 403, papel)
    assert.equal((await statusLigacaoSinal(ctx, 10, deps(repo))).status, 403, papel)
    assert.equal((await definirKillSwitchLigacaoSinal(ctx, { desligada: true }, deps(repo))).status, 403, papel)
    assert.equal(registros.length, 0, papel)
  }
})

test('v19 telefone livre recusado; lead só WhatsApp, nunca Twilio', async () => {
  for (const body of [
    { pessoaId: 'vendedora1', motivo: 'TESTE', idempotenciaChave: 'chave-teste-1', telefone: '91987654321' },
    { pessoaId: 'vendedora1', leadId: 'l1', motivo: 'TESTE', idempotenciaChave: 'chave-teste-1' },
    { leadId: 'l1', motivo: 'TESTE', idempotenciaChave: 'chave-teste-1' },
    { leadId: 'l1', canal: 'TWILIO', motivo: 'TESTE', idempotenciaChave: 'chave-teste-1' },
    { clienteId: 'c1', canal: 'WHATSAPP_EVOLUTION', motivo: 'TESTE', idempotenciaChave: 'chave-teste-1' },
    { pessoaId: '+5591987654321', motivo: 'TESTE', idempotenciaChave: 'chave-teste-1' },
    { pessoaId: '91987654321', motivo: 'TESTE', idempotenciaChave: 'chave-teste-1' },
    { motivo: 'TESTE', idempotenciaChave: 'chave-teste-1' },
    { pessoaId: 'vendedora1', motivo: 'TESTE' },
    { pessoaId: 'vendedora1', motivo: 'liga 91 98765-4321', idempotenciaChave: 'chave-teste-1' },
  ]) assert.equal(validarEntradaLigacaoSinal(body).ok, false, JSON.stringify(body))

  const { repo, registros } = repoMemoria()
  const fora = await dispararLigacaoSinal(DONO, { pessoaId: 'cliente-qualquer', motivo: 'TESTE', idempotenciaChave: 'chave-teste-2' }, deps(repo))
  assert.equal(fora.status, 404)
  const livre = await dispararLigacaoSinal(DONO, { ...pedido('chave-teste-3'), telefone: '91987654321' }, deps(repo))
  assert.equal(livre.status, 400)
  assert.equal(registros.length, 0)
})

test('v17 mock não disca: simula, registra mascarado, custo zero, fetch nunca chamado', async () => {
  const { repo, registros } = repoMemoria()
  let chamouFetch = false
  const r = await dispararLigacaoSinal(DONO, pedido('chave-mock-1'), deps(repo, {
    fetchFn: (async () => { chamouFetch = true; throw new Error('não') }) as typeof fetch,
  }))
  assert.equal(r.ok, true)
  assert.equal(r.status, 201)
  if (r.ok) {
    assert.equal(r.dados.estado, 'SIMULADA')
    assert.equal(r.dados.provedor, 'MOCK')
    assert.equal(r.dados.custoEstimadoCentavos, 0)
    assert.equal(r.dados.telefoneMascarado, '** ****-**4321')
    assert.doesNotMatch(JSON.stringify(r.dados), /98765/)
  }
  assert.equal(chamouFetch, false)
  assert.equal(registros.length, 1)
  assert.doesNotMatch(JSON.stringify(registros[0]), /5591987654321/)
  assert.ok(registros[0].telefoneHash)
})

test('v17 idempotência: repetir a chave não redisca; mesma chave outro motivo = 409', async () => {
  const { repo, registros } = repoMemoria()
  const um = await dispararLigacaoSinal(DONO, pedido('chave-idem-1'), deps(repo))
  const dois = await dispararLigacaoSinal(DONO, pedido('chave-idem-1'), deps(repo))
  assert.equal(um.ok && dois.ok, true)
  if (dois.ok) assert.equal(dois.dados.idempotente, true)
  assert.equal(registros.length, 1)
  const conflito = await dispararLigacaoSinal(DONO, pedido('chave-idem-1', 'OUTRO_MOTIVO'), deps(repo))
  assert.equal(conflito.status, 409)
  assert.equal(registros.length, 1)
})

test('v17 kill-switch: config persistida e env bloqueiam e registram sem discar', async () => {
  const { repo, registros } = repoMemoria()
  const desligar = await definirKillSwitchLigacaoSinal(DONO, { desligada: true }, deps(repo))
  assert.equal(desligar.ok, true)
  const bloqueado = await dispararLigacaoSinal(DONO, pedido('chave-kill-1'), deps(repo))
  assert.equal(bloqueado.ok, true)
  if (bloqueado.ok) assert.equal(bloqueado.dados.estado, 'BLOQUEADA_KILLSWITCH')
  await definirKillSwitchLigacaoSinal(DONO, { desligada: false }, deps(repo))
  const liberado = await dispararLigacaoSinal(DONO, pedido('chave-kill-2'), deps(repo))
  assert.equal(liberado.ok && liberado.dados.estado, 'SIMULADA')

  // Env vence a config ligada.
  assert.deepEqual(killSwitchLigacaoSinal({ LIGACAO_SINAL_DESLIGADA: '1' }, false), { desligada: true, fonte: 'ENV' })
  assert.deepEqual(killSwitchLigacaoSinal({ LIGACAO_SINAL_ATIVA: '0' }, false), { desligada: true, fonte: 'ENV' })
  assert.deepEqual(killSwitchLigacaoSinal({}, true), { desligada: true, fonte: 'CONFIG' })
  assert.deepEqual(killSwitchLigacaoSinal({}, false), { desligada: false, fonte: null })
  const porEnv = await dispararLigacaoSinal(DONO, pedido('chave-kill-3'), deps(repo, { env: { LIGACAO_SINAL_DESLIGADA: '1' } }))
  assert.equal(porEnv.ok && porEnv.dados.estado, 'BLOQUEADA_KILLSWITCH')
  assert.equal(registros.filter(r => r.estado === 'BLOQUEADA_KILLSWITCH').length, 2)
})

test('v17 tetos: pessoa/dia, intervalo mesma pessoa/motivo, total/dia e trial', async () => {
  // Intervalo: segundo sinal mesmo motivo em <10 min bloqueia; motivo novo passa.
  const a = repoMemoria()
  await dispararLigacaoSinal(DONO, pedido('chave-int-1'), deps(a.repo))
  const repetido = await dispararLigacaoSinal(DONO, pedido('chave-int-2'), deps(a.repo))
  assert.equal(repetido.ok && repetido.dados.estado, 'BLOQUEADA_TETO')
  const outroMotivo = await dispararLigacaoSinal(DONO, pedido('chave-int-3', 'DIRETIVA_PENDENTE'), deps(a.repo))
  assert.equal(outroMotivo.ok && outroMotivo.dados.estado, 'SIMULADA')

  // Pessoa/dia: 3 sinais contam, o 4º (motivo novo) bloqueia.
  const terceiro = await dispararLigacaoSinal(DONO, pedido('chave-int-4', 'FOLLOW_UP'), deps(a.repo))
  assert.equal(terceiro.ok && terceiro.dados.estado, 'SIMULADA')
  const quarto = await dispararLigacaoSinal(DONO, pedido('chave-int-5', 'URGENCIA'), deps(a.repo))
  assert.equal(quarto.ok && quarto.dados.estado, 'BLOQUEADA_TETO')
  assert.equal(a.registros.filter(r => r.estado === 'SIMULADA').length, TETOS_LIGACAO_SINAL.maxPessoaDia)

  // Total/dia e trial: semeia contadores no limite via registros diretos.
  const b = repoMemoria()
  for (let i = 0; i < TETOS_LIGACAO_SINAL.maxTotalDia; i++) {
    await b.repo.criar({
      usuarioId: 'loja1', pessoaDestino: `pessoa-${i}`, nomeDestino: 'Equipe', telefoneMascarado: '** ****-**0000',
      telefoneHash: null, motivo: 'TESTE', provedor: 'MOCK', estado: 'SIMULADA',
      idempotenciaChave: `semeado-dia-${i}`, custoEstimadoCentavos: 0, provedorRefId: null,
      criadoPorPessoa: 'EQUIPE', criadoPorPapel: 'DONO', detalhe: null,
    })
  }
  const totalDia = await dispararLigacaoSinal(DONO, pedido('chave-total-1'), deps(b.repo))
  assert.equal(totalDia.ok && totalDia.dados.estado, 'BLOQUEADA_TETO')

  const c = repoMemoria()
  for (let i = 0; i < TETOS_LIGACAO_SINAL.maxTrialTotal; i++) {
    await c.repo.criar({
      usuarioId: 'loja1', pessoaDestino: `pessoa-${i}`, nomeDestino: 'Equipe', telefoneMascarado: '** ****-**0000',
      telefoneHash: null, motivo: 'TESTE', provedor: 'TWILIO', estado: 'NAO_ATENDIDA',
      idempotenciaChave: `semeado-trial-${i}`, custoEstimadoCentavos: 0, provedorRefId: `CA${i}`,
      criadoPorPessoa: 'EQUIPE', criadoPorPapel: 'DONO', detalhe: null,
    })
  }
  // Mock não consome trial: mesmo com trial cheio, simula (outro dia p/ não bater total/dia).
  const mockComTrialCheio = await dispararLigacaoSinal(DONO, pedido('chave-trial-mock'), deps(c.repo, {
    agora: () => new Date(AGORA.getTime() + 24 * 3600e3),
  }))
  assert.equal(mockComTrialCheio.ok && mockComTrialCheio.dados.estado, 'SIMULADA')
})

test('v17 Twilio sem env completa não ativa; com env disca via fetch falso e webhook atualiza', async () => {
  assert.equal(provedorLigacaoSinal({}), 'MOCK')
  assert.equal(provedorLigacaoSinal({ TWILIO_ACCOUNT_SID: 'ACx' }), 'MOCK')
  assert.equal(provedorLigacaoSinal({ TWILIO_ACCOUNT_SID: 'ACx', TWILIO_AUTH_TOKEN: 'tok' }), 'MOCK')
  assert.equal(provedorLigacaoSinal({ TWILIO_ACCOUNT_SID: 'ACx', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: 'lixo' }), 'MOCK')
  const env = { TWILIO_ACCOUNT_SID: 'ACteste', TWILIO_AUTH_TOKEN: 'token-teste', TWILIO_FROM_NUMBER: '+5591900000000' }
  assert.equal(provedorLigacaoSinal(env), 'TWILIO')
  const cfg = configTwilio(env)!
  const corpo = corpoChamadaTwilio(cfg, '+5591987654321')
  // Trial só aceita To + Url de template Twilio + StatusCallback.
  assert.equal(corpo.get('Timeout'), null)
  assert.equal(corpo.get('From'), null)
  assert.equal(corpo.get('Twiml'), null)
  assert.equal(corpo.get('Url'), 'https://webhooks.twilio.com/v1/Voice/Template/voice_text_to_speech')
  assert.match(corpo.get('StatusCallback') ?? '', /ligacao-sinal\/twilio\/status\?token=/)

  const { repo, registros } = repoMemoria()
  let urlChamada = ''
  const fetchFalso = (async (url: string) => {
    urlChamada = String(url)
    return { ok: true, status: 201, json: async () => ({ sid: 'CA123', status: 'queued' }) }
  }) as unknown as typeof fetch
  const r = await dispararLigacaoSinal(DONO, pedido('chave-twilio-1'), deps(repo, { env, fetchFn: fetchFalso }))
  assert.match(urlChamada, /api\.twilio\.com.*Calls\.json/)
  assert.equal(r.ok && r.dados.estado, 'DISCANDO')
  assert.equal(r.ok && r.dados.provedor, 'TWILIO')
  assert.equal(registros[0].provedorRefId, 'CA123')

  // Webhook: tocando -> não atendida; fora de ordem não regride.
  assert.equal((await atualizarStatusTwilioSinal('CA123', 'ringing', { repo })).estado, 'TOCANDO')
  assert.equal((await atualizarStatusTwilioSinal('CA123', 'no-answer', { repo })).estado, 'NAO_ATENDIDA')
  assert.equal((await atualizarStatusTwilioSinal('CA123', 'ringing', { repo })).estado, 'NAO_ATENDIDA')
  assert.equal(estadoDoStatusTwilio('busy'), 'OCUPADO')
  assert.equal(estadoDoStatusTwilio('completed'), 'ATENDIDA')
  assert.equal(estadoDoStatusTwilio('desconhecido'), null)

  // Assinatura do webhook confere e adulterada não passa.
  const url = cfg.callbackUrl
  const params = { CallSid: 'CA123', CallStatus: 'ringing' }
  const dados = url + Object.keys(params).sort().map(k => `${k}${params[k as keyof typeof params]}`).join('')
  const assinatura = createHmac('sha1', env.TWILIO_AUTH_TOKEN).update(dados).digest('base64')
  assert.equal(assinaturaTwilioValida(env.TWILIO_AUTH_TOKEN, url, params, assinatura), true)
  assert.equal(assinaturaTwilioValida(env.TWILIO_AUTH_TOKEN, url, params, 'adulterada'), false)
})

test('v17 erro do provedor vira FALHA registrada, sem retry e sem PII no detalhe', async () => {
  const env = { TWILIO_ACCOUNT_SID: 'ACteste', TWILIO_AUTH_TOKEN: 'token-teste', TWILIO_FROM_NUMBER: '+5591900000000' }
  const { repo, registros } = repoMemoria()
  let chamadas = 0
  const fetchErro = (async () => {
    chamadas++
    return { ok: false, status: 400, json: async () => ({ code: 21211, message: 'Invalid To number +5591987654321' }) }
  }) as unknown as typeof fetch
  const r = await dispararLigacaoSinal(DONO, pedido('chave-falha-1'), deps(repo, { env, fetchFn: fetchErro }))
  assert.equal(chamadas, 1)
  assert.equal(r.ok && r.dados.estado, 'FALHA')
  assert.doesNotMatch(JSON.stringify(registros[0].detalhe), /98765/)
})

test('v17 status/histórico do dono: mock declarado, tetos e histórico mascarado', async () => {
  const { repo } = repoMemoria()
  await dispararLigacaoSinal(DONO, pedido('chave-status-1'), deps(repo))
  const r = await statusLigacaoSinal(DONO, 10, deps(repo))
  assert.equal(r.ok, true)
  if (r.ok) {
    assert.equal(r.dados.provedorAtivo, 'MOCK')
    assert.equal(r.dados.twilioConfigurado, false)
    assert.equal((r.dados.tetos as Record<string, unknown>).maxPessoaDia, 3)
    assert.equal((r.dados.historico as unknown[]).length, 1)
    assert.doesNotMatch(JSON.stringify(r.dados), /98765/)
  }
})

test('v17 telefone brasileiro normaliza; inválido não vira destino', () => {
  assert.equal(normalizarTelefoneBR('91987654321'), '+5591987654321')
  assert.equal(normalizarTelefoneBR('+55 91 98765-4321'), '+5591987654321')
  assert.equal(normalizarTelefoneBR('123'), null)
  assert.equal(normalizarTelefoneBR(null), null)
})

test('v22 Doutrina, catálogo e OpenAPI: dono e vendedora listam o POST; status/kill/worker só dono', () => {
  assert.equal(DOUTRINA_ARIES_BASE.versao, 25)
  assert.equal(LIVRO_REGRAS_CORPORATIVAS.versao, 25)
  assert.match(DOUTRINA_ARIES_BASE.titulo, /v23 — identidade/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /Doutrina ARIES v25/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /21\. LIGAÇÃO WHATSAPP REAL/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /PENDENTE_MOTOR/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /20\. SINAL WHATSAPP LIBERADO PARA A VENDEDORA/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /NÃO dispara ligação/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /sinal não confirma nada/)
  assert.match(SUPER_PROMPT_AGENTE_ARIES, /nunca OFERTADA/)
  assert.ok(LIVRO_REGRAS_CORPORATIVAS.regras.some(r => r.includes('Ligação WhatsApp real por fila do motor (v22')))
  const aba = ABAS_MUSE.find(a => a.chave === 'central-ultron')
  assert.match(aba?.descricao ?? '', /Ligação WhatsApp real \(v22\)/)
  assert.ok(DEFINICOES_MUSE.some(d => d.chave === 'ligacao_sinal' && d.rotulo.includes('v22')))

  const apiDono = openApiPonteMuse('DONO') as any
  assert.equal(apiDono.info.version, '25.0.0')
  assert.match(apiDono.info.description, /Doutrina ARIES v25 \(política global do dono da resposta comercial automática/)
  assert.ok(apiDono.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal'].post)
  assert.deepEqual(apiDono.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal'].post['x-papeis'], ['DONO', 'VENDEDOR'])
  assert.ok(apiDono.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal/status'].get)
  assert.ok(apiDono.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal/kill-switch'].post)
  const corpo = apiDono.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal'].post.requestBody.content['application/json'].schema
  assert.deepEqual(Object.keys(corpo.properties).sort(), ['canal', 'clienteId', 'conversaId', 'emergencia', 'enviarMensagemPosLigacao', 'idempotenciaChave', 'leadId', 'mensagemPosLigacao', 'motivo', 'pessoaId'])
  assert.ok(apiDono.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal/worker/claim'].post)
  assert.ok(apiDono.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal/worker/{id}/report'].post)
  assert.equal(corpo.additionalProperties, false)

  // Vendedora lista só o POST do sinal (sem status/kill-switch/diretiva).
  const apiVend = openApiPonteMuse('VENDEDOR') as any
  assert.ok(apiVend.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal'].post)
  assert.equal(apiVend.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal/status'], undefined)
  assert.equal(apiVend.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal/kill-switch'], undefined)
  assert.equal(apiVend.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal/worker/claim'], undefined)
  assert.ok(escritasPonteMuse('VENDEDOR').some(o => o.caminho.endsWith('/acoes/ligacao-sinal')))
  assert.ok(!escritasPonteMuse('VENDEDOR').some(o => o.metodo === 'POST' && o.caminho.endsWith('/diretivas')))

  for (const papel of ['SUPERVISOR', 'SOCIAL_MEDIA', undefined]) {
    const api = openApiPonteMuse(papel) as any
    assert.equal(api.paths['/pro-labore/muse-pessoal/acoes/ligacao-sinal'], undefined, String(papel))
    assert.ok(!operacoesPonteMuse(papel).some(o => o.caminho.includes('ligacao-sinal')), String(papel))
    assert.ok(!escritasPonteMuse(papel).some(o => o.caminho.endsWith('/diretivas')), String(papel))
  }
  assert.ok(escritasPonteMuse('DONO').some(o => o.caminho.endsWith('/acoes/ligacao-sinal')))
})


test('v22 legado Evolution migra p/ fila: exige emergencia:true, nasce PENDENTE_MOTOR, nunca OFERTADA nem mensagem', async () => {
  const { repo, registros } = repoMemoria()
  let chamou = 0
  const d = deps(repo, {
    dispararWhatsappEmergencia: async () => { chamou++; return { ok: true, refId: 'evo-1', mensagemEnviada: true } },
    whatsappEmergenciaConfigurado: () => true,
  })
  const semFlag = await dispararLigacaoSinal(DONO,
    { pessoaId: 'EQUIPE', motivo: 'EMERGENCIA', idempotenciaChave: 'whats-sem-flag-1', canal: 'WHATSAPP_EVOLUTION' }, d)
  assert.equal(semFlag.status, 400)
  assert.equal(chamou, 0)
  const vendedor = await dispararLigacaoSinal(
    { usuarioId: 'loja1', pessoaChave: 'vendedora1', papel: 'VENDEDOR' },
    { pessoaId: 'EQUIPE', motivo: 'EMERGENCIA', idempotenciaChave: 'whats-vendedor-1', canal: 'WHATSAPP_EVOLUTION', emergencia: true }, d)
  assert.equal(vendedor.status, 403)
  const ok = await dispararLigacaoSinal(DONO,
    { pessoaId: 'EQUIPE', motivo: 'EMERGENCIA', idempotenciaChave: 'whats-dono-1', canal: 'WHATSAPP_EVOLUTION', emergencia: true }, d)
  assert.equal(ok.status, 201)
  assert.equal(chamou, 0) // stub Evolution nunca é chamado
  if (ok.ok) {
    assert.equal(ok.dados.estado, 'PENDENTE_MOTOR')
    assert.equal(ok.dados.provedor, 'WHATSAPP_REAL')
    assert.match(String(ok.dados.aviso), /ainda NÃO tocou/)
  }
  // v21/v22: sem teto — segunda solicitação no mesmo dia também enfileira.
  const segundo = await dispararLigacaoSinal(DONO,
    { pessoaId: 'EQUIPE', motivo: 'OUTRA', idempotenciaChave: 'whats-dono-2', canal: 'WHATSAPP_EVOLUTION', emergencia: true }, d)
  assert.equal(chamou, 0)
  if (segundo.ok) assert.equal(segundo.dados.estado, 'PENDENTE_MOTOR')
  assert.equal(registros.filter(r => r.estado === 'OFERTADA').length, 0)
  assert.equal(registros.filter(r => r.estado === 'PENDENTE_MOTOR').length, 2)
  assert.equal(registros.filter(r => r.estado === 'BLOQUEADA_TETO').length, 0)
  const status = await statusLigacaoSinal(DONO, 10, d)
  if (status.ok) {
    const w = status.dados.whatsappReal as { filaMotor: Record<string, number> }
    assert.equal(w.filaMotor.PENDENTE_MOTOR, 2)
    assert.equal(status.dados.canalOficial, 'TWILIO')
  }
})

test('v18 WhatsApp emergência: kill-switch env próprio bloqueia sem ofertar', async () => {
  const { repo } = repoMemoria()
  let chamou = 0
  const d = deps(repo, {
    env: { WHATSAPP_SINAL_DESLIGADA: '1' },
    dispararWhatsappEmergencia: async () => { chamou++; return { ok: true } },
  })
  const r = await dispararLigacaoSinal(DONO,
    { pessoaId: 'EQUIPE', motivo: 'EMERGENCIA', idempotenciaChave: 'whats-kill-1', canal: 'WHATSAPP_EVOLUTION', emergencia: true }, d)
  assert.equal(chamou, 0)
  if (r.ok) assert.equal(r.dados.estado, 'BLOQUEADA_KILLSWITCH')
})

test('v22 lead pelo WhatsApp real: PENDENTE_MOTOR; Twilio para lead recusado sem registrar', async () => {
  const { repo, registros } = repoMemoria()
  let chamou = 0
  const d = deps(repo, {
    dispararWhatsappEmergencia: async () => { chamou++; return { ok: true, refId: 'evo-lead', mensagemEnviada: true } },
    whatsappEmergenciaConfigurado: () => true,
  })
  const twilio = await dispararLigacaoSinal(DONO,
    { leadId: 'lead1', motivo: 'TESTE', idempotenciaChave: 'lead-twilio-1', canal: 'TWILIO' }, d)
  assert.equal(twilio.status, 400)
  assert.equal(registros.length, 0)
  const ok = await dispararLigacaoSinal(DONO,
    { leadId: 'lead1', motivo: 'TESTE', idempotenciaChave: 'lead-whats-1', canal: 'WHATSAPP_EVOLUTION', emergencia: true }, d)
  assert.equal(ok.status, 201)
  assert.equal(chamou, 0)
  if (ok.ok) {
    assert.equal(ok.dados.estado, 'PENDENTE_MOTOR')
    assert.equal((ok.dados.detalhe as { tipoDestino?: string }).tipoDestino, 'LEAD')
  }
})


const VENDEDORA = { usuarioId: 'loja1', pessoaChave: 'vendedora1', papel: 'VENDEDOR' }
const pedidoVend = (chave: string, extra: Record<string, unknown> = {}) => ({
  leadId: 'lead1', motivo: 'LEAD_SEM_RESPOSTA', idempotenciaChave: chave,
  canal: 'WHATSAPP_REAL', ...extra,
})

test('v22 vendedora própria carteira: lead/cliente/conversa PENDENTE_MOTOR com auditoria, sem Evolution/mensagem', async () => {
  assert.equal(podeSinalWhatsappVendedora('VENDEDOR', 'vendedora1'), true)
  assert.equal(podeSinalWhatsappVendedora('VENDEDOR', 'EQUIPE'), false)
  assert.equal(podeSinalWhatsappVendedora('SUPERVISOR', 'vendedora1'), false)
  const { repo, registros } = repoMemoria()
  const origens: unknown[] = []
  const d = deps(repo, {
    dispararWhatsappEmergencia: async (_u, _dest, origem) => { origens.push(origem); return { ok: true, refId: 'evo-v20', mensagemEnviada: true } },
    whatsappEmergenciaConfigurado: () => true,
  })
  const lead = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-lead-1'), d)
  assert.equal(lead.status, 201)
  if (lead.ok) {
    assert.equal(lead.dados.estado, 'PENDENTE_MOTOR')
    assert.equal(lead.dados.criadoPorPessoa, 'vendedora1')
    assert.equal(lead.dados.criadoPorPapel, 'VENDEDOR')
    assert.match(String(lead.dados.aviso), /ainda NÃO tocou/)
  }
  assert.equal(registros[0].criadoPorPessoa, 'vendedora1')
  assert.equal((registros[0].detalhe as { disparadoPorPessoa?: string }).disparadoPorPessoa, 'vendedora1')
  assert.equal(origens.length, 0) // nenhuma oferta/mensagem Evolution
  // Idempotência dela: repetir não reenfileira; dono reusando a chave dela = conflito.
  const repetido = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-lead-1'), d)
  assert.equal(repetido.ok && repetido.dados.idempotente, true)
  assert.equal(origens.length, 0)
  const donoMesmaChave = await dispararLigacaoSinal(DONO, pedidoVend('vend-lead-1'), d)
  assert.equal(donoMesmaChave.status, 409)
  // v21/v22: sem teto para a vendedora — segunda/terceira enfileiram.
  const segundo = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-lead-2', { motivo: 'OUTRO' }), d)
  assert.equal(segundo.ok && segundo.dados.estado, 'PENDENTE_MOTOR')
  const terceiro = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-lead-3', { motivo: 'OUTRO' }), d)
  assert.equal(terceiro.ok && terceiro.dados.estado, 'PENDENTE_MOTOR')
  assert.equal(origens.length, 0)

  const b = repoMemoria()
  const db = deps(b.repo, { dispararWhatsappEmergencia: async () => ({ ok: true, mensagemEnviada: true }) })
  const cliente = await dispararLigacaoSinal(VENDEDORA,
    { clienteId: 'cliente1', motivo: 'TESTE', idempotenciaChave: 'vend-cliente-1', canal: 'WHATSAPP_REAL' }, db)
  assert.equal(cliente.ok && cliente.dados.estado, 'PENDENTE_MOTOR')
  const conversa = await dispararLigacaoSinal(VENDEDORA,
    { conversaId: 'conversa1', motivo: 'TESTE', idempotenciaChave: 'vend-conversa-1', canal: 'WHATSAPP_REAL' }, db)
  assert.equal(conversa.ok && conversa.dados.estado, 'PENDENTE_MOTOR')
})

test('v20 carteira alheia 403, Twilio/equipe/telefone livre recusados, status/kill só dono', async () => {
  const { repo, registros } = repoMemoria()
  let chamou = 0
  const d = deps(repo, { dispararWhatsappEmergencia: async () => { chamou++; return { ok: true } } })
  const alheia = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-alheia-1', { leadId: 'lead-outra' }), d)
  assert.equal(alheia.status, 403)
  for (const body of [
    pedidoVend('vend-twilio-1', { canal: 'TWILIO' }),
    { leadId: 'lead1', motivo: 'TESTE', idempotenciaChave: 'vend-sem-canal-1' },
    pedidoVend('vend-sem-flag-1', { canal: 'WHATSAPP_EVOLUTION' }),
    { pessoaId: 'EQUIPE', motivo: 'TESTE', idempotenciaChave: 'vend-equipe-1', canal: 'WHATSAPP_EVOLUTION', emergencia: true },
    { pessoaId: 'vendedora2', motivo: 'TESTE', idempotenciaChave: 'vend-colega-1', canal: 'WHATSAPP_EVOLUTION', emergencia: true },
  ]) assert.equal((await dispararLigacaoSinal(VENDEDORA, body, d)).status, 403, JSON.stringify(body))
  const livre = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-livre-1', { telefone: '91987654321' }), d)
  assert.equal(livre.status, 400)
  assert.equal((await statusLigacaoSinal(VENDEDORA, 10, d)).status, 403)
  assert.equal((await definirKillSwitchLigacaoSinal(VENDEDORA, { desligada: true }, d)).status, 403)
  assert.equal(chamou, 0)
  assert.equal(registros.length, 0)
})

test('v20 kill-switch barra vendedora registrando bloqueio com auditoria', async () => {
  const { repo, registros } = repoMemoria()
  await definirKillSwitchLigacaoSinal(DONO, { desligada: true }, deps(repo))
  let chamou = 0
  const r = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-kill-1'), deps(repo, {
    dispararWhatsappEmergencia: async () => { chamou++; return { ok: true } },
  }))
  assert.equal(chamou, 0)
  assert.equal(r.ok && r.dados.estado, 'BLOQUEADA_KILLSWITCH')
  assert.equal(registros[0].criadoPorPapel, 'VENDEDOR')
})

test('v22 worker claim/report: só dono, estados reais, mensagem pós só explícita após terminal', async () => {
  const { repo, registros } = repoMemoria()
  const mensagens: string[] = []
  const d = deps(repo, {
    enviarMensagemPosLigacao: async (_u, _dest, texto) => { mensagens.push(texto); return { ok: true, mensagemEnviada: true } },
  })
  const criada = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-motor-1', {
    enviarMensagemPosLigacao: true, mensagemPosLigacao: 'Tentei te ligar agora, me chama aqui.',
  }), d)
  assert.equal(criada.ok && criada.dados.estado, 'PENDENTE_MOTOR')
  const id = criada.ok ? String(criada.dados.id) : ''
  assert.equal(mensagens.length, 0)
  // Vendedora não reivindica nem reporta; dono reivindica p/ o motor dela.
  assert.equal((await reivindicarLigacaoMotor(VENDEDORA, { workerId: 'w1' }, d)).status, 403)
  const claim = await reivindicarLigacaoMotor(DONO, { workerId: 'ultron-vm', motores: ['vendedora1'] }, d)
  assert.equal(claim.ok, true)
  const trabalho = claim.ok ? claim.dados.trabalho as Record<string, unknown> : null
  assert.equal(trabalho?.id, id)
  assert.equal(trabalho?.motorPessoa, 'vendedora1')
  assert.equal(trabalho?.telefoneDestinoE164, '+5591987654322')
  assert.equal(registros[0].estado, 'REIVINDICADA_MOTOR')
  // Segundo claim: fila vazia (lease vigente).
  const claim2 = await reivindicarLigacaoMotor(DONO, { workerId: 'ultron-vm', motores: ['vendedora1'] }, d)
  assert.equal(claim2.ok && claim2.dados.trabalho, null)
  // Report TOCANDO (sem mensagem ainda) -> ATENDIDA terminal (mensagem sai).
  const tocando = await reportarLigacaoMotor(DONO, id,
    { workerId: 'ultron-vm', estado: 'TOCANDO', states: ['connecting', 'ringing'], tocou: true, callId: 'call-1' }, d)
  assert.equal(tocando.ok && tocando.dados.estado, 'TOCANDO')
  assert.equal(mensagens.length, 0)
  const atendida = await reportarLigacaoMotor(DONO, id,
    { workerId: 'ultron-vm', estado: 'ATENDIDA', states: ['connecting', 'ringing', 'active'], endReason: 'hangup', tocou: true }, d)
  assert.equal(atendida.ok && atendida.dados.estado, 'ATENDIDA')
  assert.deepEqual(mensagens, ['Tentei te ligar agora, me chama aqui.'])
  // Terminal não regride; OFERTADA é recusada como report.
  const regressao = await reportarLigacaoMotor(DONO, id, { workerId: 'ultron-vm', estado: 'SEM_RESPOSTA' }, d)
  assert.equal(regressao.ok && regressao.dados.estado, 'ATENDIDA')
  assert.equal((await reportarLigacaoMotor(DONO, id, { workerId: 'ultron-vm', estado: 'OFERTADA' }, d)).status, 400)
  // Consulta: vendedora dona do pedido vê; outra não.
  assert.equal((await consultarLigacaoSinal(VENDEDORA, id, d)).status, 200)
  assert.equal((await consultarLigacaoSinal({ ...VENDEDORA, pessoaChave: 'vendedora2' }, id, d)).status, 404)
})

test('v22 sem mensagem explícita nenhuma mensagem sai; texto sem flag é erro', async () => {
  const { repo } = repoMemoria()
  const mensagens: string[] = []
  const d = deps(repo, {
    enviarMensagemPosLigacao: async (_u, _dest, texto) => { mensagens.push(texto); return { ok: true } },
  })
  const semFlag = await dispararLigacaoSinal(VENDEDORA,
    pedidoVend('vend-msg-1', { mensagemPosLigacao: 'oi' }), d)
  assert.equal(semFlag.status, 400)
  const criada = await dispararLigacaoSinal(VENDEDORA, pedidoVend('vend-msg-2'), d)
  const id = criada.ok ? String(criada.dados.id) : ''
  await reivindicarLigacaoMotor(DONO, { workerId: 'ultron-vm' }, d)
  const fim = await reportarLigacaoMotor(DONO, id,
    { workerId: 'ultron-vm', estado: 'SEM_RESPOSTA', states: ['ringing', 'timeout'], endReason: 'timeout', tocou: true }, d)
  assert.equal(fim.ok && fim.dados.estado, 'SEM_RESPOSTA')
  assert.equal(mensagens.length, 0)
})

test('v23 heartbeat do worker: só dono, status declara online/sem heartbeat', async () => {
  const { repo } = repoMemoria()
  let hb: { workerId: string; motores: string[]; em: Date } | null = null
  repo.registrarHeartbeatWorker = async (_u, workerId, motores, agora) => { hb = { workerId, motores, em: agora } }
  repo.lerHeartbeatWorker = async () => hb
  const d = deps(repo)
  const sem = await statusLigacaoSinal(DONO, 5, d)
  assert.equal(sem.ok && (sem.dados.whatsappReal as any).worker.online, false)
  assert.match(sem.ok ? (sem.dados.whatsappReal as any).worker.aviso : '', /WORKER_SEM_HEARTBEAT/)
  assert.equal((await heartbeatLigacaoMotor({ usuarioId: 'loja1', pessoaChave: 'vendedora1', papel: 'VENDEDOR' }, { workerId: 'ultron-vm' }, d)).status, 403)
  const ok = await heartbeatLigacaoMotor(DONO, { workerId: 'ultron-vm', motores: ['EQUIPE'] }, d)
  assert.equal(ok.ok, true)
  const com = await statusLigacaoSinal(DONO, 5, d)
  assert.equal(com.ok && (com.dados.whatsappReal as any).worker.online, true)
})
