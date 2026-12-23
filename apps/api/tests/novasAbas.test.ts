// Novas abas (23/12/2026): o reagrupamento não pode perder, duplicar nem
// alargar nenhuma tela. Fontes de navegação conferidas: ABAS, NAV_GROUPS,
// MODULOS/MODULOS_NOVOS, paleta de busca (layout) e ICONE_ABA.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ABAS, GRUPOS } from '../../web/lib/abasAries'
import {
  AREAS_NOVAS, DESTINO, GRUPOS_NOVOS, ICONE_ABA, abaDaRotaComQuery, abasDoMenuNovo,
  alcanceAntigo, alcanceNovo, areaCompativel, contagemTelas, foraDoMenuNovo, grupoDaAba,
  ESCONDIDAS_REPAGINADA, menuNovoVisivel, rotuloBreadcrumb, somaPendentes, subsDoMenuNovo, telasAlcancaveis, visivelPara,
} from '../../web/lib/novasAbas'
import {
  ErroNovasAbas, chavePreferencia, comNovasAbas, comRepaginada, estadoNovasAbas, estadoRepaginada, ouDesligada,
  podeAlternarNovasAbas, statusDoErroNovasAbas, validarAlternancia,
} from '../src/lib/novasAbasRegras'

const raiz = join(__dirname, '..', '..', '..')
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8')

test('mapa completo: 38 telas alcançáveis, destino explícito, sem duplicar', () => {
  assert.equal(telasAlcancaveis().length, 38)
  assert.equal(new Set(DESTINO.map(d => d.chave)).size, DESTINO.length)
  assert.equal(new Set(DESTINO.map(d => d.href)).size, DESTINO.length)
  for (const a of ABAS) {
    const d = DESTINO.find(x => x.chave === a.chave)
    assert.ok(d, `aba sem destino: ${a.chave}`)
    assert.equal(d!.href, a.href, `href mudou: ${a.chave}`)
    assert.ok(d!.nota.length > 10, `destino sem nota: ${a.chave}`)
  }
  // Nenhuma tela alcançável fora do mapa, nenhuma do mapa inalcançável
  // (exceto espaço próprio do SM e Dashboard antigo, declarados).
  const alcancaveis = new Set(telasAlcancaveis())
  for (const d of DESTINO) {
    if (d.estado === 'espaco-proprio' || d.chave === 'dashboard-antigo') continue
    assert.ok(alcancaveis.has(d.href), `tela sumiu do reagrupamento: ${d.chave}`)
  }
  // Item do menu aparece uma vez só; sub aparece uma vez só.
  const itens = abasDoMenuNovo().flatMap(g => g.abas.map(a => a.chave))
  assert.equal(new Set(itens).size, itens.length)
  const subs = abasDoMenuNovo().flatMap(g => g.abas.flatMap(a => subsDoMenuNovo(a.href).map(s => s.chave)))
  assert.equal(new Set(subs).size, subs.length)
  assert.deepEqual(itens.filter(c => subs.includes(c)), [])
})

test('8 abas, Cérebro no centro, Dinheiro fora do menu com rota e busca', () => {
  assert.deepEqual([...GRUPOS_NOVOS], ['Hoje', 'Oferta', 'Demanda', 'CRM', 'Comercial', 'Cérebro', 'Equipe', 'Operação'])
  assert.equal(AREAS_NOVAS.length, 8)
  assert.deepEqual(AREAS_NOVAS.filter(a => a.centro).map(a => a.chave), ['cerebro'])
  assert.ok(!AREAS_NOVAS.some(a => /dinheiro/i.test(a.nome)))
  const financeiro = DESTINO.find(d => d.chave === 'financeiro')!
  assert.equal(financeiro.estado, 'fora-do-menu')
  assert.equal(financeiro.grupo, null)
  assert.deepEqual(foraDoMenuNovo().map(d => d.chave), ['financeiro'])
  assert.ok(!abasDoMenuNovo().some(g => g.abas.some(a => a.chave === 'financeiro')))
})

test('snapshot: chave/href/papeis/modulo/lente intactos (permissão não alarga)', () => {
  const esperado: unknown[] = [
  ["hoje", "/pro-labore/hoje", null, null, "hoje"],
  ["painel", "/pro-labore/hoje?sub=painel", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR", "TRAFEGO", "FINANCEIRO"], "painel", "hoje"],
  ["pergunte", "/pro-labore/pergunte", null, null, "pergunte"],
  ["central-ultron", "/pro-labore/central-ultron", null, null, "pergunte"],
  ["recomendacoes", "/pro-labore/recomendacoes", ["DONO", "SUPERVISOR"], null, "recomendacoes"],
  ["crm", "/pro-labore/leads", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], "crm", "crm"],
  ["conversas", "/pro-labore/whatsapp", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], "assistente", "conversas"],
  ["fluxos-padrao", "/pro-labore/whatsapp?aba=fluxos", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], "assistente", "conversas"],
  ["credito", "/pro-labore/credito", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], "crm", "credito"],
  ["atividades", "/pro-labore/atividades", null, null, "atividades"],
  ["reativacao", "/pro-labore/reativacao", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], "crm", "reativacao"],
  ["estoque-demanda", "/pro-labore/aba/estoque-demanda", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], null, "estoque-demanda"],
  ["pos-venda", "/pro-labore/aba/pos-venda", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], null, "pos-venda"],
  ["trafego", "/pro-labore/trafego", ["DONO", "TRAFEGO"], "trafego", "trafego"],
  ["social-media", "/pro-labore/social-media", ["DONO", "SOCIAL_MEDIA"], "socialMedia", "social-media"],
  ["disparo", "/pro-labore/disparo", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR", "TRAFEGO", "FINANCEIRO"], "disparo", "disparo"],
  ["origem-vendas", "/pro-labore/aba/origem-vendas", ["DONO", "TRAFEGO"], null, "origem-vendas"],
  ["vitrine", "/pro-labore/whatsapp?aba=estoque", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], "assistente", "conversas"],
  ["equipe", "/pro-labore/vendedores", ["DONO", "SUPERVISOR"], null, "equipe"],
  ["desenvolvimento", "/pro-labore/copiloto", ["DONO", "SUPERVISOR", "SDR", "VENDEDOR"], "copiloto", "desenvolvimento"],
  ["rotina-auditoria", "/pro-labore/dados", ["DONO", "SUPERVISOR"], null, "rotina-auditoria"],
  ["ocorrencias", "/pro-labore/ocorrencias", null, "ocorrencias", "ocorrencias"],
  ["reunioes", "/pro-labore/reunioes", null, "reunioes", "reunioes"],
  ["vendas-pagamentos", "/pro-labore/vendas", ["DONO", "FINANCEIRO"], "vendas", "vendas-pagamentos"],
  ["financeiro", "/pro-labore/financeiro", ["DONO", "FINANCEIRO"], "financeiro", "financeiro"],
  ["metas-premissas", "/pro-labore/aba/metas-premissas", ["DONO"], null, "metas-premissas"],
  ["plano-crescimento", "/pro-labore/plano-crescimento", ["DONO"], "planoCrescimento", "plano-crescimento"],
  ["relatorios", "/pro-labore/assistente", ["DONO", "SUPERVISOR"], null, "relatorios"],
  ["playbook", "/pro-labore/aba/playbook", null, null, "playbook"],
  ["central-conhecimento", "/pro-labore/aba/central-conhecimento", null, null, "base-conhecimento"],
  ["anotacoes", "/pro-labore/anotacoes", null, "anotacoes", "anotacoes"],
  ["meu-aries", "/pro-labore/meu-aries", null, null, "pergunte"],
  ["configuracoes", "/pro-labore/configuracoes", ["DONO"], null, "configuracoes"],
  ]
  assert.deepEqual(ABAS.map(a => [a.chave, a.href, a.papeis ?? null, a.modulo ?? null, a.lente]), esperado)
})

test('ICONE_ABA cobre toda aba (fallback nunca é usado)', () => {
  for (const a of ABAS) assert.ok(ICONE_ABA[a.chave], `sem ícone: ${a.chave}`)
})

test('matriz papel × chave: primeiro item visível de cada grupo declarado', () => {
  const todosLiberados = Object.fromEntries(ABAS.map(a => a.modulo).filter(Boolean).map(m => [m, 'EDITAR']))
  const primeiro = (papel: string, isDono = false, acessos: Record<string, string> | null = todosLiberados) =>
    Object.fromEntries(abasDoMenuNovo().map(g => [g.grupo, g.abas.find(a => visivelPara(a, papel as never, acessos, isDono))?.chave ?? null]))
  assert.deepEqual(primeiro('DONO', true), { Hoje: 'hoje', Oferta: 'vitrine', Demanda: 'trafego', CRM: 'crm', Comercial: 'conversas', Cérebro: 'pergunte', Equipe: 'equipe', Operação: 'meu-aries' })
  assert.deepEqual(primeiro('VENDEDOR'), { Hoje: 'hoje', Oferta: 'vitrine', Demanda: 'disparo', CRM: 'crm', Comercial: 'conversas', Cérebro: 'pergunte', Equipe: 'ocorrencias', Operação: 'meu-aries' })
  assert.deepEqual(primeiro('TRAFEGO'), { Hoje: 'hoje', Oferta: null, Demanda: 'trafego', CRM: null, Comercial: null, Cérebro: 'pergunte', Equipe: 'ocorrencias', Operação: 'meu-aries' })
  assert.deepEqual(primeiro('FINANCEIRO'), { Hoje: 'hoje', Oferta: null, Demanda: 'disparo', CRM: null, Comercial: 'vendas-pagamentos', Cérebro: 'pergunte', Equipe: 'ocorrencias', Operação: 'meu-aries' })
  assert.deepEqual(primeiro('SUPERVISOR'), { Hoje: 'hoje', Oferta: 'vitrine', Demanda: 'disparo', CRM: 'crm', Comercial: 'conversas', Cérebro: 'pergunte', Equipe: 'equipe', Operação: 'meu-aries' })
  assert.deepEqual(primeiro('SDR'), { Hoje: 'hoje', Oferta: 'vitrine', Demanda: 'disparo', CRM: 'crm', Comercial: 'conversas', Cérebro: 'pergunte', Equipe: 'ocorrencias', Operação: 'meu-aries' })
  // Sem módulo liberado, item com modulo some; papeis continuam mandando.
  const semModulo = primeiro('VENDEDOR', false, {})
  assert.equal(semModulo.CRM, 'pos-venda') // sem modulo em ABAS: papeis mandam, como hoje
  assert.equal(semModulo.Comercial, null)
  assert.equal(semModulo.Hoje, 'hoje')
  // Grupo antigo continua existindo para a chave desligada.
  assert.equal(GRUPOS.length, 10)
  assert.equal(grupoDaAba(ABAS[0], false), 'Início')
  assert.equal(grupoDaAba(ABAS[0], true), 'Hoje')
})

test('links profundos e ?area= antigo continuam caindo no lugar certo', () => {
  assert.equal(abaDaRotaComQuery('/pro-labore/hoje', 'painel', null)?.chave, 'painel')
  assert.equal(abaDaRotaComQuery('/pro-labore/whatsapp', null, 'estoque')?.chave, 'vitrine')
  assert.equal(abaDaRotaComQuery('/pro-labore/whatsapp', null, 'fluxos', true)?.chave, 'fluxos-padrao')
  assert.equal(abaDaRotaComQuery('/pro-labore/whatsapp', null, null)?.chave, 'conversas')
  for (const a of ABAS) for (const t of a.tambem ?? []) assert.ok(abaDaRotaComQuery(t, null, null), `tambem sem aba: ${t}`)
  assert.equal(areaCompativel('inteligencia', true), 'cerebro')
  assert.equal(areaCompativel('estoque', true), 'oferta')
  assert.equal(areaCompativel('produtos', true), 'oferta')
  assert.equal(areaCompativel('relatorios', true), 'cerebro')
  assert.equal(areaCompativel('sistema', true), 'operacao')
  assert.equal(areaCompativel('crm', false), 'crm')
  assert.equal(areaCompativel('inexistente', true), null)
})

test('chave por usuário: padrão desligada, gate dono/piloto, SM fora', () => {
  assert.deepEqual(estadoNovasAbas('DONO', false, undefined), { ativa: false, podeAlternar: true })
  assert.deepEqual(estadoNovasAbas('DONO', false, true), { ativa: true, podeAlternar: true })
  assert.deepEqual(estadoNovasAbas('VENDEDOR', false, true), { ativa: false, podeAlternar: false })
  assert.deepEqual(estadoNovasAbas('VENDEDOR', true, true), { ativa: true, podeAlternar: true })
  assert.equal(podeAlternarNovasAbas('SOCIAL_MEDIA', true), false)
  assert.deepEqual(estadoNovasAbas('SOCIAL_MEDIA', true, true), { ativa: false, podeAlternar: false })
  assert.deepEqual(chavePreferencia('u1', 'DONO', null), { usuarioId: 'u1', pessoa: 'dono:u1' })
  assert.deepEqual(chavePreferencia('u1', 'VENDEDOR', 'v9'), { usuarioId: 'u1', pessoa: 'vendedor:v9' })
  assert.deepEqual(comNovasAbas({ modoGuiado: true }, true), { modoGuiado: true, novasAbas: true })
})

test('alcance antigo × novo: papel × módulo, nenhuma tela some', () => {
  // Matriz completa: 6 papéis (SM fora, espaço próprio) × acessos nulo/vazio/
  // tudo liberado/cada módulo desligado/cada módulo sozinho liberado.
  const modulos = [...new Set([...ABAS.map(a => a.modulo).filter(Boolean) as string[], 'agenda', 'indicadores'])]
  const cenarios: Array<Record<string, string> | null> = [null, {}, Object.fromEntries(modulos.map(m => [m, 'EDITAR']))]
  for (const m of modulos) {
    cenarios.push(Object.fromEntries(modulos.map(x => [x, x === m ? 'NENHUM' : 'EDITAR'])))
    cenarios.push({ [m]: 'VER' })
  }
  const ganhos = new Set<string>()
  for (const papel of ['DONO', 'SUPERVISOR', 'SDR', 'VENDEDOR', 'TRAFEGO', 'FINANCEIRO'] as const) {
    for (const acessos of cenarios) {
      const antigo = alcanceAntigo(papel, acessos, papel === 'DONO')
      const novo = alcanceNovo(papel, acessos, papel === 'DONO')
      for (const chave of antigo) assert.ok(novo.has(chave), `${papel} perdeu ${chave} com acessos ${JSON.stringify(acessos)}`)
      for (const chave of novo) if (!antigo.has(chave)) ganhos.add(chave)
      // Sem duplicar: item e ramificação/promovido aparecem uma vez só.
      const vistos = menuNovoVisivel(papel, acessos, papel === 'DONO')
        .flatMap(g => g.itens.flatMap(i => [i.chave, ...i.subs.map(sp => sp.chave)]))
      assert.equal(new Set(vistos).size, vistos.length, `${papel} duplicou com ${JSON.stringify(acessos)}`)
    }
  }
  // Único ganho de alcance, declarado: Indicadores com o módulo liberado para
  // quem não vê a Origem (antes a ramificação ficava presa ao pai DONO/TRAFEGO).
  assert.deepEqual([...ganhos], ['indicadores'])
})

test('sub com pai invisível é promovido ao grupo dono (Estoque e demanda, Ligações)', () => {
  const grupo = (papel: never, acessos: Record<string, string> | null, nome: string) =>
    menuNovoVisivel(papel, acessos, papel === 'DONO').find(g => g.grupo === nome)
  // Vendedor/SDR/supervisor sem módulo assistente: Vitrine some, Estoque fica.
  for (const papel of ['VENDEDOR', 'SDR', 'SUPERVISOR'] as const) {
    const oferta = grupo(papel as never, { crm: 'EDITAR' }, 'Oferta')!
    assert.deepEqual(oferta.itens.map(i => [i.chave, i.promovido]), [['estoque-demanda', true]], papel)
  }
  // Tráfego/financeiro com módulo crm: Conversas não é deles, Ligações fica.
  for (const papel of ['TRAFEGO', 'FINANCEIRO'] as const) {
    const comercial = grupo(papel as never, { crm: 'EDITAR' }, 'Comercial')!
    assert.ok(comercial.itens.some(i => i.chave === 'ligacoes' && i.promovido), papel)
  }
  // Dono: Oferta é grupo único com ramificação (cabeçalho não esconde a sub).
  const ofertaDono = grupo('DONO' as never, null, 'Oferta')!
  assert.equal(ofertaDono.itens.length, 1)
  assert.deepEqual(ofertaDono.itens[0].subs.map(sp => sp.chave), ['estoque-demanda'])
  // Mesmo mapa para menu/faixa/órbita/busca: grupos do menu = 8 áreas, na ordem.
  assert.deepEqual(menuNovoVisivel('DONO', null, true).map(g => g.grupo), [...GRUPOS_NOVOS])
  assert.deepEqual(AREAS_NOVAS.map(a => a.grupo), [...GRUPOS_NOVOS])
})

test('desligada neutra: ?aba=fluxos, selo sem ramificação, breadcrumb de hoje', () => {
  assert.equal(abaDaRotaComQuery('/pro-labore/whatsapp', null, 'fluxos', false)?.chave, 'conversas')
  assert.equal(abaDaRotaComQuery('/pro-labore/whatsapp', null, 'fluxos', true)?.chave, 'fluxos-padrao')
  const itens = [{ pendentes: 3, subs: [{ pendentes: 260 }] }, { pendentes: 0, subs: [{ pendentes: 5 }] }]
  assert.equal(somaPendentes(itens, false), 3) // igual ao cabeçalho do menu desligado
  assert.equal(somaPendentes(itens, true), 268) // exato, sem 99+
  assert.equal(rotuloBreadcrumb('/pro-labore/ligacoes', ABAS.find(a => a.chave === 'atividades')!, false), 'CRM')
  assert.equal(rotuloBreadcrumb('/pro-labore/ligacoes', ABAS.find(a => a.chave === 'atividades')!, true), 'Comercial')
  assert.equal(rotuloBreadcrumb('/pro-labore/financeiro', ABAS.find(a => a.chave === 'financeiro')!, true), 'Financeiro (fora do menu novo)')
  assert.deepEqual(contagemTelas(), { destinoTotal: 40, mapeadas: 38, nasAreas: 37, foraDoMenu: 1 })
})

test('chave: liberação geral não é beco nem liga ninguém; SM sempre fora', () => {
  // Depois de liberarParaTodos o piloto acaba, mas o botão existe (desligado).
  assert.deepEqual(estadoNovasAbas('VENDEDOR', false, undefined, true), { ativa: false, podeAlternar: true })
  assert.deepEqual(estadoNovasAbas('VENDEDOR', false, true, true), { ativa: true, podeAlternar: true })
  assert.deepEqual(estadoNovasAbas('SOCIAL_MEDIA', false, true, true), { ativa: false, podeAlternar: false })
  assert.equal(podeAlternarNovasAbas('SUPERVISOR', false, true), true)
  assert.equal(podeAlternarNovasAbas('SDR', false, false), false)
})

test('rota da chave: validação, status sem máscara e degradação do GET', async () => {
  assert.equal(validarAlternancia({ ativa: true }), true)
  assert.equal(validarAlternancia({ ativa: false }), false)
  for (const corpo of [{}, { ativa: 'sim' }, null, undefined]) {
    assert.throws(() => validarAlternancia(corpo), (e: unknown) => e instanceof ErroNovasAbas && e.status === 400)
  }
  assert.equal(statusDoErroNovasAbas(new ErroNovasAbas('sem permissão', 403)), 403)
  assert.equal(statusDoErroNovasAbas(new Error('banco caiu')), 500) // nunca 403 disfarçado
  assert.deepEqual(await ouDesligada(Promise.reject(new Error('preferência caiu'))), { ativa: false, podeAlternar: false })
  assert.deepEqual(await ouDesligada(Promise.resolve({ ativa: true, podeAlternar: true })), { ativa: true, podeAlternar: true })
  // Persistência (mescla na preferência): ligar/desligar não apaga outras chaves
  // e o estado relido da preferência guardada bate com o que foi salvo.
  let dados: Record<string, unknown> = { modoGuiado: true }
  dados = comNovasAbas(dados, true)
  assert.deepEqual(dados, { modoGuiado: true, novasAbas: true })
  assert.equal(estadoNovasAbas('DONO', false, dados.novasAbas).ativa, true)
  dados = comNovasAbas(dados, false)
  assert.deepEqual(dados, { modoGuiado: true, novasAbas: false })
})

test('sem NEXT_PUBLIC_NOVAS_ABAS, sem ?abas= como liberação, sem redirect novo', () => {
  const arquivos = [
    'apps/web/lib/novasAbas.ts',
    'apps/web/app/pro-labore/(painel)/layout.tsx',
    'apps/web/app/pro-labore/(painel)/_padrao/CockpitAries.tsx',
    'apps/web/app/pro-labore/(painel)/_padrao/Navegacao.tsx',
    'apps/api/src/lib/novasAbasRegras.ts',
    'apps/api/src/lib/piloto.ts',
  ]
  for (const f of arquivos) {
    const s = ler(f)
    assert.ok(!s.includes('NEXT_PUBLIC_NOVAS_ABAS='), f)
    assert.ok(!/searchParams\.get\('abas'\)/.test(s), f)
    assert.ok(!/permanent:\s*true|308/.test(s), f)
  }
})

test('repaginada ondas 1-2: esconde do menu sem apagar, operacional sem bastidor fica, desligada não muda nada', () => {
  const chaves = (repaginada: boolean) => menuNovoVisivel(null, null, true, repaginada)
    .flatMap(g => g.itens.flatMap(i => [i.chave, ...i.subs.map(s => s.chave)]))
  const sem = chaves(false)
  const com = chaves(true)
  // Desligada = menu de hoje; ligada remove exatamente as escondidas que estavam visíveis.
  for (const c of ESCONDIDAS_REPAGINADA) assert.ok(!com.includes(c), `escondida vazou: ${c}`)
  assert.deepEqual(com, sem.filter(c => !ESCONDIDAS_REPAGINADA.has(c)))
  // Onda 2: Central Ultron sai do menu (bastidor Meu ARIES + Ctrl+K provado);
  // operacional sem bastidor de 2 cliques fica (portão do crítico automático).
  assert.ok(!com.includes('central-ultron'), 'central-ultron devia sair do menu na onda 2')
  for (const c of ['meu-aries', 'metas-premissas', 'reunioes', 'crm', 'conversas', 'vendas-pagamentos'])
    assert.ok(com.includes(c), `operacional sumiu: ${c}`)
  // Chave: só dono alterna na onda 1; preferência de outro papel não liga.
  assert.deepEqual(estadoRepaginada('DONO', true), { ativa: true, podeAlternar: true })
  assert.deepEqual(estadoRepaginada('VENDEDOR', true), { ativa: false, podeAlternar: false })
  assert.deepEqual(comRepaginada({ novasAbas: true }, true), { novasAbas: true, repaginada: true })
})
