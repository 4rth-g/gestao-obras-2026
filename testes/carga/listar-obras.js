// Teste de carga com k6 (Plano de Projeto, cap. 5). Rodar: pnpm test:carga
// Meta de referência da P2: listagem em até 3 s para 90% das requisições.
import http from "k6/http";
import { check, sleep } from "k6";

const API = __ENV.API ?? "http://localhost:3000";
const EMISSOR = __ENV.OIDC_EMISSOR ?? "http://localhost:8080/realms/gestao-obras";

export const options = {
  vus: 20,
  duration: "30s",
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(90)<3000"],
  },
};

/** Obtém um token do usuário de teste (concessão por senha, habilitada só no realm de desenvolvimento). */
export function setup() {
  const resposta = http.post(`${EMISSOR}/protocol/openid-connect/token`, {
    grant_type: "password",
    client_id: "gestao-obras-web",
    username: "gestor.dev",
    password: "senha-dev",
  });
  check(resposta, { "login no Keycloak": (r) => r.status === 200 });
  return { token: resposta.json("access_token") };
}

export default function (dados) {
  const resposta = http.get(`${API}/api/obras`, {
    headers: { authorization: `Bearer ${dados.token}` },
  });
  check(resposta, { "listagem 200": (r) => r.status === 200 });
  sleep(1);
}
