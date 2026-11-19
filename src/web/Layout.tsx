import { Link, Outlet } from "react-router";
import { useAuth } from "react-oidc-context";

/** Casca das telas: exige login (Keycloak) antes de mostrar qualquer módulo. */
export function Layout() {
  const auth = useAuth();

  if (auth.isLoading) return <p>Carregando…</p>;
  if (auth.error) return <p role="alert">Falha no login: {auth.error.message}</p>;
  if (!auth.isAuthenticated) {
    return (
      <main>
        <h1>Sistema Web de Gestão de Obras</h1>
        <button type="button" onClick={() => void auth.signinRedirect()}>
          Entrar
        </button>
      </main>
    );
  }

  return (
    <>
      <header>
        <nav aria-label="Módulos">
          <Link to="/">Início</Link> · <Link to="/obras">Obras</Link>
          {/* cada módulo acrescenta seu link aqui */}
        </nav>
        <p>
          {auth.user?.profile.name}{" "}
          <button type="button" onClick={() => void auth.signoutRedirect()}>
            Sair
          </button>
        </p>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}

export function Inicio() {
  return <h1>Sistema Web de Gestão de Obras</h1>;
}
