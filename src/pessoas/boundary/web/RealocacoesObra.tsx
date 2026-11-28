import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import type { SolicitacaoRealocacao } from "../../entity/realocacao.ts";
type Dados = {
  tipo: "RealocacoesConsultadas";
  encerrada: boolean;
  solicitacoes: Omit<SolicitacaoRealocacao, "impressao">[];
};
export function RealocacoesObra({ obra }: { obra: string }) {
  const cache = useQueryClient();
  const [filtro, setFiltro] = useState("Pendente");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const chave = ["pessoas", "realocacoes", obra];
  const dados = useQuery({
    queryKey: chave,
    retry: false,
    queryFn: async () => {
      const r = await requisitar(`/api/pessoas/obras/${encodeURIComponent(obra)}/realocacoes`);
      if (!r.ok)
        throw new Error(
          r.status === 403
            ? "Sem permissão para consultar realocações desta Obra."
            : "Não foi possível consultar solicitações de realocação.",
        );
      return r.json() as Promise<Dados>;
    },
  });
  async function atender(id: string) {
    if (ocupado) return;
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const r = await requisitar(
        `/api/pessoas/obras/${encodeURIComponent(obra)}/realocacoes/${encodeURIComponent(id)}/atender`,
        { method: "POST" },
      );
      const resultado = (await r.json()) as { tipo: string };
      if (r.ok && resultado.tipo === "SolicitacaoAtendida") {
        setMensagem("Solicitação marcada como atendida.");
        await cache.invalidateQueries({ queryKey: chave });
      } else {
        const m: Record<string, string> = {
          AcessoNegado: "Seu vínculo não permite atender esta solicitação.",
          ObraEncerrada: "Obra encerrada: o atendimento está bloqueado.",
          NaoEncontrada: "Solicitação não encontrada nesta Obra.",
        };
        setErro(m[resultado.tipo] ?? "Não foi possível registrar o atendimento. Tente novamente.");
      }
    } catch {
      setErro(
        "Falha de conexão. Recarregue a lista para conferir o atendimento antes de tentar novamente.",
      );
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section aria-label="Solicitações de realocação">
      <h2>Solicitações de realocação</h2>
      <p>
        Atender registra a conclusão da solicitação. Para alterar a distribuição de Pessoas, use o
        fluxo de alocação.
      </p>
      {dados.isPending && <p role="status">Carregando solicitações…</p>}
      {dados.error && <p role="alert">{dados.error.message}</p>}
      {erro && <p role="alert">{erro}</p>}
      {mensagem && <p role="status">{mensagem}</p>}
      <button disabled={ocupado} onClick={() => void dados.refetch()}>
        Recarregar solicitações
      </button>
      <label htmlFor={`rea-filtro-${obra}`}>Situação das solicitações</label>
      <select id={`rea-filtro-${obra}`} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
        <option value="Pendente">Pendentes</option>
        <option value="Atendida">Atendidas</option>
        <option value="Todas">Todas</option>
      </select>
      {dados.data && (
        <>
          <p>
            {dados.data.solicitacoes.filter((s) => s.situacao === "Pendente").length}{" "}
            solicitação(ões) pendente(s).
          </p>
          {dados.data.encerrada && <p>Obra encerrada: solicitações preservadas para consulta.</p>}
          {dados.data.solicitacoes.filter((s) => filtro === "Todas" || s.situacao === filtro)
            .length === 0 && <p>Nenhuma solicitação corresponde ao filtro.</p>}
          <ul>
            {dados.data.solicitacoes
              .filter((s) => filtro === "Todas" || s.situacao === filtro)
              .map((s) => (
                <li key={s.id}>
                  <h3>Ocorrência {s.chaveOrigem}</h3>
                  <p>{s.motivo}</p>
                  <p>
                    Atividade: {s.atividadeId} · Recebida: {s.recebidaEm} · Situação: {s.situacao}
                  </p>
                  {s.situacao === "Atendida" ? (
                    <p>
                      Atendida por {s.atendidaPor} em {s.atendidaEm}
                    </p>
                  ) : (
                    <button
                      disabled={ocupado || dados.data!.encerrada}
                      onClick={() => void atender(s.id)}
                    >
                      Marcar ocorrência {s.chaveOrigem} como atendida
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </>
      )}
    </section>
  );
}
