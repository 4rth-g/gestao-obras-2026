import { useAuth } from "react-oidc-context";
import { PERFIS_ACESSO, type PerfilAcesso } from "../../../compartilhado/usuario.ts";

/**
 * Perfis do usuário logado, lidos do token como o servidor faz (realm_access.roles).
 * Só decide o que a tela mostra: a autorização continua no servidor (Plano, cap. 5).
 */
export function usePerfis(): PerfilAcesso[] {
  const token = useAuth().user?.access_token;
  try {
    const carga = token?.split(".")[1]?.replaceAll("-", "+").replaceAll("_", "/") ?? "";
    const papeis: unknown = JSON.parse(atob(carga)).realm_access?.roles;
    return Array.isArray(papeis)
      ? papeis.filter((papel): papel is PerfilAcesso =>
          (PERFIS_ACESSO as readonly unknown[]).includes(papel),
        )
      : [];
  } catch {
    return []; // sem token legível: a tela mostra só o que não exige perfil
  }
}
