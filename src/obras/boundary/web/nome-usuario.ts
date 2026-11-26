import { useAuth } from "react-oidc-context";

/**
 * Nome para exibir um usuário guardado só pelo id do Keycloak. Por enquanto o nome só é
 * conhecido quando o usuário é o próprio logado; os demais aparecem pelo id.
 */
export function useNomeUsuario(): (usuarioId: string | null) => string {
  const perfil = useAuth().user?.profile;
  return (usuarioId) => {
    if (usuarioId === null) return "—";
    if (usuarioId === perfil?.sub) return perfil.name ?? usuarioId;
    return usuarioId;
  };
}
