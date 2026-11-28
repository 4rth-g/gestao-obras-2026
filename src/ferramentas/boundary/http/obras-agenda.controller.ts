import { Controller, Get, Inject } from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/contratos-agenda.ts";
import { podeConsultarAgendaItem } from "../../control/manter-agenda.ts";

@Controller("api/ferramentas/obras")
export class ObrasAgendaController {
  constructor(
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}
  @Get()
  async listar(@UsuarioAtual() u: UsuarioAutenticado) {
    const contextos = await (this.obras.listarContextosCompras?.(u) ??
      this.obras.listarContextos(u));
    return contextos
      .filter(podeConsultarAgendaItem)
      .map((c) => ({ codigo: c.codigo, nome: c.nome }));
  }
}
