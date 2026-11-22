import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { PrismaClient } from "./prisma/gerado/client.ts";

/** Dados fictícios de teste; usa usuários reais do realm local, sem outro mecanismo de login. */
const bancoUrl = process.env.DATABASE_URL;
const emissor = process.env.OIDC_EMISSOR;
const loopback = (url: string) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
if (
  process.env.PREPARAR_PLANEJAMENTO_LOCAL !== "sim" ||
  process.env.NODE_ENV === "production" ||
  !bancoUrl ||
  !emissor ||
  !loopback(bancoUrl) ||
  !loopback(emissor)
) {
  throw new Error(
    "Preparação exige PREPARAR_PLANEJAMENTO_LOCAL=sim, ambiente de desenvolvimento e banco/Keycloak locais.",
  );
}

async function identidadeLocal(username: string): Promise<string> {
  const resposta = await fetch(`${emissor}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: "gestao-obras-web",
      grant_type: "password",
      scope: "openid",
      username,
      password: "senha-dev",
    }),
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  if (!resposta.ok)
    throw new Error(`Falha no login local de ${username}. Confira o realm de desenvolvimento.`);
  const token = z.object({ access_token: z.string().min(1) }).parse(await resposta.json());
  const consulta = await fetch(`${emissor}/protocol/openid-connect/userinfo`, {
    headers: { authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  if (!consulta.ok)
    throw new Error(`Não foi possível consultar a identidade local de ${username}.`);
  return z.object({ sub: z.uuid() }).parse(await consulta.json()).sub;
}

// Nenhum token, senha ou identificador é impresso.
const gestorId = await identidadeLocal("gestor.dev");
const tecnicoId = await identidadeLocal("padrao.dev");
const banco = new PrismaClient({ adapter: new PrismaPg({ connectionString: bancoUrl }) });
try {
  await banco.$transaction(async (tx) => {
    for (const [codigo, nome, situacao] of [
      ["OBR-2026-001", "Obra de demonstração", "Em planejamento"],
      ["OBR-2026-002", "Obra encerrada de demonstração", "Concluída"],
    ] as const) {
      await tx.obra.upsert({
        where: { codigo },
        update: {},
        create: {
          codigo,
          nome,
          situacao,
          tipo: "residencial",
          cidade: "Aracaju",
          uf: "SE",
          inicioPrevisto: new Date("2026-11-01T00:00:00Z"),
          terminoPrevisto: new Date("2027-12-31T00:00:00Z"),
        },
      });
      await tx.$queryRaw`SELECT codigo FROM obra WHERE codigo = ${codigo} FOR UPDATE`;
      const obra = await tx.obra.findUniqueOrThrow({ where: { codigo } });
      if (
        obra.nome !== nome ||
        obra.situacao !== situacao ||
        obra.inicioPrevisto.toISOString().slice(0, 10) !== "2026-11-01" ||
        obra.terminoPrevisto.toISOString().slice(0, 10) !== "2027-12-31"
      ) {
        throw new Error(
          `O código ${codigo} já está em uso com dados diferentes; nenhum registro será sobrescrito.`,
        );
      }
      for (const [usuarioId, papel] of [
        [gestorId, "Gestor da obra"],
        [tecnicoId, "Responsável técnico"],
      ] as const) {
        if (
          !(await tx.vinculoObra.count({
            where: { obraCodigo: codigo, usuarioId, papel, revogadoEm: null },
          }))
        ) {
          await tx.vinculoObra.create({
            data: { id: randomUUID(), obraCodigo: codigo, usuarioId, papel },
          });
        }
      }
    }
  });
  console.log("Obras e vínculos fictícios preparados para os usuários locais do Keycloak.");
} finally {
  await banco.$disconnect();
}
