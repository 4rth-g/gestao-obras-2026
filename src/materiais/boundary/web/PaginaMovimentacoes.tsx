import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  esquemaRegistrarEntrada,
  esquemaRegistrarTransferencia,
  type DadosEntradaMaterial,
  type DadosTransferenciaMaterial,
} from "../../entity/esquema-movimentacao.ts";
import {
  buscarCatalogoMateriais,
  buscarDepositosObra,
  buscarObrasDisponiveis,
  buscarTransferenciasPendentes,
  enviarConfirmacaoTransferencia,
  enviarEntradaMaterial,
  enviarTransferenciaMaterial,
} from "./cliente-materiais.ts";

export function PaginaMovimentacoes() {
  const [obraCodigo, setObraCodigo] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const clienteQuery = useQueryClient();

  const obras = useQuery({ queryKey: ["obras"], queryFn: buscarObrasDisponiveis });
  const catalogo = useQuery({ queryKey: ["materiais-catalogo"], queryFn: buscarCatalogoMateriais });
  const depositos = useQuery({
    queryKey: ["materiais-depositos", obraCodigo],
    queryFn: () => buscarDepositosObra(obraCodigo),
    enabled: Boolean(obraCodigo),
  });
  const pendentes = useQuery({
    queryKey: ["materiais-pendentes", obraCodigo],
    queryFn: () => buscarTransferenciasPendentes(obraCodigo),
    enabled: Boolean(obraCodigo),
  });

  const formEntrada = useForm<DadosEntradaMaterial>({
    resolver: zodResolver(esquemaRegistrarEntrada),
  });

  const formTransf = useForm<DadosTransferenciaMaterial>({
    resolver: zodResolver(esquemaRegistrarTransferencia),
  });

  const mutEntrada = useMutation({ mutationFn: enviarEntradaMaterial });
  const mutTransf = useMutation({ mutationFn: enviarTransferenciaMaterial });
  const mutConfirmar = useMutation({
    mutationFn: (movId: string) => enviarConfirmacaoTransferencia(obraCodigo, movId),
  });

  async function submeterEntrada(dados: DadosEntradaMaterial) {
    setAviso(null);
    const r = await mutEntrada.mutateAsync({ ...dados, obraCodigo });
    if (r.tipo === "Registrada") {
      setAviso("Entrada registrada com sucesso.");
      formEntrada.reset();
    } else if (r.tipo === "RegraNegocio") {
      setAviso(r.mensagem);
    } else if (r.tipo === "SemPermissao") {
      setAviso("Sem permissão para movimentar estoque nesta obra.");
    } else if (r.tipo === "ObraEncerrada") {
      setAviso(`Obra ${r.situacao}: movimentações bloqueadas.`);
    }
  }

  async function submeterTransferencia(dados: DadosTransferenciaMaterial) {
    setAviso(null);
    const r = await mutTransf.mutateAsync({ ...dados, obraCodigo });
    if (r.tipo === "Registrada") {
      setAviso("Transferência enviada. Aguardando confirmação de recebimento no destino.");
      formTransf.reset();
      await clienteQuery.invalidateQueries({ queryKey: ["materiais-pendentes", obraCodigo] });
    } else if (r.tipo === "RegraNegocio") {
      setAviso(r.mensagem);
    } else if (r.tipo === "SemPermissao") {
      setAviso("Sem permissão para transferir materiais nesta obra.");
    }
  }

  async function confirmar(id: string) {
    setAviso(null);
    const r = await mutConfirmar.mutateAsync(id);
    if (r.tipo === "Confirmada") {
      setAviso("Recebimento confirmado e saldo efetivado no depósito de destino.");
      await clienteQuery.invalidateQueries({ queryKey: ["materiais-pendentes", obraCodigo] });
    } else if (r.tipo === "RegraNegocio") {
      setAviso(r.mensagem);
    }
  }

  return (
    <section>
      <h1>Materiais e Estoque — Entradas e Transferências</h1>

      <label>
        Obra{" "}
        <select
          value={obraCodigo}
          onChange={(e) => {
            setObraCodigo(e.target.value);
            formEntrada.setValue("obraCodigo", e.target.value);
            formTransf.setValue("obraCodigo", e.target.value);
          }}
        >
          <option value="">Selecione uma obra…</option>
          {obras.data?.map((o) => (
            <option key={o.codigo} value={o.codigo}>
              {o.codigo} — {o.nome}
            </option>
          ))}
        </select>
      </label>

      {aviso && <p role="status">{aviso}</p>}

      {obraCodigo && (
        <>
          <h2>Registrar Entrada (T-MAT-3)</h2>
          <form onSubmit={formEntrada.handleSubmit(submeterEntrada)} noValidate>
            <input type="hidden" {...formEntrada.register("obraCodigo")} value={obraCodigo} />
            <label>
              Depósito{" "}
              <select {...formEntrada.register("depositoId")}>
                <option value="">Selecione…</option>
                {depositos.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Material{" "}
              <select {...formEntrada.register("materialId")}>
                <option value="">Selecione…</option>
                {catalogo.data?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.codigoInterno} — {m.descricaoPadronizada} ({m.unidadeEstoque})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantidade de entrada{" "}
              <input
                type="number"
                step="0.001"
                {...formEntrada.register("quantidade", { valueAsNumber: true })}
              />
            </label>
            <button type="submit">Registrar entrada</button>
          </form>

          <h2>Transferir entre Depósitos</h2>
          <form onSubmit={formTransf.handleSubmit(submeterTransferencia)} noValidate>
            <input type="hidden" {...formTransf.register("obraCodigo")} value={obraCodigo} />
            <label>
              Depósito de origem{" "}
              <select {...formTransf.register("depositoOrigemId")}>
                <option value="">Selecione…</option>
                {depositos.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Depósito de destino{" "}
              <select {...formTransf.register("depositoDestinoId")}>
                <option value="">Selecione…</option>
                {depositos.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
            {formTransf.formState.errors.depositoDestinoId && (
              <p role="alert">{formTransf.formState.errors.depositoDestinoId.message}</p>
            )}
            <label>
              Material da transferência{" "}
              <select {...formTransf.register("materialId")}>
                <option value="">Selecione…</option>
                {catalogo.data?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.codigoInterno} — {m.descricaoPadronizada}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantidade a transferir{" "}
              <input
                type="number"
                step="0.001"
                {...formTransf.register("quantidade", { valueAsNumber: true })}
              />
            </label>
            <button type="submit">Transferir material</button>
          </form>

          <h2>Transferências Pendentes de Confirmação</h2>
          {pendentes.data?.length === 0 && <p>Nenhuma transferência aguardando confirmação.</p>}
          <ul>
            {pendentes.data?.map((t) => (
              <li key={t.id}>
                {t.materialDescricao} ({t.quantidade} {t.unidadeEstoque}): {t.depositoOrigemNome} →{" "}
                {t.depositoDestinoNome}{" "}
                <button type="button" onClick={() => void confirmar(t.id)}>
                  Confirmar recebimento
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
