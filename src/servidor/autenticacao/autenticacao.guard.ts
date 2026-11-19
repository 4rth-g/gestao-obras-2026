import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import {
  PERFIS_ACESSO,
  type PerfilAcesso,
  type UsuarioAutenticado,
} from "../../compartilhado/usuario.ts";
import { CHAVE_PERFIS, CHAVE_PUBLICO } from "./decoradores.ts";

export const CHAVES_OIDC = Symbol("ChavesOidc");
export const OPCOES_OIDC = Symbol("OpcoesOidc");
export type OpcoesOidc = { emissor: string; audiencia: string };

type RequisicaoHttp = {
  headers: Record<string, string | string[] | undefined>;
  usuario?: UsuarioAutenticado;
};
type TokenKeycloak = JWTPayload & {
  name?: string;
  preferred_username?: string;
  email?: string;
  realm_access?: { roles?: string[] };
};

/**
 * Valida o token do Keycloak (OIDC) em toda requisição, exceto nas rotas @Publico(),
 * e confere os perfis exigidos por @Perfis(...). A autorização é sempre no backend (Plano, cap. 5).
 */
@Injectable()
export class AutenticacaoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(CHAVES_OIDC) private readonly chaves: JWTVerifyGetKey,
    @Inject(OPCOES_OIDC) private readonly opcoes: OpcoesOidc,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const alvos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, alvos)) return true;

    const requisicao = contexto.switchToHttp().getRequest<RequisicaoHttp>();
    const cabecalho = requisicao.headers.authorization;
    const token =
      typeof cabecalho === "string" && cabecalho.startsWith("Bearer ") ? cabecalho.slice(7) : null;
    if (!token) throw new UnauthorizedException("Faça login para continuar.");

    let dados: TokenKeycloak;
    try {
      ({ payload: dados } = await jwtVerify<TokenKeycloak>(token, this.chaves, {
        issuer: this.opcoes.emissor,
        audience: this.opcoes.audiencia,
      }));
    } catch {
      throw new UnauthorizedException("Sessão inválida ou expirada. Faça login de novo.");
    }

    const usuario: UsuarioAutenticado = {
      id: dados.sub ?? "",
      nome: dados.name ?? dados.preferred_username ?? "",
      email: dados.email ?? null,
      perfis: (dados.realm_access?.roles ?? []).filter((p): p is PerfilAcesso =>
        (PERFIS_ACESSO as readonly string[]).includes(p),
      ),
    };
    requisicao.usuario = usuario;

    const exigidos = this.reflector.getAllAndOverride<PerfilAcesso[]>(CHAVE_PERFIS, alvos);
    if (exigidos?.length && !exigidos.some((p) => usuario.perfis.includes(p))) {
      throw new ForbiddenException("Seu perfil de acesso não permite esta operação.");
    }
    return true;
  }
}
