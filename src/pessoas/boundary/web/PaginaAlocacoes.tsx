import { ConclusoesAlocacao } from "./ConclusoesAlocacao.tsx";
import { RealocacoesObra } from "./RealocacoesObra.tsx";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import "./pessoas.css";
type Dados = {
  encerrada: boolean;
  atividades: {
    id: string;
    nome: string;
    codigo: string;
    inicioPlanejado: string;
    terminoPlanejado: string;
    cancelada: boolean;
  }[];
  pessoas: {
    id: string;
    nome: string;
    ativo: boolean;
    qualificacoes: { tipo: string; validade: string | null }[];
  }[];
  equipes: { id: string; nome: string; ativo: boolean; membros: string[] }[];
  agenda: {
    id: string;
    codigo: string;
    atividadeId: string;
    pessoaId: string;
    inicio: string;
    fim: string;
    daObra: boolean;
  }[];
};
async function obter<T>(url: string): Promise<T> {
  const r = await requisitar(url);
  if (!r.ok)
    throw new Error(
      r.status === 403
        ? "Sem permissão para alocar nesta Obra."
        : "Não foi possível consultar os dados.",
    );
  return r.json() as Promise<T>;
}
export function PaginaAlocacoes() {
  const cache = useQueryClient();
  const [obra, setObra] = useState("");
  const [atividade, setAtividade] = useState("");
  const [tipo, setTipo] = useState("pessoa");
  const [recurso, setRecurso] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const obras = useQuery({
    queryKey: ["pessoas", "obras-alocacao"],
    queryFn: () => obter<{ codigo: string; nome: string }[]>("/api/obras"),
    retry: false,
  });
  const consulta = useQuery({
    queryKey: ["pessoas", "alocacoes", obra],
    enabled: !!obra,
    queryFn: () => obter<Dados>(`/api/pessoas/obras/${encodeURIComponent(obra)}/alocacoes`),
    retry: false,
  });
  function alterar() {
    setChave(crypto.randomUUID());
    setMensagem("");
    setErro("");
  }
  const d = consulta.data;
  const a = d?.atividades.find((a) => a.id === atividade);
  async function salvar() {
    if (ocupado) return;
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const r = await requisitar(`/api/pessoas/obras/${encodeURIComponent(obra)}/alocacoes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chaveComando: chave,
          atividadeId: atividade,
          [tipo === "pessoa" ? "pessoaId" : "equipeId"]: recurso,
          inicio,
          fim,
        }),
      });
      const resultado = (await r.json()) as {
        tipo: string;
        conflitos?: { pessoa: string; atividade: string; inicio: string; fim: string }[];
      };
      if (r.ok && resultado.tipo === "AlocacaoGravada") {
        setMensagem("Alocação gravada.");
        setChave(crypto.randomUUID());
        await cache.invalidateQueries({ queryKey: ["pessoas", "alocacoes", obra] });
        await cache.invalidateQueries({ queryKey: ["planejamento"] });
      } else if (resultado.tipo === "ConflitoAgenda")
        setErro(
          resultado.conflitos
            ?.map(
              (c) =>
                `Conflito de agenda: ${c.pessoa} já está alocada na atividade ${c.atividade} de ${c.inicio} a ${c.fim}.`,
            )
            .join(" ") ?? "Conflito de agenda.",
        );
      else {
        const mensagens: Record<string, string> = {
          AcessoNegado: "Sem permissão para alocar nesta Obra.",
          ObraEncerrada: "A Obra está encerrada.",
          PessoaInativa: "Selecione Pessoas ativas; confira todos os membros da Equipe.",
          EquipeInvalida: "Equipe inativa ou indisponível.",
          AtividadeInvalida: "Atividade não pertence à Obra.",
          AtividadeCancelada: "A Atividade está cancelada.",
          ChaveReutilizada: "Comando já utilizado com outros dados.",
          CamposInvalidos: "Confira a seleção e as datas informadas.",
        };
        setErro(
          mensagens[resultado.tipo] ?? "Não foi possível gravar. Os campos foram preservados.",
        );
      }
    } catch {
      setErro(
        "Falha de conexão. Os campos foram preservados; tente novamente com os mesmos dados.",
      );
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="pes-pagina">
      <h1>Disponibilidade e alocação</h1>
      {mensagem && <p role="status">{mensagem}</p>}
      {erro && <p role="alert">{erro}</p>}
      {obras.error && <p role="alert">{obras.error.message}</p>}
      <label htmlFor="alo-obra">Obra da alocação</label>
      <select
        id="alo-obra"
        disabled={ocupado}
        value={obra}
        onChange={(e) => {
          setObra(e.target.value);
          setAtividade("");
          setRecurso("");
          alterar();
        }}
      >
        <option value="">Selecione</option>
        {obras.data?.map((o) => (
          <option key={o.codigo} value={o.codigo}>
            {o.codigo} — {o.nome}
          </option>
        ))}
      </select>
      {consulta.isFetching && obra && <p role="status">Consultando disponibilidade…</p>}
      {consulta.error && <p role="alert">{consulta.error.message}</p>}
      {obra && (
        <button disabled={ocupado} onClick={() => void consulta.refetch()}>
          Recarregar disponibilidade
        </button>
      )}
      {obra && <RealocacoesObra key={obra} obra={obra} />}
      {d && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void salvar();
            }}
          >
            <fieldset disabled={ocupado || d.encerrada}>
              <legend>Nova alocação</legend>
              <label htmlFor="alo-atividade">Atividade da alocação</label>
              <select
                id="alo-atividade"
                required
                value={atividade}
                onChange={(e) => {
                  const a = d.atividades.find((a) => a.id === e.target.value);
                  setAtividade(e.target.value);
                  if (a) {
                    setInicio(a.inicioPlanejado);
                    setFim(a.terminoPlanejado);
                  }
                  alterar();
                }}
              >
                <option value="">Selecione</option>
                {d.atividades
                  .filter((a) => !a.cancelada)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.codigo} — {a.nome}
                    </option>
                  ))}
              </select>
              {a && (
                <p>
                  Planejado: {a.inicioPlanejado} a {a.terminoPlanejado}
                </p>
              )}
              <label htmlFor="alo-tipo">Alocar</label>
              <select
                id="alo-tipo"
                value={tipo}
                onChange={(e) => {
                  setTipo(e.target.value);
                  setRecurso("");
                  alterar();
                }}
              >
                <option value="pessoa">Pessoa</option>
                <option value="equipe">Equipe</option>
              </select>
              <label htmlFor="alo-recurso">Pessoa ou Equipe</label>
              <select
                id="alo-recurso"
                required
                value={recurso}
                onChange={(e) => {
                  setRecurso(e.target.value);
                  alterar();
                }}
              >
                <option value="">Selecione</option>
                {(tipo === "pessoa" ? d.pessoas : d.equipes)
                  .filter((p) => p.ativo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
              </select>
              <label htmlFor="alo-inicio">Início da alocação</label>
              <input
                id="alo-inicio"
                type="date"
                required
                min="0001-01-01"
                max="9999-12-31"
                value={inicio}
                onChange={(e) => {
                  setInicio(e.target.value);
                  alterar();
                }}
              />
              <label htmlFor="alo-fim">Término da alocação</label>
              <input
                id="alo-fim"
                type="date"
                required
                min={inicio || "0001-01-01"}
                max="9999-12-31"
                value={fim}
                onChange={(e) => {
                  setFim(e.target.value);
                  alterar();
                }}
              />
              <button>Confirmar alocação</button>
            </fieldset>
          </form>
          {d.encerrada && <p>Obra encerrada: consulta disponível, novas alocações bloqueadas.</p>}
          <section aria-label="Agenda de Pessoas">
            <h2>Intervalos ocupados e qualificações</h2>
            <ul>
              {d.pessoas
                .filter((p) =>
                  !recurso || tipo === "equipe"
                    ? !recurso || d.equipes.find((e) => e.id === recurso)?.membros.includes(p.id)
                    : p.id === recurso,
                )
                .map((p) => (
                  <li key={p.id}>
                    <strong>{p.nome}</strong> — {p.ativo ? "Ativa" : "Inativa"}
                    <ul>
                      {p.qualificacoes.map((q) => (
                        <li key={q.tipo}>
                          {q.tipo} — {q.validade ?? "Sem validade"}
                        </li>
                      ))}
                      {d.agenda
                        .filter((l) => l.pessoaId === p.id)
                        .map((l) => (
                          <li key={l.id}>
                            Atividade{" "}
                            {d.atividades.find((a) => a.id === l.atividadeId)?.codigo ??
                              l.atividadeId}
                            : {l.inicio} a {l.fim}
                            {!l.daObra ? " (outra Obra)" : ""}
                          </li>
                        ))}
                    </ul>
                  </li>
                ))}
            </ul>
            <ConclusoesAlocacao key={obra} obra={obra} />
          </section>
        </>
      )}
    </div>
  );
}
