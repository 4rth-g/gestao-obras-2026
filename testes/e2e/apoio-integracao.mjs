import process from "node:process";
// Adaptador exclusivo de teste: chama a porta interna sem criar endpoint de publicação.
import "reflect-metadata";
import { readFileSync } from "node:fs";
import { NestFactory } from "@nestjs/core";
import { Global, Module } from "@nestjs/common";
import { ObrasModule } from "../../dist/api/obras/obras.module.js";
import { PlanejamentoModule } from "../../dist/api/planejamento/planejamento.module.js";
import { PrismaService } from "../../dist/api/servidor/prisma.service.js";
import {
  RECEBIMENTO_CONTROLE_PLANEJAMENTO,
  CONSULTA_PLANEJAMENTO,
} from "../../dist/api/planejamento/api.js";
const p = JSON.parse(readFileSync(0, "utf8"));
// Monta os módulos reais com Prisma; não inicializa S3, que não participa deste contrato.
class InfraPrismaTeste {}
Global()(InfraPrismaTeste);
Module({ providers: [PrismaService], exports: [PrismaService] })(InfraPrismaTeste);
class AplicacaoIntegracaoTeste {}
Module({ imports: [InfraPrismaTeste, ObrasModule, PlanejamentoModule] })(AplicacaoIntegracaoTeste);
const app = await NestFactory.createApplicationContext(AplicacaoIntegracaoTeste, { logger: false });
try {
  const prisma = app.get(PrismaService),
    receptor = app.get(RECEBIMENTO_CONTROLE_PLANEJAMENTO),
    consulta = app.get(CONSULTA_PLANEJAMENTO);
  const executar = (e) =>
    prisma.transacionar(async () => {
      await receptor.preparar(p.usuario, e.obra);
      return receptor.receber(p.usuario, e);
    });
  let resultado;
  try {
    if (p.modo === "consulta")
      resultado = {
        plano: await consulta.consultarPlano(p.usuario, p.obra, p.linhaId),
        indicadores: await consulta.consultarIndicadores(p.usuario, p.obra),
      };
    else if (p.modo === "fora") resultado = await receptor.receber(p.usuario, p.evento);
    else if (p.modo === "concorrente")
      resultado = await Promise.all([executar(p.evento), executar(p.evento)]);
    else if (p.modo === "lote") {
      resultado = [];
      for (const e of p.eventos) resultado.push(await executar(e));
    } else if (p.modo === "rollback") {
      try {
        await prisma.transacionar(async () => {
          await receptor.preparar(p.usuario, p.evento.obra);
          await prisma.executor.obra.update({
            where: { codigo: p.evento.obra },
            data: { nome: "Origem que deve sofrer rollback" },
          });
          await receptor.receber(p.usuario, p.evento);
          throw new Error("Falha simulada após o recebimento");
        });
      } catch (e) {
        if (e.message !== "Falha simulada após o recebimento") throw e;
        resultado = { rollback: true };
      }
    } else resultado = await executar(p.evento);
  } catch (e) {
    if (!p.aceitarErro) throw e;
    resultado = { erro: e.message, tipo: e.cause?.tipo };
  }
  process.stdout.write(JSON.stringify(resultado));
} finally {
  await app.close();
}
