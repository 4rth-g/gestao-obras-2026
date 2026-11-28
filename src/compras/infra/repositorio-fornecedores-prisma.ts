import { totalItemCentavos } from "../../compartilhado/decimal-exato.ts";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import {
  ErroDocumentoJaCadastrado,
  type RepositorioFornecedores,
  type ResumoPedidoFornecedor,
} from "../control/repositorio-fornecedores.ts";
import type {
  DadosAlteracaoFornecedor,
  DadosCadastroFornecedor,
  Fornecedor,
  TipoPessoa,
} from "../entity/esquema-fornecedor.ts";

const paraIso = (data: Date) => data.toISOString().slice(0, 10);

function ehViolacaoUnicidadePrisma(erro: unknown): boolean {
  return (
    typeof erro === "object" &&
    erro !== null &&
    "code" in erro &&
    (erro as { code?: unknown }).code === "P2002"
  );
}

type LinhaFornecedor = {
  id: string;
  nome: string;
  tipoPessoa: string;
  documento: string;
  telefone: string | null;
  email: string | null;
  ativo: boolean;
  criadoEm: Date;
};

function mapearFornecedor(linha: LinhaFornecedor): Fornecedor {
  return {
    id: linha.id,
    nome: linha.nome,
    tipoPessoa: linha.tipoPessoa as TipoPessoa,
    documento: linha.documento,
    ...(linha.telefone ? { telefone: linha.telefone } : {}),
    ...(linha.email ? { email: linha.email } : {}),
    ativo: linha.ativo,
    criadoEm: linha.criadoEm.toISOString(),
  };
}

/** Implementação do RepositorioFornecedores com PostgreSQL (Prisma). */
@Injectable()
export class RepositorioFornecedoresPrisma implements RepositorioFornecedores {
  constructor(private readonly prisma: PrismaService) {}

  async existeComDocumento(documento: string): Promise<boolean> {
    return (await this.prisma.cliente.fornecedor.count({ where: { documento } })) > 0;
  }

  async cadastrar(dados: DadosCadastroFornecedor): Promise<Fornecedor> {
    try {
      const criado = await this.prisma.cliente.fornecedor.create({
        data: {
          nome: dados.nome,
          tipoPessoa: dados.tipoPessoa,
          documento: dados.documento,
          telefone: dados.telefone ?? null,
          email: dados.email ?? null,
          ativo: true,
        },
      });
      return mapearFornecedor(criado);
    } catch (erro) {
      if (ehViolacaoUnicidadePrisma(erro)) {
        throw new ErroDocumentoJaCadastrado(dados.documento);
      }
      throw erro;
    }
  }

  async buscarPorId(id: string): Promise<Fornecedor | null> {
    const linha = await this.prisma.cliente.fornecedor.findUnique({
      where: { id },
    });
    return linha ? mapearFornecedor(linha) : null;
  }

  async alterar(id: string, dados: DadosAlteracaoFornecedor): Promise<Fornecedor> {
    const atualizado = await this.prisma.cliente.fornecedor.update({
      where: { id },
      data: {
        nome: dados.nome,
        telefone: dados.telefone ?? null,
        email: dados.email ?? null,
        ativo: dados.ativo,
      },
    });
    return mapearFornecedor(atualizado);
  }

  async listar(): Promise<Fornecedor[]> {
    const linhas = await this.prisma.cliente.fornecedor.findMany({
      orderBy: { nome: "asc" },
    });
    return linhas.map(mapearFornecedor);
  }

  async listarPedidosDoFornecedor(
    fornecedorId: string,
    obrasPermitidas?: readonly string[],
  ): Promise<ResumoPedidoFornecedor[]> {
    const pedidos = await this.prisma.cliente.pedido.findMany({
      where: {
        fornecedorId,
        ...(obrasPermitidas ? { obraCodigo: { in: [...obrasPermitidas] } } : {}),
      },
      include: { itens: true },
      orderBy: { dataEmissao: "desc" },
    });

    return pedidos.map((p) => {
      const valorTotalCentavos = p.itens.reduce(
        (soma, item) =>
          soma + totalItemCentavos(item.quantidade.toString(), item.precoUnitario.toString()),
        0,
      );

      return {
        id: p.id,
        codigo: p.codigo,
        obraId: p.obraCodigo,
        situacao: p.situacao,
        dataEmissao: paraIso(p.dataEmissao),
        prazoEntrega: paraIso(p.prazoEntrega),
        valorTotalCentavos,
      };
    });
  }
}
