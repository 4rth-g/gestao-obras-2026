import { dataISOValida } from "../../entity/calendario.ts";
import { CronogramaBarras } from "./CronogramaBarras.tsx";
import { selecionarMarcosCronograma } from "../../entity/cronograma.ts";
import { ImpedimentosPlano } from "./ImpedimentosPlano.tsx";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SITUACOES_ATIVIDADE, esquemaAtualizarProgresso } from "../../entity/esquema-execucao.ts";
import { PRIORIDADES } from "../../entity/tipos.ts";
import { requisitarExecucao } from "./cliente-execucao.ts";
type Resposta = Awaited<ReturnType<typeof requisitarExecucao>>;
type Historico = Extract<Resposta, { tipo: "ProgressoConsultado" }>;
const percentual = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
export function ExecucaoPlano({ obra, usuarioId }: { obra: string; usuarioId: string }) {
  const cache = useQueryClient();
  const chave = ["planejamento", usuarioId, "execucao", obra];
  const dados = useQuery({
    queryKey: chave,
    queryFn: async () => {
      const r = await requisitarExecucao(obra, "consultar");
      if (r.tipo !== "ExecucaoConsultada" && r.tipo !== "ResumoExecucao")
        throw new Error("Não foi possível consultar a execução.");
      return r;
    },
  });
  const [visualizacao, setVisualizacao] = useState<"lista" | "barras">("lista");
  const [editor, setEditor] = useState<Historico>();
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [etapa, setEtapa] = useState("");
  const [situacao, setSituacao] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [prioridade, setPrioridade] = useState("");
  const [inicio, setInicio] = useState("");
  const [termino, setTermino] = useState("");
  async function abrir(id: string, recarregar = false) {
    if (
      editor &&
      !window.confirm(
        recarregar
          ? "Descartar os dados não salvos e recarregar a Atividade atual?"
          : "Descartar os dados não salvos e abrir outra Atividade?",
      )
    )
      return;
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const r = await requisitarExecucao(obra, "historico", id);
      if (r.tipo !== "ProgressoConsultado")
        throw new Error("A Atividade não está disponível. Atualize o cronograma.");
      setEditor(r);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao consultar atualizações.");
    } finally {
      setOcupado(false);
    }
  }
  async function concluir() {
    setEditor(undefined);
    await cache.invalidateQueries({ queryKey: ["planejamento", usuarioId] });
  }
  const d = dados.data;
  if (dados.isPending) return <p role="status">Carregando execução…</p>;
  if (dados.error)
    return (
      <p role="alert">
        {dados.error.message}{" "}
        <button type="button" onClick={() => void dados.refetch()}>
          Tentar novamente
        </button>
      </p>
    );
  if (!d) return null;
  const atividades = d.tipo === "ExecucaoConsultada" ? d.plano.atividades : [];
  const datasInvalidas =
    (!!inicio && !dataISOValida(inicio)) || (!!termino && !dataISOValida(termino));
  const intervaloInvalido = datasInvalidas || (!!inicio && !!termino && termino < inicio);
  const visiveis = atividades.filter(
    (a) =>
      (!etapa || a.etapaId === etapa) &&
      (!situacao || (d.tipo === "ExecucaoConsultada" && d.situacoes[a.id] === situacao)) &&
      (!responsavel || a.responsavelId === responsavel) &&
      (!prioridade || a.prioridade === prioridade) &&
      (!inicio || a.terminoPlanejado >= inicio) &&
      (!termino || a.inicioPlanejado <= termino),
  );
  return (
    <div>
      <section aria-label="Indicadores da Obra">
        <h2>Indicadores da Obra</h2>
        <p>
          Progresso geral: <strong>{percentual(d.indicadores.progressoGeral)}</strong>
        </p>
        <p>
          Atividades atrasadas: <strong>{d.indicadores.atividadesAtrasadas}</strong>
        </p>
        <p>Data de referência da situação: {d.hoje}</p>
      </section>
      {d.tipo === "ExecucaoConsultada" && (
        <>
          <ImpedimentosPlano obra={obra} usuarioId={usuarioId} />
          <section aria-label="Progresso por Etapa">
            <h2>Progresso por Etapa</h2>
            <ul>
              {d.plano.etapas.map((e) => (
                <li key={e.id}>
                  {e.codigo} — {e.nome}:{" "}
                  {percentual(d.progressoEtapas.find((p) => p.etapaId === e.id)?.progresso ?? 0)}
                </li>
              ))}
            </ul>
          </section>
          <section aria-label="Cronograma de Atividades">
            <h2>Cronograma de Atividades</h2>
            <p>
              Os filtros afetam a lista; os indicadores continuam considerando a Obra completa. O
              intervalo seleciona Atividades cujas datas planejadas se sobrepõem a ele.
            </p>
            <fieldset>
              <legend>Filtros do cronograma</legend>
              <div className="pex-campo">
                <label htmlFor="exec-etapa">Etapa do cronograma</label>
                <select id="exec-etapa" value={etapa} onChange={(e) => setEtapa(e.target.value)}>
                  <option value="">Todas</option>
                  {d.plano.etapas.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.codigo} — {e.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pex-campo">
                <label htmlFor="exec-situacao">Situação da Atividade</label>
                <select
                  id="exec-situacao"
                  value={situacao}
                  onChange={(e) => setSituacao(e.target.value)}
                >
                  <option value="">Todas</option>
                  {SITUACOES_ATIVIDADE.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="pex-campo">
                <label htmlFor="exec-responsavel">Responsável no cronograma</label>
                <select
                  id="exec-responsavel"
                  value={responsavel}
                  onChange={(e) => setResponsavel(e.target.value)}
                >
                  <option value="">Todos</option>
                  {[...new Set(atividades.map((a) => a.responsavelId))].map((id) => (
                    <option key={id}>{id}</option>
                  ))}
                </select>
              </div>
              <div className="pex-campo">
                <label htmlFor="exec-prioridade">Prioridade no cronograma</label>
                <select
                  id="exec-prioridade"
                  value={prioridade}
                  onChange={(e) => setPrioridade(e.target.value)}
                >
                  <option value="">Todas</option>
                  {PRIORIDADES.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="pex-campo">
                <label htmlFor="exec-inicio">Início do intervalo planejado</label>
                <input
                  id="exec-inicio"
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  value={inicio}
                  onChange={(e) => setInicio(e.target.value)}
                />
              </div>
              <div className="pex-campo">
                <label htmlFor="exec-termino">Fim do intervalo planejado</label>
                <input
                  id="exec-termino"
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  value={termino}
                  onChange={(e) => setTermino(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setEtapa("");
                  setSituacao("");
                  setResponsavel("");
                  setPrioridade("");
                  setInicio("");
                  setTermino("");
                }}
              >
                Limpar filtros
              </button>
            </fieldset>
            <div className="pex-acoes" role="group" aria-label="Visualização do cronograma">
              <button
                type="button"
                aria-pressed={visualizacao === "lista"}
                onClick={() => setVisualizacao("lista")}
              >
                Lista
              </button>
              <button
                type="button"
                aria-pressed={visualizacao === "barras"}
                onClick={() => setVisualizacao("barras")}
              >
                Barras
              </button>
            </div>
            {intervaloInvalido ? (
              <p role="alert">
                {datasInvalidas
                  ? "Informe datas válidas entre 0001-01-01 e 9999-12-31."
                  : "O fim do intervalo deve ser igual ou posterior ao início."}
              </p>
            ) : (
              <>
                <p>{visiveis.length} Atividade(s) no cronograma.</p>
                {visualizacao === "barras" ? (
                  <CronogramaBarras
                    atividades={visiveis}
                    marcos={selecionarMarcosCronograma(
                      d.plano.marcos,
                      d.plano.atividades,
                      visiveis,
                      etapa,
                      { ...(inicio ? { inicio } : {}), ...(termino ? { termino } : {}) },
                    )}
                    hoje={d.hoje}
                    inicio={inicio}
                    termino={termino}
                    situacoes={d.situacoes}
                    podeAtualizarIds={d.podeAtualizarIds}
                    ocupado={ocupado}
                    aoAbrir={(id) => void abrir(id)}
                  />
                ) : (
                  <ul className="pex-etapas">
                    {visiveis.map((a) => (
                      <li key={a.id} id={`execucao-${a.id}`}>
                        <h3>
                          {a.codigo} — {a.nome}
                        </h3>
                        <p>
                          {d.situacoes[a.id]} · Progresso: {percentual(a.progresso)} · Prioridade:{" "}
                          {a.prioridade}
                        </p>
                        <p>
                          Planejado: {a.inicioPlanejado} a {a.terminoPlanejado}
                        </p>
                        <p>
                          Início real: {a.inicioReal ?? "Não registrado"} · Término real:{" "}
                          {a.terminoReal ?? "Não registrado"}
                        </p>
                        <p>Responsável: {a.responsavelId}</p>
                        <button type="button" disabled={ocupado} onClick={() => void abrir(a.id)}>
                          {d.podeAtualizarIds.includes(a.id)
                            ? "Atualizar progresso"
                            : "Consultar atualizações"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        </>
      )}
      <section aria-label="Marcos no cronograma">
        <h2>Marcos no cronograma</h2>
        {(d.tipo === "ExecucaoConsultada" ? d.plano.marcos : d.marcos).length === 0 ? (
          <p>Nenhum Marco cadastrado.</p>
        ) : (
          <ul>
            {(d.tipo === "ExecucaoConsultada" ? d.plano.marcos : d.marcos).map((m) => (
              <li key={m.id}>
                {m.nome} · {m.data} · {m.natureza} · {m.cancelado ? "Cancelado" : "Vigente"}
              </li>
            ))}
          </ul>
        )}
      </section>
      <button type="button" disabled={ocupado} onClick={() => void dados.refetch()}>
        Atualizar cronograma
      </button>
      {mensagem && <p role="status">{mensagem}</p>}
      {erro && <p role="alert">{erro}</p>}
      {d.tipo === "ExecucaoConsultada" && editor && (
        <EditorProgresso
          key={`${editor.atividade.id}:${editor.atividade.versao}`}
          dados={editor}
          obra={obra}
          hoje={d.hoje}
          ocupadoExterno={ocupado}
          aoOcupado={setOcupado}
          aoConcluir={async () => {
            setMensagem("Progresso atualizado.");
            await concluir();
          }}
          aoRecarregar={() => void abrir(editor.atividade.id, true)}
          aoFechar={() => {
            if (window.confirm("Fechar e descartar os dados não salvos?")) setEditor(undefined);
          }}
        />
      )}
    </div>
  );
}
function EditorProgresso({
  dados,
  obra,
  hoje,
  ocupadoExterno,
  aoConcluir,
  aoOcupado,
  aoRecarregar,
  aoFechar,
}: {
  dados: Historico;
  obra: string;
  hoje: string;
  ocupadoExterno: boolean;
  aoConcluir: () => Promise<void>;
  aoOcupado: (ocupado: boolean) => void;
  aoRecarregar: () => void;
  aoFechar: () => void;
}) {
  const [novo, setNovo] = useState(String(dados.atividade.progresso));
  const [data, setData] = useState(hoje);
  const [fim, setFim] = useState(dados.atividade.terminoReal ?? "");
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState("");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [conflito, setConflito] = useState(false);
  const bloqueado = ocupado || ocupadoExterno;
  const reducao = novo !== "" && Number(novo) < dados.atividade.progresso;
  async function salvar() {
    setErro("");
    setCampos({});
    const entrada = {
      versao: dados.atividade.versao,
      novoProgresso: novo.trim() === "" ? NaN : Number(novo),
      dataReferencia: data,
      ...(Number(novo) === 100 && fim ? { terminoReal: fim } : {}),
      ...(justificativa.trim() ? { justificativa } : {}),
    };
    const v = esquemaAtualizarProgresso.safeParse(entrada);
    if (!v.success) {
      setCampos(Object.fromEntries(v.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setOcupado(true);
    aoOcupado(true);
    try {
      const r = await requisitarExecucao(obra, "atualizar", dados.atividade.id, v.data);
      if (r.tipo === "Atualizado") await aoConcluir();
      else if (r.tipo === "CamposInvalidos") setCampos(r.erros);
      else if (r.tipo === "Conflito") {
        setConflito(true);
        setErro(
          "Esta Atividade foi alterada por outra pessoa. Recarregue os dados antes de salvar novamente.",
        );
      } else if (r.tipo === "AtividadeCancelada" || r.tipo === "ObraEncerrada") {
        setConflito(true);
        setErro("A Atividade foi cancelada ou a Obra foi encerrada. Recarregue os dados.");
      } else setErro("Não foi possível gravar o progresso. Seus dados foram mantidos.");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha de comunicação. Seus dados foram mantidos.");
    } finally {
      setOcupado(false);
      aoOcupado(false);
    }
  }
  const invalidos = (campo: string) => ({
    "aria-invalid": !!campos[campo],
    "aria-describedby": campos[campo] ? `erro-progresso-${campo}` : undefined,
  });
  const erroCampo = (campo: string) =>
    campos[campo] && (
      <span id={`erro-progresso-${campo}`} role="alert">
        {campos[campo]}
      </span>
    );
  return (
    <section aria-label="Progresso da Atividade">
      <h2>Progresso da Atividade: {dados.atividade.nome}</h2>
      <p>
        Progresso vigente: {percentual(dados.atividade.progresso)} · Início real:{" "}
        {dados.atividade.inicioReal ?? "Não registrado"}
      </p>
      {dados.podeAtualizar && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
          noValidate
        >
          <fieldset disabled={bloqueado}>
            <legend>Atualizar progresso</legend>
            <div className="pex-campo">
              <label htmlFor="progresso-novo">Novo progresso (%)</label>
              <input
                id="progresso-novo"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={novo}
                onChange={(e) => setNovo(e.target.value)}
                {...invalidos("novoProgresso")}
              />
              {erroCampo("novoProgresso")}
            </div>
            <div className="pex-campo">
              <label htmlFor="progresso-data">Data de referência do progresso</label>
              <input
                id="progresso-data"
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
                {...invalidos("dataReferencia")}
              />
              {erroCampo("dataReferencia")}
            </div>
            {Number(novo) === 100 && (
              <div className="pex-campo">
                <label htmlFor="progresso-fim">Data real de término</label>
                <input
                  id="progresso-fim"
                  type="date"
                  value={fim}
                  onChange={(e) => setFim(e.target.value)}
                  {...invalidos("terminoReal")}
                />
                {erroCampo("terminoReal")}
              </div>
            )}
            <div className="pex-campo">
              <label htmlFor="progresso-justificativa">
                Justificativa{reducao ? " (obrigatória para redução)" : ""}
              </label>
              <textarea
                id="progresso-justificativa"
                value={justificativa}
                maxLength={500}
                onChange={(e) => setJustificativa(e.target.value)}
                {...invalidos("justificativa")}
              />
              {erroCampo("justificativa")}
            </div>
            <button type="submit" disabled={conflito}>
              Salvar progresso
            </button>
          </fieldset>
        </form>
      )}
      {erro && <p role="alert">{erro}</p>}
      {conflito && (
        <button type="button" disabled={bloqueado} onClick={aoRecarregar}>
          Recarregar progresso atual
        </button>
      )}
      <button type="button" disabled={bloqueado} onClick={aoFechar}>
        Fechar progresso
      </button>
      <h3>Atualizações registradas</h3>
      {dados.atualizacoes.length === 0 ? (
        <p>Nenhuma atualização registrada neste fluxo.</p>
      ) : (
        <ol>
          {dados.atualizacoes.map((r) => (
            <li key={r.id}>
              <p>
                {percentual(r.progressoAnterior)} → {percentual(r.novoProgresso)} · Referência:{" "}
                {r.dataReferencia}
              </p>
              <p>
                Autor: {r.autorId} · {r.instante} · Origem: {r.origem}
              </p>
              {r.justificativa && <p>{r.justificativa}</p>}
              <p>
                Início real: {r.inicioReal ?? "Não registrado"} · Término real:{" "}
                {r.terminoReal ?? "Não registrado"}
              </p>
              {r.terminoRealAnterior && <p>Término real anterior: {r.terminoRealAnterior}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
