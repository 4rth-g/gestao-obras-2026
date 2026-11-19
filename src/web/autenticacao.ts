import { User, WebStorageStateStore, type UserManagerSettings } from "oidc-client-ts";

// Login pelo Keycloak (OpenID Connect, fluxo Authorization Code + PKCE).
const emissor = import.meta.env?.VITE_OIDC_EMISSOR ?? "http://localhost:8080/realms/gestao-obras";
const cliente = import.meta.env?.VITE_OIDC_CLIENTE ?? "gestao-obras-web";

export const configuracaoOidc: UserManagerSettings & { onSigninCallback: () => void } = {
  authority: emissor,
  client_id: cliente,
  redirect_uri: `${window.location.origin}/`,
  post_logout_redirect_uri: `${window.location.origin}/`,
  scope: "openid profile email",
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
  // Remove ?code=...&state=... da barra de endereço depois do login.
  onSigninCallback: () => window.history.replaceState({}, document.title, window.location.pathname),
};

/** Token de acesso do usuário logado, para enviar à API (null se não houver login). */
export function obterToken(): string | null {
  const salvo = window.sessionStorage.getItem(`oidc.user:${emissor}:${cliente}`);
  return salvo ? User.fromStorageString(salvo).access_token : null;
}
