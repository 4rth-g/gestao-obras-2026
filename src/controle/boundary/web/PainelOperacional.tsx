import { AnexoResiduo } from "./AnexoResiduo.tsx";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import { CLASSES_RESIDUO, DESTINACOES_RESIDUO, type Residuo } from "../../entity/operacoes.ts";
type Dados = {
  resumido: boolean;
  resumo: { ocorrenciasAbertas: number; medicoesAguardando: number };
  ocorrencias?: { id: string; codigo: string; descricao: string; situacao: string }[];
  medicoes?: { id: string; codigo: string; situacao: string; valorCentavos: number }[];
  residuos?: Residuo[];
  andamentos?: {
    id: string;
    atividadeId: string;
    progresso: string;
    dataReferencia: string;
    observacao: string | null;
  }[];
  historicoResiduos?: {
    id: string;
    residuoId: string;
    situacao: string;
    autorId: string;
    instante: string;
  }[];
  atividades?: { id: string; nome: string }[];
  etapas?: { id: string; nome: string }[];
  evidencias?: { id: string; residuoId: string; tipo: string }[];
  historicoMedicoes?: {
    id: string;
    medicaoId: string;
    situacao: string;
    justificativa: string;
    autorId: string;
    instante: string;
  }[];
  podeRegistrar?: boolean;
  encerrada?: boolean;
};
async function obter<T>(url: string) {
  const r = await requisitar(url);
  if (!r.ok) throw new Error("Consulta recusada");
  return r.json() as Promise<T>;
}
export function PainelOperacional({ obra }: { obra: string }) {
  const qc = useQueryClient();
  const [classe, Sclasse] = useState("Classe II A"),
    [destinacao, Sdestinacao] = useState("Reciclagem"),
    [alvo, Salvo] = useState(""),
    [quantidade, Squantidade] = useState(""),
    [unidade, Sunidade] = useState("kg"),
    [externo, Sexterno] = useState(false),
    [transportador, Stransportador] = useState(""),
    [mtr, Smtr] = useState<File>(),
    [chave, Schave] = useState(() => crypto.randomUUID()),
    [erro, Serro] = useState(""),
    [aviso, Saviso] = useState(""),
    [ocupado, Socupado] = useState(false),
    [incerto, Sincerto] = useState(false);
  const base = `/api/controle/obras/${encodeURIComponent(obra)}/operacional`;
  const q = useQuery({
    queryKey: ["painel-operacional", obra],
    enabled: !!obra,
    queryFn: () => obter<Dados>(base),
  });
  const t = useQuery({
    queryKey: ["transportadores", obra],
    enabled: !!obra && !!q.data?.podeRegistrar,
    queryFn: () => obter<{ id: string; nome: string }[]>(base + "/transportadores"),
  });
  async function enviar(caminho: string, body: BodyInit, form = false) {
    Socupado(true);
    Serro("");
    Saviso("");
    try {
      const r = await requisitar(base + caminho, {
        method: "POST",
        ...(form ? {} : { headers: { "content-type": "application/json" } }),
        body,
      });
      const b = (await r.json()) as { tipo: string };
      if (!r.ok) {
        Sincerto(false);
        Serro(`Operação recusada: ${b.tipo}`);
        return false;
      }
      Sincerto(false);
      Saviso("Resíduo atualizado.");
      Schave(crypto.randomUUID());
      await qc.invalidateQueries({ queryKey: ["painel-operacional", obra] });
      return true;
    } catch {
      Sincerto(caminho === "/residuos");
      Serro(
        caminho === "/residuos"
          ? "Resultado incerto. Repita o registro anterior antes de editar o lote."
          : "Falha de conexão. Atualize o painel e repita a alteração de situação se necessário.",
      );
      return false;
    } finally {
      Socupado(false);
    }
  }
  async function baixar(id: string) {
    try {
      const r = await requisitar(base + `/evidencias/${id}`);
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob()),
        a = document.createElement("a");
      a.href = url;
      a.download = `evidencia-${id}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      Serro("Não foi possível obter a evidência.");
    }
  }
  if (!obra) return null;
  return (
    <section>
      <h2>Painel operacional da obra</h2>
      {q.isError && <p role="alert">Consulta operacional indisponível ou acesso recusado.</p>}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {q.data && (
        <>
          <p>
            Ocorrências abertas: {q.data.resumo.ocorrenciasAbertas}. Medições aguardando decisão:{" "}
            {q.data.resumo.medicoesAguardando}.
          </p>
          {!q.data.resumido && (
            <>
              <h3>Ocorrências abertas</h3>
              <ul>
                {q.data.ocorrencias?.map((o) => (
                  <li key={o.id}>
                    {o.codigo} — {o.situacao} — {o.descricao}
                  </li>
                ))}
              </ul>
              <h3>Medições aguardando decisão</h3>
              <ul>
                {q.data.medicoes?.map((m) => (
                  <li key={m.id}>
                    {m.codigo} — {m.situacao} — R$ {(m.valorCentavos / 100).toFixed(2)}
                  </li>
                ))}
              </ul>
              <h3>Andamento recente</h3>
              <ul>
                {q.data.andamentos?.map((a) => (
                  <li key={a.id}>
                    {a.dataReferencia} — atividade {a.atividadeId} — {a.progresso}% — {a.observacao}
                  </li>
                ))}
              </ul>
              {q.data.podeRegistrar && !q.data.encerrada && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const [tipo, id] = alvo.split(":");
                    const form = new FormData();
                    form.append(
                      "dados",
                      JSON.stringify({
                        chaveComando: chave,
                        classe,
                        quantidade,
                        unidade,
                        destinacao,
                        transporteExterno: externo,
                        ...(externo ? { transportadorId: transportador } : {}),
                        ...(tipo === "etapa" ? { etapaId: id } : { atividadeId: id }),
                      }),
                    );
                    if (mtr) form.append("arquivo", mtr);
                    void enviar("/residuos", form, true).then((ok) => {
                      if (ok) {
                        Squantidade("");
                        Smtr(undefined);
                        Salvo("");
                      }
                    });
                  }}
                  onChange={() => Schave(crypto.randomUUID())}
                >
                  <fieldset disabled={ocupado || incerto}>
                    <legend>Registrar lote de resíduo</legend>
                    <label>
                      Classe do resíduo
                      <select value={classe} onChange={(e) => Sclasse(e.target.value)}>
                        {CLASSES_RESIDUO.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Origem do resíduo
                      <select required value={alvo} onChange={(e) => Salvo(e.target.value)}>
                        <option value="">Selecione</option>
                        {q.data.etapas?.map((a) => (
                          <option key={a.id} value={`etapa:${a.id}`}>
                            Etapa: {a.nome}
                          </option>
                        ))}
                        {q.data.atividades?.map((a) => (
                          <option key={a.id} value={`atividade:${a.id}`}>
                            Atividade: {a.nome}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Quantidade de resíduo
                      <input
                        required
                        inputMode="decimal"
                        pattern="[0-9]+([.][0-9]{1,4})?"
                        value={quantidade}
                        onChange={(e) => Squantidade(e.target.value)}
                      />
                    </label>
                    <label>
                      Unidade do resíduo
                      <input
                        required
                        maxLength={20}
                        value={unidade}
                        onChange={(e) => Sunidade(e.target.value)}
                      />
                    </label>
                    <label>
                      Destinação
                      <select value={destinacao} onChange={(e) => Sdestinacao(e.target.value)}>
                        {DESTINACOES_RESIDUO.map((d) => (
                          <option key={d}>{d}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={externo}
                        onChange={(e) => Sexterno(e.target.checked)}
                      />
                      Exige transporte externo
                    </label>
                    {externo && (
                      <>
                        <label>
                          Transportador
                          <select
                            required
                            value={transportador}
                            onChange={(e) => Stransportador(e.target.value)}
                          >
                            <option value="">Selecione</option>
                            {t.data?.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.nome}
                              </option>
                            ))}
                          </select>
                        </label>
                        {t.isError && (
                          <p role="alert">Não foi possível consultar transportadores.</p>
                        )}
                        <label>
                          MTR em PDF
                          <input
                            required
                            type="file"
                            accept="application/pdf"
                            onChange={(e) => Smtr(e.target.files?.[0])}
                          />
                        </label>
                      </>
                    )}
                    <button type="submit">Registrar resíduo</button>
                  </fieldset>
                  {incerto && (
                    <button type="submit" disabled={ocupado}>
                      Repetir registro de resíduo anterior
                    </button>
                  )}
                </form>
              )}
              <h3>Resíduos</h3>
              <ul>
                {q.data.residuos?.map((r) => (
                  <li key={r.id}>
                    {r.codigo} — {r.classe} — {r.quantidade} {r.unidade} — {r.destinacao} —{" "}
                    {r.situacao}
                    {q.data?.podeRegistrar && !q.data.encerrada && r.situacao !== "Destinado" && (
                      <button
                        disabled={ocupado}
                        onClick={() =>
                          void enviar(
                            `/residuos/${r.id}/situacao`,
                            JSON.stringify({
                              versao: r.versao,
                              situacao:
                                r.situacao === "Aguardando coleta" ? "Em transporte" : "Destinado",
                            }),
                          )
                        }
                      >
                        Avançar situação de {r.codigo}
                      </button>
                    )}
                    {q.data?.podeRegistrar && !q.data.encerrada && r.situacao !== "Destinado" && (
                      <AnexoResiduo base={base} id={r.id} atualizar={() => q.refetch()} />
                    )}
                    {q.data?.evidencias
                      ?.filter((e) => e.residuoId === r.id)
                      .map((e) => (
                        <button key={e.id} onClick={() => void baixar(e.id)}>
                          Baixar {e.tipo} de {r.codigo}
                        </button>
                      ))}
                  </li>
                ))}
              </ul>
              <h3>Histórico das decisões de medição</h3>
              <ul>
                {q.data.historicoMedicoes?.map((h) => (
                  <li key={h.id}>
                    {h.instante} — {h.medicaoId} — {h.situacao} — {h.justificativa} — autor{" "}
                    {h.autorId}
                  </li>
                ))}
              </ul>
              <h3>Histórico dos resíduos</h3>
              <ul>
                {q.data.historicoResiduos?.map((h) => (
                  <li key={h.id}>
                    {h.instante} — {h.residuoId} — {h.situacao} — autor {h.autorId}
                  </li>
                ))}
              </ul>
            </>
          )}
          <button disabled={q.isFetching || ocupado} onClick={() => void q.refetch()}>
            Atualizar painel operacional
          </button>
        </>
      )}
    </section>
  );
}
