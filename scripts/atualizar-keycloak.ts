// Acrescenta ao Keycloak de desenvolvimento JÁ EXISTENTE a conta de serviço gestao-obras-servidor
// (vínculos de Obras), sem recriar o container e sem mexer nos usuários: os ids continuam os
// mesmos, e as obras, vínculos e históricos gravados com eles continuam válidos.
// Instalação nova não precisa disto: o realm em infra/keycloak já traz a conta.
// Uso: pnpm keycloak:atualizar   (pode rodar mais de uma vez)

export {}; // módulo ES: permite await no topo

const emissor = process.env.OIDC_EMISSOR ?? "http://localhost:8080/realms/gestao-obras";
const [servidor, realm] = emissor.split("/realms/");
const api = `${servidor}/admin/realms/${realm}`;
const CLIENTE = "gestao-obras-servidor";

// Administrador do Keycloak de desenvolvimento (KC_BOOTSTRAP_ADMIN_* do docker-compose.yml).
const login = await fetch(`${servidor}/realms/master/protocol/openid-connect/token`, {
  method: "POST",
  body: new URLSearchParams({
    grant_type: "password",
    client_id: "admin-cli",
    username: process.env.KEYCLOAK_ADMIN_USUARIO ?? "admin",
    password: process.env.KEYCLOAK_ADMIN_SENHA ?? "admin",
  }),
});
if (!login.ok) throw new Error(`Login no Keycloak falhou (${login.status}). Ele está rodando?`);
const { access_token: token } = (await login.json()) as { access_token: string };

async function chamar<T>(caminho: string, metodo = "GET", corpo?: unknown): Promise<T> {
  const resposta = await fetch(`${api}${caminho}`, {
    method: metodo,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  });
  if (!resposta.ok) throw new Error(`${metodo} ${caminho}: ${resposta.status}`);
  const texto = await resposta.text();
  return (texto ? JSON.parse(texto) : undefined) as T;
}

type Item = { id: string; name?: string; clientId?: string };

// 1. Cliente confidencial com conta de serviço (cria só se ainda não existir).
let [cliente] = await chamar<Item[]>(`/clients?clientId=${CLIENTE}`);
if (!cliente) {
  await chamar("/clients", "POST", {
    clientId: CLIENTE,
    name: "Servidor: leitura de usuários para os vínculos de Obras",
    publicClient: false,
    secret: "segredo-servidor-dev",
    serviceAccountsEnabled: true,
    standardFlowEnabled: false,
    directAccessGrantsEnabled: false,
  });
  [cliente] = await chamar<Item[]>(`/clients?clientId=${CLIENTE}`);
  console.log(`Cliente ${CLIENTE} criado.`);
}

// 2. Escopo kc-admin-api, exigido pela API de administração a partir do Keycloak 26.8.2.
const escopo = (await chamar<Item[]>("/client-scopes")).find(
  (item) => item.name === "kc-admin-api",
);
if (!escopo)
  throw new Error("Escopo kc-admin-api não encontrado: o Keycloak é anterior ao 26.8.2?");
await chamar(`/clients/${cliente!.id}/default-client-scopes/${escopo.id}`, "PUT");

// 3. Só leitura de usuários: papel view-users do cliente realm-management.
const contaDeServico = await chamar<Item>(`/clients/${cliente!.id}/service-account-user`);
const [gestaoDoRealm] = await chamar<Item[]>("/clients?clientId=realm-management");
const papel = await chamar<Item>(`/clients/${gestaoDoRealm!.id}/roles/view-users`);
await chamar(`/users/${contaDeServico.id}/role-mappings/clients/${gestaoDoRealm!.id}`, "POST", [
  papel,
]);

console.log(`Pronto: ${CLIENTE} com kc-admin-api e view-users. Usuários não foram alterados.`);
