// Ponte Muse pessoal: regras puras de chave, escopo, isolamento e máscara.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  briefingDaPonte, diasValidadeMuse, funilDaPonte, gargalosDaPonte, gerarTokenMuse, hashConfere,
  hashTokenMuse, indicadoresDaPonte, limparEscoposMuse, mascararProfundo, pessoaDaSessaoMuse,
  pessoaSolicitadaConfere, temEscopoMuse, tokenMuseAtivo, tokenMuseValidoFormato,
} from '../src/lib/musePessoal'

test('chave nasce com prefixo ar_muse_, 32 bytes e só o SHA-256 vai ao banco', () => {
  const a = gerarTokenMuse(); const b = gerarTokenMuse()
  assert.match(a.token, /^ar_muse_[A-Za-z0-9_-]{43}$/)
  assert.notEqual(a.token, b.token)
  assert.match(a.tokenHash, /^[0-9a-f]{64}$/)
  assert.equal(a.tokenHash, hashTokenMuse(a.token))
  assert.ok(!a.tokenHash.includes(a.token.slice(8)))
  assert.ok(a.prefixoVisivel.startsWith('ar_muse_') && a.prefixoVisivel.length < 20)
  assert.equal(tokenMuseValidoFormato(a.token), true)
  assert.equal(tokenMuseValidoFormato('ar_muse_curta'), false)
  assert.equal(tokenMuseValidoFormato(a.token + 'x'), false)
  assert.equal(tokenMuseValidoFormato('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura'), false)
})

test('hash confere só com a chave certa; revogada ou expirada não vale', () => {
  const { token, tokenHash } = gerarTokenMuse()
  assert.equal(hashConfere(tokenHash, token), true)
  assert.equal(hashConfere(tokenHash, gerarTokenMuse().token), false)
  assert.equal(hashConfere('lixo', token), false)
  const agora = new Date('2026-12-17T12:00:00Z')
  assert.equal(tokenMuseAtivo({ revogadoEm: null, expiraEm: new Date('2027-01-01T00:00:00Z') }, agora), true)
  assert.equal(tokenMuseAtivo({ revogadoEm: agora, expiraEm: new Date('2027-01-01T00:00:00Z') }, agora), false)
  assert.equal(tokenMuseAtivo({ revogadoEm: null, expiraEm: agora }, agora), false)
})

test('escopos legados: só conhecidos, sem repetir (ignorados na leitura); validade limitada', () => {
  assert.deepEqual(limparEscoposMuse(['funil', 'briefing', 'funil', 'admin', 'escrever']), ['briefing', 'funil'])
  assert.deepEqual(limparEscoposMuse('briefing'), [])
  assert.deepEqual(limparEscoposMuse([]), [])
  assert.equal(temEscopoMuse(['briefing'], 'briefing'), true)
  assert.equal(temEscopoMuse(['briefing'], 'anotacoes'), false)
  assert.equal(diasValidadeMuse(undefined), 90)
  assert.equal(diasValidadeMuse(30), 30)
  assert.equal(diasValidadeMuse(0), null)
  assert.equal(diasValidadeMuse(366), null)
  assert.equal(diasValidadeMuse(1.5), null)
})

test('isolamento legado da sessão: dono é equipe, vendedor só ele', () => {
  assert.equal(pessoaDaSessaoMuse({ papel: 'DONO' }), 'EQUIPE')
  assert.equal(pessoaDaSessaoMuse({ papel: 'VENDEDOR', vendedorId: 'v1' }), 'v1')
  assert.equal(pessoaDaSessaoMuse({ papel: 'SUPERVISOR', vendedorId: 'v2' }), 'v2')
  assert.equal(pessoaDaSessaoMuse({ papel: 'SOCIAL_MEDIA' }), null)
  assert.equal(pessoaDaSessaoMuse({ papel: 'SOCIAL_MEDIA', vendedorId: 'sm1' }), 'sm1')
  assert.equal(pessoaSolicitadaConfere('v1', undefined), true)
  assert.equal(pessoaSolicitadaConfere('v1', 'v1'), true)
  assert.equal(pessoaSolicitadaConfere('v1', 'v2'), false)
  assert.equal(pessoaSolicitadaConfere('v1', 'EQUIPE'), false)
})

test('máscara profunda esconde CPF, telefone, nascimento, e-mail e R$', () => {
  const r = mascararProfundo({ a: ['CPF 123.456.789-09', { b: 'tel (91) 99999-1234, 02/04/2002, R$ 5.000, a@b.com' }], n: 3 })
  const s = JSON.stringify(r)
  for (const segredo of ['123.456.789-09', '99999-1234', '02/04/2002', '5.000', 'a@b.com']) assert.ok(!s.includes(segredo), segredo)
  assert.equal(r.n, 3)
})

test('briefing da ponte não leva id de lead nem P1', () => {
  const r = briefingDaPonte(
    { dia: '2026-12-17', indice: 70, origem: 'MODELO', relatorio: { resumo: 'Falar de R$ 9.000 com Ana', atencao: ['x'], dica: { titulo: 't', tecnica: 'y' } }, achados: [{ id: 'a1', tipo: 'ERRO', competencia: 'FOLLOW_UP', texto: 'parados' }] },
    [{ tipo: 'FOLLOW_UP', texto: 'Follow-up da proposta de Ana', porque: 'parada', status: 'PENDENTE' }],
  )
  const s = JSON.stringify(r)
  assert.ok(!s.includes('9.000') && !s.includes('a1'))
  assert.equal(r.plano[0].texto, 'Follow-up da proposta de Ana')
})

test('gargalos e indicadores: agregados sem lista de leads e sem R$', () => {
  const fatos = {
    dia: '2026-12-17', carteira: { LEAD: 2, ABORDADO: 3, NEGOCIACAO: 1, PROPOSTA: 1, total: 7 },
    parados: { total: 4, semAbordar: 2, porEstagio: { LEAD: 2 }, lista: [{ id: 'l1', nome: 'Ana Dias' }] },
    whatsapp: { esperandoAgora: 1, esperaMaisAntigaHoras: 5, semResposta: 2, pendentes: [{ nome: 'Ana' }] },
    agenda: { percentual: 50, previstas7d: 4, concluidas7d: 2 }, vendas: { mes: 3, semana: 1, percentualMeta: 40, percentualMesDecorrido: 55 },
    conversao: { leadParaAbordado: 60 }, equipe: [{ vendedorId: 'v9', nome: 'Bia', carteira: 7, parados: 4, indice: 70 }],
  }
  const g = JSON.stringify(gargalosDaPonte(fatos, [{ tipo: 'FORTE', texto: 'bem' }, { tipo: 'ERRO', texto: 'mal' }]))
  assert.ok(!g.includes('Ana Dias') && !g.includes('l1') && !g.includes('v9') && !g.includes('"bem"'))
  const i = indicadoresDaPonte(fatos, 70)
  assert.equal(i.vendasQuantidade.mes, 3)
  assert.ok(!JSON.stringify(i).includes('R$'))
})

test('funil da ponte soma etapas e estágios só em contagens', () => {
  const r = funilDaPonte([
    { etapa: 'LEAD', estagio: 'LEAD', _count: { _all: 2 } },
    { etapa: null, estagio: 'ABORDADO', _count: { _all: 3 } },
    { etapa: 'VENDA', estagio: 'FECHADO', _count: { _all: 1 } },
    { etapa: 'NEGOCIACAO', estagio: 'PERDIDO', _count: { _all: 1 } },
  ])
  assert.equal(r.total, 7); assert.equal(r.abertos, 5); assert.equal(r.semEtapa, 3)
  assert.equal(r.porEtapa.VENDA, 1); assert.equal(r.porEstagio.PERDIDO, 1)
})

// ---------- Sem escopos: tudo do papel, aba por aba (17/12/2026) ----------
import {
  ABAS_MUSE, DEFINICOES_MUSE, FALTANTES_SEM_DADOS_MUSE, acessoAbaMuse, codificarCursorMuse,
  decodificarCursorMuse, faixaMonetaria, limiteMuse, mascararEmail, mascararNome, mascararTelefone,
  paginarMuse, percentual, pessoaIdPermitido, resolverPeriodoMuse,
} from '../src/lib/musePessoalCatalogo'

// Mapas espelham os padrões de lib/acessos.ts (teste puro, sem Express).
const PADRAO_VENDEDOR = { painel: 'VER', crm: 'EDITAR', agenda: 'VER', reunioes: 'EDITAR', anotacoes: 'EDITAR', socialMedia: 'EDITAR', assistente: 'EDITAR', copiloto: 'EDITAR', disparo: 'EDITAR' }
const dono = { papel: 'DONO', escopoDados: 'EQUIPE' as const, permissoes: {} as Record<string, string> }
const supervisor = { papel: 'SUPERVISOR', escopoDados: 'EQUIPE' as const, permissoes: { ...PADRAO_VENDEDOR, agenda: 'EDITAR', ocorrencias: 'EDITAR' } }
const vendedor = { papel: 'VENDEDOR', escopoDados: 'PROPRIO' as const, permissoes: { ...PADRAO_VENDEDOR } }
const sdr = { ...vendedor, sdr: true, permissoes: { ...PADRAO_VENDEDOR, socialMedia: 'NENHUM' } }

test('catálogo cobre todas as abas e dono alcança tudo', () => {
  const chaves = ABAS_MUSE.map(a => a.chave)
  for (const aba of ['eu', 'catalogo', 'busca', 'home', 'painel', 'crm', 'atividades', 'whatsapp', 'disparo', 'trafego', 'social', 'inteligencia', 'comercial', 'equipe', 'estoque', 'relatorios', 'configuracoes']) {
    assert.ok(chaves.includes(aba), aba)
    assert.equal(acessoAbaMuse(aba, dono).disponivel, true, aba)
  }
  assert.ok(DEFINICOES_MUSE.length >= 12)
  assert.ok(FALTANTES_SEM_DADOS_MUSE.length >= 5)
})

test('isolamento por papel: vendedor só o dele, supervisor equipe nos módulos dele', () => {
  // Vendedor padrão: sem tráfego, sem equipe, sem configurações.
  assert.equal(acessoAbaMuse('trafego', vendedor).disponivel, false)
  assert.equal(acessoAbaMuse('equipe', vendedor).disponivel, false)
  assert.equal(acessoAbaMuse('configuracoes', vendedor).disponivel, false)
  for (const aba of ['home', 'painel', 'crm', 'atividades', 'whatsapp', 'disparo', 'social', 'inteligencia', 'estoque', 'relatorios']) {
    assert.equal(acessoAbaMuse(aba, vendedor).disponivel, true, aba)
  }
  // Supervisor: equipe sim; tráfego/configurações só se o dono liberar o módulo.
  assert.equal(acessoAbaMuse('equipe', supervisor).disponivel, true)
  assert.equal(acessoAbaMuse('trafego', supervisor).disponivel, false)
  const supervisorLiberado = { ...supervisor, permissoes: { ...supervisor.permissoes, trafego: 'VER', configuracoes: 'VER', vendas: 'VER' } }
  assert.equal(acessoAbaMuse('trafego', supervisorLiberado).disponivel, true)
  assert.equal(acessoAbaMuse('configuracoes', supervisorLiberado).disponivel, true)
  // Tirar módulo fecha a aba na hora (permissão atual, não a da criação).
  const semCrm = { ...vendedor, permissoes: { ...vendedor.permissoes, crm: 'NENHUM' } }
  assert.equal(acessoAbaMuse('crm', semCrm).disponivel, false)
  // Comercial próprio em faixa; SDR só quantidades.
  assert.equal(acessoAbaMuse('comercial', vendedor).disponivel, true)
  assert.match(acessoAbaMuse('comercial', sdr).restricao ?? '', /SDR/)
  assert.equal(acessoAbaMuse('social', sdr).disponivel, false)
})

test('pessoaId: próprio não pede outro nem EQUIPE; equipe pede pessoa ou EQUIPE', () => {
  assert.equal(pessoaIdPermitido('PROPRIO', 'v1', undefined), true)
  assert.equal(pessoaIdPermitido('PROPRIO', 'v1', 'v1'), true)
  assert.equal(pessoaIdPermitido('PROPRIO', 'v1', 'v2'), false)
  assert.equal(pessoaIdPermitido('PROPRIO', 'v1', 'EQUIPE'), false)
  assert.equal(pessoaIdPermitido('EQUIPE', null, 'v2'), true)
  assert.equal(pessoaIdPermitido('EQUIPE', null, 'EQUIPE'), true)
})

test('P1: nome, telefone e e-mail mascarados; dinheiro só em faixa', () => {
  assert.equal(mascararNome('Ana Maria Dias'), 'Ana D.')
  assert.equal(mascararNome('Ana'), 'Ana')
  assert.equal(mascararTelefone('5591999991234'), '** ****-**34')
  assert.equal(mascararEmail('Maria.Silva@Loja.com'), 'm***@loja.com')
  const faixa = faixaMonetaria(6234.56)
  assert.deepEqual(faixa, { unidade: 'faixa_monetaria', moeda: 'BRL', faixa: '5–7,5 mil', minimo: 5000, maximo: 7500 })
  assert.ok(!JSON.stringify(faixa).includes('6234'))
  assert.equal((faixaMonetaria(300) as { faixa: string }).faixa, 'até 500')
  assert.equal((faixaMonetaria(2_000_000) as { faixa: string }).faixa, 'acima de 1 mi')
  assert.deepEqual(faixaMonetaria(null), { estado: 'sem_dados', valor: null })
  assert.deepEqual(percentual(0, 0), { valor: null, unidade: 'percentual', numerador: 0, denominador: 0, amostra: 0, estado: 'sem_dados' })
  assert.equal(percentual(1, 4).estado, 'amostra_pequena')
  assert.equal(percentual(50, 100).valor, 50)
})

test('parâmetros: período, limite e cursor validados', () => {
  const agora = new Date('2026-12-17T19:00:00Z')
  assert.equal(resolverPeriodoMuse('hoje', agora)?.de.toISOString(), '2026-12-17T03:00:00.000Z')
  assert.equal(resolverPeriodoMuse('mes', agora)?.de.toISOString(), '2026-12-01T03:00:00.000Z')
  assert.equal(resolverPeriodoMuse('ano', agora), null)
  assert.equal(limiteMuse(undefined), 25)
  assert.equal(limiteMuse('100'), 100)
  assert.equal(limiteMuse('101'), null)
  assert.equal(limiteMuse('0'), null)
  const cursor = codificarCursorMuse({ criadoEm: '2026-12-17T10:00:00.000Z', id: 'abc' })
  assert.deepEqual(decodificarCursorMuse(cursor), { criadoEm: '2026-12-17T10:00:00.000Z', id: 'abc' })
  assert.equal(decodificarCursorMuse('lixo!!'), 'invalido')
  assert.equal(decodificarCursorMuse(undefined), null)
  const linhas = [1, 2, 3].map(n => ({ id: `id${n}`, criadoEm: new Date(`2026-12-1${n}T10:00:00Z`) }))
  const pagina = paginarMuse(linhas, 2)
  assert.equal(pagina.itens.length, 2)
  assert.equal(pagina.temMais, true)
  assert.ok(pagina.proximoCursor)
})

test('catálogo e definições não carregam segredo nem campo proibido', () => {
  const texto = JSON.stringify({ ABAS_MUSE, DEFINICOES_MUSE, FALTANTES_SEM_DADOS_MUSE })
  for (const proibido of ['senhaHash', 'accessToken', 'webhookSegredo', 'DATABASE_URL', 'tokenHash']) {
    assert.ok(!texto.includes(proibido), proibido)
  }
})


// ---------- Social Media isolado (Doutrina v12) ----------
import { ABAS_SOCIAL_MEDIA } from '../src/lib/musePessoalCatalogo'
import { niveisPonteSM } from '../src/lib/musePessoalCatalogo'

const socialMedia = {
  papel: 'SOCIAL_MEDIA', escopoDados: 'SOCIAL' as const, permissoes: {} as Record<string, string>,
  smNiveis: { analise: 'COMPLETO', producao: 'COMPLETO', atendimento: 'COMPLETO', conhecimento: 'LEITURA', aries: 'LEITURA', estoque: 'LEITURA' },
}

test('v12 isolamento SM: social + base de conhecimento + Central, mesmo com permissão ampla no banco', () => {
  for (const aba of ABAS_SOCIAL_MEDIA) assert.equal(acessoAbaMuse(aba, socialMedia).disponivel, true, aba)
  for (const aba of ['home', 'painel', 'crm', 'atividades', 'whatsapp', 'disparo', 'trafego', 'inteligencia', 'comercial', 'equipe', 'relatorios', 'configuracoes']) {
    assert.equal(acessoAbaMuse(aba, socialMedia).disponivel, false, aba)
  }
  // Nível amplo gravado (crm/vendas/tráfego COMPLETO) é ignorado na ponte.
  const amplo = niveisPonteSM({ analise: 'COMPLETO', producao: 'LEITURA', atendimento: 'SEM_ACESSO', conhecimento: 'LEITURA', aries: 'LEITURA', estoque: 'COMPLETO', crm: 'COMPLETO', vendas: 'COMPLETO', trafego: 'COMPLETO', trafegoPainel: 'LEITURA', financeiro: 'COMPLETO', dashboard: 'COMPLETO', agenda: 'COMPLETO', reunioes: 'COMPLETO', anotacoes: 'COMPLETO' })
  assert.equal(amplo.crm, 'SEM_ACESSO'); assert.equal(amplo.vendas, 'SEM_ACESSO')
  assert.equal(amplo.trafego, 'SEM_ACESSO'); assert.equal(amplo.financeiro, 'SEM_ACESSO')
  assert.equal(amplo.agenda, 'SEM_ACESSO'); assert.equal(amplo.estoque, 'LEITURA')
  assert.equal(amplo.producao, 'LEITURA'); assert.equal(amplo.atendimento, 'SEM_ACESSO')
  assert.equal(amplo.conhecimento, 'LEITURA'); assert.equal(amplo.aries, 'LEITURA')
  // Conhecimento fechado pelo gestor fecha a aba; aberto, sem limitação no papel.
  assert.equal(acessoAbaMuse('conhecimento', socialMedia).disponivel, true)
  assert.equal(acessoAbaMuse('conhecimento', { ...socialMedia, smNiveis: { ...socialMedia.smNiveis, conhecimento: 'SEM_ACESSO' } }).disponivel, false)
  // Vendedor com copiloto também lê a base (mesma integração para todos).
  assert.equal(acessoAbaMuse('conhecimento', vendedor).disponivel, true)
  // Baixar módulo fecha a seção; estoque sem acesso fecha a aba.
  const semProducao = { ...socialMedia, smNiveis: { analise: 'SEM_ACESSO', producao: 'SEM_ACESSO', atendimento: 'SEM_ACESSO', estoque: 'SEM_ACESSO' } }
  assert.equal(acessoAbaMuse('social-app', semProducao).disponivel, false)
  assert.equal(acessoAbaMuse('estoque', semProducao).disponivel, false)
  assert.equal(acessoAbaMuse('central-ultron', semProducao).disponivel, true)
})

test('v12 isolamento SM × vendedor/dono: aplicativo SM não abre para vendedor', () => {
  assert.equal(acessoAbaMuse('social-app', vendedor).disponivel, false)
  assert.equal(acessoAbaMuse('social-app', supervisor).disponivel, false)
  assert.equal(acessoAbaMuse('social-app', dono).disponivel, true)
  assert.equal(acessoAbaMuse('social', vendedor).disponivel, true)
  assert.equal(pessoaIdPermitido('SOCIAL', 'sm1', 'sm1'), true)
  assert.equal(pessoaIdPermitido('SOCIAL', 'sm1', 'outra'), false)
  assert.equal(pessoaIdPermitido('SOCIAL', 'sm1', 'EQUIPE'), false)
  assert.ok(!FALTANTES_SEM_DADOS_MUSE.some(x => x.chave === 'social_media_login_proprio'))
})
