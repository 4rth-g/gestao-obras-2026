import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioEtapas, TransacaoEtapas } from "../control/repositorio-etapas.ts";

@Injectable()
export class RepositorioEtapasPrisma implements RepositorioEtapas {
  constructor(private readonly prisma: PrismaService) {}

  transacionar<T>(operacao: (transacao: TransacaoEtapas) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const banco = this.prisma.executor;
      return operacao({
        existeNome: async (codigoObra, nomeNormalizado) =>
          (await banco.etapa.count({ where: { obraCodigo: codigoObra, nomeNormalizado } })) > 0,
        proximoSequencial: async (codigoObra) => {
          const sequencia = await banco.sequenciaEtapa.upsert({
            where: { obraCodigo: codigoObra },
            create: { obraCodigo: codigoObra, ultimo: 1 },
            update: { ultimo: { increment: 1 } },
          });
          return sequencia.ultimo;
        },
        inserir: async (codigoObra, etapa, nomeNormalizado) => {
          await banco.etapa.create({
            data: {
              ...etapa,
              obraCodigo: codigoObra,
              nomeNormalizado,
              descricao: etapa.descricao ?? null,
              inicioPlanejado: new Date(`${etapa.inicioPlanejado}T00:00:00Z`),
              terminoPlanejado: new Date(`${etapa.terminoPlanejado}T00:00:00Z`),
            },
          });
        },
        registrarHistorico: async (registro) => {
          await banco.historicoPlano.create({
            data: {
              id: registro.id,
              obraCodigo: registro.codigoObra,
              autorId: registro.autorId,
              instante: new Date(registro.instante),
              acao: "Etapa cadastrada",
              dados: { ...registro.etapa },
            },
          });
        },
        listar: async (codigoObra) => {
          const etapas = await banco.etapa.findMany({
            where: { obraCodigo: codigoObra },
            orderBy: [{ ordem: "asc" }, { codigo: "asc" }],
          });
          return etapas.map((etapa) => ({
            id: etapa.id,
            versao: etapa.versao,
            codigo: etapa.codigo,
            nome: etapa.nome,
            ...(etapa.descricao ? { descricao: etapa.descricao } : {}),
            ordem: etapa.ordem,
            peso: etapa.peso.toNumber(),
            inicioPlanejado: etapa.inicioPlanejado.toISOString().slice(0, 10),
            terminoPlanejado: etapa.terminoPlanejado.toISOString().slice(0, 10),
          }));
        },
      });
    });
  }
}
