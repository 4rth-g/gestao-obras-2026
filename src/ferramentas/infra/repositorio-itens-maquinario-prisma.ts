import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { DadosCadastroItemMaquinario } from "../entity/esquema-item-maquinario.ts";
import type { RepositorioItensMaquinario } from "../control/repositorio-itens-maquinario.ts";
import { IdentificacaoDuplicadaError } from "../control/repositorio-itens-maquinario.ts";
import { ehErroIdentificacaoDuplicada } from "./erro-identificacao-prisma.ts";
import { deReais } from "../../compartilhado/dinheiro.ts";
import type {
  RepositorioAlteracaoItens,
  ItemParaAlteracao,
} from "../control/repositorio-alteracao-itens.ts";
import type { DadosAlteracaoItemMaquinario } from "../entity/esquema-alteracao-item-maquinario.ts";

// UC-FER-01 / RF-FER-01:
// Converter uma diária validada em centavos e depois em decimal exato para o banco.
function diariaParaDecimal(diaria: number | null | undefined): string | null {
  if (diaria == null) return null;

  const valorCentavos = deReais(diaria);

  const reais = Math.trunc(valorCentavos / 100);
  const centavosRestantes = String(valorCentavos % 100).padStart(2, "0");

  return `${reais}.${centavosRestantes}`;
}

@Injectable()
export class RepositorioItensMaquinarioPrisma
  implements RepositorioItensMaquinario, RepositorioAlteracaoItens
{
  constructor(private readonly prisma: PrismaService) {}

  async existeComIdentificacao(identificacao: string): Promise<boolean> {
    const total = await this.prisma.cliente.itemMaquinario.count({
      where: { identificacao },
    });

    return total > 0;
  }

  async cadastrar(dados: DadosCadastroItemMaquinario): Promise<string> {
    return this.prisma.cliente
      .$transaction(async (tx) => {
        const ano = new Date().getUTCFullYear();

        await tx.sequenciaCodigo.createMany({
          data: [
            {
              tipo: "FER",
              ano,
              proximoNumero: 1,
            },
          ],
          skipDuplicates: true,
        });

        const sequencia = await tx.sequenciaCodigo.update({
          where: {
            tipo_ano: { tipo: "FER", ano },
          },
          data: {
            proximoNumero: { increment: 1 },
          },
          select: { proximoNumero: true },
        });

        const numero = sequencia.proximoNumero - 1;
        const codigo = `FER-${ano}-${String(numero).padStart(5, "0")}`;

        const item = await tx.itemMaquinario.create({
          data: {
            codigo,
            descricao: dados.descricao,
            categoria: dados.categoria,
            tipo: dados.tipo,
            origem: dados.origem,
            identificacao: dados.identificacao ?? null,
            diaria: diariaParaDecimal(dados.diaria),
            ativo: true,

            // UC-FER-01 / RF-FER-01 — Acordo FER-COM:
            // Guardar o vínculo do item locado com ItemPedido.
            itemPedidoId: dados.itemPedidoId ?? null,
          },
          select: { id: true },
        });

        return item.id;
      })
      .catch((erro: unknown) => {
        if (ehErroIdentificacaoDuplicada(erro)) {
          throw new IdentificacaoDuplicadaError();
        }

        throw erro;
      });
  }
  // UC-FER-01 / RF-FER-01 — Consultar item antes da alteração.
  async buscarPorId(id: string): Promise<ItemParaAlteracao | null> {
    return this.prisma.cliente.itemMaquinario.findUnique({
      where: { id },
      select: {
        tipo: true,
        origem: true,
        identificacao: true,
        itemPedidoId: true,
      },
    });
  }

  // UC-FER-01 / RF-FER-01 — Preservar identificação única.
  async identificacaoEmOutroItem(identificacao: string, id: string): Promise<boolean> {
    const total = await this.prisma.cliente.itemMaquinario.count({
      where: {
        identificacao,
        id: { not: id },
      },
    });

    return total > 0;
  }

  // UC-FER-01 / RF-FER-01 — Atualizar campos permitidos.
  async alterar(id: string, dados: DadosAlteracaoItemMaquinario): Promise<void> {
    try {
      await this.prisma.cliente.itemMaquinario.update({
        where: { id },
        data: {
          descricao: dados.descricao,
          categoria: dados.categoria,
          identificacao: dados.identificacao,
          diaria: diariaParaDecimal(dados.diaria),
          ativo: dados.ativo,
        },
      });
    } catch (erro) {
      if (ehErroIdentificacaoDuplicada(erro)) {
        throw new IdentificacaoDuplicadaError();
      }

      throw erro;
    }
  }
}
