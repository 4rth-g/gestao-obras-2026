import Fastify from "fastify";
import { rotasObras } from "../obras/boundary/http/rotas-obras.ts";
import { repositorioObrasPg } from "../obras/infra/repositorio-obras-pg.ts";
import type { Banco } from "./banco.ts";

/** Monta a aplicação: cada módulo registra suas rotas aqui, recebendo seus repositórios. */
export function criarApp(banco: Banco) {
  const app = Fastify({ logger: true });

  app.get("/api/saude", async () => ({ situacao: "ok" }));

  rotasObras(app, repositorioObrasPg(banco));
  // rotasPlanejamento(app, ...), rotasCompras(app, ...) — cada módulo acrescenta a sua linha

  return app;
}
