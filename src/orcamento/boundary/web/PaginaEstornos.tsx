import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import type { CustoParaEstorno } from "../../control/estornar-custo.ts";
async function consultar<T>(url: string) {
  const r = await requisitar(url);
  if (!r.ok) throw new Error("Consulta recusada ou indisponível");
  return r.json() as Promise<T>;
}
const reais = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
function lerCentavos(texto: string) {
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (!m) return undefined;
  const n = Number(BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0")));
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}
export function PaginaEstornos() {
  const cliente = useQueryClient();
  const [obra, setObra] = useState(""),
    [custo, setCusto] = useState(""),
    [valor, setValor] = useState(""),
    [justificativa, setJustificativa] = useState("");
  const [chave, setChave] = useState(() => crypto.randomUUID()),
    [ocupado, setOcupado] = useState(false),
    [erro, setErro] = useState(""),
    [aviso, setAviso] = useState("");
  const [errosCampos, setErrosCampos] = useState<Record<string, string>>({});
  const obras = useQuery({
    queryKey: ["obras"],
    queryFn: () => consultar<{ codigo: string; nome: string }[]>("/api/obras"),
  });
  const base = `/api/obras/${encodeURIComponent(obra)}/orcamento/custos`;
  const livro = useQuery({
    queryKey: ["livro-custos", obra],
    enabled: Boolean(obra),
    queryFn: () => consultar<{ custos: CustoParaEstorno[]; podeEstornar: boolean }>(base),
  });
  function alterar(setter: (s: string) => void, texto: string) {
    setter(texto);
    setChave(crypto.randomUUID());
    setErrosCampos({});
  }
  async function confirmar() {
    const valorCentavos = lerCentavos(valor);
    setErrosCampos({});
    if (!valorCentavos) {
      setErro("Informe valor positivo com até duas casas decimais.");
      return;
    }
    if (!justificativa.trim()) {
      setErrosCampos({ justificativa: "Informe a justificativa do estorno." });
      return;
    }
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const r = await requisitar(`${base}/${encodeURIComponent(custo)}/estornos`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chaveComando: chave, valorCentavos, justificativa }),
      });
      const d = (await r.json()) as { tipo: string; erros?: Record<string, string> };
      if (!r.ok || d.tipo !== "Sucesso") {
        setErrosCampos(d.erros ?? {});
        setErro(
          d.tipo === "SaldoInsuficiente"
            ? "Valor superior ao saldo não estornado ou custo não elegível."
            : `Não foi possível estornar: ${d.tipo}`,
        );
        return;
      }
      setAviso("Estorno registrado; custo original preservado.");
      setValor("");
      setJustificativa("");
      setChave(crypto.randomUUID());
      await cliente.invalidateQueries({ queryKey: ["livro-custos", obra] });
      await cliente.invalidateQueries({ queryKey: ["panorama", obra] });
    } catch {
      setErro("Falha de conexão. Os dados foram preservados; tente novamente.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section>
      <h1>Livro-razão e estornos</h1>
      <label>
        Obra do livro-razão
        <select
          value={obra}
          onChange={(e) => {
            alterar(setObra, e.target.value);
            setCusto("");
            setErro("");
            setAviso("");
          }}
        >
          <option value="">Selecione</option>
          {obras.data?.map((o) => (
            <option key={o.codigo} value={o.codigo}>
              {o.codigo} — {o.nome}
            </option>
          ))}
        </select>
      </label>
      {(obras.isError || livro.isError) && (
        <p role="alert">Não foi possível consultar os custos ou seu acesso foi recusado.</p>
      )}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      <table>
        <caption>Custos e saldo não estornado</caption>
        <thead>
          <tr>
            <th scope="col">Código</th>
            <th scope="col">Origem</th>
            <th scope="col">Situação</th>
            <th scope="col">Valor</th>
            <th scope="col">Saldo não estornado</th>
            <th scope="col">Justificativa</th>
          </tr>
        </thead>
        <tbody>
          {livro.data?.custos.map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.codigo}</th>
              <td>{c.origem}</td>
              <td>{c.situacao}</td>
              <td>{reais(c.valorCentavos)}</td>
              <td>{reais(c.saldoNaoEstornadoCentavos)}</td>
              <td>{c.justificativa ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {livro.data?.podeEstornar && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirmar();
          }}
        >
          <fieldset disabled={ocupado}>
            <legend>Estornar custo</legend>
            <label>
              Custo original
              <select required value={custo} onChange={(e) => alterar(setCusto, e.target.value)}>
                <option value="">Selecione</option>
                {livro.data.custos
                  .filter((c) => !c.estornadoId && c.saldoNaoEstornadoCentavos > 0)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.codigo} — {c.situacao} — saldo {reais(c.saldoNaoEstornadoCentavos)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Valor do estorno (R$)
              <input
                required
                inputMode="decimal"
                value={valor}
                onChange={(e) => alterar(setValor, e.target.value)}
              />
            </label>
            <label>
              Justificativa do estorno
              <textarea
                required
                maxLength={2000}
                aria-invalid={Boolean(errosCampos.justificativa)}
                aria-describedby={
                  errosCampos.justificativa ? "erro-justificativa-estorno" : undefined
                }
                value={justificativa}
                onChange={(e) => alterar(setJustificativa, e.target.value)}
              />
            </label>
            {errosCampos.justificativa && (
              <p id="erro-justificativa-estorno" role="alert">
                {errosCampos.justificativa}
              </p>
            )}
            <p>
              O estorno não altera o fato de origem. Corrija também a operação na fonte oficial
              quando necessário.
            </p>
            <button type="submit">Confirmar estorno</button>
          </fieldset>
        </form>
      )}
      <button
        type="button"
        disabled={!obra || livro.isFetching}
        onClick={() => void livro.refetch()}
      >
        Atualizar livro-razão
      </button>
    </section>
  );
}
