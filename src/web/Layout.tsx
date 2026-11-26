import { Suspense } from "react";
import { NavLink, Outlet } from "react-router";
import { useAuth } from "react-oidc-context";
import "./layout.css";

/** Telas no menu do topo. Cada módulo acrescenta aqui uma linha com a sua rota. */
const TELAS = [
  { rota: "/obras", rotulo: "Obras" },
  { rota: "/planejamento", rotulo: "Planejamento" },
  { rota: "/marcos", rotulo: "Marcos" },
  { rota: "/dependencias", rotulo: "Dependências" },
  { rota: "/linhas-base", rotulo: "Linhas de base" },
  { rota: "/execucao", rotulo: "Execução" },
  { rota: "/historico", rotulo: "Histórico" },
  { rota: "/ferramentas", rotulo: "Ferramentas e Maquinário" },
  { rota: "/orcamento", rotulo: "Orçamento" },
  { rota: "/materiais", rotulo: "Materiais" },
];

/** Casca das telas: exige login (Keycloak) antes de mostrar qualquer módulo. */
export function Layout() {
  const auth = useAuth();

  if (auth.isLoading) return <p>Carregando…</p>;
  if (auth.error) return <p role="alert">Falha no login: {auth.error.message}</p>;
  if (!auth.isAuthenticated) {
    return (
      <main className="inicio">
        <h1>Sistema Web de Gestão de Obras</h1>
        <button type="button" onClick={() => void auth.signinRedirect()}>
          Entrar
        </button>
      </main>
    );
  }

  return (
    <>
      <header className="topo">
        <NavLink to="/" className="topo-sistema">
          Início
        </NavLink>
        <nav aria-label="Módulos">
          {TELAS.map((tela) => (
            <NavLink key={tela.rota} to={tela.rota}>
              {tela.rotulo}
            </NavLink>
          ))}
        </nav>
        <p className="topo-usuario">
          {auth.user?.profile.name}{" "}
          <button type="button" onClick={() => void auth.signoutRedirect()}>
            Sair
          </button>
        </p>
      </header>
      <main>
        <Suspense fallback={<p role="status">Carregando página…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </>
  );
}

export function Inicio() {
  return (
    <section className="inicio">
      <h1>Sistema Web de Gestão de Obras</h1>
      <p>Escolha uma tela no menu acima.</p>
    </section>
  );
}
