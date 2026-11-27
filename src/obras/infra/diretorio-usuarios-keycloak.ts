import { Injectable } from "@nestjs/common";
import { PERFIS_ACESSO, type PerfilAcesso } from "../../compartilhado/usuario.ts";
import { lerAmbiente } from "../../servidor/config.ts";
import type { DiretorioUsuarios, UsuarioDiretorio } from "../control/diretorio-usuarios.ts";

/** Limite de cada chamada ao Keycloak; estourado, a operação segue as regras de indisponibilidade. */
const LIMITE_MS = 5000;

type UsuarioKeycloak = {
  id: string;
  username: string;
  firstName?: string;
  lastName?: string;
  enabled: boolean;
};

/**
 * Diretório de usuários pela API de administração do Keycloak, com a conta de serviço
 * gestao-obras-servidor (só leitura: papel view-users e escopo kc-admin-api, exigido a
 * partir do Keycloak 26.8.2).
 */
@Injectable()
export class DiretorioUsuariosKeycloak implements DiretorioUsuarios {
  private readonly emissor = lerAmbiente().OIDC_EMISSOR; // http://host/realms/gestao-obras
  private token: { valor: string; expiraEm: number } | undefined;

  async buscar(texto: string): Promise<UsuarioDiretorio[]> {
    const usuarios = await this.consultar<UsuarioKeycloak[]>(
      `/users?search=${encodeURIComponent(texto)}&max=10&briefRepresentation=true`,
    );
    const pessoas = usuarios.filter((usuario) => !usuario.username.startsWith("service-account-"));
    return Promise.all(pessoas.map((usuario) => this.paraUsuarioDiretorio(usuario)));
  }

  async obter(usuarioId: string): Promise<UsuarioDiretorio | undefined> {
    const usuario = await this.consultar<UsuarioKeycloak | undefined>(
      `/users/${encodeURIComponent(usuarioId)}`,
    );
    return usuario && this.paraUsuarioDiretorio(usuario);
  }

  private async paraUsuarioDiretorio(usuario: UsuarioKeycloak): Promise<UsuarioDiretorio> {
    const papeis = await this.consultar<{ name: string }[]>(
      `/users/${usuario.id}/role-mappings/realm/composite`,
    );
    const nome = [usuario.firstName, usuario.lastName].filter(Boolean).join(" ");
    return {
      id: usuario.id,
      nome: nome || usuario.username,
      ativo: usuario.enabled,
      perfis: papeis
        .map((papel) => papel.name)
        .filter((nomePapel): nomePapel is PerfilAcesso =>
          (PERFIS_ACESSO as readonly string[]).includes(nomePapel),
        ),
    };
  }

  /** GET na API de administração do realm; 404 vira undefined. */
  private async consultar<T>(caminho: string): Promise<T> {
    const api = this.emissor.replace("/realms/", "/admin/realms/");
    const resposta = await fetch(`${api}${caminho}`, {
      headers: { authorization: `Bearer ${await this.obterToken()}` },
      signal: AbortSignal.timeout(LIMITE_MS),
    });
    if (resposta.status === 404) return undefined as T;
    if (!resposta.ok) throw new Error(`Keycloak respondeu ${resposta.status} em ${caminho}`);
    return (await resposta.json()) as T;
  }

  private async obterToken(): Promise<string> {
    if (this.token && this.token.expiraEm > Date.now()) return this.token.valor;
    const { KEYCLOAK_CLIENTE_SERVIDOR, KEYCLOAK_SEGREDO_SERVIDOR } = lerAmbiente();
    const resposta = await fetch(`${this.emissor}/protocol/openid-connect/token`, {
      method: "POST",
      signal: AbortSignal.timeout(LIMITE_MS),
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: KEYCLOAK_CLIENTE_SERVIDOR,
        client_secret: KEYCLOAK_SEGREDO_SERVIDOR,
      }),
    });
    if (!resposta.ok)
      throw new Error(`Conta de serviço recusada pelo Keycloak (${resposta.status})`);
    const corpo = (await resposta.json()) as { access_token: string; expires_in: number };
    this.token = {
      valor: corpo.access_token,
      expiraEm: Date.now() + (corpo.expires_in - 10) * 1000,
    };
    return this.token.valor;
  }
}
