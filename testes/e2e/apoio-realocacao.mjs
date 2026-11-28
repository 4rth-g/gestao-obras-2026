import process from "node:process";
// Exclusivo de teste: eventos sintéticos pela porta interna, sem endpoint público.
import "reflect-metadata";
import { readFileSync } from "node:fs";
import { NestFactory } from "@nestjs/core";
import { Global, Module } from "@nestjs/common";
import { ObrasModule } from "../../dist/api/obras/obras.module.js";
import { PlanejamentoModule } from "../../dist/api/planejamento/planejamento.module.js";
import { OrcamentoModule } from "../../dist/api/orcamento/orcamento.module.js";
import { PessoasModule } from "../../dist/api/pessoas/pessoas.module.js";
import { PrismaService } from "../../dist/api/servidor/prisma.service.js";
import { RECEBIMENTO_OCORRENCIAS_PESSOAS } from "../../dist/api/pessoas/api.js";
const p = JSON.parse(readFileSync(0, "utf8"));
class InfraTeste {}
Global()(InfraTeste);
Module({ providers: [PrismaService], exports: [PrismaService] })(InfraTeste);
class AppTeste {}
Module({ imports: [InfraTeste, ObrasModule, PlanejamentoModule, PessoasModule, OrcamentoModule] })(
  AppTeste,
);
const app = await NestFactory.createApplicationContext(AppTeste, {
  logger: false,
  abortOnError: false,
});
try {
  const prisma = app.get(PrismaService),
    porta = app.get(RECEBIMENTO_OCORRENCIAS_PESSOAS);
  const prepararOrigem = async () => {
    const e = p.evento;
    await prisma.executor.$queryRaw`SELECT codigo FROM obra WHERE codigo=${e.obra} FOR UPDATE`;
    if (!(await prisma.executor.ocorrencia.findUnique({ where: { id: e.ocorrenciaId } })))
      await prisma.executor.ocorrencia.create({
        data: {
          id: e.ocorrenciaId,
          codigo: e.chaveOrigem,
          obraCodigo: e.obra,
          atividadeId: e.atividadeId,
          categoria: "Mão de obra",
          gravidade: "Média",
          descricao: e.motivo,
          impactoDias: 0,
          impactoCusto: 0,
          indisponibilidadePessoal: true,
          autorId: p.usuario.id,
          chaveComando: e.ocorrenciaId,
          impressao: "0".repeat(64),
          dataReferencia: new Date("2026-11-26T00:00:00Z"),
        },
      });
  };
  const executar = () =>
    prisma.transacionar(async () => {
      await prepararOrigem();
      return porta.receber(p.usuario, p.evento);
    });
  let resultado;
  try {
    if (p.modo === "composicao") resultado = { composicao: "ok" };
    else if (p.modo === "fora") resultado = await porta.receber(p.usuario, p.evento);
    else if (p.modo === "concorrente") resultado = await Promise.all([executar(), executar()]);
    else if (p.modo === "rollback") {
      try {
        await prisma.transacionar(async () => {
          await prisma.executor.obra.update({
            where: { codigo: p.evento.obra },
            data: { nome: "Origem simulada para rollback" },
          });
          await prepararOrigem();
          await porta.receber(p.usuario, p.evento);
          throw new Error("Falha simulada da origem");
        });
      } catch (e) {
        if (e.message !== "Falha simulada da origem") throw e;
        resultado = { rollback: true };
      }
    } else resultado = await executar();
  } catch (e) {
    if (!p.aceitarErro) throw e;
    resultado = { erro: e.message, tipo: e.cause?.tipo };
  }
  process.stdout.write(JSON.stringify(resultado));
} finally {
  await app.close();
}
