import { PainelOperacional } from "./PainelOperacional.tsx";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";

type Obra = { codigo: string; nome: string };
type Atividade = {
  id: string;
  nome: string;
  codigo: string;
  progresso: number;
  versao: number;
  responsavelId: string;
};
type Execucao = { tipo: string; plano?: { atividades: Atividade[] }; podeAtualizarIds?: string[] };
async function consultar<T>(url: string): Promise<T> {
  const r = await requisitar(url);
  if (!r.ok) throw new Error("Não foi possível consultar os dados.");
  return r.json() as Promise<T>;
}
export function PaginaControle() {
  const cache = useQueryClient();
  const [obra, setObra] = useState("");
  const [atividade, setAtividade] = useState<Atividade>();
  const [progresso, setProgresso] = useState("");
  const [data, setData] = useState("");
  const [termino, setTermino] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [observacao, setObservacao] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const obras = useQuery({
    queryKey: ["controle", "obras"],
    queryFn: () => consultar<Obra[]>("/api/obras"),
  });
  const execucao = useQuery({
    queryKey: ["controle", "execucao", obra],
    enabled: !!obra,
    queryFn: () =>
      consultar<Execucao>(`/api/planejamento/obras/${encodeURIComponent(obra)}/execucao`),
  });
  const lista = execucao.data?.plano?.atividades ?? [];
  async function salvar() {
    if (!atividade || ocupado) return;
    setOcupado(true);
    setMensagem("");
    try {
      const r = await requisitar(`/api/controle/obras/${encodeURIComponent(obra)}/andamentos`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chaveComando: chave,
          atividadeId: atividade.id,
          versao: atividade.versao,
          novoProgresso: progresso === "" ? null : Number(progresso),
          dataReferencia: data,
          ...(termino ? { terminoReal: termino } : {}),
          ...(justificativa ? { justificativa } : {}),
          ...(observacao ? { observacao } : {}),
        }),
      });
      const resultado = (await r.json()) as { tipo: string };
      if (resultado.tipo === "Registrado") {
        setMensagem("Andamento registrado.");
        setAtividade(undefined);
        setChave(crypto.randomUUID());
        await cache.invalidateQueries({ queryKey: ["controle", "execucao", obra] });
        await cache.invalidateQueries({ queryKey: ["planejamento"] });
      } else if (resultado.tipo === "Conflito")
        setMensagem("A atividade foi alterada. Recarregue os dados antes de registrar novamente.");
      else
        setMensagem(
          "Não foi possível registrar o andamento. Verifique os dados, as permissões e a situação da obra.",
        );
    } catch {
      setMensagem("Falha de comunicação. Os dados foram mantidos.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section>
      <h1>Controle operacional</h1>
      <label htmlFor="controle-obra">Obra</label>
      <select
        id="controle-obra"
        value={obra}
        onChange={(e) => {
          setObra(e.target.value);
          setAtividade(undefined);
          setMensagem("");
        }}
      >
        <option value="">Selecione</option>
        {obras.data?.map((o) => (
          <option key={o.codigo} value={o.codigo}>
            {o.codigo} — {o.nome}
          </option>
        ))}
      </select>
      {obras.isError && <p role="alert">Não foi possível carregar as obras.</p>}
      {execucao.isError && <p role="alert">Não foi possível carregar as atividades.</p>}
      {obra && (
        <>
          <h2>Atividades</h2>
          <ul>
            {lista.map((a) => (
              <li key={a.id}>
                {a.codigo} — {a.nome} ({a.progresso}%){" "}
                <button
                  type="button"
                  onClick={() => {
                    setAtividade(a);
                    setProgresso(String(a.progresso));
                    setData("");
                    setTermino("");
                    setJustificativa("");
                    setObservacao("");
                    setChave(crypto.randomUUID());
                    setMensagem("");
                  }}
                >
                  Registrar andamento
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {atividade && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <h2>Andamento: {atividade.nome}</h2>
          <p>Progresso atual: {atividade.progresso}%</p>
          <label>
            Novo progresso (%){" "}
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={progresso}
              onChange={(e) => setProgresso(e.target.value)}
              required
            />
          </label>
          <label>
            Data de referência{" "}
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} required />
          </label>
          {Number(progresso) === 100 && (
            <label>
              Data real de término{" "}
              <input
                type="date"
                value={termino}
                onChange={(e) => setTermino(e.target.value)}
                required
              />
            </label>
          )}
          <label>
            Justificativa{" "}
            {Number(progresso) < atividade.progresso ? "(obrigatória para redução)" : ""}
            <textarea
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              maxLength={500}
            />
          </label>
          <label>
            Observação{" "}
            <textarea
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              maxLength={2000}
            />
          </label>
          <button disabled={ocupado} type="submit">
            Registrar
          </button>{" "}
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              setAtividade(undefined);
              void execucao.refetch();
            }}
          >
            Fechar e recarregar
          </button>
        </form>
      )}
      {mensagem && <p role="status">{mensagem}</p>}
      <PainelOperacional key={obra} obra={obra} />
    </section>
  );
}
