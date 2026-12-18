'use client'

// CRM · leads do Instagram (18/12): só leitura, só os leads que vieram do Instagram. Sem telefone e
// sem valores (o servidor já não manda).
import { useEffect, useMemo, useState } from 'react'
import { proLaboreApi } from '@/lib/proLaboreApi'
import { CardEsqueleto, Chip, EstadoVazio, Rotulo } from '../../_ui'
import { useEspacoSM } from '../EspacoSM'

type Lead = Awaited<ReturnType<typeof proLaboreApi.sm.crmInstagram>>['leads'][number]
const CANAL: Record<string, string> = { DIRECT: 'Direct', COMENTARIO: 'Comentário', COMENTE_QUERO: 'Comente "quero"', RESPOSTA_STORY: 'Resposta ao story', LINK_WHATSAPP: 'Link do WhatsApp', POST: 'Post', DIRECT_COMENTARIO: 'Direct ou comentário' }
const rotuloEtapa = (e: string | null) => (e ? e.charAt(0) + e.slice(1).toLowerCase().replace(/_/g, ' ') : '—')

export default function CrmInstagramPage() {
  const { pode } = useEspacoSM()
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  useEffect(() => {
    if (!pode('crmInstagram')) return
    proLaboreApi.sm.crmInstagram().then(r => setLeads(r.leads)).catch(e => setErro(e instanceof Error ? e.message : 'Não foi possível carregar os leads'))
  }, [pode])
  const filtrados = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return (leads ?? []).filter(l => !t || `${l.nome} ${l.modelo ?? ''} ${l.post ?? ''}`.toLowerCase().includes(t))
  }, [leads, busca])

  if (!pode('crmInstagram')) return <div className="sm-card"><EstadoVazio titulo="Sem acesso ao CRM">O gestor pode liberar “CRM · leads do Instagram” em Equipe → Acessos e permissões.</EstadoVazio></div>

  return (
    <>
      <header className="sm-pagina-cab">
        <div>
          <Rotulo>CRM · só leitura</Rotulo>
          <h1 className="sm-ttl sm-h1">Leads do Instagram</h1>
          <p>Quem chegou pelos posts, direct, comentários e stories, e em que etapa está. Telefone e valores ficam com a equipe de vendas.</p>
        </div>
      </header>
      {erro && <div className="sm-card"><EstadoVazio titulo="Não foi possível abrir o CRM">{erro}</EstadoVazio></div>}
      {!leads && !erro && <div className="sm-card"><CardEsqueleto linhas={6} texto="Carregando os leads" /></div>}
      {leads && (
        <section className="sm-card" style={{ gap: 12 }} data-crm-instagram>
          <input className="sm-input" type="search" placeholder="Buscar por nome, moto ou código do post" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar leads" />
          {filtrados.length === 0 ? <EstadoVazio titulo={leads.length ? 'Nenhum lead encontrado' : 'Nenhum lead do Instagram ainda'}>{leads.length ? 'Tente outra busca.' : 'Quando o Atendimento ou os posts gerarem leads, eles aparecem aqui.'}</EstadoVazio> : (
            <div style={{ overflowX: 'auto' }}>
              <table className="sm-tabela" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead><tr style={{ textAlign: 'left' }}><th>Lead</th><th>Moto</th><th>Canal</th><th>Post</th><th>Etapa</th><th>Consultor</th><th>Chegou em</th></tr></thead>
                <tbody>
                  {filtrados.map(l => (
                    <tr key={l.id} data-lead>
                      <td><b>{l.nome}</b></td>
                      <td>{l.modelo ?? '—'}</td>
                      <td>{l.canal ? CANAL[l.canal] ?? l.canal : '—'}</td>
                      <td>{l.post ?? '—'}</td>
                      <td>{l.perdido ? <Chip tom="bad">Perdido</Chip> : rotuloEtapa(l.etapa)}</td>
                      <td>{l.vendedor ?? '—'}</td>
                      <td>{new Date(l.criadoEm).toLocaleDateString('pt-BR')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  )
}
