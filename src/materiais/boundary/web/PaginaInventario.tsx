import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import {
  buscarObrasDisponiveis,
  buscarCatalogoMateriais,
  buscarDepositosObra,
} from "./cliente-materiais.ts";
import type {
  SaldoInventario,
  MovimentoInventario,
  AjusteInventario,
} from "../../entity/inventario.ts";
type Consulta = {
  saldos: SaldoInventario[];
  historico: MovimentoInventario[];
  ajustes: AjusteInventario[];
  podeSolicitar: boolean;
  podeAprovar: boolean;
  podeSair: boolean;
  encerrada: boolean;
};
async function obter<T>(url: string) {
  const r = await requisitar(url);
  if (!r.ok) throw new Error("Consulta recusada");
  return r.json() as Promise<T>;
}
const mensagens: Record<string, string> = {
  SaldoAlterado:
    "O saldo mudou desde a contagem. Reprove esta solicitação e faça uma nova contagem.",
  SaldoReservado:
    "A contagem é menor que a quantidade reservada. Revise as reservas antes de aprovar.",
  SaldoInsuficiente: "Quantidade superior ao limite disponível ou reservado.",
  Conflito: "Registro atualizado por outra pessoa. Atualize a consulta.",
  ReservaInvalida: "A reserva não corresponde ao material, depósito e atividade ou não está ativa.",
};
export function PaginaInventario() {
  const qc = useQueryClient();
  const [obra, Sobra] = useState(""),
    [deposito, Sdeposito] = useState(""),
    [material, Smaterial] = useState(""),
    [quantidade, Squantidade] = useState(""),
    [motivo, Smotivo] = useState(""),
    [atividade, Satividade] = useState(""),
    [reserva, Sreserva] = useState(""),
    [chave, Schave] = useState(() => crypto.randomUUID()),
    [erro, Serro] = useState(""),
    [aviso, Saviso] = useState(""),
    [ocupado, Socupado] = useState(false),
    [incerto, Sincerto] = useState(false),
    [acao, Sacao] = useState("ajustes");
  const base = `/api/materiais/obras/${encodeURIComponent(obra)}/inventario`;
  const obras = useQuery({ queryKey: ["obras"], queryFn: buscarObrasDisponiveis });
  const catalogo = useQuery({ queryKey: ["materiais-catalogo"], queryFn: buscarCatalogoMateriais });
  const depositos = useQuery({
    queryKey: ["materiais-depositos", obra],
    enabled: !!obra,
    queryFn: () => buscarDepositosObra(obra),
  });
  const q = useQuery({
    queryKey: ["inventario", obra],
    enabled: !!obra,
    queryFn: () => obter<Consulta>(base),
  });
  const refs = useQuery({
    queryKey: ["inventario-referencias", obra],
    enabled: !!obra && !!q.data?.podeSair,
    queryFn: async () => ({
      atividades: await obter<{ id: string; codigo: string; nome: string }[]>(
        `/api/materiais/obras/${encodeURIComponent(obra)}/reservas/atividades`,
      ),
      reservas: (
        await obter<{
          reservas: {
            id: string;
            depositoId: string;
            materialId: string;
            atividadeId: string;
            situacao: string;
          }[];
        }>(`/api/materiais/obras/${encodeURIComponent(obra)}/reservas`)
      ).reservas,
    }),
  });
  const operacao =
    (acao === "ajustes" && q.data?.podeSolicitar) ||
    (acao === "saidas" && q.data?.podeSair) ||
    (acao === "minimo" && q.data?.podeAprovar)
      ? acao
      : q.data?.podeSair
        ? "saidas"
        : q.data?.podeAprovar
          ? "minimo"
          : "ajustes";
  async function enviar(caminho: string, d: unknown) {
    Socupado(true);
    Serro("");
    Saviso("");
    try {
      const r = await requisitar(base + "/" + caminho, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(d),
      });
      const b = (await r.json()) as { tipo: string; limite?: string; situacaoFinanceira?: string };
      if (!r.ok) {
        Serro(mensagens[b.tipo] ?? `Operação recusada: ${b.tipo}`);
        Sincerto(false);
        return false;
      }
      Sincerto(false);
      Schave(crypto.randomUUID());
      Saviso(
        caminho === "saidas"
          ? b.situacaoFinanceira === "Apropriada"
            ? "Saída registrada; custo atribuído à atividade."
            : b.situacaoFinanceira === "Parcialmente apropriada"
              ? "Saída registrada; parte do custo ainda aguarda valoração."
              : "Saída registrada; valoração financeira pendente."
          : "Operação registrada.",
      );
      await qc.invalidateQueries({ queryKey: ["inventario", obra] });
      await qc.invalidateQueries({ queryKey: ["reservas-material", obra] });
      await qc.invalidateQueries({ queryKey: ["inventario-referencias", obra] });
      return true;
    } catch {
      Sincerto(true);
      Serro("Resultado incerto. Repita a confirmação anterior antes de editar os dados.");
      return false;
    } finally {
      Socupado(false);
    }
  }
  return (
    <section>
      <h1>Estoque e inventário</h1>
      <label>
        Obra do inventário
        <select
          value={obra}
          onChange={(e) => {
            Sobra(e.target.value);
            Sincerto(false);
            Sdeposito("");
            Smaterial("");
            Satividade("");
            Sreserva("");
            Schave(crypto.randomUUID());
            Serro("");
            Saviso("");
          }}
        >
          <option value="">Selecione</option>
          {obras.data?.map((o) => (
            <option key={o.codigo} value={o.codigo}>
              {o.nome}
            </option>
          ))}
        </select>
      </label>
      {[q, obras, catalogo, depositos, refs].some((x) => x.isError) && (
        <p role="alert">
          Não foi possível consultar dados do inventário ou seu acesso foi recusado.
        </p>
      )}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {q.data && (
        <>
          <h2>Saldos por depósito</h2>
          <table>
            <caption>Saldo físico, reservas e disponibilidade</caption>
            <thead>
              <tr>
                {[
                  "Depósito",
                  "Material",
                  "Unidade",
                  "Físico",
                  "Reservado",
                  "Disponível",
                  "Mínimo",
                ].map((t) => (
                  <th key={t} scope="col">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.saldos.map((s) => (
                <tr key={s.depositoId + s.materialId}>
                  <th scope="row">{s.deposito}</th>
                  <td>{s.descricao}</td>
                  <td>{s.unidade}</td>
                  <td>{s.fisico}</td>
                  <td>{s.reservado}</td>
                  <td>{s.disponivel}</td>
                  <td>{s.minimo}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!q.data.encerrada && (q.data.podeSolicitar || q.data.podeAprovar || q.data.podeSair) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const comum = { depositoId: deposito, materialId: material };
                void enviar(
                  operacao,
                  operacao === "ajustes"
                    ? {
                        ...comum,
                        chaveComando: chave,
                        saldoContado: quantidade,
                        justificativa: motivo,
                      }
                    : operacao === "saidas"
                      ? {
                          ...comum,
                          chaveComando: chave,
                          quantidade,
                          atividadeId: atividade,
                          ...(reserva ? { reservaId: reserva } : {}),
                          observacao: motivo,
                        }
                      : { ...comum, estoqueMinimo: quantidade },
                );
              }}
            >
              <fieldset disabled={ocupado || incerto}>
                <legend>Operação de inventário</legend>
                <label>
                  Tipo de operação
                  <select
                    value={operacao}
                    onChange={(e) => {
                      Sacao(e.target.value);
                      Schave(crypto.randomUUID());
                    }}
                  >
                    {q.data.podeSolicitar && <option value="ajustes">Solicitar ajuste</option>}
                    {q.data.podeSair && <option value="saidas">Registrar saída</option>}
                    {q.data.podeAprovar && <option value="minimo">Definir estoque mínimo</option>}
                  </select>
                </label>
                <label>
                  Depósito do inventário
                  <select
                    required
                    value={deposito}
                    onChange={(e) => {
                      Sdeposito(e.target.value);
                      Schave(crypto.randomUUID());
                    }}
                  >
                    <option value="">Selecione</option>
                    {depositos.data?.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nome}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Material do inventário
                  <select
                    required
                    value={material}
                    onChange={(e) => {
                      Smaterial(e.target.value);
                      Schave(crypto.randomUUID());
                    }}
                  >
                    <option value="">Selecione</option>
                    {catalogo.data?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.descricaoPadronizada}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {operacao === "ajustes"
                    ? "Saldo físico contado"
                    : operacao === "minimo"
                      ? "Estoque mínimo"
                      : "Quantidade de saída"}
                  <input
                    required
                    inputMode="decimal"
                    value={quantidade}
                    onChange={(e) => {
                      Squantidade(e.target.value);
                      Schave(crypto.randomUUID());
                    }}
                    pattern="[0-9]+([.][0-9]{1,4})?"
                  />
                </label>
                {operacao !== "minimo" && (
                  <label>
                    Justificativa ou observação
                    <input
                      required={operacao === "ajustes"}
                      minLength={operacao === "ajustes" ? 3 : 0}
                      maxLength={500}
                      value={motivo}
                      onChange={(e) => {
                        Smotivo(e.target.value);
                        Schave(crypto.randomUUID());
                      }}
                    />
                  </label>
                )}
                {operacao === "saidas" && (
                  <>
                    <label>
                      Atividade da saída
                      <select
                        required
                        value={atividade}
                        onChange={(e) => {
                          Satividade(e.target.value);
                          Sreserva("");
                          Schave(crypto.randomUUID());
                        }}
                      >
                        <option value="">Selecione</option>
                        {refs.data?.atividades.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.codigo} — {a.nome}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Reserva da saída
                      <select
                        value={reserva}
                        onChange={(e) => {
                          Sreserva(e.target.value);
                          Schave(crypto.randomUUID());
                        }}
                      >
                        <option value="">Sem reserva</option>
                        {refs.data?.reservas
                          .filter(
                            (r) =>
                              r.depositoId === deposito &&
                              r.materialId === material &&
                              r.atividadeId === atividade &&
                              ["Ativa", "Parcialmente atendida"].includes(r.situacao),
                          )
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.id}
                            </option>
                          ))}
                      </select>
                    </label>
                  </>
                )}
                <button type="submit">Confirmar operação de inventário</button>
              </fieldset>
              {incerto && (
                <button type="submit" disabled={ocupado}>
                  Repetir confirmação anterior
                </button>
              )}
            </form>
          )}
          <h2>Solicitações de ajuste</h2>
          <ul>
            {q.data.ajustes.map((a) => (
              <li key={a.id}>
                {a.id}: {a.saldoAnterior} → {a.saldoContado} — {a.justificativa} — {a.situacao} —
                solicitante {a.solicitanteId}
                {a.motivoDecisao && ` — ${a.motivoDecisao}`}
                {q.data?.podeAprovar && !q.data.encerrada && a.situacao === "Pendente" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void enviar(`ajustes/${a.id}/decisao`, {
                        versao: a.versao,
                        decisao: f.get("decisao"),
                        justificativa: f.get("motivo"),
                      });
                    }}
                  >
                    <fieldset disabled={ocupado}>
                      <legend>Decidir ajuste {a.id}</legend>
                      <label>
                        Decisão
                        <select name="decisao">
                          <option>Aprovado</option>
                          <option>Reprovado</option>
                        </select>
                      </label>
                      <label>
                        Motivo da decisão
                        <input name="motivo" required minLength={3} maxLength={500} />
                      </label>
                      <button type="submit">Confirmar decisão de ajuste</button>
                    </fieldset>
                  </form>
                )}
              </li>
            ))}
          </ul>
          <h2>Histórico de movimentações</h2>
          <label>
            Filtrar material do histórico
            <select value={material} onChange={(e) => Smaterial(e.target.value)}>
              <option value="">Todos</option>
              {catalogo.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.descricaoPadronizada}
                </option>
              ))}
            </select>
          </label>
          <ul>
            {q.data.historico
              .filter((m) => !material || m.materialId === material)
              .map((m) => (
                <li key={m.id}>
                  {m.registradaEm} — {m.tipo} — {m.quantidade} — saldo {m.saldoResultante ?? "—"} —
                  depósito {m.depositoOrigemId} — atividade {m.atividadeId ?? "—"} — autor{" "}
                  {m.responsavelId}
                </li>
              ))}
          </ul>
          <button disabled={ocupado || q.isFetching} onClick={() => void q.refetch()}>
            Atualizar inventário
          </button>
        </>
      )}
    </section>
  );
}
