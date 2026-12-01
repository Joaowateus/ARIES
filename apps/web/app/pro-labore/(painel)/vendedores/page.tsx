'use client'

import { Fragment, useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { temAcesso, proLaboreApi, Vendedor, ParametroLiquidez, Ocorrencia, TIPO_OCORRENCIA_LABEL, GRAVIDADE_OCORRENCIA_LABEL, STATUS_OCORRENCIA_LABEL } from '@/lib/proLaboreApi'
import { formatMoeda } from '@/lib/format'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { PageHeader } from '../../PageHeader'
import { Janela, MenuAcoes, useConfirmarTexto } from '../_ui/ui'

export default function ProLaboreVendedoresPage() {
  const confirmarTexto = useConfirmarTexto()
  const { usuario } = useProLaboreAuth()
  // Dono ou acesso com o módulo liberado (Acessos e permissões).
  const isDono = temAcesso(usuario, 'vendedores')
  const [vendedores, setVendedores] = useState<Vendedor[]>([])
  const [parametro, setParametro] = useState<ParametroLiquidez | null>(null)
  const [loading, setLoading] = useState(true)
  const [nome, setNome] = useState('')
  const [documento, setDocumento] = useState('')
  // CPF/CNPJ editado direto na linha da pessoa.
  const [editandoDocId, setEditandoDocId] = useState<string | null>(null)
  const [docValor, setDocValor] = useState('')
  const [docErro, setDocErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  const [concedendoId, setConcedendoId] = useState<string | null>(null)
  const [acessoEmail, setAcessoEmail] = useState('')
  const [acessoSenha, setAcessoSenha] = useState('')
  const [acessoErro, setAcessoErro] = useState('')
  const [acessoSalvando, setAcessoSalvando] = useState(false)

  const [editandoTetoId, setEditandoTetoId] = useState<string | null>(null)
  const [tetoValor, setTetoValor] = useState('')
  const [tetoErro, setTetoErro] = useState('')
  const [tetoSalvando, setTetoSalvando] = useState(false)

  const [editandoMetaId, setEditandoMetaId] = useState<string | null>(null)
  const [metaValor, setMetaValor] = useState('')
  const [metaErro, setMetaErro] = useState('')
  const [metaSalvando, setMetaSalvando] = useState(false)

  const [ocorrenciasAbertoId, setOcorrenciasAbertoId] = useState<string | null>(null)
  const [ocorrenciasPorVendedor, setOcorrenciasPorVendedor] = useState<Record<string, Ocorrencia[]>>({})
  const [carregandoOcorrenciasId, setCarregandoOcorrenciasId] = useState<string | null>(null)

  const carregar = useCallback(() => {
    if (!isDono) { setLoading(false); return }
    Promise.all([proLaboreApi.vendedores.listar(), proLaboreApi.parametros.get()])
      .then(([v, p]) => { setVendedores(v); setParametro(p) })
      .finally(() => setLoading(false))
  }, [isDono])

  useEffect(() => { carregar() }, [carregar])

  // Redesign 26/11: o cadastro abre numa janela; as ações de cada pessoa ficam num menu ⋯.
  const [novoAberto, setNovoAberto] = useState(false)
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    setSalvando(true)
    try {
      await proLaboreApi.vendedores.criar(nome, documento)
      setNome('')
      setDocumento('')
      setNovoAberto(false)
      carregar()
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar vendedor')
    } finally {
      setSalvando(false)
    }
  }

  async function alternarAtivo(v: Vendedor) {
    await proLaboreApi.vendedores.editar(v.id, { ativo: !v.ativo })
    carregar()
  }

  async function alternarPapel(v: Vendedor) {
    const novoPapel = v.papel === 'SUPERVISOR' ? 'VENDEDOR' : 'SUPERVISOR'
    const mensagem = novoPapel === 'SUPERVISOR'
      ? `Tornar ${v.nome} supervisor(a)? Ela passa a ver o painel e o CRM com o escopo da equipe inteira. É preciso deslogar e logar de novo pra valer.`
      : `Tirar o acesso de supervisor(a) de ${v.nome}? Ela volta a ver só a própria produção. É preciso deslogar e logar de novo pra valer.`
    if (!(await confirmarTexto(mensagem))) return
    await proLaboreApi.vendedores.editar(v.id, { papel: novoPapel })
    carregar()
  }

  async function remover(id: string) {
    if (!(await confirmarTexto('Remover este vendedor? As vendas já lançadas continuam registradas, mas sem vendedor atribuído.'))) return
    await proLaboreApi.vendedores.remover(id)
    carregar()
  }

  function abrirConcessao(v: Vendedor) {
    setConcedendoId(v.id)
    setAcessoEmail(v.email ?? '')
    setAcessoSenha('')
    setAcessoErro('')
  }

  function fecharConcessao() {
    setConcedendoId(null)
    setAcessoEmail('')
    setAcessoSenha('')
    setAcessoErro('')
  }

  async function salvarAcesso(id: string) {
    setAcessoErro('')
    setAcessoSalvando(true)
    try {
      await proLaboreApi.vendedores.concederAcesso(id, { email: acessoEmail, senha: acessoSenha })
      fecharConcessao()
      carregar()
    } catch (err: unknown) {
      setAcessoErro(err instanceof Error ? err.message : 'Erro ao conceder acesso')
    } finally {
      setAcessoSalvando(false)
    }
  }

  async function revogarAcesso(id: string) {
    if (!(await confirmarTexto('Revogar o acesso deste vendedor? Ele não conseguirá mais fazer login.'))) return
    await proLaboreApi.vendedores.revogarAcesso(id)
    carregar()
  }

  function abrirEdicaoTeto(v: Vendedor) {
    setEditandoTetoId(v.id)
    setTetoValor(v.tetoComissaoPorVenda != null ? String(v.tetoComissaoPorVenda) : '')
    setTetoErro('')
  }

  function fecharEdicaoTeto() {
    setEditandoTetoId(null)
    setTetoValor('')
    setTetoErro('')
  }

  async function salvarTeto(id: string) {
    setTetoErro('')
    setTetoSalvando(true)
    try {
      const numero = tetoValor.trim() === '' ? null : Number(tetoValor)
      if (numero !== null && (!Number.isFinite(numero) || numero <= 0)) {
        setTetoErro('Informe um valor positivo, ou deixe em branco pra usar o padrão da conta')
        return
      }
      await proLaboreApi.vendedores.editar(id, { tetoComissaoPorVenda: numero })
      fecharEdicaoTeto()
      carregar()
    } catch (err: unknown) {
      setTetoErro(err instanceof Error ? err.message : 'Erro ao salvar comissão')
    } finally {
      setTetoSalvando(false)
    }
  }

  async function salvarDocumento(id: string) {
    setDocErro('')
    try {
      await proLaboreApi.vendedores.editar(id, { documento: docValor.trim() || null })
      setEditandoDocId(null)
      carregar()
    } catch (err: unknown) {
      setDocErro(err instanceof Error ? err.message : 'Não deu pra salvar o CPF/CNPJ')
    }
  }

  function abrirEdicaoMeta(v: Vendedor) {
    setEditandoMetaId(v.id)
    setMetaValor(v.metaMensal != null ? String(v.metaMensal) : '')
    setMetaErro('')
  }

  function fecharEdicaoMeta() {
    setEditandoMetaId(null)
    setMetaValor('')
    setMetaErro('')
  }

  async function salvarMeta(id: string) {
    setMetaErro('')
    setMetaSalvando(true)
    try {
      const numero = metaValor.trim() === '' ? null : Number(metaValor)
      if (numero !== null && (!Number.isFinite(numero) || numero <= 0)) {
        setMetaErro('Informe um valor positivo, ou deixe em branco pra usar o padrão da conta')
        return
      }
      await proLaboreApi.vendedores.editar(id, { metaMensal: numero })
      fecharEdicaoMeta()
      carregar()
    } catch (err: unknown) {
      setMetaErro(err instanceof Error ? err.message : 'Erro ao salvar meta mensal')
    } finally {
      setMetaSalvando(false)
    }
  }

  async function toggleOcorrencias(v: Vendedor) {
    if (ocorrenciasAbertoId === v.id) { setOcorrenciasAbertoId(null); return }
    setOcorrenciasAbertoId(v.id)
    if (ocorrenciasPorVendedor[v.id]) return
    setCarregandoOcorrenciasId(v.id)
    try {
      const lista = await proLaboreApi.ocorrencias.listar({ vendedorId: v.id })
      setOcorrenciasPorVendedor(prev => ({ ...prev, [v.id]: lista }))
    } finally {
      setCarregandoOcorrenciasId(null)
    }
  }

  if (!isDono) {
    return (
      <div className="pl-empty pl-card">
        <div className="pl-emoji">🔒</div>
        <h3 style={{ margin: 0, color: 'var(--pl-ink-1)', fontWeight: 600 }}>Seu acesso não inclui essa área</h3>
        <p style={{ marginTop: 6 }}>Fale com o responsável se precisar de alguma alteração no time.</p>
      </div>
    )
  }

  return (
    <div>
      <PageHeader eyebrow="Equipe" title="Vendedores" subtitle="Quem faz parte da produção da sua operação — usado no ranking do dashboard" actions={<button type="button" className="pl-btn pl-btn-primary" onClick={() => { setErro(''); setNovoAberto(true) }} data-novo-vendedor>+ Novo vendedor</button>} />

      {novoAberto && (
      <Janela id="novo-vendedor" titulo="Novo vendedor" subtitulo="Quem faz parte da produção da operação (entra no ranking do dashboard)." fechar={() => setNovoAberto(false)}>
      <form onSubmit={handleSubmit}>
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="pl-field">
            <label>Nome</label>
            <input className="pl-input" autoFocus value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex: Rafael Souza" required minLength={2} />
          </div>
          <div className="pl-field">
            <label htmlFor="vend-novo-doc">CPF ou CNPJ (opcional)</label>
            <input id="vend-novo-doc" className="pl-input" value={documento} onChange={e => setDocumento(e.target.value)} placeholder="000.000.000-00" inputMode="numeric" maxLength={20} />
          </div>
        </div>
        {erro && <div className="pl-alert pl-alert-error" style={{ marginTop: 12 }}>{erro}</div>}
        <div className="ar-janela-acoes">
          <button type="button" className="pl-btn pl-btn-ghost" onClick={() => setNovoAberto(false)}>Cancelar</button>
          <button type="submit" className="pl-btn pl-btn-primary" disabled={salvando}>{salvando ? 'Salvando...' : 'Adicionar'}</button>
        </div>
      </form>
      </Janela>
      )}

      {loading ? (
        <div style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>Carregando...</div>
      ) : vendedores.length === 0 ? (
        <div className="pl-card dp-vazio-grande">
          <h3>Nenhum vendedor cadastrado ainda</h3>
          <p className="pl-hint">Cadastre quem vende para acompanhar comissão, meta e ranking.</p>
          <button type="button" className="pl-btn pl-btn-primary" onClick={() => setNovoAberto(true)}>+ Novo vendedor</button>
        </div>
      ) : (
        <div className="pl-table-wrap">
          <table className="pl-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>CPF/CNPJ</th>
                <th>Status</th>
                <th>Papel</th>
                <th>Comissão por venda</th>
                <th>Meta mensal</th>
                <th>Acesso individual</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {vendedores.map(v => (
                <Fragment key={v.id}>
                  <tr>
                    <td>{v.nome}</td>
                    <td>{v.documento ? <span className="pl-mono">{v.documento}</span> : <span style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>Não informado</span>}</td>
                    <td>
                      <span className={`pl-delta ${v.ativo ? 'up' : 'down'}`} style={{ display: 'inline-flex' }}>{v.ativo ? 'Ativo' : 'Inativo'}</span>
                    </td>
                    <td>
                      {v.papel === 'SUPERVISOR'
                        ? <span className="pl-delta up" style={{ display: 'inline-flex' }}>Supervisor(a)</span>
                        : <span style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>Vendedor(a)</span>}
                    </td>
                    <td>
                      {v.tetoComissaoPorVenda != null
                        ? <span className="pl-mono">{formatMoeda(v.tetoComissaoPorVenda)}</span>
                        : <span style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>Padrão da conta{parametro ? ` (${formatMoeda(parametro.tetoComissaoPadrao)})` : ''}</span>}
                    </td>
                    <td>
                      {v.metaMensal != null
                        ? <span className="pl-mono">{formatMoeda(v.metaMensal)}</span>
                        : <span style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>{parametro && !parametro.metaMensalPadrao ? 'Sem meta definida' : <>Padrão da conta{parametro ? ` (${formatMoeda(parametro.metaMensalPadrao)})` : ''}</>}</span>}
                    </td>
                    <td>
                      {v.email
                        ? <span className="pl-delta up" style={{ display: 'inline-flex' }} title={v.email}>Com login</span>
                        : <span style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>Sem login</span>}
                    </td>
                    <td className="pl-right pl-vd-acoes">
                      <span className="dp-linha ar-acoes-linha">
                        <button type="button" className="pl-btn pl-btn-ghost" onClick={() => toggleOcorrencias(v)}>{ocorrenciasAbertoId === v.id ? 'Ocultar ocorrências' : 'Ocorrências'}</button>
                        <MenuAcoes rotulo={`Ações de ${v.nome}`} itens={[
                          { rotulo: v.papel === 'SUPERVISOR' ? 'Tornar vendedor(a)' : 'Tornar supervisor(a)', aoClicar: () => void alternarPapel(v) },
                          { rotulo: v.documento ? 'Editar CPF/CNPJ' : 'Informar CPF/CNPJ', aoClicar: () => { if (editandoDocId === v.id) setEditandoDocId(null); else { setEditandoDocId(v.id); setDocValor(v.documento ?? ''); setDocErro('') } } },
                          { rotulo: 'Editar comissão', aoClicar: () => (editandoTetoId === v.id ? fecharEdicaoTeto() : abrirEdicaoTeto(v)) },
                          { rotulo: 'Editar meta mensal', aoClicar: () => (editandoMetaId === v.id ? fecharEdicaoMeta() : abrirEdicaoMeta(v)) },
                          usuario?.papel === 'DONO' && { rotulo: v.email ? 'Trocar acesso' : 'Dar acesso', aoClicar: () => (concedendoId === v.id ? fecharConcessao() : abrirConcessao(v)) },
                          usuario?.papel === 'DONO' && !!v.email && { rotulo: 'Revogar acesso', aoClicar: () => void revogarAcesso(v.id), perigo: true },
                          { rotulo: v.ativo ? 'Desativar' : 'Ativar', aoClicar: () => void alternarAtivo(v) },
                          { rotulo: 'Remover', aoClicar: () => void remover(v.id), perigo: true },
                        ]} />
                      </span>
                    </td>
                  </tr>
                  {editandoTetoId === v.id && (
                    <tr>
                      <td colSpan={8}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', padding: '10px 0' }}>
                          <div className="pl-field" style={{ minWidth: 220 }}>
                            <label>Comissão (teto por venda, R$)</label>
                            <input type="number" step="0.01" min="0" className="pl-input" value={tetoValor} onChange={e => setTetoValor(e.target.value)} placeholder={parametro ? String(parametro.tetoComissaoPadrao) : '900'} />
                            <span className="pl-hint">Deixe em branco pra usar o padrão da conta{parametro ? ` (${formatMoeda(parametro.tetoComissaoPadrao)})` : ''}</span>
                          </div>
                          <button type="button" className="pl-btn pl-btn-primary" disabled={tetoSalvando} onClick={() => salvarTeto(v.id)}>
                            {tetoSalvando ? 'Salvando...' : 'Salvar comissão'}
                          </button>
                          <button type="button" className="pl-btn pl-btn-ghost" onClick={fecharEdicaoTeto}>Cancelar</button>
                        </div>
                        {tetoErro && <div className="pl-alert pl-alert-error" style={{ marginBottom: 12 }}>{tetoErro}</div>}
                      </td>
                    </tr>
                  )}
                  {editandoDocId === v.id && (
                    <tr>
                      <td colSpan={8}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', padding: '10px 0' }}>
                          <div className="pl-field" style={{ minWidth: 240 }}>
                            <label htmlFor={`vend-doc-${v.id}`}>CPF ou CNPJ de {v.nome}</label>
                            <input id={`vend-doc-${v.id}`} className="pl-input" value={docValor} onChange={e => setDocValor(e.target.value)} placeholder="000.000.000-00" inputMode="numeric" maxLength={20} autoFocus />
                            <span className="pl-hint">Sai nos comprovantes de comissão, recibos do Financeiro e documentos de ocorrência. Em branco remove.</span>
                          </div>
                          <button type="button" className="pl-btn pl-btn-primary" onClick={() => void salvarDocumento(v.id)}>Salvar CPF/CNPJ</button>
                          <button type="button" className="pl-btn pl-btn-ghost" onClick={() => setEditandoDocId(null)}>Cancelar</button>
                        </div>
                        {docErro && <div className="pl-alert pl-alert-error" style={{ marginBottom: 12 }}>{docErro}</div>}
                      </td>
                    </tr>
                  )}
                  {editandoMetaId === v.id && (
                    <tr>
                      <td colSpan={8}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', padding: '10px 0' }}>
                          <div className="pl-field" style={{ minWidth: 220 }}>
                            <label>Meta mensal (R$)</label>
                            <input type="number" step="0.01" min="0" className="pl-input" value={metaValor} onChange={e => setMetaValor(e.target.value)} placeholder={parametro ? String(parametro.metaMensalPadrao) : '0'} />
                            <span className="pl-hint">Deixe em branco pra usar o padrão da conta{parametro ? ` (${formatMoeda(parametro.metaMensalPadrao)})` : ''}</span>
                          </div>
                          <button type="button" className="pl-btn pl-btn-primary" disabled={metaSalvando} onClick={() => salvarMeta(v.id)}>
                            {metaSalvando ? 'Salvando...' : 'Salvar meta'}
                          </button>
                          <button type="button" className="pl-btn pl-btn-ghost" onClick={fecharEdicaoMeta}>Cancelar</button>
                        </div>
                        {metaErro && <div className="pl-alert pl-alert-error" style={{ marginBottom: 12 }}>{metaErro}</div>}
                      </td>
                    </tr>
                  )}
                  {concedendoId === v.id && (
                    <tr>
                      <td colSpan={8}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', padding: '10px 0' }}>
                          <div className="pl-field" style={{ minWidth: 220 }}>
                            <label>Email de acesso</label>
                            <input type="email" className="pl-input" value={acessoEmail} onChange={e => setAcessoEmail(e.target.value)} placeholder="vendedor@email.com" required />
                          </div>
                          <div className="pl-field" style={{ minWidth: 180 }}>
                            <label>Senha</label>
                            <input type="password" className="pl-input" value={acessoSenha} onChange={e => setAcessoSenha(e.target.value)} placeholder="Mínimo 6 caracteres" required minLength={6} />
                          </div>
                          <button type="button" className="pl-btn pl-btn-primary" disabled={acessoSalvando} onClick={() => salvarAcesso(v.id)}>
                            {acessoSalvando ? 'Salvando...' : 'Salvar acesso'}
                          </button>
                          <button type="button" className="pl-btn pl-btn-ghost" onClick={fecharConcessao}>Cancelar</button>
                        </div>
                        {acessoErro && <div className="pl-alert pl-alert-error" style={{ marginBottom: 12 }}>{acessoErro}</div>}
                      </td>
                    </tr>
                  )}
                  {ocorrenciasAbertoId === v.id && (
                    <tr>
                      <td colSpan={8}>
                        <div style={{ padding: '10px 0' }}>
                          {carregandoOcorrenciasId === v.id ? (
                            <div style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>Carregando...</div>
                          ) : (() => {
                            const lista = ocorrenciasPorVendedor[v.id] ?? []
                            const reincidencias = lista.filter(o => o.status === 'REINCIDENTE' || o.status === 'ESCALONADA').length
                            return lista.length === 0 ? (
                              <div style={{ color: 'var(--pl-ink-muted)', fontSize: 13 }}>Nenhuma ocorrência registrada para este vendedor.</div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 13 }}>
                                  <span><strong>{lista.length}</strong> {lista.length === 1 ? 'ocorrência' : 'ocorrências'} no total</span>
                                  <span><strong>{reincidencias}</strong> {reincidencias === 1 ? 'reincidência' : 'reincidências'}</span>
                                </div>
                                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                  {lista.slice(0, 5).map(o => (
                                    <li key={o.id} style={{ fontSize: 12.5, color: 'var(--pl-ink-2)' }}>
                                      <span className="pl-mono">{o.protocolo}</span> · {TIPO_OCORRENCIA_LABEL[o.tipo]} · {GRAVIDADE_OCORRENCIA_LABEL[o.gravidade]} · {STATUS_OCORRENCIA_LABEL[o.status]} · {new Date(o.dataOcorrencia).toLocaleDateString('pt-BR')}
                                    </li>
                                  ))}
                                </ul>
                                <Link href={`/pro-labore/ocorrencias?vendedorId=${v.id}`} className="pl-link-action">Ver todas na aba Ocorrências</Link>
                              </div>
                            )
                          })()}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
