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

  const saidaDepositoId = formSaida.watch("depositoId");
  const saidaMaterialId = formSaida.watch("materialId");
  const saidaAtividadeId = formSaida.watch("atividadeId");

  const reservasCompativeis = (reservas.data ?? []).filter((r) => {
    if (saidaDepositoId && r.depositoId !== saidaDepositoId) return false;
    if (saidaMaterialId && r.materialId !== saidaMaterialId) return false;
    if (saidaAtividadeId && r.atividadeId !== saidaAtividadeId) return false;
    return true;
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
        setAviso(
          "Saída registrada. Pendência de apropriação financeira gravada para processamento pelo Orçamento.",
        );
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

      {obras.isError && <p role="alert">Não foi possível carregar a lista de obras.</p>}
      {catalogo.isError && <p role="alert">Não foi possível carregar o catálogo de materiais.</p>}

      <label htmlFor="mov-obra">Obra</label>
      <select
        id="mov-obra"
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

      {aviso && <p role="status">{aviso}</p>}
      {erroOperacao && <p role="alert">{erroOperacao}</p>}

      {obraCodigo && (
        <>
          {depositos.isError && (
            <p role="alert">Não foi possível carregar os depósitos desta obra.</p>
          )}
          {atividades.isError && (
            <p role="alert">Não foi possível carregar as atividades do plano desta obra.</p>
          )}
          {reservas.isError && (
            <p role="alert">Não foi possível carregar as reservas ativas desta obra.</p>
          )}

          <h2>Registrar Entrada (T-MAT-3)</h2>
          <form onSubmit={formEntrada.handleSubmit(submeterEntrada)} noValidate>
            <input type="hidden" {...formEntrada.register("obraCodigo")} value={obraCodigo} />
            <label htmlFor="ent-deposito">Depósito</label>
            <select id="ent-deposito" {...formEntrada.register("depositoId")}>
              <option value="">Selecione…</option>
              {depositos.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
            {formEntrada.formState.errors.depositoId && (
              <p role="alert">{formEntrada.formState.errors.depositoId.message}</p>
            )}

            <label htmlFor="ent-material">Material</label>
            <select id="ent-material" {...formEntrada.register("materialId")}>
              <option value="">Selecione…</option>
              {catalogo.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.codigoInterno} — {m.descricaoPadronizada} ({m.unidadeEstoque})
                </option>
              ))}
            </select>
            {formEntrada.formState.errors.materialId && (
              <p role="alert">{formEntrada.formState.errors.materialId.message}</p>
            )}

            <label htmlFor="ent-quantidade">Quantidade de entrada</label>
            <input
              id="ent-quantidade"
              type="number"
              step="0.0001"
              {...formEntrada.register("quantidade", { valueAsNumber: true })}
            />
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
            <label htmlFor="saida-deposito">Depósito de saída</label>
            <select
              id="saida-deposito"
              {...formSaida.register("depositoId", {
                onChange: () => formSaida.setValue("reservaId", ""),
              })}
            >
              <option value="">Selecione…</option>
              {depositos.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
            {formSaida.formState.errors.depositoId && (
              <p role="alert">{formSaida.formState.errors.depositoId.message}</p>
            )}

            <label htmlFor="saida-material">Material da saída</label>
            <select
              id="saida-material"
              {...formSaida.register("materialId", {
                onChange: () => formSaida.setValue("reservaId", ""),
              })}
            >
              <option value="">Selecione…</option>
              {catalogo.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.codigoInterno} — {m.descricaoPadronizada} ({m.unidadeEstoque})
                </option>
              ))}
            </select>
            {formSaida.formState.errors.materialId && (
              <p role="alert">{formSaida.formState.errors.materialId.message}</p>
            )}

            <label htmlFor="saida-atividade">Atividade vinculada</label>
            <select
              id="saida-atividade"
              {...formSaida.register("atividadeId", {
                onChange: () => formSaida.setValue("reservaId", ""),
              })}
            >
              <option value="">Selecione uma atividade…</option>
              {atividades.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </select>
            {formSaida.formState.errors.atividadeId && (
              <p role="alert">{formSaida.formState.errors.atividadeId.message}</p>
            )}

            <label htmlFor="saida-reserva">Reserva vinculada (opcional)</label>
            <select id="saida-reserva" {...formSaida.register("reservaId")}>
              <option value="">Saída avulsa (sem reserva)</option>
              {reservasCompativeis.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.materialDescricao} — {r.depositoNome} (restante:{" "}
                  {Number((r.quantidadeReservada - r.quantidadeAtendida).toFixed(4))}{" "}
                  {r.unidadeEstoque})
                </option>
              ))}
            </select>

            <label htmlFor="saida-quantidade">Quantidade de saída</label>
            <input
              id="saida-quantidade"
              type="number"
              step="0.0001"
              {...formSaida.register("quantidade", { valueAsNumber: true })}
            />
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
            <label htmlFor="transf-origem">Depósito de origem</label>
            <select id="transf-origem" {...formTransf.register("depositoOrigemId")}>
              <option value="">Selecione…</option>
              {depositos.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
            {formTransf.formState.errors.depositoOrigemId && (
              <p role="alert">{formTransf.formState.errors.depositoOrigemId.message}</p>
            )}

            <label htmlFor="transf-destino">Depósito de destino</label>
            <select id="transf-destino" {...formTransf.register("depositoDestinoId")}>
              <option value="">Selecione…</option>
              {depositos.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
            {formTransf.formState.errors.depositoDestinoId && (
              <p role="alert">{formTransf.formState.errors.depositoDestinoId.message}</p>
            )}

            <label htmlFor="transf-material">Material da transferência</label>
            <select id="transf-material" {...formTransf.register("materialId")}>
              <option value="">Selecione…</option>
              {catalogo.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.codigoInterno} — {m.descricaoPadronizada}
                </option>
              ))}
            </select>
            {formTransf.formState.errors.materialId && (
              <p role="alert">{formTransf.formState.errors.materialId.message}</p>
            )}

            <label htmlFor="transf-quantidade">Quantidade a transferir</label>
            <input
              id="transf-quantidade"
              type="number"
              step="0.0001"
              {...formTransf.register("quantidade", { valueAsNumber: true })}
            />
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
