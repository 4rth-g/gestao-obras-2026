import { Suspense, useEffect } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "react-oidc-context";
import "./layout.css";

/** Telas do menu do topo, agrupadas pelos módulos da ERS. Cada módulo acrescenta a sua rota no seu grupo. */
const MODULOS: readonly { modulo: string; telas: readonly (readonly [string, string])[] }[] = [
  { modulo: "Obras e Projetos", telas: [["/obras", "Obras"]] },
  {
    modulo: "Planejamento e Execução",
    telas: [
      ["/planejamento", "Planejamento"],
      ["/marcos", "Marcos"],
      ["/dependencias", "Dependências"],
      ["/linhas-base", "Linhas de base"],
      ["/execucao", "Execução"],
      ["/historico", "Histórico"],
    ],
  },
  {
    modulo: "Orçamento e Custos",
    telas: [
      ["/orcamento", "Orçamento"],
      ["/panorama-financeiro", "Panorama financeiro"],
      ["/estornos", "Livro-razão e estornos"],
    ],
  },
  {
    modulo: "Materiais e Estoque",
    telas: [
      ["/materiais", "Materiais"],
      ["/inventario", "Estoque e inventário"],
      ["/catalogo-materiais", "Catálogo de materiais"],
      ["/reservas-material", "Reservas de materiais"],
    ],
  },
  {
    modulo: "Compras e Fornecedores",
    telas: [
      ["/fornecedores", "Fornecedores"],
      ["/pedidos", "Pedidos"],
    ],
  },
  {
    modulo: "Ferramentas e Maquinário",
    telas: [
      ["/ferramentas", "Ferramentas e Maquinário"],
      ["/agenda-maquinario", "Agenda de maquinário"],
    ],
  },
  {
    modulo: "Pessoas e Equipes",
    telas: [
      ["/pessoas", "Pessoas e Equipes"],
      ["/alocacoes", "Alocações"],
    ],
  },
  {
    modulo: "Controle Operacional",
    telas: [
      ["/controle", "Controle"],
      ["/medicoes", "Medições"],
      ["/ocorrencias", "Ocorrências"],
    ],
  },
];

/** Título da aba: o nome da tela atual (o da rota mais específica do menu) e o do sistema. */
function tituloDaTela(caminho: string): string {
  const tela = MODULOS.flatMap(({ telas }) => telas).find(
    ([rota]) => caminho === rota || caminho.startsWith(`${rota}/`),
  );
  return tela ? `${tela[1]} · Gestão de Obras` : "Gestão de Obras";
}

/** Casca das telas: exige login (Keycloak) antes de mostrar qualquer módulo. */
export function Layout() {
  const auth = useAuth();
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = tituloDaTela(pathname);
  }, [pathname]);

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
        <p className="topo-usuario">
          {auth.user?.profile.name}{" "}
          <button type="button" onClick={() => void auth.signoutRedirect()}>
            Sair
          </button>
        </p>
      </header>
      <div className="corpo">
        <nav aria-label="Módulos" className="lateral">
          {MODULOS.map(({ modulo, telas }) => (
            <div key={modulo} role="group" aria-label={modulo} className="lateral-grupo">
              <span className="lateral-grupo-rotulo" aria-hidden="true">
                {modulo}
              </span>
              {telas.map(([rota, rotulo]) => (
                <NavLink key={rota} to={rota}>
                  {rotulo}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <main className="conteudo">
          <Suspense fallback={<p role="status">Carregando página…</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </>
  );
}

export function Inicio() {
  return (
    <section className="inicio">
      <h1>Sistema Web de Gestão de Obras</h1>
      <p>Escolha uma tela no menu ao lado.</p>
    </section>
  );
}
