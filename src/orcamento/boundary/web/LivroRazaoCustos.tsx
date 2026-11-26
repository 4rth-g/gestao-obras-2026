import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { formatarReais } from "../../../compartilhado/dinheiro.ts";
import {
  ORIGENS_CUSTO,
  type ItemLivroRazao,
  type OrigemCusto,
} from "../../entity/esquema-custo.ts";
import { CATEGORIAS_CUSTO, type CategoriaCusto } from "../../entity/esquema-orcamento.ts";
import {
  consultarLivroRazaoApi,
  estornarCustoApi,
  type FiltrosConsultaCustos,
} from "./cliente-custos.ts";

type Props = Readonly<{
  obraCodigo: string;
}>;

const ROTULO_ORIGEM: Record<OrigemCusto, string> = {
  COM: "Compras",
  MAT: "Materiais",
  PES: "Pessoas",
  FER: "Maquinário",
  CTL: "Controle Operacional",
  ORC: "Orçamento (Estorno)",
};

function parseReaisParaCentavos(texto: string): number | null {
  const limpo = texto.trim().replace(/\./g, "").replace(",", ".");
  if (!limpo) return null;
  const numero = Number(limpo);
  if (!Number.isFinite(numero) || numero <= 0) return null;
  return Math.round(numero * 100);
}

export function LivroRazaoCustos({ obraCodigo }: Props) {
  const queryClient = useQueryClient();
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>("");
  const [origemFiltro, setOrigemFiltro] = useState<string>("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");

  const [custoSelecionado, setCustoSelecionado] = useState<ItemLivroRazao | null>(null);
  const [valorEstornoTexto, setValorEstornoTexto] = useState("");
  const [justificativaEstorno, setJustificativaEstorno] = useState("");
  const [erroFormulario, setErroFormulario] = useState<string | null>(null);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);

  const filtros: FiltrosConsultaCustos = {
    ...(categoriaFiltro ? { categoria: categoriaFiltro as CategoriaCusto } : {}),
    ...(origemFiltro ? { origem: origemFiltro as OrigemCusto } : {}),
    ...(dataInicio ? { dataInicio } : {}),
    ...(dataFim ? { dataFim } : {}),
  };

  const consulta = useQuery({
    queryKey: ["livro-razao-custos", obraCodigo, filtros],
    queryFn: () => consultarLivroRazaoApi(obraCodigo, filtros),
  });

  const mutacaoEstorno = useMutation({
    mutationFn: (payload: { custoId: string; valorCentavos: number; justificativa: string }) =>
      estornarCustoApi(obraCodigo, payload.custoId, {
        valorCentavos: payload.valorCentavos,
        justificativa: payload.justificativa,
      }),
    onSuccess: async (resposta) => {
      setErroFormulario(null);
      setCustoSelecionado(null);
      setValorEstornoTexto("");
      setJustificativaEstorno("");
      setMensagemSucesso(`Estorno ${resposta.estorno.codigo} registrado com sucesso.`);
      await queryClient.invalidateQueries({ queryKey: ["livro-razao-custos", obraCodigo] });
    },
    onError: (err: unknown) => {
      const mensagem =
        err instanceof Error && err.message ? err.message : "Não foi possível registrar o estorno.";
      setErroFormulario(mensagem);
    },
  });

  function abrirEstorno(item: ItemLivroRazao) {
    setMensagemSucesso(null);
    setErroFormulario(null);
    setCustoSelecionado(item);
    setValorEstornoTexto((item.saldoNaoEstornadoCentavos / 100).toFixed(2).replace(".", ","));
    setJustificativaEstorno("");
  }

  function confirmarEstorno(evento: FormEvent) {
    evento.preventDefault();
    if (!custoSelecionado) return;

    const valorCentavos = parseReaisParaCentavos(valorEstornoTexto);
    if (valorCentavos === null) {
      setErroFormulario("Informe um valor de estorno maior que zero.");
      return;
    }
    if (valorCentavos > custoSelecionado.saldoNaoEstornadoCentavos) {
      setErroFormulario(
        `O valor do estorno não pode superar o saldo não estornado (${formatarReais(custoSelecionado.saldoNaoEstornadoCentavos)}).`,
      );
      return;
    }
    if (!justificativaEstorno.trim()) {
      setErroFormulario("Informe a justificativa do estorno.");
      return;
    }

    mutacaoEstorno.mutate({
      custoId: custoSelecionado.id,
      valorCentavos,
      justificativa: justificativaEstorno.trim(),
    });
  }

  return (
    <section aria-labelledby="titulo-livro-razao" style={{ marginTop: "2rem" }}>
      <h2 id="titulo-livro-razao">Livro-razão de custos (T-ORC-3)</h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "0.75rem",
          marginBottom: "1rem",
        }}
      >
        <label>
          <span>Categoria</span>
          <select
            aria-label="Filtrar custos por categoria"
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
          <span>Módulo de origem</span>
          <select
            aria-label="Filtrar custos por origem"
            value={origemFiltro}
            onChange={(e) => setOrigemFiltro(e.target.value)}
            style={{ width: "100%" }}
          >
            <option value="">Todos</option>
            {ORIGENS_CUSTO.map((orig) => (
              <option key={orig} value={orig}>
                {ROTULO_ORIGEM[orig]}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Data inicial</span>
          <input
            aria-label="Data inicial do fato"
            type="date"
            value={dataInicio}
            onChange={(e) => setDataInicio(e.target.value)}
            style={{ width: "100%" }}
          />
        </label>

        <label>
          <span>Data final</span>
          <input
            aria-label="Data final do fato"
            type="date"
            value={dataFim}
            onChange={(e) => setDataFim(e.target.value)}
            style={{ width: "100%" }}
          />
        </label>
      </div>

      {mensagemSucesso ? (
        <p role="status" style={{ color: "#14532d", fontWeight: 600 }}>
          {mensagemSucesso}
        </p>
      ) : null}

      {consulta.isLoading ? <p>Carregando livro-razão de custos...</p> : null}

      {consulta.isError ? (
        <p role="alert">Não foi possível carregar o livro-razão de custos desta obra.</p>
      ) : null}

      {consulta.data ? (
        <>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "1rem",
              marginBottom: "1rem",
            }}
          >
            <span>
              <strong>Comprometido líquido:</strong>{" "}
              {formatarReais(consulta.data.totais.comprometidoObra)}
            </span>
            <span>
              <strong>Realizado líquido:</strong>{" "}
              {formatarReais(consulta.data.totais.realizadoObra)}
            </span>
          </div>

          {custoSelecionado ? (
            <form
              onSubmit={confirmarEstorno}
              aria-label="Formulário de estorno de custo"
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "6px",
                padding: "1rem",
                marginBottom: "1rem",
              }}
            >
              <h3>Estornar lançamento {custoSelecionado.codigo}</h3>
              <p>
                Saldo não estornado disponível:{" "}
                <strong>{formatarReais(custoSelecionado.saldoNaoEstornadoCentavos)}</strong>
              </p>

              <div style={{ display: "grid", gap: "0.75rem", maxWidth: "480px" }}>
                <label>
                  <span>Valor a estornar (R$)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={valorEstornoTexto}
                    onChange={(e) => setValorEstornoTexto(e.target.value)}
                    required
                  />
                </label>

                <label>
                  <span>Justificativa do estorno</span>
                  <textarea
                    rows={3}
                    value={justificativaEstorno}
                    onChange={(e) => setJustificativaEstorno(e.target.value)}
                    required
                  />
                </label>

                {erroFormulario ? <p role="alert">{erroFormulario}</p> : null}

                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button type="submit" disabled={mutacaoEstorno.isPending}>
                    {mutacaoEstorno.isPending ? "Estornando..." : "Confirmar estorno"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustoSelecionado(null);
                      setErroFormulario(null);
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </form>
          ) : null}

          {consulta.data.custos.length === 0 ? (
            <p>Nenhum custo registrado para os filtros selecionados.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", padding: "0.5rem" }}>Código</th>
                    <th style={{ textAlign: "left", padding: "0.5rem" }}>Data</th>
                    <th style={{ textAlign: "left", padding: "0.5rem" }}>Origem</th>
                    <th style={{ textAlign: "left", padding: "0.5rem" }}>Categoria</th>
                    <th style={{ textAlign: "left", padding: "0.5rem" }}>Situação</th>
                    <th style={{ textAlign: "right", padding: "0.5rem" }}>Valor</th>
                    <th style={{ textAlign: "right", padding: "0.5rem" }}>Saldo estornável</th>
                    <th style={{ textAlign: "left", padding: "0.5rem" }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {consulta.data.custos.map((item) => (
                    <tr key={item.id} style={{ borderTop: "1px solid #e2e8f0" }}>
                      <td style={{ padding: "0.5rem" }}>{item.codigo}</td>
                      <td style={{ padding: "0.5rem" }}>{item.dataFato}</td>
                      <td style={{ padding: "0.5rem" }}>{ROTULO_ORIGEM[item.origem]}</td>
                      <td style={{ padding: "0.5rem" }}>{item.categoria}</td>
                      <td style={{ padding: "0.5rem" }}>{item.situacao}</td>
                      <td style={{ textAlign: "right", padding: "0.5rem" }}>
                        {formatarReais(item.valorCentavos)}
                      </td>
                      <td style={{ textAlign: "right", padding: "0.5rem" }}>
                        {item.estornadoId
                          ? "Estorno"
                          : formatarReais(item.saldoNaoEstornadoCentavos)}
                      </td>
                      <td style={{ padding: "0.5rem" }}>
                        {consulta.data.podeEstornar &&
                        !item.estornadoId &&
                        item.saldoNaoEstornadoCentavos > 0 ? (
                          <button type="button" onClick={() => abrirEstorno(item)}>
                            Estornar
                          </button>
                        ) : (
                          <span>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
