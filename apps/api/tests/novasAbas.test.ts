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
  areaCompativel, foraDoMenuNovo, grupoDaAba, subsDoMenuNovo, telasAlcancaveis, visivelPara,
} from '../../web/lib/novasAbas'
import { chavePreferencia, comNovasAbas, estadoNovasAbas, podeAlternarNovasAbas } from '../src/lib/novasAbasRegras'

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
  assert.equal(abaDaRotaComQuery('/pro-labore/whatsapp', null, 'fluxos')?.chave, 'fluxos-padrao')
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

test('sem NEXT_PUBLIC_NOVAS_ABAS, sem ?abas=, sem redirect novo', () => {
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
  // As 5 fontes de navegação leem da mesma lista/mapa.
  assert.match(ler('apps/web/app/pro-labore/(painel)/layout.tsx'), /abasDoMenuNovo/)
  assert.match(ler('apps/web/app/pro-labore/(painel)/layout.tsx'), /foraDoMenuNovo/)
  assert.match(ler('apps/web/app/pro-labore/(painel)/_padrao/Navegacao.tsx'), /MODULOS_NOVOS = AREAS_NOVAS/)
  assert.match(ler('apps/web/app/pro-labore/(painel)/_padrao/CockpitAries.tsx'), /data-centro/)
})
