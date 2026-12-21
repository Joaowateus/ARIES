// Fluxos padrão de atendimento v1 (20/12/2026): a sub-aba de leitura da
// equipe em Conversas não pode perder fluxo, mensagem, regra ou a rota.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FLUXOS_PADRAO, FLUXOS_PADRAO_VERSAO, MEDIAS_PARCELA_FLUXOS, REGRAS_FLUXOS_PADRAO, STATUS_ATIVACAO_FLUXOS } from '../../web/lib/fluxosAtendimentoPadrao'

const raiz = join(__dirname, '..', '..', '..')
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8')

test('versão e fonte declaradas', () => {
  assert.equal(FLUXOS_PADRAO_VERSAO.versao, 'v1')
  assert.match(FLUXOS_PADRAO_VERSAO.fonte, /fluxos-padrao-atendimento-v1-2026-12-20\.md$/)
  const fonte = ler(FLUXOS_PADRAO_VERSAO.fonte)
  assert.match(fonte, /Fluxos de atendimento M&M — versão final consolidada/)
  assert.match(fonte, /ainda não implantado no motor/i)
})

test('os 7 fluxos consolidados estão completos (6/7 é um só)', () => {
  assert.deepEqual(FLUXOS_PADRAO.map(f => f.id), ['1', '2', '3', '4', '5', '6-7', '8'])
  const esperado: Record<string, number> = { '1': 13, '2': 11, '3': 14, '4': 13, '5': 14, '6-7': 15, '8': 14 }
  for (const f of FLUXOS_PADRAO) {
    assert.equal(f.mensagens.length, esperado[f.id], `fluxo ${f.id}`)
    for (const m of f.mensagens) assert.ok(m.texto.trim().length > 10, `fluxo ${f.id} msg ${m.numero}`)
  }
})

test('regras finais e médias aprovadas presentes, sem placeholder', () => {
  const tudo = JSON.stringify({ FLUXOS_PADRAO, REGRAS_FLUXOS_PADRAO, MEDIAS_PARCELA_FLUXOS })
  assert.match(tudo, /fechado, é minha/)
  assert.match(tudo, /TANQUE-M&M-2026-XX/)
  assert.match(tudo, /Nunca dizer “simulação”/)
  assert.doesNotMatch(tudo, /A CONFIRMAR CONTIGO/)
  assert.deepEqual(MEDIAS_PARCELA_FLUXOS.linhas.map(l => l.mes), ['R$ 596', 'R$ 891', 'R$ 942', 'R$ 1.055', 'R$ 1.141'])
  // CB 300F do fluxo 6/7 usa a média final aprovada, não o placeholder.
  const cb = FLUXOS_PADRAO.find(f => f.id === '6-7')!
  assert.match(cb.mensagens[3].texto, /R\$ 38 por dia/)
  assert.match(cb.mensagens[5].texto, /R\$ 1\.141/)
})

test('rota da sub-aba ligada em Conversas, link direto e menu', () => {
  const whatsapp = ler('apps/web/app/pro-labore/(painel)/assistente/_componentes/WhatsApp.tsx')
  assert.match(whatsapp, /valor: 'fluxos', rotulo: 'Fluxos padrão'/)
  assert.match(whatsapp, /aba === 'fluxos' && <FluxosPadrao \/>/)
  const pagina = ler('apps/web/app/pro-labore/(painel)/whatsapp/page.tsx')
  assert.match(pagina, /aba === 'fluxos'\) return <FluxosPadrao \/>/)
  const abas = ler('apps/web/lib/abasAries.ts')
  assert.match(abas, /chave: 'fluxos-padrao'.*href: '\/pro-labore\/whatsapp\?aba=fluxos'/)
})

test('status de ativação por pessoa é foto de conferência, só com finais', () => {
  assert.equal(STATUS_ATIVACAO_FLUXOS.conferencia, '20/12/2026 às 21:07 (America/Belem)')
  assert.match(STATUS_ATIVACAO_FLUXOS.nota, /não é tempo real/)
  assert.deepEqual(
    STATUS_ATIVACAO_FLUXOS.pessoas.map(p => [p.nome, p.finalWhatsapp ?? null, p.status]),
    [
      ['João Mateus', '0303', 'ATIVO'],
      ['Ellen', '4430', 'ATIVO'],
      ['Naiza', '3982', 'PENDENTE'],
      ['Mano (João Tavares)', null, 'NÃO APLICÁVEL'],
    ],
  )
  const tudo = JSON.stringify(STATUS_ATIVACAO_FLUXOS)
  assert.match(tudo, /motor conectado/)
  assert.match(tudo, /anti-loop/)
  assert.match(tudo, /pareamento do motor/)
  assert.match(tudo, /cmxwimx9e00a0b9tu1r21atb0/)
  assert.match(tudo, /Sem WhatsApp comercial de vendas/)
  // Nunca número completo na tela: nenhum bloco de 9+ dígitos seguidos.
  assert.doesNotMatch(tudo, /\d{9,}/)
  const tela = ler('apps/web/app/pro-labore/(painel)/assistente/_componentes/FluxosPadrao.tsx')
  assert.match(tela, /Status de ativação por pessoa/)
  assert.match(tela, /STATUS_ATIVACAO_FLUXOS\.pessoas\.map/)
  assert.match(tela, /data-status-ativacao-fluxos/)
})
