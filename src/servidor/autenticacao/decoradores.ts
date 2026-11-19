import { createParamDecorator, SetMetadata, type ExecutionContext } from "@nestjs/common";
import type { PerfilAcesso, UsuarioAutenticado } from "../../compartilhado/usuario.ts";

export const CHAVE_PUBLICO = "rota-publica";
export const CHAVE_PERFIS = "perfis-exigidos";

/** Libera a rota sem login (ex.: verificação de saúde). Por padrão, toda rota exige login. */
export const Publico = () => SetMetadata(CHAVE_PUBLICO, true);

/** Exige um dos perfis de acesso da ERS. Ex.: @Perfis("gestor", "administrador"). */
export const Perfis = (...perfis: PerfilAcesso[]) => SetMetadata(CHAVE_PERFIS, perfis);

/** Injeta o usuário autenticado no parâmetro do método do controller. */
export const UsuarioAtual = createParamDecorator(
  (_dado: unknown, contexto: ExecutionContext): UsuarioAutenticado =>
    contexto.switchToHttp().getRequest<{ usuario: UsuarioAutenticado }>().usuario,
);
