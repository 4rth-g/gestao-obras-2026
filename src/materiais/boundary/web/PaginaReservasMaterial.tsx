import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import {
  buscarCatalogoMateriais,
  buscarDepositosObra,
  buscarObrasDisponiveis,
} from "./cliente-materiais.ts";
import type { ReservaMaterial, HistoricoReservaMaterial } from "../../entity/reserva-material.ts";
async function consultar<T>(url: string) {
  const r = await requisitar(url);
  if (!r.ok) throw new Error("Consulta recusada ou indisponível");
  return r.json() as Promise<T>;
}
export function PaginaReservasMaterial() {
  const cliente = useQueryClient();
  const [obra, setObra] = useState(""),
    [deposito, setDeposito] = useState(""),
    [material, setMaterial] = useState(""),
    [atividade, setAtividade] = useState("");
  const [quantidade, setQuantidade] = useState(""),
    [validade, setValidade] = useState("");
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [erro, setErro] = useState(""),
    [aviso, setAviso] = useState(""),
    [ocupado, setOcupado] = useState(false);
  const base = `/api/materiais/obras/${encodeURIComponent(obra)}/reservas`;
  const obras = useQuery({ queryKey: ["obras"], queryFn: buscarObrasDisponiveis });
  const catalogo = useQuery({ queryKey: ["materiais-catalogo"], queryFn: buscarCatalogoMateriais });
  const depositos = useQuery({
    queryKey: ["materiais-depositos", obra],
    enabled: Boolean(obra),
    queryFn: () => buscarDepositosObra(obra),
  });
  const lista = useQuery({
    queryKey: ["reservas-material", obra],
    enabled: Boolean(obra),
    queryFn: () =>
      consultar<{
        reservas: ReservaMaterial[];
        historico: HistoricoReservaMaterial[];
        podeOperar: boolean;
      }>(base),
  });
  const atividades = useQuery({
    queryKey: ["atividades-reserva-material", obra],
    enabled: Boolean(obra && lista.data?.podeOperar),
    queryFn: () => consultar<{ id: string; codigo: string; nome: string }[]>(`${base}/atividades`),
  });
  function alterar(setter: (valor: string) => void, valor: string) {
    setter(valor);
    setChave(crypto.randomUUID());
  }
  async function enviar(caminho: string, dados: unknown) {
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const r = await requisitar(base + caminho, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(dados),
      });
      const d = (await r.json()) as {
        tipo: string;
        mensagem?: string;
        erros?: Record<string, string>;
        reserva?: ReservaMaterial;
      };
      if (!r.ok || d.tipo !== "Sucesso") {
        setErro(
          d.mensagem ?? (Object.values(d.erros ?? {}).join("; ") || `Operação recusada: ${d.tipo}`),
        );
        return;
      }
      setAviso(`Reserva ${d.reserva?.situacao}`);
      if (!caminho) {
        setQuantidade("");
        setChave(crypto.randomUUID());
      }
      await cliente.invalidateQueries({ queryKey: ["reservas-material", obra] });
    } catch {
      setErro("Falha de conexão. Os dados foram preservados; tente novamente.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section>
      <h1>Reservas de materiais</h1>
      <label>
        Obra da reserva
        <select
          value={obra}
          onChange={(e) => {
            alterar(setObra, e.target.value);
            setDeposito("");
            setAtividade("");
            setErro("");
            setAviso("");
          }}
        >
          <option value="">Selecione</option>
          {obras.data?.map((o) => (
            <option key={o.codigo} value={o.codigo}>
              {o.codigo} — {o.nome}
            </option>
          ))}
        </select>
      </label>
      {(obras.isError ||
        catalogo.isError ||
        depositos.isError ||
        lista.isError ||
        atividades.isError) && (
        <p role="alert">Não foi possível consultar os dados ou seu acesso foi recusado.</p>
      )}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {lista.data?.podeOperar && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void enviar("", {
              chaveComando: chave,
              depositoId: deposito,
              materialId: material,
              atividadeId: atividade,
              quantidade: quantidade.replace(",", "."),
              validade,
            });
          }}
        >
          <fieldset disabled={ocupado}>
            <legend>Reservar material</legend>
            <label>
              Depósito da reserva
              <select
                required
                value={deposito}
                onChange={(e) => alterar(setDeposito, e.target.value)}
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
              Material da reserva
              <select
                required
                value={material}
                onChange={(e) => alterar(setMaterial, e.target.value)}
              >
                <option value="">Selecione</option>
                {catalogo.data?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.descricaoPadronizada} ({m.unidadeEstoque})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Atividade da reserva
              <select
                required
                value={atividade}
                onChange={(e) => alterar(setAtividade, e.target.value)}
              >
                <option value="">Selecione</option>
                {atividades.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.codigo} — {a.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantidade reservada
              <input
                required
                inputMode="decimal"
                value={quantidade}
                onChange={(e) => alterar(setQuantidade, e.target.value)}
              />
            </label>
            <label>
              Validade da reserva
              <input
                required
                type="date"
                value={validade}
                onChange={(e) => alterar(setValidade, e.target.value)}
              />
            </label>
            <button type="submit">Confirmar reserva de material</button>
          </fieldset>
        </form>
      )}
      <h2>Reservas da obra</h2>
      <button type="button" disabled={!obra || ocupado} onClick={() => void lista.refetch()}>
        Atualizar reservas
      </button>
      <ul>
        {lista.data?.reservas.map((r) => (
          <li key={r.id}>
            {catalogo.data?.find((m) => m.id === r.materialId)?.descricaoPadronizada ??
              r.materialId}{" "}
            — {r.quantidadeReservada} reservados, {r.quantidadeAtendida} atendidos — {r.situacao} —
            validade {r.validade}
            {lista.data.podeOperar && ["Ativa", "Parcialmente atendida"].includes(r.situacao) && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void enviar(`/${r.id}/cancelamento`, { versao: r.versao })}
              >
                Cancelar reserva {r.id}
              </button>
            )}
          </li>
        ))}
      </ul>
      <h2>Histórico de reservas</h2>
      <ul>
        {lista.data?.historico.map((h) => (
          <li key={h.id}>
            {h.instante} — {h.operacao} — {h.situacao} — reserva {h.reservaId} — autor{" "}
            {h.autorId ?? "Sistema"}
          </li>
        ))}
      </ul>
    </section>
  );
}
