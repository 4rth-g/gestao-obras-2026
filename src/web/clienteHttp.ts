import { obterToken } from "./autenticacao.ts";

/** fetch para a API com o token do usuário logado no cabeçalho Authorization. */
export function requisitar(caminho: string, opcoes: RequestInit = {}): Promise<Response> {
  const cabecalhos = new Headers(opcoes.headers);
  const token = obterToken();
  if (token) cabecalhos.set("authorization", `Bearer ${token}`);
  return fetch(caminho, { ...opcoes, headers: cabecalhos });
}
