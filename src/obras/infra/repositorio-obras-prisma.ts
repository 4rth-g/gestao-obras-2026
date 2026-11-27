import type { Prisma } from "../../servidor/prisma/gerado/client.ts";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  AlteracaoVinculos,
  OperacaoHistorico,
  RegistroHistorico,
  RepositorioObras,
} from "../control/repositorio-obras.ts";
import { Obra } from "../entity/obra.ts";
import { papelObraValido, type PapelObra } from "../entity/papel-obra.ts";
import type { VinculoObra } from "../entity/vinculo-obra.ts";
import type {
  DadosCadastroObra,
  DadosProfissionalTecnico,
  DadosProprietario,
  PanoramaObra,
  ProfissionalTecnico,
  Proprietario,
  ResumoObra,
  TipoObra,
} from "../entity/esquema-obra.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { SituacaoObra } from "../entity/situacao-obra.ts";
import { CodigoObra } from "../entity/codigo-obra.ts";
import { normalizarNome } from "../../compartilhado/texto.ts";

/** "2027-01-10" ↔ Date (campos @db.Date não têm hora; usa-se UTC para não mudar de dia). */
const paraData = (iso: string) => new Date(`${iso}T00:00:00Z`);
const paraIso = (data: Date) => data.toISOString().slice(0, 10);

/** Linha da tabela obra → ResumoObra (lista e panorama). */
function paraResumo(linha: {
  codigo: string;
  nome: string;
  tipo: string;
  cidade: string;
  uf: string;
  inicioPrevisto: Date;
  terminoPrevisto: Date;
  situacao: string;
  gestorId: string | null;
  descricao: string | null;
}): ResumoObra {
  return {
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
  };
}

/** Implementação do RepositorioObras com PostgreSQL (Prisma). */
@Injectable()
export class RepositorioObrasPrisma implements RepositorioObras {
  constructor(private readonly prisma: PrismaService) {}

  async existeAtivaComNome(nome: string, excetoCodigo?: string): Promise<boolean> {
    return this.nomeAtivoEmUso(this.prisma.cliente, nome, excetoCodigo);
  }

  private async nomeAtivoEmUso(
    banco: Pick<Prisma.TransactionClient, "obra">,
    nome: string,
    excetoCodigo?: string,
  ): Promise<boolean> {
    const ativas = await banco.obra.findMany({
      where: { situacao: { notIn: ["Concluída", "Cancelada"] }, codigo: { not: excetoCodigo } },
      select: { nome: true },
    });
    return ativas.some((obra) => normalizarNome(obra.nome) === normalizarNome(nome));
  }

  /** Cadastro e alteração usam a mesma chave, inclusive em processos/conexões diferentes.
   * O lock dura até commit/rollback. Hashes coincidentes só serializam nomes adicionais.
   */
  private async bloquearNome(tx: Prisma.TransactionClient, nome: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 AS bloqueado FROM pg_advisory_xact_lock(
      hashtext('gestao-obras:obra-nome-ativo'), hashtext(${normalizarNome(nome)})
    )`;
  }

  async cadastrar(dados: DadosCadastroObra, gestorId: string): Promise<string | undefined> {
    return this.prisma.cliente.$transaction(
      async (tx) => {
        await this.bloquearNome(tx, dados.nome);
        if (await this.nomeAtivoEmUso(tx, dados.nome)) return undefined;
        const ano = new Date().getFullYear();
        const sequencia = await tx.sequenciaObra.upsert({
          where: { ano },
          update: { ultimo: { increment: 1 } },
          create: { ano, ultimo: 1 },
        });
        const codigo = CodigoObra.gerar(ano, sequencia.ultimo).texto();
        // RF-OBR-05: a situação nasce Em planejamento pelo valor padrão da coluna.
        await tx.obra.create({
          data: {
            ...dados,
            codigo,
            inicioPrevisto: paraData(dados.inicioPrevisto),
            gestorId,
            terminoPrevisto: paraData(dados.terminoPrevisto),
            descricao: dados.descricao ?? null,
            complemento: dados.complemento ?? null,
          },
        });
        // RF-OBR-06: quem cadastra vira Gestor da obra e gestor responsável (gestorId acima).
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
      },
      { isolationLevel: "ReadCommitted" },
    );
  }

  async listar(usuario: UsuarioAutenticado): Promise<ResumoObra[]> {
    const linhas = await this.prisma.cliente.obra.findMany({
      where: usuario.perfis.includes("administrador")
        ? {}
        : { vinculos: { some: { usuarioId: usuario.id, revogadoEm: null } } },
      orderBy: { nome: "asc" },
    });
    return linhas.map(paraResumo);
  }

  async obterPanorama(codigo: string): Promise<PanoramaObra | undefined> {
    const linha = await this.prisma.cliente.obra.findUnique({
      where: { codigo },
      include: {
        tecnico: { include: { identidade: true } },
        proprietario: { include: { identidade: true } },
      },
    });
    if (!linha) return undefined;
    return {
      ...paraResumo(linha),
      tecnicoId: linha.tecnicoId,
      tecnicoNome: linha.tecnico?.identidade?.nome ?? null,
      endereco:
        linha.logradouro && linha.numero && linha.bairro && linha.cep
          ? {
              logradouro: linha.logradouro,
              numero: linha.numero,
              bairro: linha.bairro,
              cep: linha.cep,
              ...(linha.complemento ? { complemento: linha.complemento } : {}),
            }
          : null,
      proprietario: linha.proprietario?.identidade
        ? paraProprietario(linha.proprietario.identidade)
        : null,
      inicioReal: linha.inicioReal && paraIso(linha.inicioReal),
      terminoReal: linha.terminoReal && paraIso(linha.terminoReal),
      versao: linha.versao,
    };
  }

  async listarHistorico(codigo: string): Promise<RegistroHistorico[]> {
    const linhas = await this.prisma.cliente.historicoObra.findMany({
      where: { obraCodigo: codigo },
      orderBy: { instante: "desc" }, // RF-OBR-42
    });
    return linhas.map((linha) => ({
      id: linha.id,
      autorId: linha.autorId,
      operacao: linha.operacao,
      instante: linha.instante.toISOString(),
      ...(linha.atributos ? { atributos: linha.atributos as Record<string, string | null> } : {}),
    }));
  }

  async obterParaAtualizacao(codigo: string): Promise<Obra | undefined> {
    const linha = await this.prisma.cliente.obra.findUnique({ where: { codigo } });
    if (!linha) return undefined;
    return new Obra({
      codigo: linha.codigo,
      situacao: linha.situacao as SituacaoObra,
      tecnicoId: linha.tecnicoId,
      inicioReal: linha.inicioReal && paraIso(linha.inicioReal),
      terminoReal: linha.terminoReal && paraIso(linha.terminoReal),
      versao: linha.versao,
    });
  }

  async papeisDoUsuario(codigo: string, usuarioId: string): Promise<PapelObra[]> {
    const vinculos = await this.prisma.cliente.vinculoObra.findMany({
      where: { obraCodigo: codigo, usuarioId, revogadoEm: null },
    });
    return vinculos.map((vinculo) => vinculo.papel).filter(papelObraValido);
  }

  async salvar(obra: Obra, operacao: OperacaoHistorico): Promise<boolean> {
    return this.prisma.cliente.$transaction(async (tx) => {
      // Só grava se a versão ainda é a lida; senão outro usuário alterou antes (RF-OBR-20).
      const { count } = await tx.obra.updateMany({
        where: { codigo: obra.codigo, versao: obra.versao },
        data: {
          situacao: obra.situacao,
          tecnicoId: obra.tecnicoId,
          inicioReal: obra.inicioReal && paraData(obra.inicioReal),
          terminoReal: obra.terminoReal && paraData(obra.terminoReal),
          versao: { increment: 1 },
        },
      });
      if (count === 0) return false;
      await tx.historicoObra.create({ data: { obraCodigo: obra.codigo, ...operacao } });
      return true;
    });
  }

  async salvarDadosGerais(
    codigo: string,
    versao: number,
    dados: DadosCadastroObra,
    operacoes: OperacaoHistorico[],
  ): Promise<boolean | "NomeEmUso"> {
    return this.prisma.cliente.$transaction(
      async (tx) => {
        await this.bloquearNome(tx, dados.nome);
        const atual = await tx.obra.findUnique({ where: { codigo }, select: { versao: true } });
        if (!atual || atual.versao !== versao) return false;
        if (await this.nomeAtivoEmUso(tx, dados.nome, codigo)) return "NomeEmUso" as const;
        const { count } = await tx.obra.updateMany({
          where: { codigo, versao }, // RF-OBR-20
          data: {
            ...dados,
            inicioPrevisto: paraData(dados.inicioPrevisto),
            terminoPrevisto: paraData(dados.terminoPrevisto),
            descricao: dados.descricao ?? null,
            complemento: dados.complemento ?? null,
            versao: { increment: 1 },
          },
        });
        if (count === 0) return false;
        await tx.historicoObra.createMany({
          data: operacoes.map((operacao) => ({ obraCodigo: codigo, ...operacao })),
        });
        return true;
      },
      { isolationLevel: "ReadCommitted" },
    );
  }

  async listarVinculos(codigo: string): Promise<VinculoObra[]> {
    const linhas = await this.prisma.cliente.vinculoObra.findMany({
      where: { obraCodigo: codigo, revogadoEm: null },
    });
    return linhas.flatMap(({ id, usuarioId, papel }) =>
      papelObraValido(papel) ? [{ id, usuarioId, papel }] : [],
    );
  }

  async alterarVinculos(
    codigo: string,
    versao: number,
    alteracao: AlteracaoVinculos,
    operacao: OperacaoHistorico,
  ): Promise<boolean> {
    return this.prisma.cliente.$transaction(async (tx) => {
      const gestor = "designarGestor" in alteracao ? { gestorId: alteracao.designarGestor } : {};
      const { count } = await tx.obra.updateMany({
        where: { codigo, versao }, // RF-OBR-20
        data: { ...gestor, versao: { increment: 1 } },
      });
      if (count === 0) return false;
      if ("vincular" in alteracao) {
        await tx.vinculoObra.create({ data: { obraCodigo: codigo, ...alteracao.vincular } });
      }
      if ("revogar" in alteracao) {
        await tx.vinculoObra.update({
          where: { id: alteracao.revogar },
          data: { revogadoEm: new Date() }, // revogação preserva o vínculo (só inclusão no histórico)
        });
      }
      await tx.historicoObra.create({ data: { obraCodigo: codigo, ...operacao } });
      return true;
    });
  }

  async buscarProfissionais(texto: string): Promise<ProfissionalTecnico[]> {
    const linhas = await this.prisma.cliente.profissionalTecnicoIdentidade.findMany({
      where: {
        OR: [
          { nome: { contains: texto, mode: "insensitive" } },
          { registro: { contains: texto, mode: "insensitive" } },
        ],
      },
      orderBy: { nome: "asc" },
      take: 10,
    });
    return linhas.map(paraProfissional);
  }

  async obterProfissional(id: string): Promise<ProfissionalTecnico | undefined> {
    const linha = await this.prisma.cliente.profissionalTecnicoIdentidade.findUnique({
      where: { profissionalId: id },
    });
    return linha ? paraProfissional(linha) : undefined;
  }

  async cadastrarProfissional(dados: DadosProfissionalTecnico): Promise<string | undefined> {
    try {
      const criado = await this.prisma.cliente.profissionalTecnico.create({
        data: { identidade: { create: dados } },
      });
      return criado.id;
    } catch (erro) {
      // P2002: violação da combinação única conselho, UF e registro (RF-OBR-10)
      if ((erro as { code?: string }).code === "P2002") return undefined;
      throw erro;
    }
  }

  async buscarProprietario(documento: string): Promise<Proprietario | undefined> {
    const linha = await this.prisma.cliente.proprietarioIdentidade.findUnique({
      where: { documento },
    });
    return linha ? paraProprietario(linha) : undefined;
  }

  async obterProprietario(id: string): Promise<Proprietario | undefined> {
    const linha = await this.prisma.cliente.proprietarioIdentidade.findUnique({
      where: { proprietarioId: id },
    });
    return linha ? paraProprietario(linha) : undefined;
  }

  async cadastrarProprietario(dados: DadosProprietario): Promise<string | undefined> {
    try {
      const criado = await this.prisma.cliente.proprietario.create({
        data: { identidade: { create: dados } },
      });
      return criado.id;
    } catch (erro) {
      if ((erro as { code?: string }).code === "P2002") return undefined; // documento repetido
      throw erro;
    }
  }
}

function paraProfissional(linha: {
  profissionalId: string;
  nome: string;
  conselho: string;
  uf: string;
  registro: string;
}): ProfissionalTecnico {
  return {
    id: linha.profissionalId,
    nome: linha.nome,
    conselho: linha.conselho as ProfissionalTecnico["conselho"],
    uf: linha.uf as ProfissionalTecnico["uf"],
    registro: linha.registro,
  };
}

function paraProprietario(linha: {
  proprietarioId: string;
  tipoPessoa: string;
  nome: string;
  documento: string;
}): Proprietario {
  return {
    id: linha.proprietarioId,
    tipoPessoa: linha.tipoPessoa as Proprietario["tipoPessoa"],
    nome: linha.nome,
    documento: linha.documento,
  };
}
