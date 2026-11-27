import type { PerfilAcesso } from "../../compartilhado/usuario.ts";

/** Usuário como o diretório de identidade (Keycloak) o descreve: o Usuario da figura 1 da P2. */
export type UsuarioDiretorio = {
  id: string;
  nome: string;
  ativo: boolean; // conta habilitada: estaAtivo() na P2 (RF-OBR-29, RF-OBR-35)
  perfis: PerfilAcesso[];
};

/** Token de injeção (NestJS) da implementação do diretório. */
export const DIRETORIO_USUARIOS = Symbol("DiretorioUsuarios");

/** Consulta de usuários; a implementação real fica em infra/ (Keycloak). */
export interface DiretorioUsuarios {
  buscar(texto: string): Promise<UsuarioDiretorio[]>;
  obter(usuarioId: string): Promise<UsuarioDiretorio | undefined>;
}
