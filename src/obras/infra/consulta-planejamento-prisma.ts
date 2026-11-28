import { Inject, Injectable } from "@nestjs/common";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { PrismaService } from "../../servidor/prisma.service.ts";
import {
  SITUACOES_OBRA,
  type ConsultaObrasPlanejamento,
  type ContextoObraPlanejamento,
  type PapelObra,
  type SituacaoObra,
} from "../control/contexto-planejamento.ts";
import { papelObraValido } from "../entity/papel-obra.ts";
import { DIRETORIO_USUARIOS, type DiretorioUsuarios } from "../control/diretorio-usuarios.ts";

/** Fonte oficial de Obras; compartilha a transação aberta pelo cadastro de Etapa. */
@Injectable()
export class ConsultaPlanejamentoPrisma implements ConsultaObrasPlanejamento {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(DIRETORIO_USUARIOS) private readonly diretorio: DiretorioUsuarios,
  ) {}

  /** RF-OBR-35: conta atual no diretório; se ele não responder, a conta é tratada como inativa. */
  private async contaAtiva(usuario: UsuarioAutenticado): Promise<boolean> {
    try {
      return (await this.diretorio.obter(usuario.id))?.ativo ?? false;
    } catch {
      return false;
    }
  }

  async consultarContexto(
    codigo: string,
    usuario: UsuarioAutenticado,
    bloquear: boolean,
  ): Promise<ContextoObraPlanejamento | undefined> {
    if (!usuario.id) return undefined;
    const banco = this.prisma.executor;
    // Serializa alterações do plano por Obra e protege datas/situação até o commit.
    if (bloquear) {
      await banco.$queryRaw`SELECT codigo FROM obra WHERE codigo = ${codigo} FOR UPDATE`;
      await banco.$queryRaw`SELECT id FROM vinculo_obra WHERE obra_codigo = ${codigo} AND usuario_id = ${usuario.id} AND revogado_em IS NULL FOR SHARE`;
    }
    const obra = await banco.obra.findUnique({
      where: { codigo },
      include: { vinculos: { where: { usuarioId: usuario.id, revogadoEm: null } } },
    });
    return obra ? this.montarContexto(obra, usuario, await this.contaAtiva(usuario)) : undefined;
  }

  private montarContexto(
    obra: {
      codigo: string;
      nome: string;
      inicioPrevisto: Date;
      terminoPrevisto: Date;
      situacao: string;
      vinculos: readonly { papel: string }[];
    },
    usuario: UsuarioAutenticado,
    ativo: boolean,
    leituraPorPerfilGestor = false,
  ): ContextoObraPlanejamento | undefined {
    if (!usuario.id) return undefined;
    if (!(SITUACOES_OBRA as readonly string[]).includes(obra.situacao))
      throw new Error("Situação de Obra desconhecida.");
    if (obra.vinculos.some((v) => !papelObraValido(v.papel)))
      throw new Error("Papel de Obra desconhecido.");
    const administrador = usuario.perfis.includes("administrador");
    if (!administrador && obra.vinculos.length === 0 && !leituraPorPerfilGestor) return undefined;
    return {
      codigo: obra.codigo,
      nome: obra.nome,
      inicioPrevisto: obra.inicioPrevisto.toISOString().slice(0, 10),
      terminoPrevisto: obra.terminoPrevisto.toISOString().slice(0, 10),
      situacao: obra.situacao as SituacaoObra,
      usuario: {
        id: usuario.id,
        ativo,
        administrador,
        gestor: usuario.perfis.includes("gestor"),
      },
      papeis: obra.vinculos.map((v) => v.papel as PapelObra),
    };
  }

  /** Consulta de leitura do perfil Gestor sem vínculo (Compras e Ferramentas); ver a interface. */
  async consultarContextoCompras(
    codigo: string,
    usuario: UsuarioAutenticado,
    bloquear: boolean,
  ): Promise<ContextoObraPlanejamento | undefined> {
    if (!usuario.perfis.includes("gestor"))
      return this.consultarContexto(codigo, usuario, bloquear);
    const banco = this.prisma.executor;
    if (bloquear)
      await banco.$queryRaw`SELECT codigo FROM obra WHERE codigo = ${codigo} FOR UPDATE`;
    const obra = await banco.obra.findUnique({
      where: { codigo },
      include: { vinculos: { where: { usuarioId: usuario.id, revogadoEm: null } } },
    });
    return obra
      ? this.montarContexto(obra, usuario, await this.contaAtiva(usuario), true)
      : undefined;
  }

  async listarContextosCompras(
    usuario: UsuarioAutenticado,
  ): Promise<readonly ContextoObraPlanejamento[]> {
    if (!usuario.perfis.includes("gestor")) return this.listarContextos(usuario);
    const obras = await this.prisma.executor.obra.findMany({
      orderBy: { codigo: "asc" },
      include: { vinculos: { where: { usuarioId: usuario.id, revogadoEm: null } } },
    });
    const ativo = await this.contaAtiva(usuario);
    return obras
      .map((obra) => this.montarContexto(obra, usuario, ativo, true))
      .filter((contexto): contexto is ContextoObraPlanejamento => contexto !== undefined);
  }

  async listarResponsaveis(codigo: string, bloquear: boolean) {
    const banco = this.prisma.executor;
    if (bloquear)
      await banco.$queryRaw`SELECT id FROM vinculo_obra WHERE obra_codigo = ${codigo} AND revogado_em IS NULL FOR SHARE`;
    const vinculos = await banco.vinculoObra.findMany({
      where: { obraCodigo: codigo, revogadoEm: null },
      orderBy: [{ usuarioId: "asc" }, { papel: "asc" }],
    });
    const usuarios = new Map<string, PapelObra[]>();
    for (const vinculo of vinculos) {
      if (!papelObraValido(vinculo.papel)) throw new Error("Papel de Obra desconhecido.");
      const papeis = usuarios.get(vinculo.usuarioId) ?? [];
      papeis.push(vinculo.papel);
      usuarios.set(vinculo.usuarioId, papeis);
    }
    return [...usuarios].map(([id, papeis]) => ({ id, papeis }));
  }

  async listarContextos(usuario: UsuarioAutenticado): Promise<readonly ContextoObraPlanejamento[]> {
    if (!usuario.id) return [];
    const obras = await this.prisma.executor.obra.findMany({
      where: usuario.perfis.includes("administrador")
        ? {}
        : { vinculos: { some: { usuarioId: usuario.id, revogadoEm: null } } },
      orderBy: { codigo: "asc" },
      include: { vinculos: { where: { usuarioId: usuario.id, revogadoEm: null } } },
    });
    // Lê Obras e vínculos em lote, sem uma nova consulta por Obra.
    const ativo = await this.contaAtiva(usuario);
    const contextos = obras.map((obra) => this.montarContexto(obra, usuario, ativo));
    return contextos.filter(
      (contexto): contexto is ContextoObraPlanejamento => contexto !== undefined,
    );
  }
}
