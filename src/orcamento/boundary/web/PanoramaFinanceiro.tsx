import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { formatarReais } from "../../../compartilhado/dinheiro.ts";
import { ORIGENS_CUSTO, type OrigemCusto } from "../../entity/esquema-custo.ts";
import { CATEGORIAS_CUSTO, type CategoriaCusto } from "../../entity/esquema-orcamento.ts";
import {
  consultarPanoramaFinanceiroApi,
  type FiltrosConsultaPanorama,
} from "./cliente-panorama.ts";

type OpcaoEtapa = Readonly<{
  id: string;
  codigo: string;
  nome: string;
}>;

type OpcaoAtividade = Readonly<{
  id: string;
  codigo: string;
  etapaId: string;
  nome: string;
}>;

type Props = Readonly<{
  obraCodigo: string;
  etapas?: readonly OpcaoEtapa[];
  atividades?: readonly OpcaoAtividade[];
}>;

const ROTULO_ORIGEM: Record<OrigemCusto, string> = {
  COM: "Compras",
  MAT: "Materiais",
  PES: "Pessoas",
  FER: "Maquinário",
  CTL: "Controle Operacional",
  ORC: "Orçamento (Estorno)",
};

export function PanoramaFinanceiro({ obraCodigo, etapas = [], atividades = [] }: Props) {
  const [categoriaFiltro, setCategoriaFiltro] = useState("");
  const [etapaFiltro, setEtapaFiltro] = useState("");
  const [atividadeFiltro, setAtividadeFiltro] = useState("");
  const [origemFiltro, setOrigemFiltro] = useState("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");

  const filtros: FiltrosConsultaPanorama = {
    ...(categoriaFiltro ? { categoria: categoriaFiltro as CategoriaCusto } : {}),
    ...(etapaFiltro ? { etapaId: etapaFiltro } : {}),
    ...(atividadeFiltro ? { atividadeId: atividadeFiltro } : {}),
    ...(origemFiltro ? { origem: origemFiltro as OrigemCusto } : {}),
    ...(dataInicio ? { dataInicio } : {}),
    ...(dataFim ? { dataFim } : {}),
  };

  const consulta = useQuery({
    queryKey: ["panorama-financeiro", obraCodigo, filtros],
    queryFn: () => consultarPanoramaFinanceiroApi(obraCodigo, filtros),
    enabled: obraCodigo.length > 0,
  });

  const atividadesFiltradas = etapaFiltro
    ? atividades.filter((a) => a.etapaId === etapaFiltro)
    : atividades;

  const panorama = consulta.data?.panorama;

  return (
    <section aria-labelledby="titulo-panorama-financeiro" style={{ marginTop: "2rem" }}>
      <h2 id="titulo-panorama-financeiro">Panorama financeiro (T-ORC-4)</h2>

      {consulta.isLoading ? <p>Carregando panorama financeiro...</p> : null}

      {consulta.isError ? (
        <p role="alert">Não foi possível carregar o panorama financeiro desta obra.</p>
      ) : null}

      {panorama ? (
        <>
          <p>
            <strong>Versão vigente:</strong>{" "}
            {panorama.codigoVersaoVigente ?? "Sem orçamento cadastrado"} · <strong>Visão:</strong>{" "}
            {panorama.modo === "Completo" ? "Completa" : "Resumida (Cliente)"}
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: "0.75rem",
              marginBottom: "1.25rem",
            }}
          >
            <div
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "6px",
                padding: "0.75rem",
                backgroundColor: "#f8fafc",
              }}
            >
              <div>Previsto vigente</div>
              <strong>{formatarReais(panorama.totais.previstoCentavos)}</strong>
            </div>

            <div
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "6px",
                padding: "0.75rem",
                backgroundColor: "#f8fafc",
              }}
            >
              <div>Comprometido</div>
              <strong>{formatarReais(panorama.totais.comprometidoCentavos)}</strong>
            </div>

            <div
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "6px",
                padding: "0.75rem",
                backgroundColor: "#f8fafc",
              }}
            >
              <div>Realizado líquido</div>
              <strong>{formatarReais(panorama.totais.realizadoCentavos)}</strong>
            </div>

            <div
              style={{
                border: panorama.totais.emDesvio ? "1px solid #991b1b" : "1px solid #cbd5e1",
                borderRadius: "6px",
                padding: "0.75rem",
                backgroundColor: panorama.totais.emDesvio ? "#fef2f2" : "#f0fdf4",
                color: panorama.totais.emDesvio ? "#991b1b" : "#14532d",
              }}
            >
              <div>Saldo orçamentário</div>
              <strong>{formatarReais(panorama.totais.saldoCentavos)}</strong>
            </div>
          </div>

          {panorama.modo === "Completo" ? (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                  gap: "0.75rem",
                  marginBottom: "1.25rem",
                }}
              >
                <label>
                  <span>Categoria (panorama)</span>
                  <select
                    aria-label="Filtrar panorama por categoria"
                    value={categoriaFiltro}
                    onChange={(e) => setCategoriaFiltro(e.target.value)}
                    style={{ width: "100%" }}
                  >
                    <option value="">Todas</option>
                    {CATEGORIAS_CUSTO.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Etapa da EAP</span>
                  <select
                    aria-label="Filtrar panorama por etapa"
                    value={etapaFiltro}
                    onChange={(e) => {
                      setEtapaFiltro(e.target.value);
                      setAtividadeFiltro("");
                    }}
                    style={{ width: "100%" }}
                  >
                    <option value="">Todas</option>
                    {etapas.map((etapa) => (
                      <option key={etapa.id} value={etapa.id}>
                        {etapa.codigo} — {etapa.nome}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Atividade da EAP</span>
                  <select
                    aria-label="Filtrar panorama por atividade"
                    value={atividadeFiltro}
                    onChange={(e) => setAtividadeFiltro(e.target.value)}
                    style={{ width: "100%" }}
                  >
                    <option value="">Todas</option>
                    {atividadesFiltradas.map((atividade) => (
                      <option key={atividade.id} value={atividade.id}>
                        {atividade.codigo} — {atividade.nome}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Origem (panorama)</span>
                  <select
                    aria-label="Filtrar panorama por origem"
                    value={origemFiltro}
                    onChange={(e) => setOrigemFiltro(e.target.value)}
                    style={{ width: "100%" }}
                  >
                    <option value="">Todas</option>
                    {ORIGENS_CUSTO.map((orig) => (
                      <option key={orig} value={orig}>
                        {ROTULO_ORIGEM[orig]}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Período inicial</span>
                  <input
                    aria-label="Data inicial do panorama"
                    type="date"
                    value={dataInicio}
                    onChange={(e) => setDataInicio(e.target.value)}
                    style={{ width: "100%" }}
                  />
                </label>

                <label>
                  <span>Período final</span>
                  <input
                    aria-label="Data final do panorama"
                    type="date"
                    value={dataFim}
                    onChange={(e) => setDataFim(e.target.value)}
                    style={{ width: "100%" }}
                  />
                </label>
              </div>

              {panorama.alertasDesvio.length > 0 ? (
                <div
                  role="alert"
                  style={{
                    border: "1px solid #991b1b",
                    backgroundColor: "#fef2f2",
                    color: "#7f1d1d",
                    borderRadius: "6px",
                    padding: "0.75rem 1rem",
                    marginBottom: "1.25rem",
                  }}
                >
                  <h3 style={{ marginTop: 0 }}>
                    Alertas de desvio financeiro ({panorama.alertasDesvio.length})
                  </h3>
                  <ul>
                    {panorama.alertasDesvio.map((alerta) => (
                      <li key={`${alerta.nivel}-${alerta.referenciaId}`}>
                        <strong>
                          [{alerta.nivel}] {alerta.referenciaNome}:
                        </strong>{" "}
                        comprometido + realizado (
                        {formatarReais(
                          (alerta.comprometidoCentavos + alerta.realizadoCentavos) as never,
                        )}
                        ) supera o previsto ({formatarReais(alerta.previstoCentavos)}) em{" "}
                        <strong>{formatarReais(alerta.excedenteCentavos)}</strong>.
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {panorama.alertasOcorrencia.length > 0 ? (
                <div
                  style={{
                    border: "1px solid #92400e",
                    backgroundColor: "#fffbeb",
                    color: "#78350f",
                    borderRadius: "6px",
                    padding: "0.75rem 1rem",
                    marginBottom: "1.25rem",
                  }}
                >
                  <h3 style={{ marginTop: 0 }}>
                    Alertas de impacto financeiro de ocorrências (
                    {panorama.alertasOcorrencia.length})
                  </h3>
                  <p style={{ marginTop: 0, fontSize: "0.9rem" }}>
                    Estimativas informativas registradas em campo; não compõem o custo realizado nem
                    o comprometido.
                  </p>
                  <ul>
                    {panorama.alertasOcorrencia.map((oc) => (
                      <li key={oc.id}>
                        <strong>{formatarReais(oc.estimativaCentavos)}</strong> — {oc.mensagem}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <h3>Comparativo por categoria</h3>
              <div style={{ overflowX: "auto", marginBottom: "1.25rem" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ textAlign: "left", padding: "0.5rem" }}>
                        Categoria
                      </th>
                      <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                        Previsto
                      </th>
                      <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                        Comprometido
                      </th>
                      <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                        Realizado
                      </th>
                      <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                        Saldo
                      </th>
                      <th scope="col" style={{ textAlign: "left", padding: "0.5rem" }}>
                        Situação
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {panorama.porCategoria.map((linha) => (
                      <tr key={linha.categoria} style={{ borderTop: "1px solid #e2e8f0" }}>
                        <td style={{ padding: "0.5rem" }}>{linha.categoria}</td>
                        <td style={{ textAlign: "right", padding: "0.5rem" }}>
                          {formatarReais(linha.previstoCentavos)}
                        </td>
                        <td style={{ textAlign: "right", padding: "0.5rem" }}>
                          {formatarReais(linha.comprometidoCentavos)}
                        </td>
                        <td style={{ textAlign: "right", padding: "0.5rem" }}>
                          {formatarReais(linha.realizadoCentavos)}
                        </td>
                        <td style={{ textAlign: "right", padding: "0.5rem" }}>
                          {formatarReais(linha.saldoCentavos)}
                        </td>
                        <td style={{ padding: "0.5rem" }}>
                          {linha.emDesvio ? "Em desvio" : "Dentro do previsto"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {panorama.porEtapa.length > 0 ? (
                <>
                  <h3>Comparativo por etapa da EAP</h3>
                  <div style={{ overflowX: "auto", marginBottom: "1.25rem" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr>
                          <th scope="col" style={{ textAlign: "left", padding: "0.5rem" }}>
                            Etapa
                          </th>
                          <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                            Previsto
                          </th>
                          <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                            Comprometido
                          </th>
                          <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                            Realizado
                          </th>
                          <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                            Saldo
                          </th>
                          <th scope="col" style={{ textAlign: "left", padding: "0.5rem" }}>
                            Situação
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {panorama.porEtapa.map((linha) => (
                          <tr key={linha.id} style={{ borderTop: "1px solid #e2e8f0" }}>
                            <td style={{ padding: "0.5rem" }}>
                              {linha.codigo} — {linha.nome}
                            </td>
                            <td style={{ textAlign: "right", padding: "0.5rem" }}>
                              {formatarReais(linha.previstoCentavos)}
                            </td>
                            <td style={{ textAlign: "right", padding: "0.5rem" }}>
                              {formatarReais(linha.comprometidoCentavos)}
                            </td>
                            <td style={{ textAlign: "right", padding: "0.5rem" }}>
                              {formatarReais(linha.realizadoCentavos)}
                            </td>
                            <td style={{ textAlign: "right", padding: "0.5rem" }}>
                              {formatarReais(linha.saldoCentavos)}
                            </td>
                            <td style={{ padding: "0.5rem" }}>
                              {linha.emDesvio ? "Em desvio" : "Dentro do previsto"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}

              {panorama.porAtividade.length > 0 ? (
                <>
                  <h3>Comparativo por atividade da EAP</h3>
                  <div style={{ overflowX: "auto", marginBottom: "1.25rem" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr>
                          <th scope="col" style={{ textAlign: "left", padding: "0.5rem" }}>
                            Atividade
                          </th>
                          <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                            Previsto
                          </th>
                          <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                            Comprometido
                          </th>
                          <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                            Realizado
                          </th>
                          <th scope="col" style={{ textAlign: "right", padding: "0.5rem" }}>
                            Saldo
                          </th>
                          <th scope="col" style={{ textAlign: "left", padding: "0.5rem" }}>
                            Situação
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {panorama.porAtividade.map((linha) => (
                          <tr key={linha.id} style={{ borderTop: "1px solid #e2e8f0" }}>
                            <td style={{ padding: "0.5rem" }}>
                              {linha.codigo} — {linha.nome}
                            </td>
                            <td style={{ textAlign: "right", padding: "0.5rem" }}>
                              {formatarReais(linha.previstoCentavos)}
                            </td>
                            <td style={{ textAlign: "right", padding: "0.5rem" }}>
                              {formatarReais(linha.comprometidoCentavos)}
                            </td>
                            <td style={{ textAlign: "right", padding: "0.5rem" }}>
                              {formatarReais(linha.realizadoCentavos)}
                            </td>
                            <td style={{ textAlign: "right", padding: "0.5rem" }}>
                              {formatarReais(linha.saldoCentavos)}
                            </td>
                            <td style={{ padding: "0.5rem" }}>
                              {linha.emDesvio ? "Em desvio" : "Dentro do previsto"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
