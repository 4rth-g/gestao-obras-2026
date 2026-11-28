import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import type { AlocacaoFinanceira } from "../../control/concluir-alocacao.ts";
export function ConclusoesAlocacao({ obra }: { obra: string }) {
  const [erro, Serro] = useState(""),
    [aviso, Saviso] = useState(""),
    [ocupado, Socupado] = useState(false);
  const base = `/api/pessoas/obras/${encodeURIComponent(obra)}/conclusoes`;
  const q = useQuery({
    queryKey: ["pessoas", "conclusoes", obra],
    enabled: !!obra,
    queryFn: async () => {
      const r = await requisitar(base);
      if (!r.ok) throw new Error();
      return r.json() as Promise<{ alocacoes: AlocacaoFinanceira[] }>;
    },
  });
  async function concluir(id: string) {
    Socupado(true);
    Serro("");
    Saviso("");
    try {
      const r = await requisitar(base + `/${id}`, { method: "POST" }),
        d = (await r.json()) as { tipo: string };
      if (!r.ok) {
        Serro(
          d.tipo === "PeriodoNaoConcluido"
            ? "A conclusão só é permitida a partir do dia seguinte ao término da alocação."
            : `Conclusão recusada: ${d.tipo}`,
        );
        return;
      }
      Saviso("Alocação concluída com custo realizado registrado.");
      await q.refetch();
    } catch {
      Serro("Falha de conexão. Tente novamente; a conclusão não será duplicada.");
    } finally {
      Socupado(false);
    }
  }
  if (!obra) return null;
  return (
    <section>
      <h2>Conclusão financeira das alocações</h2>
      {q.isError && <p role="alert">Não foi possível consultar conclusões.</p>}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      <ul>
        {q.data?.alocacoes.map((a) => (
          <li key={a.id}>
            {a.pessoaId} — {a.inicio} a {a.fim} — diária contratada R${" "}
            {(a.diariaCentavos / 100).toFixed(2)} —{" "}
            {a.concluida ? (
              "Concluída"
            ) : (
              <button disabled={ocupado} onClick={() => void concluir(a.id)}>
                Concluir alocação {a.id}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
