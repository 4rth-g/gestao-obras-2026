import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import { CATEGORIAS_CUSTO } from "../../entity/esquema-orcamento.ts";
import type { consultarPanoramaFinanceiro } from "../../control/consultar-panorama.ts";
import type { TotaisFinanceiros } from "../../entity/panorama-financeiro.ts";
type Resultado = Awaited<ReturnType<typeof consultarPanoramaFinanceiro>>;
async function consultar<T>(url: string) {
  const r = await requisitar(url);
  if (!r.ok) throw new Error("Consulta recusada ou indisponível");
  return r.json() as Promise<T>;
}
function reais(n: number) {
  return (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function Valores({ totais }: { totais: TotaisFinanceiros }) {
  return (
    <dl>
      <dt>Previsto vigente</dt>
      <dd>{reais(totais.previstoCentavos)}</dd>
      <dt>Comprometido</dt>
      <dd>{reais(totais.comprometidoCentavos)}</dd>
      <dt>Realizado</dt>
      <dd>{reais(totais.realizadoCentavos)}</dd>
      <dt>Saldo</dt>
      <dd>{reais(totais.saldoCentavos)}</dd>
    </dl>
  );
}
export function PaginaPanoramaFinanceiro() {
  const [obra, setObra] = useState(""),
    [parametros, setParametros] = useState("");
  const obras = useQuery({
    queryKey: ["obras"],
    queryFn: () => consultar<{ codigo: string; nome: string }[]>("/api/obras"),
  });
  const panorama = useQuery({
    queryKey: ["panorama", obra, parametros],
    enabled: Boolean(obra),
    queryFn: () =>
      consultar<Resultado>(
        `/api/obras/${encodeURIComponent(obra)}/orcamento/panorama${parametros ? `?${parametros}` : ""}`,
      ),
  });
  const r = panorama.data;
  const completo = r?.tipo === "PanoramaFinanceiro";
  const referencias = useQuery({
    queryKey: ["referencias-financeiro", obra],
    enabled: Boolean(obra && completo),
    queryFn: () =>
      consultar<{
        etapas: { id: string; codigo: string; nome: string }[];
        atividades: { id: string; codigo: string; nome: string }[];
      }>(`/api/obras/${encodeURIComponent(obra)}/orcamento/referencias-eap`),
  });
  return (
    <section>
      <h1>Panorama financeiro</h1>
      <label>
        Obra do panorama financeiro
        <select
          value={obra}
          onChange={(e) => {
            setObra(e.target.value);
            setParametros("");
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
      {(obras.isError || panorama.isError) && (
        <p role="alert">Não foi possível consultar o panorama ou seu acesso foi recusado.</p>
      )}
      {completo && (
        <form
          key={obra}
          onSubmit={(e) => {
            e.preventDefault();
            const campos = new FormData(e.currentTarget);
            const q = new URLSearchParams();
            for (const [k, v] of campos) if (typeof v === "string" && v) q.set(k, v);
            setParametros(q.toString());
          }}
        >
          <fieldset>
            <legend>Filtrar panorama</legend>
            <label>
              Categoria financeira
              <select name="categoria">
                <option value="">Todas</option>
                {CATEGORIAS_CUSTO.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Etapa financeira
              <select name="etapaId">
                <option value="">Todas</option>
                {referencias.data?.etapas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.codigo} — {e.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Atividade financeira
              <select name="atividadeId">
                <option value="">Todas</option>
                {referencias.data?.atividades.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.codigo} — {a.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Módulo de origem do custo
              <select name="origem">
                <option value="">Todos</option>
                {["Compras", "Controle", "Pessoas", "Materiais", "Ferramentas", "Orçamento"].map(
                  (m) => (
                    <option key={m}>{m}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              Custos a partir de
              <input name="inicio" type="date" />
            </label>
            <label>
              Custos até
              <input name="fim" type="date" />
            </label>
            <p>
              Categoria, etapa e atividade filtram a previsão e os custos. Origem e período filtram
              os custos, comparados à previsão da versão vigente.
            </p>
            <button type="submit">Aplicar filtros financeiros</button>
            <button type="reset" onClick={() => setParametros("")}>
              Limpar filtros financeiros
            </button>
          </fieldset>
        </form>
      )}
      {r && (r.tipo === "PanoramaFinanceiro" || r.tipo === "ResumoFinanceiro") && (
        <>
          {r.tipo === "PanoramaFinanceiro" && r.versaoOrcamento === null && (
            <p role="status">Obra sem orçamento vigente cadastrado.</p>
          )}
          <Valores totais={r.totais} />
          {r.totais.desvio && (
            <p role="alert">Desvio financeiro: comprometido e realizado superam o previsto.</p>
          )}
          {r.tipo === "PanoramaFinanceiro" && (
            <>
              <section aria-label="Alertas financeiros de ocorrências">
                <h2>Impactos financeiros estimados de ocorrências</h2>
                <p>
                  Estimativas da Obra completa, independentemente dos filtros de custos. Não compõem
                  previsto, comprometido ou realizado.
                </p>
                {r.alertas.length === 0 && <p>Nenhum alerta financeiro de ocorrência.</p>}
                <ul>
                  {r.alertas.map((a) => (
                    <li key={a.ocorrenciaId}>
                      <strong>{a.chaveOrigem}</strong> — {a.mensagem} — Estimativa:{" "}
                      {reais(a.estimativaCentavos)}
                    </li>
                  ))}
                </ul>
              </section>
              <h2>Comparação por categoria, etapa e atividade</h2>
              <table>
                <caption>Totais por nível, sem somar novamente os níveis na obra</caption>
                <thead>
                  <tr>
                    <th scope="col">Nível</th>
                    <th scope="col">Previsto</th>
                    <th scope="col">Comprometido</th>
                    <th scope="col">Realizado</th>
                    <th scope="col">Saldo</th>
                    <th scope="col">Alerta</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...r.grupos.categorias.map((g) => ({
                      ...g,
                      chave: `cat:${g.categoria}`,
                      nome: g.categoria,
                    })),
                    ...r.grupos.etapas.map((g) => ({
                      ...g,
                      chave: `etapa:${g.etapaId}`,
                      nome:
                        referencias.data?.etapas.find((e) => e.id === g.etapaId)?.nome ?? g.etapaId,
                    })),
                    ...r.grupos.atividades.map((g) => ({
                      ...g,
                      chave: `atividade:${g.atividadeId}`,
                      nome:
                        referencias.data?.atividades.find((a) => a.id === g.atividadeId)?.nome ??
                        g.atividadeId,
                    })),
                  ].map((g) => (
                    <tr key={g.chave}>
                      <th scope="row">{g.nome}</th>
                      <td>{reais(g.previstoCentavos)}</td>
                      <td>{reais(g.comprometidoCentavos)}</td>
                      <td>{reais(g.realizadoCentavos)}</td>
                      <td>{reais(g.saldoCentavos)}</td>
                      <td>{g.desvio ? "Desvio financeiro" : "Dentro do previsto"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h2>Custos da obra</h2>
              <table>
                <caption>Lançamentos das fontes oficiais, incluindo estornos</caption>
                <thead>
                  <tr>
                    <th scope="col">Código</th>
                    <th scope="col">Data</th>
                    <th scope="col">Origem</th>
                    <th scope="col">Categoria</th>
                    <th scope="col">Situação</th>
                    <th scope="col">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {r.custos.map((c) => (
                    <tr key={c.id}>
                      <th scope="row">{c.codigo}</th>
                      <td>{c.data}</td>
                      <td>{c.origem}</td>
                      <td>{c.categoria}</td>
                      <td>
                        {c.situacao}
                        {c.estornadoId ? " (estorno)" : ""}
                      </td>
                      <td>{reais(c.valorCentavos)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
      <button
        type="button"
        disabled={!obra || panorama.isFetching}
        onClick={() => void panorama.refetch()}
      >
        Atualizar panorama financeiro
      </button>
    </section>
  );
}
