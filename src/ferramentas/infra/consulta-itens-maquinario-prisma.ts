import { Injectable } from "@nestjs/common";
import { centavos } from "../../compartilhado/dinheiro.ts";
import { PrismaService } from "../../servidor/prisma.service.ts";

import type {
  FiltrosListagemItens,
  ItemResumoMaquinario,
} from "../entity/esquema-listagem-itens.ts";

import type { ConsultaItensMaquinario } from "../control/repositorio-listagem-itens.ts";

// UC-FER-01 / T-FER-1:
// Converter Decimal(18,2) em centavos sem usar float.
function decimalParaCentavos(valor: { toString(): string } | null): number | null {
  if (valor === null) return null;

  const partes = /^(\d+)(?:\.(\d{1,2}))?$/.exec(valor.toString());

  if (!partes) {
    throw new RangeError("Diária armazenada inválida");
  }

  const reais = Number(partes[1]);
  const fracao = (partes[2] ?? "").padEnd(2, "0");

  return centavos(reais * 100 + Number(fracao));
}

@Injectable()
export class ConsultaItensMaquinarioPrisma implements ConsultaItensMaquinario {
  constructor(private readonly prisma: PrismaService) {}

  // UC-FER-01 / T-FER-1:
  // Consultar itens com filtros opcionais.
  async listar(filtros: FiltrosListagemItens): Promise<ItemResumoMaquinario[]> {
    const registros = await this.prisma.cliente.itemMaquinario.findMany({
      where: {
        ...(filtros.tipo ? { tipo: filtros.tipo } : {}),
        ...(filtros.categoria ? { categoria: filtros.categoria } : {}),
      },
      orderBy: { codigo: "asc" },
      select: {
        id: true,
        codigo: true,
        descricao: true,
        categoria: true,
        tipo: true,
        origem: true,
        identificacao: true,
        diaria: true,
        ativo: true,
      },
    });

    return registros.map((item) => ({
      id: item.id,
      codigo: item.codigo,
      descricao: item.descricao,
      categoria: item.categoria,
      tipo: item.tipo,
      origem: item.origem,
      identificacao: item.identificacao,
      diariaCentavos: decimalParaCentavos(item.diaria),
      ativo: item.ativo,
    }));
  }
}
