import { Inject, Injectable } from "@nestjs/common";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { PrismaService } from "../../servidor/prisma.service.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../control/fontes-alocacao.ts";
import type {
  ConsultaOperadoresPessoas,
  ConsultaQualificacoesPessoas,
} from "../control/consulta-operadores.ts";
@Injectable()
export class ConsultaOperadoresPrisma
  implements ConsultaOperadoresPessoas, ConsultaQualificacoesPessoas
{
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}
  async listar(u: UsuarioAutenticado, obra: string) {
    const c = await this.obras.consultarContexto(obra, u, false);
    if (
      !c?.usuario.ativo ||
      !(c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")))
    )
      return [];
    return (
      await this.prisma.executor.pessoa.findMany({
        where: { ativo: true, identidade: { anonimizadoEm: null } },
        include: { identidade: { select: { nome: true } } },
        orderBy: { id: "asc" },
      })
    ).map((p) => ({ id: p.id, nome: p.identidade?.nome ?? "Pessoa" }));
  }
  async existeQualificacao(tipo: string) {
    return Boolean(
      await this.prisma.executor.qualificacao.findFirst({ where: { tipo }, select: { id: true } }),
    );
  }
}
