import type { FastifyInstance } from "fastify";
import { cadastrarObra } from "../../control/cadastrar-obra.ts";
import type { RepositorioObras } from "../../control/repositorio-obras.ts";

/** Fronteira HTTP do módulo Obras: traduz requisições em chamadas ao control. */
export function rotasObras(app: FastifyInstance, obras: RepositorioObras): void {
  app.get("/api/obras", async () => obras.listar());

  app.post("/api/obras", async (requisicao, resposta) => {
    const r = await cadastrarObra(obras, requisicao.body);
    switch (r.tipo) {
      case "Cadastrada":
        return resposta.code(201).send(r);
      case "CamposInvalidos":
        return resposta.code(400).send(r);
      case "NomeEmUso":
        return resposta.code(409).send(r);
      case "FalhaAoGravar":
        return resposta.code(500).send(r);
    }
  });
}
