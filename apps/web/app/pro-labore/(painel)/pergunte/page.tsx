'use client'

// PDF 04 · Pergunte ao ARIES como aba: o chat da operação, com a Lente à direita.
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { abaPorChave } from '@/lib/abasAries'
import { Cabecalho, Detalhes } from '../_padrao/Padrao'
import { PergunteChat } from '../_padrao/PergunteChat'
import { AnotacoesQueEnsinam, PonteMusePessoal } from './AgentePessoal'

function Conteudo() {
  const q = useSearchParams().get('q') ?? undefined
  const aba = abaPorChave('pergunte')!
  return (
    <div>
      <Cabecalho aba={aba} />
      <PergunteChat inicial={q} />
      <div style={{ maxWidth: 860, margin: '0 auto' }}>
        {/* Briefing de hoje e playbook da semana saíram da tela a pedido do João (17/12); os componentes seguem nos arquivos. */}
        {/* A esfera e o chat abrem a tela (visual da área Inteligência, 17/12). O "Debata com seu agente" saiu: o próprio Pergunte agora usa o briefing, os gargalos, a fila e a memória de quem pergunta. */}
        <AnotacoesQueEnsinam />
        <PonteMusePessoal />
        <Detalhes titulo="Como o ARIES responde">
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>Sobre a sua operação (leads, vendas, metas, estoque, atividades, conhecimento comercial, recomendações), o ARIES consulta a Central de Conhecimento na hora e não inventa números: se não encontrar, diz que não sabe e onde procurar.</li>
            <li>Cada resposta mostra de onde veio (fonte, tipo de dado, hora da última atualização e o link da tela) e avisa quando a fonte pode estar desatualizada.</li>
            <li>A IA nunca vê nem calcula valores em R$, custos, margens, CPF ou data de nascimento: ela escreve com espaços reservados e o sistema preenche os valores reais. Conversas e notas da negociação entram mascaradas e no seu escopo. Anotações pessoais só ensinam seu agente se você ligar em “Ensinar ao ARIES”, com resumo mascarado; desligar pausa e apagar remove o aprendizado.</li>
            <li>Ele conhece o seu dia: briefing, gargalos medidos, plano, fila, memória e o playbook da semana. Só os seus (o dono vê os da equipe). Pergunte “por onde eu começo hoje?” ou “onde estou travando?”. Para ele guardar algo, escreva “lembre que …”.</li>
            <li>Diretivas do Ultron ficam na <a href="/pro-labore/central-ultron">Central Ultron</a>: têm precedência operacional, o seu agente lê e confirma recebimento/conclusão, e informação do sistema ele busca primeiro no ARIES/Ultron.</li>
            <li>Você só recebe o que já pode ver nas suas telas. O vendedor e o SDR veem só os próprios clientes e vendas; a equipe aparece só como média, sem nomes.</li>
            <li>Sobre qualquer outro assunto, responde como um chat e busca na internet quando precisa de algo atual, mostrando as fontes. Achou uma resposta errada? Marque: ela vai para o dono revisar.</li>
          </ul>
        </Detalhes>
      </div>
    </div>
  )
}
export default function PerguntePage() { return <Suspense fallback={null}><Conteudo /></Suspense> }
