import { beforeAll, describe, expect, it } from "@jest/globals";
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { AutenticacaoGuard } from "./autenticacao.guard.ts";
import { CHAVE_PERFIS } from "./decoradores.ts";

const opcoes = {
  emissor: "http://keycloak.teste/realms/gestao-obras",
  audiencia: "gestao-obras-api",
};
let chavePrivada: CryptoKey;
let guard: AutenticacaoGuard;

beforeAll(async () => {
  const par = await generateKeyPair("RS256");
  chavePrivada = par.privateKey;
  const publica = { ...(await exportJWK(par.publicKey)), kid: "teste", alg: "RS256" };
  guard = new AutenticacaoGuard(new Reflector(), createLocalJWKSet({ keys: [publica] }), opcoes);
});

function token(perfis: string[], audiencia = opcoes.audiencia) {
  return new SignJWT({ name: "Gabriel Gestor", realm_access: { roles: perfis } })
    .setProtectedHeader({ alg: "RS256", kid: "teste" })
    .setSubject("u-1")
    .setIssuer(opcoes.emissor)
    .setAudience(audiencia)
    .setExpirationTime("5m")
    .sign(chavePrivada);
}

/** Rota fictícia; `exigidos` simula @Perfis(...). */
function contexto(autorizacao?: string, exigidos?: string[]) {
  const rota = () => undefined;
  if (exigidos) Reflect.defineMetadata(CHAVE_PERFIS, exigidos, rota);
  const requisicao: Record<string, unknown> = {
    headers: autorizacao ? { authorization: autorizacao } : {},
  };
  const ctx = {
    getHandler: () => rota,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => requisicao }),
  } as unknown as ExecutionContext;
  return { ctx, requisicao };
}

describe("AutenticacaoGuard", () => {
  it("recusa requisição sem token (401)", async () => {
    await expect(guard.canActivate(contexto().ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("recusa token com audiência errada (401)", async () => {
    const { ctx } = contexto(`Bearer ${await token(["gestor"], "outra-api")}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("aceita token válido e anexa o usuário com os perfis da ERS", async () => {
    const { ctx, requisicao } = contexto(`Bearer ${await token(["gestor", "offline_access"])}`);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(requisicao.usuario).toEqual({
      id: "u-1",
      nome: "Gabriel Gestor",
      email: null,
      perfis: ["gestor"],
    });
  });

  it("recusa perfil sem permissão (403)", async () => {
    const { ctx } = contexto(`Bearer ${await token(["padrao"])}`, ["gestor", "administrador"]);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
