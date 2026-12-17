// Briefing automático da Inteligência (etapa 1): leitura pura do relatório
// do dia que já existe no Copiloto (GET /copiloto/hoje). Sem chamada nova de
// IA: aqui só se escolhe o que mostrar e para onde cada ação leva.

export interface AcaoBriefing {
  texto: string
  porque: string
  refTipo: string | null
  refId: string | null
  status: string
}

/** Destino real de cada ação do plano (mesmas telas que o Copiloto abre). */
export function destinoDaAcao(a: Pick<AcaoBriefing, 'refTipo' | 'refId'>): { href: string; rotulo: string } {
  if (a.refTipo === 'LEAD' && a.refId) return { href: `/pro-labore/leads?lead=${encodeURIComponent(a.refId)}`, rotulo: 'Abrir o lead' }
  if (a.refTipo === 'LEAD') return { href: '/pro-labore/leads', rotulo: 'Abrir o CRM' }
  if (a.refTipo === 'AGENDA') return { href: '/pro-labore/agenda', rotulo: 'Abrir a agenda' }
  // Conversa, vendedor, estudo e demais ações vivem na tela do Copiloto.
  return { href: '/pro-labore/copiloto', rotulo: 'Abrir no Copiloto' }
}

/** Até 3 ações pendentes do plano de hoje, na ordem do plano. */
export function acoesDoBriefing<T extends Pick<AcaoBriefing, 'status'>>(acoes: T[]): T[] {
  return acoes.filter(a => a.status === 'PENDENTE').slice(0, 3)
}

/** Origem do texto, sem prometer IA que ainda não escreveu. */
export function origemRotulo(origem: string, iaLigada: boolean, iaPendente: boolean): string {
  if (origem === 'IA') return 'Análise escrita pela IA sobre os seus números'
  if (iaPendente) return 'Análise pelas regras do sistema · a IA ainda não escreveu a de hoje'
  return iaLigada ? 'Análise pelas regras do sistema' : 'Análise pelas regras do sistema (IA desligada)'
}
