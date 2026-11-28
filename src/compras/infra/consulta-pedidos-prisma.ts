import { Inject, Injectable } from "@nestjs/common";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { PrismaService } from "../../servidor/prisma.service.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  REPOSITORIO_PEDIDOS,
  type ConsultaObrasPlanejamento,
  type ConsultaPedidos,
  type RepositorioPedidos,
} from "../control/contratos-pedidos.ts";
@Injectable()
export class ConsultaPedidosPrisma implements ConsultaPedidos {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
    @Inject(REPOSITORIO_PEDIDOS) private readonly pedidos: RepositorioPedidos,
  ) {}
  async consultar(u: UsuarioAutenticado, obra: string, id: string) {
    this.prisma.exigirTransacao();
    const c = await this.obras.consultarContexto(obra, u, true);
    if (
      !c?.usuario.ativo ||
      !(
        c.usuario.administrador ||
        (c.usuario.gestor && c.papeis.includes("Gestor da obra")) ||
        c.papeis.includes("Responsável técnico") ||
        c.papeis.includes("Integrante da equipe")
      )
    )
      return undefined;
    const p = await this.pedidos.buscar(obra, id);
    return p
      ? {
          id: p.id,
          obra,
          situacao: p.situacao,
          temServico: p.itens.some((i) => Boolean(i.descricaoServico)),
        }
      : undefined;
  }
}
