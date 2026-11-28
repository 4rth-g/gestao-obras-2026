import { dataDeHoje } from "../../compartilhado/data.ts";
import { Injectable } from "@nestjs/common";
import { Prisma } from "../../servidor/prisma/gerado/client.ts";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  RepositorioDisponibilidadeMateriais,
  ReservaDisponibilidadeMaterial,
} from "../control/fonte-disponibilidade.ts";
@Injectable()
export class DisponibilidadeMateriaisPrisma implements RepositorioDisponibilidadeMateriais {
  constructor(private readonly prisma: PrismaService) {}
  async consultar(obra: string, atividades: readonly string[], sinal: AbortSignal) {
    sinal.throwIfAborted();
    if (!atividades.length) return [];
    return this.prisma.cliente.$transaction(
      async (db) => {
        sinal.throwIfAborted();
        await db.$executeRaw`SET TRANSACTION READ ONLY`;
        await db.$executeRaw`SET LOCAL statement_timeout = '1800ms'`;
        const rows = await db.$queryRaw<ReservaDisponibilidadeMaterial[]>(Prisma.sql`
    SELECT r.id::text,r.atividade_id::text AS "atividadeId",d.id::text AS "depositoId",d.nome AS "depositoNome",d.ativo AS "depositoAtivo",
     m.id::text AS "materialId",m.descricao_padronizada AS "materialNome",m.situacao='Ativa' AS "materialAtivo",
     (r.quantidade_reservada-r.quantidade_atendida)::text AS restante,r.validade::text AS validade,
     COALESCE(dm.saldo_fisico,0)::text AS fisico,
     COALESCE((SELECT SUM(x.quantidade_reservada-x.quantidade_atendida) FROM reserva_material x
      WHERE x.deposito_id=r.deposito_id AND x.material_id=r.material_id
       AND x.situacao IN ('Ativa','Parcialmente atendida') AND x.validade>=${dataDeHoje()}::date),0)::text AS "totalReservado"
    FROM reserva_material r JOIN deposito d ON d.id=r.deposito_id AND d.obra_codigo=r.obra_codigo
     JOIN material m ON m.id=r.material_id
     LEFT JOIN deposito_material dm ON dm.deposito_id=d.id AND dm.material_id=m.id
    WHERE r.obra_codigo=${obra} AND r.atividade_id::text IN (${Prisma.join([...atividades])})
     AND r.situacao IN ('Ativa','Parcialmente atendida','Expirada') AND r.quantidade_reservada>r.quantidade_atendida
    ORDER BY r.id`);
        sinal.throwIfAborted();
        return rows;
      },
      { timeout: 2000, maxWait: 2000 },
    );
  }
}
