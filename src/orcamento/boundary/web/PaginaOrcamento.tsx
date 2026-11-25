import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { centavos, formatarReais, type Centavos } from "../../../compartilhado/dinheiro.ts";
import { paraErrosDeCampo, type ErrosDeCampo } from "../../../compartilhado/erros-de-campo.ts";
import {
  CATEGORIAS_CUSTO,
  esquemaCriarOrcamento,
  esquemaRevisarOrcamento,
  type CategoriaCusto,
  type VersaoOrcamento,
} from "../../entity/esquema-orcamento.ts";
import { totalizarPrevisoes } from "../../entity/totalizar-orcamento.ts";
import {
  buscarObrasParaOrcamento,
  consultarOrcamento,
  enviarCadastroOrcamento,
  enviarRevisaoOrcamento,
} from "./cliente-orcamento.ts";

type LinhaFormulario = {
  idLocal: number;
  categoria: CategoriaCusto;
  etapaId: string | null;
  atividadeId: string | null;
  valorReais: string;
};

type ModoFormulario = "fechado" | "criar" | "revisar";

function textoParaCentavosOuNaN(texto: string): number {
  const limpo = texto.trim();
  if (!limpo) return Number.NaN;
  const normalizado = limpo.includes(",") ? limpo.replaceAll(".", "").replace(",", ".") : limpo;
  const numero = Number(normalizado);
  if (!Number.isFinite(numero)) return Number.NaN;
  return Math.round(numero * 100);
}

function centavosParaTextoReais(valor: Centavos): string {
  return (valor / 100).toFixed(2).replace(".", ",");
}

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR");
}

/** Telas T1 (Lista e Histórico de Versões) e T2 (Formulário de Orçamento e Revisão). */
export function PaginaOrcamento() {
  const clienteQuery = useQueryClient();
  const [obraSelecionada, setObraSelecionada] = useState("");
  const [modoFormulario, setModoFormulario] = useState<ModoFormulario>("fechado");
  const [justificativa, setJustificativa] = useState("");
  const [linhas, setLinhas] = useState<LinhaFormulario[]>([]);
  const [proximoId, setProximoId] = useState(1);
  const [erros, setErros] = useState<ErrosDeCampo>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [versaoInspecionada, setVersaoInspecionada] = useState<number | null>(null);

  const consultaObras = useQuery({
    queryKey: ["orcamento", "obras"],
    queryFn: buscarObrasParaOrcamento,
  });

  const obraCodigo = obraSelecionada || (consultaObras.data?.[0]?.codigo ?? "");

  const consultaOrcamento = useQuery({
    queryKey: ["orcamento", "obra", obraCodigo],
    queryFn: () => consultarOrcamento(obraCodigo),
    enabled: obraCodigo.length > 0,
  });

  const mutacaoCriar = useMutation({ mutationFn: enviarCadastroOrcamento });
  const mutacaoRevisar = useMutation({
    mutationFn: (payload: {
      codigo: string;
      dados: Parameters<typeof enviarRevisaoOrcamento>[1];
    }) => enviarRevisaoOrcamento(payload.codigo, payload.dados),
  });

  function trocarObra(novoCodigo: string) {
    setObraSelecionada(novoCodigo);
    setModoFormulario("fechado");
    setVersaoInspecionada(null);
    setErros({});
    setAviso(null);
  }

  function abrirCadastroInicial() {
    setLinhas([
      { idLocal: 1, categoria: "Materiais", etapaId: null, atividadeId: null, valorReais: "" },
    ]);
    setProximoId(2);
    setJustificativa("");
    setErros({});
    setAviso(null);
    setModoFormulario("criar");
  }

  function abrirRevisao(versaoVigente: VersaoOrcamento) {
    const iniciais: LinhaFormulario[] = versaoVigente.previsoes.map((p, idx) => ({
      idLocal: idx + 1,
      categoria: p.categoria,
      etapaId: p.etapaId,
      atividadeId: p.atividadeId,
      valorReais: centavosParaTextoReais(p.valorCentavos),
    }));
    setLinhas(
      iniciais.length > 0
        ? iniciais
        : [
            {
              idLocal: 1,
              categoria: "Materiais",
              etapaId: null,
              atividadeId: null,
              valorReais: "",
            },
          ],
    );
    setProximoId(iniciais.length + 2);
    setJustificativa("");
    setErros({});
    setAviso(null);
    setModoFormulario("revisar");
  }

  function adicionarLinha() {
    const usadas = new Set(linhas.map((l) => l.categoria));
    const proximaCategoria = CATEGORIAS_CUSTO.find((c) => !usadas.has(c)) ?? "Outros";
    setLinhas((atuais) => [
      ...atuais,
      {
        idLocal: proximoId,
        categoria: proximaCategoria,
        etapaId: null,
        atividadeId: null,
        valorReais: "",
      },
    ]);
    setProximoId((n) => n + 1);
  }

  function removerLinha(idLocal: number) {
    setLinhas((atuais) => atuais.filter((l) => l.idLocal !== idLocal));
  }

  function atualizarLinha(idLocal: number, campo: "categoria" | "valorReais", valor: string) {
    setLinhas((atuais) =>
      atuais.map((l) =>
        l.idLocal === idLocal
          ? {
              ...l,
              ...(campo === "categoria"
                ? { categoria: valor as CategoriaCusto }
                : { valorReais: valor }),
            }
          : l,
      ),
    );
  }

  const previaFormulario = totalizarPrevisoes(
    linhas
      .map((l) => ({
        categoria: l.categoria,
        etapaId: l.etapaId,
        atividadeId: l.atividadeId,
        valor: textoParaCentavosOuNaN(l.valorReais),
      }))
      .filter((item) => Number.isSafeInteger(item.valor) && item.valor >= 0)
      .map((item) => ({
        categoria: item.categoria,
        etapaId: item.etapaId,
        atividadeId: item.atividadeId,
        valorCentavos: centavos(item.valor),
      })),
  );

  async function aoEnviar() {
    if (!obraCodigo) return;
    setErros({});
    setAviso(null);

    const previsoesEntrada = linhas.map((l) => ({
      categoria: l.categoria,
      etapaId: l.etapaId,
      atividadeId: l.atividadeId,
      valorCentavos: textoParaCentavosOuNaN(l.valorReais),
    }));

    if (modoFormulario === "criar") {
      const validacao = esquemaCriarOrcamento.safeParse({
        obraCodigo,
        ...(justificativa.trim() ? { justificativa: justificativa.trim() } : {}),
        previsoes: previsoesEntrada,
      });

      if (!validacao.success) {
        setErros(paraErrosDeCampo(validacao.error));
        return;
      }

      const r = await mutacaoCriar.mutateAsync(validacao.data);
      switch (r.tipo) {
        case "Cadastrado":
          setAviso(`Orçamento ${r.orcamento.codigoBase}-v1 cadastrado.`);
          setModoFormulario("fechado");
          await clienteQuery.invalidateQueries({ queryKey: ["orcamento", "obra", obraCodigo] });
          break;
        case "CamposInvalidos":
          setErros(r.erros);
          break;
        case "ObraNaoEncontrada":
          setAviso("Obra não encontrada.");
          break;
        case "SemPermissao":
          setAviso("Seu perfil não permite cadastrar orçamento nesta obra.");
          break;
        case "ObraEncerrada":
          setAviso(`Não é possível cadastrar orçamento em obra ${r.situacao}.`);
          break;
        case "OrcamentoJaExiste":
          setAviso(`Esta obra já possui orçamento (${r.codigoBase}). Utilize a revisão.`);
          await clienteQuery.invalidateQueries({ queryKey: ["orcamento", "obra", obraCodigo] });
          break;
        case "FalhaAoGravar":
          setAviso("Não foi possível gravar o orçamento. Tente novamente.");
          break;
      }
      return;
    }

    if (modoFormulario === "revisar") {
      const validacao = esquemaRevisarOrcamento.safeParse({
        justificativa,
        previsoes: previsoesEntrada,
      });

      if (!validacao.success) {
        setErros(paraErrosDeCampo(validacao.error));
        return;
      }

      const r = await mutacaoRevisar.mutateAsync({ codigo: obraCodigo, dados: validacao.data });
      switch (r.tipo) {
        case "Revisado":
          setAviso(`Revisão ${r.versao.codigoVersao} registrada com sucesso.`);
          setModoFormulario("fechado");
          await clienteQuery.invalidateQueries({ queryKey: ["orcamento", "obra", obraCodigo] });
          break;
        case "CamposInvalidos":
          setErros(r.erros);
          break;
        case "ObraNaoEncontrada":
          setAviso("Obra não encontrada.");
          break;
        case "OrcamentoNaoEncontrado":
          setAviso("Orçamento inicial não encontrado para esta obra.");
          break;
        case "SemPermissao":
          setAviso("Seu perfil não permite revisar o orçamento desta obra.");
          break;
        case "ObraEncerrada":
          setAviso(`Não é possível revisar orçamento em obra ${r.situacao}.`);
          break;
        case "FalhaAoGravar":
          setAviso("Não foi possível gravar a revisão. Tente novamente.");
          break;
      }
    }
  }

  const enviando = mutacaoCriar.isPending || mutacaoRevisar.isPending;
  const dadosConsulta = consultaOrcamento.data;
  const orcamento = dadosConsulta?.tipo === "Consultado" ? dadosConsulta.orcamento : null;
  const versaoVigente = orcamento?.versoes.find((v) => v.vigente) ?? null;
  const versaoDetalhe =
    orcamento?.versoes.find((v) => v.numero === versaoInspecionada) ?? versaoVigente;

  return (
    <section>
      <h1>Orçamento e Revisões</h1>

      {consultaObras.isPending && <p>Carregando obras…</p>}
      {consultaObras.isError && <p role="alert">Não foi possível carregar as obras.</p>}

      {consultaObras.data && consultaObras.data.length === 0 && (
        <p>Cadastre uma obra antes de criar um orçamento.</p>
      )}

      {consultaObras.data && consultaObras.data.length > 0 && (
        <div>
          <label>
            Obra{" "}
            <select value={obraCodigo} onChange={(e) => trocarObra(e.target.value)}>
              {consultaObras.data.map((obra) => (
                <option key={obra.codigo} value={obra.codigo}>
                  {obra.codigo} — {obra.nome} ({obra.cidade}/{obra.uf})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {aviso && <p role="status">{aviso}</p>}

      {consultaOrcamento.isPending && obraCodigo && <p>Carregando orçamento…</p>}
      {consultaOrcamento.isError && (
        <p role="alert">Não foi possível consultar o orçamento desta obra.</p>
      )}

      {dadosConsulta?.tipo === "SemPermissao" && (
        <p role="alert">Você não tem permissão para consultar o orçamento desta obra.</p>
      )}
      {dadosConsulta?.tipo === "ObraNaoEncontrada" && <p role="alert">Obra não encontrada.</p>}

      {dadosConsulta?.tipo === "Consultado" && (
        <>
          {dadosConsulta.obraEncerrada && (
            <p role="status">Obra encerrada: o orçamento está disponível apenas para leitura.</p>
          )}

          {!orcamento && (
            <div>
              <p>Nenhum orçamento cadastrado para esta obra.</p>
              {dadosConsulta.podeGerenciar && modoFormulario === "fechado" && (
                <button type="button" onClick={abrirCadastroInicial}>
                  Cadastrar orçamento inicial (v1)
                </button>
              )}
            </div>
          )}

          {orcamento && versaoVigente && dadosConsulta.totaisVigente && (
            <>
              <h2>Versão vigente ({versaoVigente.codigoVersao})</h2>
              <p>
                <strong>Total previsto:</strong>{" "}
                {formatarReais(dadosConsulta.totaisVigente.totalObra)} · <strong>Situação:</strong>{" "}
                {versaoVigente.situacao}
              </p>

              {dadosConsulta.podeGerenciar && modoFormulario === "fechado" && (
                <button type="button" onClick={() => abrirRevisao(versaoVigente)}>
                  Registrar nova revisão (v{versaoVigente.numero + 1})
                </button>
              )}

              <h3>Consolidação por categoria</h3>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Categoria</th>
                    <th scope="col">Valor previsto</th>
                  </tr>
                </thead>
                <tbody>
                  {CATEGORIAS_CUSTO.map((cat) => (
                    <tr key={cat}>
                      <td>{cat}</td>
                      <td>{formatarReais(dadosConsulta.totaisVigente!.porCategoria[cat])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h2>Histórico de versões ({orcamento.codigoBase})</h2>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Versão</th>
                    <th scope="col">Situação</th>
                    <th scope="col">Total previsto</th>
                    <th scope="col">Justificativa</th>
                    <th scope="col">Registrada em</th>
                    <th scope="col">Detalhes</th>
                  </tr>
                </thead>
                <tbody>
                  {[...orcamento.versoes].reverse().map((v) => (
                    <tr key={v.id}>
                      <td>
                        {v.codigoVersao}
                        {v.vigente ? " (Vigente)" : ""}
                      </td>
                      <td>{v.situacao}</td>
                      <td>{formatarReais(v.totalCentavos)}</td>
                      <td>{v.justificativa ?? "—"}</td>
                      <td>{formatarDataHora(v.criadaEm)}</td>
                      <td>
                        <button type="button" onClick={() => setVersaoInspecionada(v.numero)}>
                          Ver previsões
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {versaoDetalhe && (
                <>
                  <h3>Previsões da {versaoDetalhe.codigoVersao}</h3>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Categoria</th>
                        <th scope="col">Nível EAP</th>
                        <th scope="col">Valor previsto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {versaoDetalhe.previsoes.map((p) => (
                        <tr key={p.id}>
                          <td>{p.categoria}</td>
                          <td>
                            {p.atividadeId
                              ? `Atividade (${p.atividadeId})`
                              : p.etapaId
                                ? `Etapa (${p.etapaId})`
                                : "Direto na Obra"}
                          </td>
                          <td>{formatarReais(p.valorCentavos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </>
          )}

          {modoFormulario !== "fechado" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void aoEnviar();
              }}
              noValidate
            >
              <h2>
                {modoFormulario === "criar"
                  ? "Cadastrar orçamento inicial (v1)"
                  : `Nova revisão de orçamento (v${(versaoVigente?.numero ?? 1) + 1})`}
              </h2>

              <label>
                {modoFormulario === "revisar"
                  ? "Justificativa da revisão (obrigatória)"
                  : "Observação / justificativa (opcional)"}
                <textarea
                  value={justificativa}
                  onChange={(e) => setJustificativa(e.target.value)}
                  rows={3}
                />
              </label>
              {erros["justificativa"] && <p role="alert">{erros["justificativa"]}</p>}

              <h3>Previsões por categoria</h3>
              {erros["previsoes"] && <p role="alert">{erros["previsoes"]}</p>}

              {linhas.map((linha, indice) => (
                <div key={linha.idLocal}>
                  <label>
                    Categoria{" "}
                    <select
                      value={linha.categoria}
                      onChange={(e) => atualizarLinha(linha.idLocal, "categoria", e.target.value)}
                    >
                      {CATEGORIAS_CUSTO.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Valor previsto (R$){" "}
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={linha.valorReais}
                      onChange={(e) => atualizarLinha(linha.idLocal, "valorReais", e.target.value)}
                    />
                  </label>

                  {linhas.length > 1 && (
                    <button type="button" onClick={() => removerLinha(linha.idLocal)}>
                      Remover
                    </button>
                  )}

                  {erros[`previsoes.${indice}`] && (
                    <p role="alert">{erros[`previsoes.${indice}`]}</p>
                  )}
                  {erros[`previsoes.${indice}.valorCentavos`] && (
                    <p role="alert">{erros[`previsoes.${indice}.valorCentavos`]}</p>
                  )}
                </div>
              ))}

              <p>
                <button type="button" onClick={adicionarLinha}>
                  Adicionar categoria
                </button>
              </p>

              <p>
                <strong>Total calculado:</strong> {formatarReais(previaFormulario.totalObra)}
              </p>

              <div>
                <button type="submit" disabled={enviando}>
                  {enviando
                    ? "Salvando…"
                    : modoFormulario === "criar"
                      ? "Salvar orçamento v1"
                      : "Registrar revisão"}
                </button>{" "}
                <button
                  type="button"
                  onClick={() => {
                    setModoFormulario("fechado");
                    setErros({});
                  }}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
