import { useState } from "react";
import { useForm, type FieldValues, type Path, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ResultadoMovimentacao } from "../../control/movimentar-materiais.ts";
import {
  esquemaRegistrarEntrada,
  esquemaRegistrarSaida,
  esquemaRegistrarTransferencia,
  type DadosEntradaMaterial,
  type DadosSaidaMaterial,
  type DadosTransferenciaMaterial,
} from "../../entity/esquema-movimentacao.ts";
import {
  buscarAtividadesObra,
  buscarCatalogoMateriais,
  buscarDepositosObra,
  buscarObrasDisponiveis,
  buscarReservasAtivasObra,
  buscarTransferenciasPendentes,
  enviarConfirmacaoTransferencia,
  enviarEntradaMaterial,
  enviarSaidaMaterial,
  enviarTransferenciaMaterial,
} from "./cliente-materiais.ts";

function formatarErroResultado<T extends FieldValues>(
  resultado: ResultadoMovimentacao,
  setError?: UseFormSetError<T>,
): string {
  switch (resultado.tipo) {
    case "CamposInvalidos":
      if (setError) {
        for (const [campo, mensagem] of Object.entries(resultado.erros)) {
          setError(campo as Path<T>, { message: mensagem });
        }
      }
      return "Revise os campos destacados no formulário.";
    case "SemPermissao":
      return "Seu perfil ou vínculo não permite executar esta operação nesta obra.";
    case "ObraEncerrada":
      return `Obra ${resultado.situacao}: movimentações de estoque estão bloqueadas.`;
    case "RegraNegocio":
      return resultado.mensagem;
    case "FalhaAoGravar":
    default:
      return "Não foi possível gravar a operação. Os dados foram preservados; tente novamente.";
  }
}

export function PaginaMovimentacoes() {
  const [obraCodigo, setObraCodigo] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [erroOperacao, setErroOperacao] = useState<string | null>(null);
  const clienteQuery = useQueryClient();

  const obras = useQuery({ queryKey: ["obras"], queryFn: buscarObrasDisponiveis });
  const catalogo = useQuery({ queryKey: ["materiais-catalogo"], queryFn: buscarCatalogoMateriais });
  const depositos = useQuery({
    queryKey: ["materiais-depositos", obraCodigo],
    queryFn: () => buscarDepositosObra(obraCodigo),
    enabled: Boolean(obraCodigo),
  });
  const atividades = useQuery({
    queryKey: ["materiais-atividades", obraCodigo],
    queryFn: () => buscarAtividadesObra(obraCodigo),
    enabled: Boolean(obraCodigo),
  });
  const reservas = useQuery({
    queryKey: ["materiais-reservas", obraCodigo],
    queryFn: () => buscarReservasAtivasObra(obraCodigo),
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

  const formSaida = useForm<DadosSaidaMaterial>({
    resolver: zodResolver(esquemaRegistrarSaida),
  });

  const formTransf = useForm<DadosTransferenciaMaterial>({
    resolver: zodResolver(esquemaRegistrarTransferencia),
  });

  const mutEntrada = useMutation({ mutationFn: enviarEntradaMaterial });
  const mutSaida = useMutation({ mutationFn: enviarSaidaMaterial });
  const mutTransf = useMutation({ mutationFn: enviarTransferenciaMaterial });
  const mutConfirmar = useMutation({
    mutationFn: (movId: string) => enviarConfirmacaoTransferencia(obraCodigo, movId),
  });

  function limparMensagens() {
    setAviso(null);
    setErroOperacao(null);
  }

  async function submeterEntrada(dados: DadosEntradaMaterial) {
    if (mutEntrada.isPending) return;
    limparMensagens();
    try {
      const r = await mutEntrada.mutateAsync({ ...dados, obraCodigo });
      if (r.tipo === "Registrada") {
        setAviso("Entrada registrada com sucesso.");
        formEntrada.reset({ obraCodigo });
      } else {
        setErroOperacao(formatarErroResultado(r, formEntrada.setError));
      }
    } catch {
      setErroOperacao("Falha de comunicação ao registrar entrada. Os dados foram preservados.");
    }
  }

  async function submeterSaida(dados: DadosSaidaMaterial) {
    if (mutSaida.isPending) return;
    limparMensagens();
    try {
      const r = await mutSaida.mutateAsync({
        ...dados,
        obraCodigo,
        reservaId: dados.reservaId || undefined,
      });
      if (r.tipo === "Registrada") {
        setAviso("Saída registrada e evento enviado ao Orçamento.");
        formSaida.reset({ obraCodigo });
        await clienteQuery.invalidateQueries({ queryKey: ["materiais-reservas", obraCodigo] });
      } else {
        setErroOperacao(formatarErroResultado(r, formSaida.setError));
      }
    } catch {
      setErroOperacao("Falha de comunicação ao registrar saída. Os dados foram preservados.");
    }
  }

  async function submeterTransferencia(dados: DadosTransferenciaMaterial) {
    if (mutTransf.isPending) return;
    limparMensagens();
    try {
      const r = await mutTransf.mutateAsync({ ...dados, obraCodigo });
      if (r.tipo === "Registrada") {
        setAviso("Transferência enviada. Aguardando confirmação de recebimento no destino.");
        formTransf.reset({ obraCodigo });
        await clienteQuery.invalidateQueries({ queryKey: ["materiais-pendentes", obraCodigo] });
      } else {
        setErroOperacao(formatarErroResultado(r, formTransf.setError));
      }
    } catch {
      setErroOperacao(
        "Falha de comunicação ao registrar transferência. Os dados foram preservados.",
      );
    }
  }

  async function confirmar(id: string) {
    if (mutConfirmar.isPending) return;
    limparMensagens();
    try {
      const r = await mutConfirmar.mutateAsync(id);
      if (r.tipo === "Confirmada") {
        setAviso("Recebimento confirmado e saldo efetivado no depósito de destino.");
        await clienteQuery.invalidateQueries({ queryKey: ["materiais-pendentes", obraCodigo] });
      } else {
        setErroOperacao(formatarErroResultado(r));
      }
    } catch {
      setErroOperacao("Falha de comunicação ao confirmar recebimento. Tente novamente.");
    }
  }

  return (
    <section>
      <h1>Materiais e Estoque — Movimentações</h1>

      <label>
        Obra{" "}
        <select
          value={obraCodigo}
          onChange={(e) => {
            limparMensagens();
            setObraCodigo(e.target.value);
            formEntrada.setValue("obraCodigo", e.target.value);
            formSaida.setValue("obraCodigo", e.target.value);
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
      {erroOperacao && <p role="alert">{erroOperacao}</p>}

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
            {formEntrada.formState.errors.depositoId && (
              <p role="alert">{formEntrada.formState.errors.depositoId.message}</p>
            )}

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
            {formEntrada.formState.errors.materialId && (
              <p role="alert">{formEntrada.formState.errors.materialId.message}</p>
            )}

            <label>
              Quantidade de entrada{" "}
              <input
                type="number"
                step="0.0001"
                {...formEntrada.register("quantidade", { valueAsNumber: true })}
              />
            </label>
            {formEntrada.formState.errors.quantidade && (
              <p role="alert">{formEntrada.formState.errors.quantidade.message}</p>
            )}

            <button type="submit" disabled={mutEntrada.isPending}>
              {mutEntrada.isPending ? "Registrando…" : "Registrar entrada"}
            </button>
          </form>

          <h2>Registrar Saída para Atividade (T-MAT-3)</h2>
          <form onSubmit={formSaida.handleSubmit(submeterSaida)} noValidate>
            <input type="hidden" {...formSaida.register("obraCodigo")} value={obraCodigo} />
            <label>
              Depósito de saída{" "}
              <select {...formSaida.register("depositoId")}>
                <option value="">Selecione…</option>
                {depositos.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
            {formSaida.formState.errors.depositoId && (
              <p role="alert">{formSaida.formState.errors.depositoId.message}</p>
            )}

            <label>
              Material da saída{" "}
              <select {...formSaida.register("materialId")}>
                <option value="">Selecione…</option>
                {catalogo.data?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.codigoInterno} — {m.descricaoPadronizada} ({m.unidadeEstoque})
                  </option>
                ))}
              </select>
            </label>
            {formSaida.formState.errors.materialId && (
              <p role="alert">{formSaida.formState.errors.materialId.message}</p>
            )}

            <label>
              Atividade vinculada{" "}
              <select {...formSaida.register("atividadeId")}>
                <option value="">Selecione uma atividade…</option>
                {atividades.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </select>
            </label>
            {formSaida.formState.errors.atividadeId && (
              <p role="alert">{formSaida.formState.errors.atividadeId.message}</p>
            )}

            <label>
              Reserva vinculada (opcional){" "}
              <select {...formSaida.register("reservaId")}>
                <option value="">Saída avulsa (sem reserva)</option>
                {reservas.data?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.materialDescricao} — {r.depositoNome} (restante:{" "}
                    {r.quantidadeReservada - r.quantidadeAtendida} {r.unidadeEstoque})
                  </option>
                ))}
              </select>
            </label>

            <label>
              Quantidade de saída{" "}
              <input
                type="number"
                step="0.0001"
                {...formSaida.register("quantidade", { valueAsNumber: true })}
              />
            </label>
            {formSaida.formState.errors.quantidade && (
              <p role="alert">{formSaida.formState.errors.quantidade.message}</p>
            )}

            <button type="submit" disabled={mutSaida.isPending}>
              {mutSaida.isPending ? "Registrando saída…" : "Registrar saída"}
            </button>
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
            {formTransf.formState.errors.depositoOrigemId && (
              <p role="alert">{formTransf.formState.errors.depositoOrigemId.message}</p>
            )}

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
            {formTransf.formState.errors.materialId && (
              <p role="alert">{formTransf.formState.errors.materialId.message}</p>
            )}

            <label>
              Quantidade a transferir{" "}
              <input
                type="number"
                step="0.0001"
                {...formTransf.register("quantidade", { valueAsNumber: true })}
              />
            </label>
            {formTransf.formState.errors.quantidade && (
              <p role="alert">{formTransf.formState.errors.quantidade.message}</p>
            )}

            <button type="submit" disabled={mutTransf.isPending}>
              {mutTransf.isPending ? "Transferindo…" : "Transferir material"}
            </button>
          </form>

          <h2>Transferências Pendentes de Confirmação</h2>
          {pendentes.data?.length === 0 && <p>Nenhuma transferência aguardando confirmação.</p>}
          <ul>
            {pendentes.data?.map((t) => (
              <li key={t.id}>
                {t.materialDescricao} ({t.quantidade} {t.unidadeEstoque}): {t.depositoOrigemNome} →{" "}
                {t.depositoDestinoNome}{" "}
                <button
                  type="button"
                  disabled={mutConfirmar.isPending}
                  onClick={() => void confirmar(t.id)}
                >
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
