import { ImpedimentosPlano } from "./ImpedimentosPlano.tsx";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { consultarLinhasBase } from "./cliente-linhas-base.ts";
import type { PlanoExecucao, ProblemaPlano } from "../../entity/tipos.ts";
import { contarDiasUteis } from "../../entity/calendario.ts";
type Resposta = Awaited<ReturnType<typeof consultarLinhasBase>>;
type Previa = Extract<Resposta, { tipo: "Previa" }>;
type Comparacao = Extract<Resposta, { tipo: "Comparacao" }>;
const rotulos: Record<string, string> = {
  nome: "Nome",
  descricao: "Descrição",
  codigo: "Código",
  ordem: "Ordem",
  peso: "Peso",
  inicioPlanejado: "Início planejado",
  terminoPlanejado: "Término planejado",
  etapaId: "Etapa",
  prioridade: "Prioridade",
  responsavelId: "Responsável",
  progresso: "Progresso (%)",
  inicioReal: "Início real",
  terminoReal: "Término real",
  cancelada: "Cancelada",
  motivoCancelamento: "Justificativa de cancelamento",
  predecessoraId: "Predecessora",
  sucessoraId: "Sucessora",
  tipo: "Tipo",
  defasagem: "Defasagem (dias úteis)",
  data: "Data",
  natureza: "Natureza",
  atividadeId: "Atividade",
  cancelado: "Cancelado",
  duracaoDiasUteis: "Duração (dias úteis)",
};
function itens(plano: PlanoExecucao, entidade: string): readonly Readonly<{ id: string }>[] {
  return entidade === "Etapa"
    ? plano.etapas
    : entidade === "Atividade"
      ? plano.atividades
      : entidade === "Marco"
        ? plano.marcos
        : plano.dependencias;
}
function valor(plano: PlanoExecucao, item: object | undefined, campo: string): string {
  if (!item) return "Ausente";
  const r = item as Record<string, unknown>;
  if (campo === "duracaoDiasUteis") {
    try {
      return String(contarDiasUteis(String(r.inicioPlanejado), String(r.terminoPlanejado)));
    } catch {
      return "Intervalo inválido";
    }
  }
  const v = r[campo];
  if (v === undefined || v === null) return "Não informado";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (["etapaId", "atividadeId", "predecessoraId", "sucessoraId"].includes(campo)) {
    const ref = [...plano.etapas, ...plano.atividades].find((x) => x.id === v);
    return ref ? `${ref.codigo} — ${ref.nome}` : String(v);
  }
  return String(v);
}
function nomeItem(plano: PlanoExecucao, entidade: string, id: string) {
  const item = itens(plano, entidade).find((x) => x.id === id) as
    { nome?: string; codigo?: string } | undefined;
  return item?.nome ? `${item.codigo ? `${item.codigo} — ` : ""}${item.nome}` : id;
}
function Snapshot({ plano }: { plano: PlanoExecucao }) {
  return (
    <section aria-label="Conteúdo aprovado">
      <h3>Conteúdo aprovado</h3>
      {["Etapa", "Atividade", "Dependência", "Marco"].map((entidade) => (
        <div key={entidade}>
          <h4>
            {entidade}: {itens(plano, entidade).length}
          </h4>
          {itens(plano, entidade).map((item) => (
            <details key={item.id}>
              <summary>{nomeItem(plano, entidade, item.id)}</summary>
              <dl>
                {Object.keys(item)
                  .filter((c) => rotulos[c])
                  .map((c) => (
                    <div key={c}>
                      <dt>{rotulos[c]}</dt>
                      <dd>{valor(plano, item, c)}</dd>
                    </div>
                  ))}
              </dl>
            </details>
          ))}
        </div>
      ))}
    </section>
  );
}
function Problemas({
  problemas,
  obra,
  plano,
}: {
  problemas: readonly ProblemaPlano[];
  obra: string;
  plano: PlanoExecucao;
}) {
  return (
    <ul>
      {problemas.map((p, i) => {
        const rota =
          p.entidade === "Dependência"
            ? "dependencias"
            : p.entidade === "Marco"
              ? "marcos"
              : "planejamento";
        const prefixo =
          p.entidade === "Atividade"
            ? "atividade"
            : p.entidade === "Etapa"
              ? "etapa"
              : p.entidade === "Dependência"
                ? "dependencia"
                : "marco";
        return (
          <li key={i}>
            {p.mensagem}{" "}
            {p.itemId && (
              <Link to={`/${rota}?obra=${encodeURIComponent(obra)}#${prefixo}-${p.itemId}`}>
                Revisar {nomeItem(plano, p.entidade, p.itemId)}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
export function LinhasBasePlano({
  obra,
  usuarioId,
  podeAprovar,
}: {
  obra: string;
  usuarioId: string;
  podeAprovar: boolean;
}) {
  const cache = useQueryClient();
  const chave = ["planejamento", usuarioId, "linhas-base", obra];
  const lista = useQuery({
    queryKey: chave,
    queryFn: async () => {
      const r = await consultarLinhasBase(obra, "listar");
      if (r.tipo !== "LinhasListadas")
        throw new Error("Não foi possível consultar as linhas de base.");
      return r.linhas;
    },
  });
  const [previa, setPrevia] = useState<Previa>();
  const [comparacao, setComparacao] = useState<Comparacao>();
  const [nome, setNome] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  async function executar(acao: "previa" | "aprovar" | "comparar", id?: string) {
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const r = await consultarLinhasBase(
        obra,
        acao,
        acao === "aprovar" ? { nome, revisao: previa?.revisao } : undefined,
        id,
      );
      if (r.tipo === "Previa") setPrevia(r);
      else if (r.tipo === "Aprovada") {
        setPrevia(undefined);
        setNome("");
        setMensagem(`Linha de base ${r.linhaBase.numero} aprovada.`);
        await cache.invalidateQueries({ queryKey: chave });
      } else if (r.tipo === "Comparacao") setComparacao(r);
      else if (r.tipo === "Conflito") {
        setPrevia(undefined);
        setErro(
          "O plano ou seus vínculos mudaram. Valide novamente antes de aprovar. O nome foi mantido.",
        );
      } else if (r.tipo === "PlanoInvalido") {
        setPrevia((p) => (p ? { ...p, problemas: r.problemas } : p));
        setErro(
          "O plano possui erros que impedem a aprovação. Valide novamente para consultar o estado atual.",
        );
      } else if (r.tipo === "CamposInvalidos") setErro(Object.values(r.erros).join(" "));
      else if (r.tipo === "ObraEncerrada") {
        setPrevia(undefined);
        setErro("A Obra está encerrada e não permite aprovação.");
      } else
        setErro(
          "Não foi possível concluir a operação. Seus dados foram mantidos para nova tentativa.",
        );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha de comunicação. Tente novamente.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div>
      <p>
        As linhas de base aprovadas são cópias imutáveis. Alterações posteriores pertencem ao plano
        vigente.
      </p>
      {podeAprovar && (
        <section aria-label="Aprovar linha de base">
          <h2>Aprovar linha de base</h2>
          <ImpedimentosPlano obra={obra} usuarioId={usuarioId} />
          <button type="button" disabled={ocupado} onClick={() => void executar("previa")}>
            Validar plano
          </button>
          {previa &&
            (previa.problemas.length ? (
              <div role="alert">
                <h3>Erros que impedem a aprovação</h3>
                <Problemas problemas={previa.problemas} obra={obra} plano={previa.plano} />
              </div>
            ) : (
              <>
                <p>Plano válido para aprovação.</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void executar("aprovar");
                  }}
                >
                  <div className="pex-campo">
                    <label htmlFor="linha-base-nome">Nome da linha de base</label>
                    <input
                      id="linha-base-nome"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      required
                      minLength={3}
                      maxLength={80}
                      disabled={ocupado}
                    />
                  </div>
                  <button disabled={ocupado} type="submit">
                    Aprovar linha de base
                  </button>
                </form>
              </>
            ))}
        </section>
      )}
      {ocupado && <p role="status">Processando…</p>}
      {mensagem && <p role="status">{mensagem}</p>}
      {erro && <p role="alert">{erro}</p>}
      <section aria-label="Linhas de base aprovadas">
        <h2>Linhas de base aprovadas</h2>
        {lista.isPending && <p role="status">Carregando linhas de base…</p>}
        {lista.error && (
          <p role="alert">
            {lista.error.message}{" "}
            <button type="button" onClick={() => void lista.refetch()}>
              Tentar novamente
            </button>
          </p>
        )}
        {lista.data?.length === 0 && <p>A Obra ainda não possui linhas de base.</p>}
        <ul className="pex-etapas">
          {lista.data?.map((l) => (
            <li key={l.id}>
              <h3>
                {l.numero} — {l.nome}
              </h3>
              <p>
                Autor: {l.autorId} · <time dateTime={l.instante}>{l.instante}</time>
              </p>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void executar("comparar", l.id)}
              >
                Comparar linha de base {l.numero}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {comparacao && (
        <section aria-label="Comparação com o plano vigente">
          <h2>
            Comparação: {comparacao.linhaBase.numero} — {comparacao.linhaBase.nome}
          </h2>
          <button
            type="button"
            disabled={ocupado}
            onClick={() => void executar("comparar", comparacao.linhaBase.id)}
          >
            Atualizar comparação
          </button>
          {comparacao.diferencas.length === 0 ? (
            <p>Nenhuma diferença de planejamento ou escopo.</p>
          ) : (
            <ul>
              {comparacao.diferencas.map((d) => {
                const antigo = itens(comparacao.linhaBase.plano, d.entidade).find(
                  (x) => x.id === d.itemId,
                );
                const atual = itens(comparacao.vigente, d.entidade).find((x) => x.id === d.itemId);
                return (
                  <li key={`${d.entidade}:${d.itemId}`}>
                    <h3>
                      {d.entidade}:{" "}
                      {nomeItem(
                        atual ? comparacao.vigente : comparacao.linhaBase.plano,
                        d.entidade,
                        d.itemId,
                      )}{" "}
                      — {d.alteracao}
                    </h3>
                    {d.campos.length > 0 && (
                      <table>
                        <caption>Valores aprovados e vigentes</caption>
                        <thead>
                          <tr>
                            <th scope="col">Campo</th>
                            <th scope="col">Linha de base</th>
                            <th scope="col">Plano vigente</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.campos.map((c) => (
                            <tr key={c}>
                              <th scope="row">{rotulos[c] ?? c}</th>
                              <td>{valor(comparacao.linhaBase.plano, antigo, c)}</td>
                              <td>{valor(comparacao.vigente, atual, c)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <Snapshot plano={comparacao.linhaBase.plano} />
        </section>
      )}
    </div>
  );
}
