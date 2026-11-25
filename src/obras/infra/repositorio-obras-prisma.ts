import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioObras } from "../control/repositorio-obras.ts";
import type { DadosObra, ResumoObra, TipoObra } from "../entity/esquema-obra.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { SituacaoObra } from "../entity/situacao-obra.ts";
import { CodigoObra } from "../entity/codigo-obra.ts";

/** "2027-01-10" ↔ Date (campos @db.Date não têm hora; usa-se UTC para não mudar de dia). */
const paraData = (iso: string) => new Date(`${iso}T00:00:00Z`);
const paraIso = (data: Date) => data.toISOString().slice(0, 10);

/** Implementação do RepositorioObras com PostgreSQL (Prisma). */
@Injectable()
export class RepositorioObrasPrisma implements RepositorioObras {
  constructor(private readonly prisma: PrismaService) {}

  async existeAtivaComNome(nome: string): Promise<boolean> {
    return (await this.prisma.cliente.obra.count({ where: { nome } })) > 0;
  }

  async cadastrar(dados: DadosObra, gestorId: string): Promise<string> {
    return this.prisma.cliente.$transaction(async (tx) => {
      const ano = new Date().getFullYear();
      const sequencia = await tx.sequenciaObra.upsert({
        where: { ano },
        update: { ultimo: { increment: 1 } },
        create: { ano, ultimo: 1 },
      });
      const codigo = CodigoObra.gerar(ano, sequencia.ultimo).texto();
      await tx.obra.create({
        data: {
          ...dados,
          codigo,
          inicioPrevisto: paraData(dados.inicioPrevisto),
          gestorId,
          terminoPrevisto: paraData(dados.terminoPrevisto),
          descricao: dados.descricao ?? null,
        },
      });
      await tx.vinculoObra.create({
        data: { obraCodigo: codigo, usuarioId: gestorId, papel: "Gestor da obra" },
      });
      await tx.historicoObra.create({
        data: {
          obraCodigo: codigo,
          autorId: gestorId,
          operacao: "Cadastro da obra",
        },
      });
      return codigo;
    });
  }

  async listar(usuario: UsuarioAutenticado): Promise<ResumoObra[]> {
    const linhas = await this.prisma.cliente.obra.findMany({
      where: usuario.perfis.includes("administrador")
        ? {}
        : { vinculos: { some: { usuarioId: usuario.id, revogadoEm: null } } },
      orderBy: { nome: "asc" },
    });
    return linhas.map(
      (linha) =>
        ({
          codigo: linha.codigo,
          nome: linha.nome,
          tipo: linha.tipo as TipoObra,
          cidade: linha.cidade,
          uf: linha.uf as ResumoObra["uf"],
          inicioPrevisto: paraIso(linha.inicioPrevisto),
          terminoPrevisto: paraIso(linha.terminoPrevisto),
          situacao: linha.situacao as SituacaoObra,
          gestorId: linha.gestorId,
          ...(linha.descricao ? { descricao: linha.descricao } : {}),
        }) satisfies ResumoObra,
    );
  }
}
