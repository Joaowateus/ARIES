'use client'

import { VendasAguardando } from './VendasAguardando'
import { Fragment, useEffect, useState, useCallback } from 'react'
import { temAcesso, proLaboreApi, Venda, ParametroLiquidez, Vendedor, Lead, type TipoPagamentoVenda, type VendaParecida } from '@/lib/proLaboreApi'
import { formatMoeda } from '@/lib/format'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { PageHeader } from '../../PageHeader'
import { FechamentoDiario } from '../_fechamento/FechamentoDiario'
import RegistrarPagamento, { abrirComprovante, valorPago } from './RegistrarPagamento'
import { AvisoRepetida, parecidasDoErro } from './AvisoRepetida'
import { FechamentoMes } from './FechamentoMes'
import { SeletorMoto, nomeMotoVenda } from './SeletorMoto'
import { Janela, MenuAcoes, useConfirmar } from '../_ui/ui'

const MESES_MAP: Record<string, number> = {
  jan: 0, fev: 1, mar: 2, abr: 3, mai: 4, jun: 5, jul: 6, ago: 7, set: 8, out: 9, nov: 10, dez: 11,
}

function normalizarMes(raw: string): string | null {
  const limpo = raw.trim().toLowerCase().slice(0, 3)
  return limpo in MESES_MAP ? limpo : null
}

function parseValorBR(raw: string): number {
  const semSimbolo = raw.replace(/[R$\s]/g, '')
  const semMilhar = semSimbolo.replace(/\./g, '')
  const comPonto = semMilhar.replace(',', '.')
  const numero = Number(comPonto)
  return Number.isFinite(numero) ? numero : 0
}

interface ResultadoImportacao { linha: string; ok: boolean; erro?: string }

type FiltroPagamento = 'todas' | 'COMISSAO-apagar' | 'COMISSAO-pago' | 'PROLABORE-apagar' | 'PROLABORE-pago'
const FILTROS: Array<[FiltroPagamento, string]> = [
  ['todas', 'Todas as vendas'],
  ['COMISSAO-apagar', 'Comissão a pagar'],
  ['COMISSAO-pago', 'Comissão paga'],
  ['PROLABORE-apagar', 'Pró-labore a pagar'],
  ['PROLABORE-pago', 'Pró-labore pago'],
]

// Venda que gera comissão pra pagar: tem vendedor e valor maior que zero.
const temComissao = (v: Venda) => !!v.vendedorId && (v.valorComissao ?? 0) > 0
// Pagamentos que saem das vendas: comissão do vendedor e pró-labore do dono.
const temPagamento = (tipo: TipoPagamentoVenda, v: Venda) => (tipo === 'COMISSAO' ? temComissao(v) : v.valorProLabore > 0)
const pagamentoDe = (tipo: TipoPagamentoVenda, v: Venda) => (tipo === 'COMISSAO' ? v.pagamentoComissao : v.pagamentoProLabore) ?? null
const aPagarDe = (tipo: TipoPagamentoVenda, v: Venda) => temPagamento(tipo, v) && !pagamentoDe(tipo, v)
const TEXTO: Record<TipoPagamentoVenda, { nome: string; pago: string; doc: string }> = {
  COMISSAO: { nome: 'comissão', pago: 'Paga', doc: 'Comprovante' },
  PROLABORE: { nome: 'pró-labore', pago: 'Pago', doc: 'Recibo' },
}

// Vendas é cadastro exclusivo do dono — vendedor não registra a própria
// venda, só acompanha o resultado (comissão) no Dashboard e trabalha o
// funil em Leads.
export default function ProLaboreVendasPage() {
  const { usuario } = useProLaboreAuth()
  // Dono ou acesso com o módulo Vendas liberado (Acessos e permissões).
  const isDono = temAcesso(usuario, 'vendas')
  // "Só ver": a lista aparece, o cadastro e a importação não.
  const podeEditar = temAcesso(usuario, 'vendas', 'EDITAR')

  const [vendas, setVendas] = useState<Venda[]>([])
  const [vendedores, setVendedores] = useState<Vendedor[]>([])
  const [parametro, setParametro] = useState<ParametroLiquidez | null>(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  // Redesign 26/11: o cadastro abre numa janela (antes ocupava o topo da tela o tempo todo).
  const [formAberto, setFormAberto] = useState(false)
  const confirmar = useConfirmar()

  const FORM_VAZIO = { data: '', valorVenda: '', valorProLabore: '', vendedorId: '', valorComissao: '', observacao: '', placa: '', motoId: '', clienteTipo: 'lead' as 'lead' | 'novo', leadId: '', nomeCliente: '', telefoneCliente: '', origemLista: 'LOJA_FISICA' as 'LOJA_FISICA' | 'INDICACAO' | 'RETORNO_ESPONTANEO' }
  const [form, setForm] = useState(FORM_VAZIO)
  const [leadsAbertos, setLeadsAbertos] = useState<Lead[]>([])

  const [repetida, setRepetida] = useState<{ mensagem: string; parecidas: VendaParecida[] } | null>(null)
  const [mesesFechados, setMesesFechados] = useState<Set<string>>(new Set())
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set())
  const [apagandoSelecao, setApagandoSelecao] = useState(false)

  // Pagamento de comissões: quais vendas estão no modal de "marcar como
  // paga", filtro da tabela e a venda sendo desmarcada (pra travar o clique).
  const [pagando, setPagando] = useState<{ tipo: TipoPagamentoVenda; vendas: Venda[] } | null>(null)
  const [filtroPagamento, setFiltroPagamento] = useState<FiltroPagamento>('todas')
  // PDF 06 · correção 3: o Hoje leva para cá as vendas sem vendedor definido (?filtro=sem-vendedor).
  const [filtroVendedor, setFiltroVendedor] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('filtro') === 'sem-vendedor' ? '__sem__' : '')
  const [desmarcando, setDesmarcando] = useState<string | null>(null)
  const [erroComissao, setErroComissao] = useState('')

  const [importAberto, setImportAberto] = useState(false)
  const [textoImportacao, setTextoImportacao] = useState('')
  const [anoImportacao, setAnoImportacao] = useState('2026')
  const [comissaoImportacao, setComissaoImportacao] = useState('500')
  const [importando, setImportando] = useState(false)
  const [resultadosImportacao, setResultadosImportacao] = useState<ResultadoImportacao[]>([])

  const carregar = useCallback(() => {
    if (!isDono) { setLoading(false); return }
    Promise.all([proLaboreApi.vendas.listar(), proLaboreApi.parametros.get(), proLaboreApi.vendedores.listar(), proLaboreApi.leads.listar().catch(() => [] as Lead[])])
      .then(([v, p, ven, leads]) => { setVendas(v); setParametro(p); setVendedores(ven.filter(x => x.vende !== false)); setLeadsAbertos(leads.filter(l => !l.vendaId && l.estagio !== 'FECHADO' && l.estagio !== 'PERDIDO')) })
      .finally(() => setLoading(false))
  }, [isDono])

  useEffect(() => { carregar() }, [carregar])

  // Pró-labore é sempre do dono, sacado de qualquer venda — o teto é o
  // padrão único da conta (Configurações), não depende de vendedor.
  const tetoProLabore = parametro?.tetoProLaborePorVenda ?? 900

  // Comissão é o que se paga ao vendedor daquela venda — cada um pode ter
  // o próprio teto (Vendedores), senão cai pro padrão da conta.
  function tetoComissao(vendedorId: string): number {
    const vendedor = vendedores.find(v => v.id === vendedorId)
    return vendedor?.tetoComissaoPorVenda ?? parametro?.tetoComissaoPadrao ?? 900
  }

  function atualizarValorVenda(valor: string) {
    const numero = Number(valor)
    const sugestao = Number.isFinite(numero) && numero > 0 ? Math.min(numero, tetoProLabore) : tetoProLabore
    setForm(f => ({ ...f, valorVenda: valor, valorProLabore: editandoId ? f.valorProLabore : String(sugestao) }))
  }

  function selecionarVendedor(vendedorId: string) {
    setForm(f => {
      if (!vendedorId) return { ...f, vendedorId, valorComissao: '' }
      const novoTeto = tetoComissao(vendedorId)
      const sugestao = editandoId ? f.valorComissao : String(Math.min(Number(f.valorComissao) || novoTeto, novoTeto))
      return { ...f, vendedorId, valorComissao: sugestao }
    })
  }

  async function handleSubmit(e: React.FormEvent | null, confirmarRepetida = false) {
    e?.preventDefault()
    setErro(''); setRepetida(null)
    setSalvando(true)
    try {
      const valorVenda = Number(form.valorVenda)
      const valorProLabore = Number(form.valorProLabore)
      const vendedorId = form.vendedorId || undefined
      const valorComissao = vendedorId && form.valorComissao !== '' ? Number(form.valorComissao) : undefined
      if (editandoId) {
        await proLaboreApi.vendas.editar(editandoId, {
          valorVenda, valorProLabore, vendedorId: form.vendedorId || null,
          valorComissao: form.vendedorId ? valorComissao ?? 0 : null,
          observacao: form.observacao || undefined,
          placa: form.placa || null, confirmarRepetida,
        })
      } else {
        await proLaboreApi.vendas.criar({
          data: form.data, valorVenda, valorProLabore, vendedorId, valorComissao,
          observacao: form.observacao || undefined, placa: form.placa || undefined, motoId: form.motoId || undefined, confirmarRepetida,
          ...(form.clienteTipo === 'lead'
            ? { leadId: form.leadId || undefined }
            : { clienteNovo: { nomeCliente: form.nomeCliente.trim(), telefone: form.telefoneCliente.trim() || undefined, origemLista: form.origemLista } }),
        })
      }
      setForm(FORM_VAZIO)
      setEditandoId(null)
      setFormAberto(false)
      carregar()
    } catch (err: unknown) {
      const aviso = parecidasDoErro(err)
      if (aviso) setRepetida(aviso)
      else setErro(err instanceof Error ? err.message : 'Erro ao salvar venda')
    } finally {
      setSalvando(false)
    }
  }

  function editar(v: Venda) {
    setErro(''); setRepetida(null)
    setFormAberto(true)
    setEditandoId(v.id)
    setForm({
      data: v.data.slice(0, 10),
      valorVenda: String(v.valorVenda),
      valorProLabore: String(v.valorProLabore),
      vendedorId: v.vendedorId ?? '',
      valorComissao: v.valorComissao != null ? String(v.valorComissao) : '',
      observacao: v.observacao ?? '',
      placa: v.placa ?? '',
      motoId: v.motoId ?? '',
      clienteTipo: 'lead', leadId: v.lead?.id ?? '', nomeCliente: v.lead?.nomeCliente ?? '', telefoneCliente: '', origemLista: 'LOJA_FISICA',
    })
  }

  function cancelarEdicao() {
    setFormAberto(false)
    setErro(''); setRepetida(null)
    setEditandoId(null)
    setForm(FORM_VAZIO)
  }

  async function remover(id: string) {
    const v = vendas.find(x => x.id === id)
    const aviso = [
      v?.pagamentoComissao && `A comissão dela está no comprovante nº ${v.pagamentoComissao.numero}.`,
      v?.pagamentoProLabore && `O pró-labore dela está no recibo nº ${v.pagamentoProLabore.numero}.`,
    ].filter(Boolean).map(t => `\n\n${t} Ela sai dele.`).join('')
    if (!(await confirmar({ titulo: 'Remover esta venda?', texto: aviso.trim() || undefined, acao: 'Remover', perigo: true }))) return
    await proLaboreApi.vendas.remover(id)
    if (editandoId === id) cancelarEdicao()
    carregar()
  }

  function toggleSelecao(id: string) {
    setSelecionadas(atual => {
      const proxima = new Set(atual)
      if (proxima.has(id)) proxima.delete(id)
      else proxima.add(id)
      return proxima
    })
  }

  function toggleSelecaoTodas() {
    setSelecionadas(atual => (visiveis.length > 0 && visiveis.every(v => atual.has(v.id)) ? new Set() : new Set(visiveis.map(v => v.id))))
  }

  // Clique nas colunas "Comissão paga" / "Pró-labore pago": a pagar → abre
  // o modal pra registrar; pago → pergunta se quer desmarcar (sai do
  // comprovante).
  async function alternarPaga(tipo: TipoPagamentoVenda, v: Venda) {
    setErroComissao('')
    const pg = pagamentoDe(tipo, v)
    if (!pg) { setPagando({ tipo, vendas: [v] }); return }
    const quem = tipo === 'COMISSAO' ? `a comissão de ${v.vendedor?.nome ?? 'vendedor'}` : 'o pró-labore desta venda'
    if (!(await confirmar({ titulo: `Desmarcar ${quem} como ${TEXTO[tipo].pago.toLowerCase()}?`, texto: `Volta pra "a pagar" e sai do ${TEXTO[tipo].doc.toLowerCase()} nº ${pg.numero}.`, acao: 'Desmarcar' }))) return
    setDesmarcando(`${tipo}:${v.id}`)
    try {
      await proLaboreApi.pagamentosVendas.desmarcar(tipo, [v.id])
      carregar()
    } catch (err) {
      setErroComissao(err instanceof Error ? err.message : 'Não deu pra desmarcar')
    } finally {
      setDesmarcando(null)
    }
  }

  function pagarSelecionadas(tipo: TipoPagamentoVenda) {
    setErroComissao('')
    setPagando({ tipo, vendas: vendas.filter(v => selecionadas.has(v.id) && aPagarDe(tipo, v)) })
  }

  async function apagarSelecionadas() {
    const qtd = selecionadas.size
    if (qtd === 0) return
    if (!(await confirmar({ titulo: `Apagar ${qtd} venda${qtd > 1 ? 's' : ''} selecionada${qtd > 1 ? 's' : ''}?`, texto: 'Essa ação não pode ser desfeita.', acao: 'Apagar', perigo: true }))) return
    setApagandoSelecao(true)
    try {
      for (const id of selecionadas) {
        await proLaboreApi.vendas.remover(id)
      }
      setSelecionadas(new Set())
      if (editandoId && selecionadas.has(editandoId)) cancelarEdicao()
      carregar()
    } finally {
      setApagandoSelecao(false)
    }
  }

  async function processarImportacao() {
    setImportando(true)
    setResultadosImportacao([])

    const ano = Number(anoImportacao)
    const linhas = textoImportacao.split('\n').map(l => l.trim()).filter(Boolean)
    const registros: { mes: string; mesIdx: number; vendedor: string; valor: number; pendente: boolean }[] = []

    for (const linha of linhas) {
      let campos = linha.split('\t').map(c => c.trim())
      if (campos.length < 3) campos = linha.split(/\s{2,}/).map(c => c.trim())
      if (campos.length < 3) continue
      const [mesRaw, vendedorRaw, valorRaw, statusRaw] = campos
      const mesNorm = normalizarMes(mesRaw)
      if (mesNorm === null) continue // pula cabeçalho ou linha inválida
      const valor = parseValorBR(valorRaw)
      if (!valor || !vendedorRaw) continue
      registros.push({ mes: mesRaw, mesIdx: MESES_MAP[mesNorm], vendedor: vendedorRaw, valor, pendente: /pendente/i.test(statusRaw ?? '') })
    }

    if (registros.length === 0) {
      setResultadosImportacao([{ linha: '—', ok: false, erro: 'Nenhuma linha reconhecida. Confira o formato (Mês, Vendedor, Valor, Status).' }])
      setImportando(false)
      return
    }

    // resolve/cria vendedores que ainda não existem
    const existentes = await proLaboreApi.vendedores.listar()
    const mapaVendedores = new Map(existentes.map(v => [v.nome.toLowerCase(), v.id]))
    const nomesUnicos = [...new Set(registros.map(r => r.vendedor.toLowerCase()))]
    for (const nomeLower of nomesUnicos) {
      if (!mapaVendedores.has(nomeLower)) {
        const original = registros.find(r => r.vendedor.toLowerCase() === nomeLower)!.vendedor
        const criado = await proLaboreApi.vendedores.criar(original)
        mapaVendedores.set(nomeLower, criado.id)
      }
    }
    setVendedores((await proLaboreApi.vendedores.listar()).filter(x => x.vende !== false))

    const contadorPorMes = new Map<number, number>()
    const resultados: ResultadoImportacao[] = []
    const comissaoPadraoLote = Number(comissaoImportacao) || 0

    for (const reg of registros) {
      const ocorrencia = (contadorPorMes.get(reg.mesIdx) ?? 0) + 1
      contadorPorMes.set(reg.mesIdx, ocorrencia)
      const diasNoMes = new Date(ano, reg.mesIdx + 1, 0).getDate()
      const dia = Math.min(ocorrencia, diasNoMes)
      const dataIso = `${ano}-${String(reg.mesIdx + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
      const valorProLabore = Math.min(tetoProLabore, reg.valor)
      const vendedorId = mapaVendedores.get(reg.vendedor.toLowerCase())
      const valorComissao = vendedorId ? Math.min(comissaoPadraoLote, reg.valor) : undefined
      const rotulo = `${reg.mes} · ${reg.vendedor} · ${formatMoeda(reg.valor)}`
      try {
        await proLaboreApi.vendas.criar({
          data: dataIso,
          valorVenda: reg.valor,
          valorProLabore,
          vendedorId,
          valorComissao,
          observacao: reg.pendente ? 'Importado do histórico — pagamento pendente' : 'Importado do histórico',
          importacaoHistorica: true,
        })
        resultados.push({ linha: rotulo, ok: true })
      } catch (err) {
        resultados.push({ linha: rotulo, ok: false, erro: err instanceof Error ? err.message : 'Erro desconhecido' })
      }
    }

    setResultadosImportacao(resultados)
    setImportando(false)
    carregar()
  }

  // Lê os componentes da data direto da string ISO (ano-mês-dia), sem passar
  // por new Date(...).toLocaleDateString() — isso evita reconverter pro fuso
  // horário do navegador, que pode exibir o dia anterior (ex: a virada de mês)
  // dependendo de onde a pessoa está.
  function formatData(iso: string) {
    const [ano, mes, dia] = iso.slice(0, 10).split('-')
    return `${dia}/${mes}/${ano}`
  }

  if (!isDono) {
    return (
      <div className="pl-empty pl-card">
        <div className="pl-emoji">🔒</div>
        <h3 style={{ margin: 0, color: 'var(--pl-ink-1)', fontWeight: 600 }}>Seu acesso não inclui Vendas</h3>
        <p style={{ marginTop: 6 }}>Peça ao gestor para liberar em Acessos e permissões. Use o Dashboard e o Leads pra acompanhar seu trabalho.</p>
      </div>
    )
  }

  const tetoComissaoAtual = form.vendedorId ? tetoComissao(form.vendedorId) : null
  const vendaEditada = editandoId ? vendas.find(v => v.id === editandoId) : undefined
  const comissaoTravada = !!vendaEditada?.pagamentoComissao
  // Pró-labore já pago: o dono corrige o valor e o recibo é atualizado com o novo total; os demais perfis não mudam.
  const proLaborePago = !!vendaEditada?.pagamentoProLabore
  const proLaboreTravado = proLaborePago && usuario?.papel !== 'DONO'

  // Resumo dos pagamentos (sempre sobre todas as vendas, sem os filtros).
  const somar = (tipo: TipoPagamentoVenda, l: Venda[]) => l.reduce((s, v) => s + valorPago(tipo, v), 0)
  const aPagar = vendas.filter(v => aPagarDe('COMISSAO', v))
  const totalAPagar = somar('COMISSAO', aPagar)
  // Comissão de venda confirmada sem vendedor: não dá para pagar até definir o vendedor,
  // mas entra no "Comissões a pagar" do topo e no Início. Antes esta tela dizia "tudo pago" (01/12).
  const semVendedor = vendas.filter(v => v.situacao === 'CONFIRMADA' && !v.vendedorId && (v.valorComissao ?? 0) > 0 && !v.pagamentoComissao)
  const totalPago = somar('COMISSAO', vendas.filter(v => v.pagamentoComissao))
  const proLaboreAPagar = vendas.filter(v => aPagarDe('PROLABORE', v))
  const totalProLaboreAPagar = somar('PROLABORE', proLaboreAPagar)
  const totalProLaborePago = somar('PROLABORE', vendas.filter(v => v.pagamentoProLabore))
  const aPagarPorVendedor = [...aPagar.reduce((m, v) => {
    const k = v.vendedorId!
    const g = m.get(k) ?? { id: k, nome: v.vendedor?.nome ?? '—', vendas: [] as Venda[], total: 0 }
    g.vendas.push(v); g.total += v.valorComissao ?? 0
    return m.set(k, g)
  }, new Map<string, { id: string; nome: string; vendas: Venda[]; total: number }>()).values()].sort((a, b) => b.total - a.total)

  const visiveis = vendas.filter(v => {
    if (filtroVendedor === '__sem__') { if (v.vendedorId) return false }
    else if (filtroVendedor && v.vendedorId !== filtroVendedor) return false
    if (filtroPagamento === 'todas') return true
    const [tipo, sit] = filtroPagamento.split('-') as [TipoPagamentoVenda, 'apagar' | 'pago']
    return sit === 'pago' ? !!pagamentoDe(tipo, v) : aPagarDe(tipo, v)
  })
  const selecionadasPagaveis = vendas.filter(v => selecionadas.has(v.id) && aPagarDe('COMISSAO', v)).length
  const selecionadasProLabore = vendas.filter(v => selecionadas.has(v.id) && aPagarDe('PROLABORE', v)).length

  // Célula das colunas "Comissão paga" e "Pró-labore pago".
  const celulaPagamento = (tipo: TipoPagamentoVenda, v: Venda) => {
    if (!temPagamento(tipo, v)) return <span className="pl-cms-sem">—</span>
    const pg = pagamentoDe(tipo, v)
    const t = TEXTO[tipo]
    const quem = tipo === 'COMISSAO' ? `comissão de ${v.vendedor?.nome ?? ''}` : 'pró-labore'
    return (
      <span className={`pl-cms-status ${pg ? 'paga' : ''}`}>
        <label>
          <input type="checkbox" checked={!!pg} disabled={desmarcando === `${tipo}:${v.id}`} onChange={() => alternarPaga(tipo, v)}
            aria-label={pg ? `${quem} ${t.pago.toLowerCase()} — desmarcar` : `Marcar ${quem} como ${t.pago.toLowerCase()}`} />
          <span>{pg ? `${t.pago} em ${formatData(pg.pagoEm)}` : 'A pagar'}</span>
        </label>
        {pg && (
          <button type="button" className="pl-link-action pl-cms-comprovante" onClick={() => abrirComprovante(pg.id)}>
            {t.doc} nº {pg.numero}
          </button>
        )}
      </span>
    )
  }

  return (
    <div>
      <PageHeader eyebrow="Gestão" title="Registro de vendas" subtitle={`Cada venda define seu pró-labore (teto: ${formatMoeda(tetoProLabore)}) e, quando tem vendedor, a comissão dele`} actions={<FechamentoDiario modulo="VENDAS" />} />
      {usuario?.papel === 'DONO' && <VendasAguardando onMudou={carregar} />}

      {podeEditar && formAberto && (
      <Janela id="venda" largura="larga" titulo={editandoId ? 'Editar venda' : 'Nova venda'} subtitulo={`Cada venda define seu pró-labore (teto: ${formatMoeda(tetoProLabore)}) e, quando tem vendedor, a comissão dele.`} fechar={cancelarEdicao}>
      <form onSubmit={handleSubmit} data-form-venda>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
          <div className="pl-field">
            <label>Data da venda</label>
            <input type="date" className="pl-input" value={form.data} onChange={e => setForm(f => ({ ...f, data: e.target.value }))} required disabled={!!editandoId} />
          </div>
          <div className="pl-field">
            <label>Valor da venda (R$)</label>
            <input type="number" step="0.01" min="0" className="pl-input" value={form.valorVenda} onChange={e => atualizarValorVenda(e.target.value)} placeholder="0,00" required />
          </div>
          <div className="pl-field">
            <label>Pró-labore sacado (R$)</label>
            <input type="number" step="0.01" min="0" max={tetoProLabore} className="pl-input" value={form.valorProLabore} onChange={e => setForm(f => ({ ...f, valorProLabore: e.target.value }))} placeholder="0,00" required disabled={proLaboreTravado} />
            <span className="pl-hint">{proLaboreTravado ? `Já pago (recibo nº ${vendaEditada!.pagamentoProLabore!.numero}). Só o dono corrige.` : proLaborePago ? `Já pago (recibo nº ${vendaEditada!.pagamentoProLabore!.numero}): ao salvar, o recibo fica com o novo total. Máximo ${formatMoeda(tetoProLabore)}` : `Máximo ${formatMoeda(tetoProLabore)}`}</span>
          </div>
          <div className="pl-field">
            <label>Vendedor (opcional)</label>
            <select className="pl-select" value={form.vendedorId} onChange={e => selecionarVendedor(e.target.value)} disabled={comissaoTravada}>
              <option value="">— Sem vendedor —</option>
              {vendedores.map(v => <option key={v.id} value={v.id}>{v.nome}</option>)}
            </select>
          </div>
          {form.vendedorId && (
            <div className="pl-field">
              <label>Comissão do vendedor (R$)</label>
              <input type="number" step="0.01" min="0" max={tetoComissaoAtual ?? undefined} className="pl-input" value={form.valorComissao} onChange={e => setForm(f => ({ ...f, valorComissao: e.target.value }))} placeholder="0,00" disabled={comissaoTravada} />
              <span className="pl-hint">{comissaoTravada ? `Já paga (comprovante nº ${vendaEditada!.pagamentoComissao!.numero}). Desmarque na tabela pra mudar.` : `Máximo ${formatMoeda(tetoComissaoAtual ?? 0)}`}</span>
            </div>
          )}
          {!editandoId && (
            <div className="pl-field" style={{ gridColumn: '1 / -1' }}>
              <label>Cliente da venda</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <button type="button" className={`pl-btn ${form.clienteTipo === 'lead' ? 'pl-btn-primary' : 'pl-btn-ghost'}`} onClick={() => setForm(f => ({ ...f, clienteTipo: 'lead' }))}>Lead do CRM</button>
                <button type="button" className={`pl-btn ${form.clienteTipo === 'novo' ? 'pl-btn-primary' : 'pl-btn-ghost'}`} onClick={() => setForm(f => ({ ...f, clienteTipo: 'novo' }))}>Cliente novo</button>
              </div>
              {form.clienteTipo === 'lead' ? (
                <>
                  <select className="pl-select" value={form.leadId} required onChange={e => {
                    const lead = leadsAbertos.find(l => l.id === e.target.value)
                    setForm(f => ({ ...f, leadId: e.target.value, vendedorId: lead?.vendedorId ?? f.vendedorId }))
                    if (lead?.vendedorId) selecionarVendedor(lead.vendedorId)
                  }}>
                    <option value="">— Selecione o lead —</option>
                    {leadsAbertos.map(l => <option key={l.id} value={l.id}>{l.nomeCliente}{l.vendedor ? ` · ${l.vendedor.nome}` : ''}{l.modeloInteresse ? ` · ${l.modeloInteresse}` : ''}</option>)}
                  </select>
                  <span className="pl-hint">A venda herda a origem do lead e fecha o funil dele.</span>
                </>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                  <input type="text" className="pl-input" value={form.nomeCliente} onChange={e => setForm(f => ({ ...f, nomeCliente: e.target.value }))} placeholder="Nome do cliente" required />
                  <input type="tel" className="pl-input" value={form.telefoneCliente} onChange={e => setForm(f => ({ ...f, telefoneCliente: e.target.value }))} placeholder="Telefone (opcional)" />
                  <select className="pl-select" value={form.origemLista} onChange={e => setForm(f => ({ ...f, origemLista: e.target.value as typeof f.origemLista }))}>
                    <option value="LOJA_FISICA">Balcão / loja física</option>
                    <option value="INDICACAO">Indicação</option>
                    <option value="RETORNO_ESPONTANEO">Retorno espontâneo</option>
                  </select>
                </div>
              )}
            </div>
          )}
          {editandoId && vendaEditada?.lead && (
            <div className="pl-field">
              <label>Cliente</label>
              <input type="text" className="pl-input" value={vendaEditada.lead.nomeCliente} disabled />
            </div>
          )}
          {!editandoId && <SeletorMoto key={vendas.length} valor={form.motoId} onEscolher={m => {
            setForm(f => ({ ...f, motoId: m?.id ?? '', placa: m?.placa ?? f.placa, observacao: f.observacao || (m ? nomeMotoVenda(m) : '') }))
            if (m?.preco && !form.valorVenda) atualizarValorVenda(String(m.preco))
          }} />}
          <div className="pl-field">
            <label>Placa da moto</label>
            <input type="text" className="pl-input" value={form.placa} onChange={e => setForm(f => ({ ...f, placa: e.target.value.toUpperCase() }))} placeholder="ABC1D23" maxLength={8} data-campo-placa />
            <span className="pl-hint">Avisa se a mesma moto já foi lançada</span>
          </div>
          <div className="pl-field">
            <label>Observação (opcional)</label>
            <input type="text" className="pl-input" value={form.observacao} onChange={e => setForm(f => ({ ...f, observacao: e.target.value }))} placeholder="Ex: cliente / modelo" />
          </div>
        </div>

        {erro && <div className="pl-alert pl-alert-error" style={{ marginTop: 14 }}>{erro}</div>}
        {repetida && <AvisoRepetida aviso={repetida} ocupado={salvando} onCancelar={() => setRepetida(null)} onConfirmar={() => void handleSubmit(null, true)} />}

        <div className="ar-janela-acoes">
          <button type="button" className="pl-btn pl-btn-ghost" onClick={cancelarEdicao}>Cancelar</button>
          <button type="submit" className="pl-btn pl-btn-primary" disabled={salvando}>{salvando ? 'Salvando...' : editandoId ? 'Salvar alterações' : 'Registrar venda'}</button>
        </div>
      </form>
      </Janela>
      )}

      {podeEditar && importAberto && (
        <Janela id="importar-vendas" largura="larga" titulo="Importação em lote" subtitulo="Cole vendas copiadas de outra planilha ou sistema (uma por linha: Mês, Vendedor, Valor, Status)." fechar={() => setImportAberto(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="pl-import-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 140px 160px', gap: 14 }}>
              <div className="pl-field">
                <label>Dados colados (uma venda por linha)</label>
                <textarea
                  className="pl-input"
                  rows={8}
                  style={{ fontFamily: 'var(--pl-font-mono)', fontSize: 12.5 }}
                  value={textoImportacao}
                  onChange={e => setTextoImportacao(e.target.value)}
                  placeholder={'Jan\tWanderson\tR$ 23.900,00\t✅ Importado\nJan\tNaiza\tR$ 20.000,00\t✅ Importado'}
                />
                <span className="pl-hint">Só o mês é usado (sem ano) — o ano vem do campo ao lado. Vendedores novos são cadastrados automaticamente. Pró-labore ({formatMoeda(tetoProLabore)}) e comissão são aplicados no valor fixo definido ao lado pra cada linha — edite a venda depois se precisar de um valor diferente.</span>
              </div>
              <div className="pl-field">
                <label>Ano dos dados</label>
                <input type="number" className="pl-input" value={anoImportacao} onChange={e => setAnoImportacao(e.target.value)} />
              </div>
              <div className="pl-field">
                <label>Comissão por venda (R$)</label>
                <input type="number" step="0.01" min="0" className="pl-input" value={comissaoImportacao} onChange={e => setComissaoImportacao(e.target.value)} />
              </div>
            </div>
            <div>
              <button type="button" className="pl-btn pl-btn-primary" disabled={importando || !textoImportacao.trim()} onClick={processarImportacao}>
                {importando ? 'Importando...' : 'Processar e importar'}
              </button>
            </div>

            {resultadosImportacao.length > 0 && (
              <div className="pl-table-wrap">
                <table className="pl-table">
                  <thead>
                    <tr>
                      <th>Registro</th>
                      <th>Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultadosImportacao.map((r, i) => (
                      <tr key={i}>
                        <td>{r.linha}</td>
                        <td>
                          {r.ok
                            ? <span className="pl-delta up" style={{ display: 'inline-flex' }}>Importado</span>
                            : <span className="pl-delta down" style={{ display: 'inline-flex' }} title={r.erro}>Falhou{r.erro ? `: ${r.erro}` : ''}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Janela>
      )}

      <div className="dp-ferramentas ar-vendas-barra">
        <div className="dp-chips-filtro" role="group" aria-label="Situação do pagamento">
          {FILTROS.map(([k, r]) => <button key={k} type="button" aria-pressed={filtroPagamento === k} className={filtroPagamento === k ? 'on' : ''} onClick={() => setFiltroPagamento(k)}>{r}</button>)}
        </div>
        <select className="pl-select ar-select-curto" value={filtroVendedor} onChange={e => setFiltroVendedor(e.target.value)} aria-label="Filtrar por vendedor">
          <option value="">Todos os vendedores</option>
          <option value="__sem__">Sem vendedor definido</option>
          {vendedores.map(v => <option key={v.id} value={v.id}>{v.nome}</option>)}
        </select>
        {podeEditar && <span className="dp-ferramentas-fim dp-linha">
          <button type="button" className="pl-btn pl-btn-ghost" onClick={() => setImportAberto(true)} data-importar-lote>Importar em lote</button>
          <button type="button" className="pl-btn pl-btn-primary" onClick={() => { cancelarEdicao(); setFormAberto(true) }} data-nova-venda>+ Nova venda</button>
        </span>}
      </div>

      {loading ? (
        <div style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>Carregando...</div>
      ) : vendas.length === 0 ? (
        <div className="pl-card dp-vazio-grande">
          <h3>Nenhuma venda ainda</h3>
          <p className="pl-hint">Registre a primeira venda para acompanhar o pró-labore e as comissões.</p>
          {podeEditar && <button type="button" className="pl-btn pl-btn-primary" onClick={() => { cancelarEdicao(); setFormAberto(true) }}>+ Nova venda</button>}
        </div>
      ) : (
        <div>
          <div className="pl-card pl-cms-resumo">
            <div className="pl-cms-totais">
              <div>
                <small>Comissões a pagar</small>
                <b className="pl-cms-apagar">{formatMoeda(totalAPagar)}</b>
                <span>{aPagar.length ? `${aPagar.length} venda${aPagar.length > 1 ? 's' : ''}` : semVendedor.length ? 'nada pronto para pagar' : 'tudo pago'}</span>
                {semVendedor.length > 0 && <span className="pl-cms-sem-vendedor" data-comissao-sem-vendedor title="Edite a venda e escolha o vendedor para poder pagar">+ {formatMoeda(somar('COMISSAO', semVendedor))} em {semVendedor.length} venda{semVendedor.length > 1 ? 's' : ''} sem vendedor definido</span>}
              </div>
              <div>
                <small>Comissões pagas</small>
                <b>{formatMoeda(totalPago)}</b>
                <span>com comprovante registrado</span>
              </div>
              <div className="pl-cms-sep">
                <small>Pró-labore a pagar</small>
                <b className="pl-cms-prolabore">{formatMoeda(totalProLaboreAPagar)}</b>
                <span>{proLaboreAPagar.length ? `${proLaboreAPagar.length} venda${proLaboreAPagar.length > 1 ? 's' : ''}` : 'tudo pago'}</span>
              </div>
              <div>
                <small>Pró-labore pago</small>
                <b>{formatMoeda(totalProLaborePago)}</b>
                <span>com recibo registrado</span>
              </div>
            </div>
            {(aPagarPorVendedor.length > 0 || proLaboreAPagar.length > 0) && (
              <ul className="pl-cms-vendedores" aria-label="Pagamentos pendentes">
                {proLaboreAPagar.length > 0 && (
                  <li className="pl-cms-chip-prolabore">
                    <span><b>Pró-labore</b><small>{proLaboreAPagar.length} venda{proLaboreAPagar.length > 1 ? 's' : ''} · {formatMoeda(totalProLaboreAPagar)}</small></span>
                    <button type="button" className="pl-btn pl-btn-ghost pl-cms-pagar" onClick={() => { setErroComissao(''); setPagando({ tipo: 'PROLABORE', vendas: proLaboreAPagar }) }}>Pagar tudo</button>
                  </li>
                )}
                {aPagarPorVendedor.map(g => (
                  <li key={g.id}>
                    <span><b>{g.nome}</b><small>{g.vendas.length} venda{g.vendas.length > 1 ? 's' : ''} · {formatMoeda(g.total)}</small></span>
                    <button type="button" className="pl-btn pl-btn-ghost pl-cms-pagar" onClick={() => { setErroComissao(''); setPagando({ tipo: 'COMISSAO', vendas: g.vendas }) }}>Pagar tudo</button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {erroComissao && <div className="pl-alert pl-alert-error" style={{ marginBottom: 12 }}>{erroComissao}</div>}

          {selecionadas.size > 0 && (
            <div className="dp-faixa-aviso ar-selecao" role="region" aria-label="Vendas selecionadas">
              <span style={{ fontSize: 13, fontWeight: 600 }}>{selecionadas.size} venda{selecionadas.size > 1 ? 's' : ''} selecionada{selecionadas.size > 1 ? 's' : ''}</span>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <button type="button" className="pl-btn pl-btn-ghost" onClick={() => setSelecionadas(new Set())}>Limpar seleção</button>
                {selecionadasProLabore > 0 && (
                  <button type="button" className="pl-btn pl-btn-primary" onClick={() => pagarSelecionadas('PROLABORE')}>
                    Marcar {selecionadasProLabore} pró-labore{selecionadasProLabore > 1 ? 's' : ''} como pago{selecionadasProLabore > 1 ? 's' : ''}
                  </button>
                )}
                {selecionadasPagaveis > 0 && (
                  <button type="button" className="pl-btn pl-btn-primary" onClick={() => pagarSelecionadas('COMISSAO')}>
                    Marcar {selecionadasPagaveis} comiss{selecionadasPagaveis > 1 ? 'ões' : 'ão'} como paga{selecionadasPagaveis > 1 ? 's' : ''}
                  </button>
                )}
                <button type="button" className="pl-btn pl-btn-perigo" disabled={apagandoSelecao} onClick={apagarSelecionadas}>
                  {apagandoSelecao ? 'Apagando...' : 'Apagar selecionadas'}
                </button>
              </div>
            </div>
          )}
          <div className="pl-table-wrap">
            <table className="pl-table">
              <thead>
                <tr>
                  <th style={{ width: 36 }}>
                    <input type="checkbox" aria-label="Selecionar todas" checked={visiveis.length > 0 && visiveis.every(v => selecionadas.has(v.id))} onChange={toggleSelecaoTodas} style={{ accentColor: 'var(--pl-accent-3)' }} />
                  </th>
                  <th>Data</th>
                  <th>Vendedor</th>
                  <th className="pl-right">Valor da venda</th>
                  <th className="pl-right">Pró-labore sacado</th>
                  <th>Pró-labore pago</th>
                  <th className="pl-right">Comissão</th>
                  <th>Comissão paga</th>
                  <th className="pl-right">Ficou no caixa</th>
                  <th>Observação</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visiveis.length === 0 && (
                  <tr><td colSpan={11} className="pl-cms-vazio">Nenhuma venda com esse filtro.</td></tr>
                )}
                {visiveis.map((v, idx) => (
                  <Fragment key={v.id}>
                  {/* Cabeçalho de cada mês com o total (redesign 01/12). */}
                  {(idx === 0 || visiveis[idx - 1].data.slice(0, 7) !== v.data.slice(0, 7)) && (() => {
                    const doMes = visiveis.filter(x => x.data.slice(0, 7) === v.data.slice(0, 7))
                    const soma = (f: (x: Venda) => number) => doMes.reduce((t, x) => t + f(x), 0)
                    const nomeMes = new Date(`${v.data.slice(0, 7)}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
                    return (
                      <tr className="pl-vd-mes" data-mes-vendas={v.data.slice(0, 7)}>
                        <td colSpan={11}>
                          <b>{nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1)}</b>
                          <span>{doMes.length} {doMes.length === 1 ? 'venda' : 'vendas'} · {formatMoeda(soma(x => x.valorVenda))} · pró-labore {formatMoeda(soma(x => x.valorProLabore))} · comissão {formatMoeda(soma(x => x.valorComissao ?? 0))} · ficou no caixa {formatMoeda(soma(x => x.valorVenda - x.valorProLabore - (x.valorComissao ?? 0)))}</span>
                        </td>
                      </tr>
                    )
                  })()}
                  <tr style={selecionadas.has(v.id) ? { background: 'var(--pl-surface-2)' } : undefined}>
                    <td>
                      <input type="checkbox" checked={selecionadas.has(v.id)} onChange={() => toggleSelecao(v.id)} style={{ accentColor: 'var(--pl-accent-3)' }} />
                    </td>
                    <td>
                      {formatData(v.data)}
                      {!v.lead && <div className="pl-hint" style={{ fontSize: 11 }} title="Lançada direto em Vendas, sem lead no CRM">sem lead</div>}
                    </td>
                    <td>{v.vendedor?.nome ?? '—'}</td>
                    <td className="pl-right">{formatMoeda(v.valorVenda)}</td>
                    <td className="pl-right" style={{ color: 'var(--pl-accent-3)', fontWeight: 700 }}>{formatMoeda(v.valorProLabore)}</td>
                    <td className="pl-cms-celula">{celulaPagamento('PROLABORE', v)}</td>
                    <td className="pl-right" style={{ color: 'var(--pl-accent-4)', fontWeight: 700 }}>{v.valorComissao != null ? formatMoeda(v.valorComissao) : '—'}</td>
                    <td className="pl-cms-celula">{celulaPagamento('COMISSAO', v)}</td>
                    <td className="pl-right">{formatMoeda(v.valorVenda - v.valorProLabore - (v.valorComissao ?? 0))}</td>
                    <td>{v.situacao === 'AGUARDANDO_CONFIRMACAO' && <span className="pl-chip" style={{ marginRight: 6 }} title="Só conta depois da confirmação do dono" data-chip-aguardando>aguardando confirmação</span>}{v.placa && <span className="pl-chip" style={{ marginRight: 6 }}>{v.placa}</span>}{v.observacao || (v.placa ? '' : '—')}</td>
                    <td className="pl-right" style={{ whiteSpace: 'nowrap' }}>
                      {mesesFechados.has(v.data.slice(0, 7)) ? <span className="pl-hint" title="Mês fechado: reabra em Fechamento do mês para mudar">Mês fechado</span> : <>
                        <span className="dp-linha ar-acoes-linha">{podeEditar && <button type="button" className="pl-btn pl-btn-ghost" onClick={() => editar(v)}>Editar</button>}
                        {podeEditar && <MenuAcoes itens={[{ rotulo: 'Remover a venda', aoClicar: () => void remover(v.id), perigo: true }]} />}</span>
                      </>}
                    </td>
                  </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isDono && <div style={{ marginTop: 20 }}><FechamentoMes podeAlterar={usuario?.papel === 'DONO'} onMudou={setMesesFechados} /></div>}

      {pagando && pagando.vendas.length > 0 && (
        <RegistrarPagamento tipo={pagando.tipo} vendas={pagando.vendas} nomeDono={usuario?.nome ?? ''} onFechar={() => setPagando(null)}
          onRegistrado={() => { setSelecionadas(new Set()); carregar() }} />
      )}
    </div>
  )
}
