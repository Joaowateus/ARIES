// Encerrar um follow (feito ou cancelado), já agendando o próximo se pedido.
// Usado pela janela do follow (PATCH /follows/:id) e pela fila da home de produção: mesmo registro, mesma auditoria.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'

export interface EncerrarFollow {
  status: 'FEITO' | 'CANCELADO'
  resultado?: string
  proximo?: { agendadoPara: string; canal?: string; nota?: string }
}

export async function encerrarFollow<S extends Prisma.LeadFollowSelect>(
  atual: { id: string; lead: { id: string; usuarioId: string; vendedorId: string | null } },
  d: EncerrarFollow, autor: string | null, select: S,
) {
  return prisma.$transaction(async tx => {
    const feito = await tx.leadFollow.update({ where: { id: atual.id }, data: { status: d.status, feitoEm: d.status === 'FEITO' ? new Date() : null, resultado: d.resultado || (d.status === 'CANCELADO' ? 'Cancelado' : null) }, select })
    const proximo = d.proximo
      ? await tx.leadFollow.create({ data: { usuarioId: atual.lead.usuarioId, leadId: atual.lead.id, vendedorId: atual.lead.vendedorId, agendadoPara: new Date(d.proximo.agendadoPara), canal: d.proximo.canal ?? null, nota: d.proximo.nota || null, criadoPor: autor }, select })
      : null
    return { feito, proximo }
  })
}
