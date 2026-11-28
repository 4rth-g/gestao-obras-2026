import { Controller, ForbiddenException, Get, Inject } from "@nestjs/common";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/contratos-pedidos.ts";
import { podeConsultarPedido } from "../../control/manter-pedidos.ts";
@Controller("api/compras")
export class ConsultasComprasController {
  constructor(
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}
  @Get("obras")
  async listar(@UsuarioAtual() u: UsuarioAutenticado) {
    if (!u.perfis.includes("administrador") && !u.perfis.includes("gestor"))
      throw new ForbiddenException();
    const contextos = await (this.obras.listarContextosCompras?.(u) ??
      this.obras.listarContextos(u));
    return contextos.filter(podeConsultarPedido).map((c) => ({ codigo: c.codigo, nome: c.nome }));
  }
}
