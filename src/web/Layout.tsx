import { Link, Outlet } from "react-router";

export function Layout() {
  return (
    <>
      <nav>
        <Link to="/">Início</Link> · <Link to="/obras">Obras</Link>
        {/* cada módulo acrescenta seu link aqui */}
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  );
}

export function Inicio() {
  return <h1>Sistema Web de Gestão de Obras</h1>;
}
