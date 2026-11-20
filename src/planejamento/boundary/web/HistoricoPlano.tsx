import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buscarHistorico } from "./cliente-historico.ts";
export function HistoricoPlano({ obra, usuarioId }: { obra: string; usuarioId: string }) {
  const cache = useQueryClient();
  const [cursores, setCursores] = useState<(string | undefined)[]>([undefined]);
  const antesDe = cursores.at(-1);
  const chave = ["planejamento", usuarioId, "historico", obra];
  const consulta = useQuery({
    queryKey: [...chave, antesDe ?? "inicio"],
    queryFn: () => buscarHistorico(obra, antesDe),
  });
  function atualizar() {
    setCursores([undefined]);
    void cache.invalidateQueries({ queryKey: chave });
  }
  return (
    <section aria-label="Histórico do plano">
      <h2>Operações registradas</h2>
      <p>
        Os registros são imutáveis. A consulta mostra os valores gravados na ocasião e não substitui
        o passado pelos dados atuais dos itens.
      </p>
      <button type="button" disabled={consulta.isFetching} onClick={atualizar}>
        Atualizar histórico
      </button>
      {consulta.isPending && <p role="status">Carregando histórico…</p>}
      {consulta.error ? (
        <p role="alert">
          {consulta.error.message}{" "}
          <button type="button" onClick={atualizar}>
            Tentar consultar histórico novamente
          </button>
        </p>
      ) : (
        consulta.data && (
          <>
            <p role="status">
              Página {cursores.length} · {consulta.data.registros.length} registro(s).
            </p>
            {consulta.data.registros.length === 0 ? (
              <p>Nenhuma operação registrada nesta página do histórico.</p>
            ) : (
              <ol className="pex-etapas">
                {consulta.data.registros.map((r) => (
                  <li key={r.id}>
                    <article aria-labelledby={`historico-${r.id}`}>
                      <h3 id={`historico-${r.id}`}>{r.acao}</h3>
                      <p>Item: {r.alvo}</p>
                      <p>Autor (identificador): {r.autorId}</p>
                      <p>
                        Data e hora: <time dateTime={r.instante}>{r.instante}</time>
                      </p>
                      {r.campos.length > 0 ? (
                        <table>
                          <caption>Valores da operação</caption>
                          <thead>
                            <tr>
                              <th scope="col">Campo</th>
                              <th scope="col">Antes</th>
                              <th scope="col">Depois</th>
                            </tr>
                          </thead>
                          <tbody>
                            {r.campos.map((c) => (
                              <tr key={c.nome}>
                                <th scope="row">{c.nome}</th>
                                <td>{c.antes}</td>
                                <td>{c.depois}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p>Nenhuma alteração de campo apresentada neste registro.</p>
                      )}
                      {r.dadosNaoApresentados && (
                        <p>
                          Este registro contém informações de formato anterior que não podem ser
                          apresentadas nesta tela. O registro original foi preservado.
                        </p>
                      )}
                    </article>
                  </li>
                ))}
              </ol>
            )}
            <nav aria-label="Páginas do histórico">
              <button
                type="button"
                disabled={cursores.length === 1 || consulta.isFetching}
                onClick={() => setCursores((c) => c.slice(0, -1))}
              >
                Voltar à página anterior
              </button>
              <button
                type="button"
                disabled={!consulta.data.proximaPagina || consulta.isFetching}
                onClick={() => {
                  const proxima = consulta.data?.proximaPagina;
                  if (proxima) setCursores((c) => [...c, proxima]);
                }}
              >
                Registros mais antigos
              </button>
            </nav>
          </>
        )
      )}
    </section>
  );
}
