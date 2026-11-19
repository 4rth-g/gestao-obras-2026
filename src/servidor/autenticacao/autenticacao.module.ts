import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { createRemoteJWKSet } from "jose";
import { lerAmbiente } from "../config.ts";
import {
  AutenticacaoGuard,
  CHAVES_OIDC,
  OPCOES_OIDC,
  type OpcoesOidc,
} from "./autenticacao.guard.ts";

/** Liga o guard de autenticação a todas as rotas da API, com as chaves públicas do Keycloak. */
@Module({
  providers: [
    {
      provide: OPCOES_OIDC,
      useFactory: (): OpcoesOidc => ({
        emissor: lerAmbiente().OIDC_EMISSOR,
        audiencia: lerAmbiente().OIDC_AUDIENCIA,
      }),
    },
    {
      provide: CHAVES_OIDC,
      useFactory: (opcoes: OpcoesOidc) =>
        createRemoteJWKSet(new URL(`${opcoes.emissor}/protocol/openid-connect/certs`)),
      inject: [OPCOES_OIDC],
    },
    { provide: APP_GUARD, useClass: AutenticacaoGuard },
  ],
})
export class AutenticacaoModule {}
