// CRM do Instagram para o papel Social Media (pedido do João, 18/12): só leitura e só os leads que
// vieram do Instagram (post, direct, comentário, story). Sem telefone e sem valores de venda.
import { Router, Request, Response } from 'express'
import { prisma } from '../lib/prisma'
import { requireProLaboreAuth } from '../middleware/authProLabore'
import { contextoSM, requireModuloSM } from '../lib/smAcesso'

const router = Router()

export const filtroLeadsInstagram = (usuarioId: string) => ({
  usuarioId,
  OR: [{ origem: 'INSTAGRAM_ORGANICO' }, { NOT: { canalEntrada: null } }, { origemTipo: { in: ['POST', 'DIRECT_COMENTARIO'] } }],
})

router.get('/sm/crm-instagram', requireProLaboreAuth, contextoSM, requireModuloSM('crmInstagram', 'LEITURA'), async (req: Request, res: Response) => {
  const leads = await prisma.lead.findMany({
    where: filtroLeadsInstagram(req.sm!.usuarioId),
    orderBy: { criadoEm: 'desc' },
    take: 300,
    select: {
      id: true, nomeCliente: true, modeloInteresse: true, etapa: true, canalEntrada: true, postCode: true, origemTipo: true,
      criadoEm: true, perdidoEm: true, vendedor: { select: { nome: true } },
    },
  })
  res.json({
    leads: leads.map(l => ({
      id: l.id, nome: l.nomeCliente, modelo: l.modeloInteresse, etapa: l.etapa, canal: l.canalEntrada ?? l.origemTipo, post: l.postCode,
      criadoEm: l.criadoEm, perdido: !!l.perdidoEm, vendedor: l.vendedor?.nome ?? null,
    })),
  })
})

export default router
