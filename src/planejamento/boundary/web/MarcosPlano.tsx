import { useFocarItemPlano } from "./useFocarItemPlano.ts";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { NATUREZAS_MARCO } from "../../entity/tipos.ts";
import {
  esquemaDadosMarco,
  esquemaEdicaoMarco,
  type MarcoPersistido,
} from "../../entity/esquema-marco.ts";
import { buscarMarcos, buscarApoiosMarcos, salvarMarco } from "./cliente-marcos.ts";

type Props = {
  obra: string;
  usuarioId: string;
  podeManter: boolean;
  inicio: string;
  termino: string;
};
const mensagens: Record<string, string> = {
  Cadastrado: "Marco cadastrado.",
  Alterado: "Marco alterado.",
  Cancelado: "Marco cancelado.",
  JaCancelado: "Este Marco já foi cancelado.",
  Conflito:
    "Este Marco foi alterado por outra pessoa. Recarregue os dados antes de salvar novamente.",
  MarcoCancelado: "Um Marco cancelado não pode ser editado.",
  NaoEncontrado: "Marco não encontrado nesta Obra.",
  ObraEncerrada: "A Obra foi encerrada e não permite alterações.",
};
export function MarcosPlano(props: Props) {
  const [editor, setEditor] = useState<{
    acao: "editar" | "cancelar";
    marco: MarcoPersistido;
  } | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const marcos = useQuery({
    queryKey: ["planejamento", props.usuarioId, "marcos", props.obra],
    queryFn: () => buscarMarcos(props.obra),
  });
  useFocarItemPlano(marcos.data, "marco");
  return (
    <section aria-labelledby="marcos-plano">
      <h2 id="marcos-plano">Marcos da Obra</h2>
      {props.podeManter && (
        <EditorMarco {...props} acao="cadastrar" aoMensagem={setMensagem} aoFechar={() => {}} />
      )}
      {marcos.isPending && <p role="status">Carregando Marcos…</p>}
      {marcos.error && (
        <p role="alert">
          {marcos.error.message}
          <button type="button" onClick={() => void marcos.refetch()}>
            Tentar consultar Marcos novamente
          </button>
        </p>
      )}
      {marcos.data?.length === 0 && <p>A Obra ainda não possui Marcos.</p>}
      <ul className="pex-etapas">
        {marcos.data?.map((m) => (
          <li key={m.id} id={`marco-${m.id}`}>
            <strong>{m.nome}</strong>
            <p>
              {m.data} · {m.natureza} · {m.cancelado ? "Cancelado" : "Vigente"}
            </p>
            {m.descricao && <p>{m.descricao}</p>}
            {props.podeManter && !m.cancelado && editor?.marco.id !== m.id && (
              <div className="pex-acoes">
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => {
                    if (
                      editor &&
                      !window.confirm(
                        "Fechar a edição de outro Marco e descartar os dados não salvos?",
                      )
                    )
                      return;
                    setMensagem("");
                    setEditor({ acao: "editar", marco: { ...m } });
                  }}
                >
                  Editar marco
                </button>
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => {
                    if (
                      editor &&
                      !window.confirm(
                        "Fechar a edição de outro Marco e descartar os dados não salvos?",
                      )
                    )
                      return;
                    setMensagem("");
                    setEditor({ acao: "cancelar", marco: { ...m } });
                  }}
                >
                  Cancelar marco
                </button>
              </div>
            )}
            {props.podeManter && editor?.marco.id === m.id && (
              <EditorMarco
                key={`${m.id}:${editor.marco.versao}:${editor.acao}`}
                {...props}
                acao={editor.acao}
                marco={editor.marco}
                aoMensagem={setMensagem}
                aoFechar={() => setEditor(null)}
                aoPendente={setOcupado}
                aoRecarregar={async () => {
                  const r = await marcos.refetch();
                  if (r.error) throw r.error;
                  const atual = r.data?.find((i) => i.id === m.id);
                  if (!atual) {
                    setMensagem("O Marco não existe mais nesta Obra.");
                    setEditor(null);
                  } else if (atual.cancelado) {
                    setMensagem("O Marco já foi cancelado.");
                    setEditor(null);
                  } else {
                    setMensagem("");
                    setEditor({ acao: editor.acao, marco: atual });
                  }
                }}
              />
            )}{" "}
          </li>
        ))}
      </ul>
      {mensagem && <p role="status">{mensagem}</p>}
    </section>
  );
}

type EditorProps = Props & {
  acao: "cadastrar" | "editar" | "cancelar";
  marco?: MarcoPersistido;
  aoMensagem: (m: string) => void;
  aoFechar: () => void;
  aoRecarregar?: () => Promise<void>;
  aoPendente?: (pendente: boolean) => void;
};
function EditorMarco({
  obra,
  usuarioId,
  inicio,
  termino,
  acao,
  marco,
  aoMensagem,
  aoFechar,
  aoRecarregar,
  aoPendente,
}: EditorProps) {
  const cache = useQueryClient();
  const [conflito, setConflito] = useState(false);
  const [recarregando, setRecarregando] = useState(false);
  const prefixo = `marco-${marco?.id ?? "novo"}`;
  const apoios = useQuery({
    queryKey: ["planejamento", usuarioId, "apoios-marcos", obra],
    queryFn: () => buscarApoiosMarcos(obra),
    enabled: acao !== "cancelar",
  });
  const defaults = {
    nome: marco?.nome ?? "",
    data: marco?.data ?? inicio,
    natureza: marco?.natureza ?? "Controle",
    descricao: marco?.descricao ?? "",
    tipoVinculo: marco?.etapaId ? "etapa" : marco?.atividadeId ? "atividade" : "obra",
    vinculoId: marco?.etapaId ?? marco?.atividadeId ?? "",
  };
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    reset,
    formState: { errors, isDirty },
  } = useForm<typeof defaults>({ defaultValues: defaults });
  const tipoVinculo = useWatch({ control, name: "tipoVinculo" });
  const vinculoId = useWatch({ control, name: "vinculoId" });
  const envio = useMutation({
    onMutate: () => aoPendente?.(true),
    onSettled: () => aoPendente?.(false),
    mutationFn: (dados: unknown) => salvarMarco(obra, acao, dados, marco?.id),
    onError: (erro: Error) => aoMensagem(erro.message),
    onSuccess: async (r) => {
      if (r.tipo === "CamposInvalidos") {
        for (const [campo, message] of Object.entries(r.erros)) {
          const destino = campo === "etapaId" || campo === "atividadeId" ? "vinculoId" : campo;
          if (["nome", "data", "natureza", "descricao", "vinculoId"].includes(destino))
            setError(destino as keyof typeof defaults, { message });
        }
        aoMensagem("Confira os campos indicados.");
        return;
      }
      if (r.tipo === "Conflito") setConflito(true);
      if (["Cadastrado", "Alterado", "Cancelado", "JaCancelado"].includes(r.tipo)) {
        await Promise.all([
          cache.invalidateQueries({ queryKey: ["planejamento", usuarioId, "marcos", obra] }),
          cache.invalidateQueries({ queryKey: ["planejamento", usuarioId, "etapas", obra] }),
        ]);
        if (acao === "cadastrar") reset(defaults);
        else aoFechar();
      }
      aoMensagem(
        mensagens[r.tipo] ??
          "Não foi possível gravar. Seus dados foram mantidos para nova tentativa.",
      );
    },
  });
  const enviar = handleSubmit((v) => {
    if (acao === "cancelar") {
      aoMensagem("");
      envio.mutate({ versao: marco?.versao });
      return;
    }
    const entrada = {
      nome: v.nome,
      data: v.data,
      natureza: v.natureza,
      descricao: v.descricao,
      ...(v.tipoVinculo === "etapa"
        ? { etapaId: v.vinculoId }
        : v.tipoVinculo === "atividade"
          ? { atividadeId: v.vinculoId }
          : {}),
      ...(acao === "editar" ? { versao: marco?.versao } : {}),
    };
    const validacao = (acao === "editar" ? esquemaEdicaoMarco : esquemaDadosMarco).safeParse(
      entrada,
    );
    if (!validacao.success) {
      for (const e of validacao.error.issues) {
        const c = e.path.join(".");
        setError(
          (c === "etapaId" || c === "atividadeId" ? "vinculoId" : c) as keyof typeof defaults,
          { message: e.message },
        );
      }
      return;
    }
    aoMensagem("");
    envio.mutate(validacao.data);
  });
  const erro = (c: keyof typeof defaults) =>
    errors[c] && (
      <span id={`${prefixo}-erro-${c}`} role="alert">
        {errors[c]?.message}
      </span>
    );
  const aria = (c: keyof typeof defaults) => ({
    "aria-invalid": !!errors[c],
    "aria-describedby": errors[c] ? `${prefixo}-erro-${c}` : undefined,
  });
  const titulo =
    acao === "cadastrar"
      ? "Cadastrar marco"
      : acao === "editar"
        ? "Editar marco"
        : "Cancelar marco";
  return (
    <section aria-labelledby={`${prefixo}-titulo`}>
      <h3 id={`${prefixo}-titulo`}>{titulo}</h3>
      {apoios.error && acao !== "cancelar" && (
        <p role="alert">
          {apoios.error.message}
          <button type="button" onClick={() => void apoios.refetch()}>
            Tentar carregar vínculos novamente
          </button>
        </p>
      )}
      <form noValidate onSubmit={enviar}>
        <fieldset disabled={envio.isPending || recarregando}>
          <legend>{titulo}</legend>
          {acao === "cancelar" ? (
            <p>
              Confirma o cancelamento de {marco?.nome}? O registro e seus vínculos serão
              preservados.
            </p>
          ) : (
            <>
              <div className="pex-campo">
                <label htmlFor={`${prefixo}-nome`}>Nome do marco</label>
                <input
                  id={`${prefixo}-nome`}
                  maxLength={160}
                  required
                  {...register("nome")}
                  {...aria("nome")}
                />
                {erro("nome")}
              </div>
              <div className="pex-campo">
                <label htmlFor={`${prefixo}-data`}>Data do marco</label>
                <input
                  id={`${prefixo}-data`}
                  type="date"
                  min={inicio}
                  max={termino}
                  required
                  {...register("data")}
                  {...aria("data")}
                />
                {erro("data")}
              </div>
              <div className="pex-campo">
                <label htmlFor={`${prefixo}-natureza`}>Natureza do marco</label>
                <select id={`${prefixo}-natureza`} {...register("natureza")} {...aria("natureza")}>
                  {NATUREZAS_MARCO.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
                {erro("natureza")}
              </div>
              <div className="pex-campo">
                <label htmlFor={`${prefixo}-descricao`}>Descrição do marco (opcional)</label>
                <textarea
                  id={`${prefixo}-descricao`}
                  {...register("descricao")}
                  {...aria("descricao")}
                />
                {erro("descricao")}
              </div>
              <div className="pex-campo">
                <label htmlFor={`${prefixo}-tipo`}>Tipo de vínculo do marco</label>
                <select
                  id={`${prefixo}-tipo`}
                  {...register("tipoVinculo", {
                    onChange: () => setValue("vinculoId", "", { shouldDirty: true }),
                  })}
                >
                  <option value="obra">Somente a Obra</option>
                  <option value="etapa">Etapa</option>
                  <option value="atividade">Atividade</option>
                </select>
              </div>
              {tipoVinculo !== "obra" && (
                <div className="pex-campo">
                  <label htmlFor={`${prefixo}-vinculo`}>Vínculo do marco</label>
                  <select
                    id={`${prefixo}-vinculo`}
                    {...register("vinculoId")}
                    value={vinculoId}
                    {...aria("vinculoId")}
                  >
                    <option value="">
                      {apoios.isPending ? "Carregando vínculos…" : "Selecione um vínculo"}
                    </option>
                    {marco &&
                      vinculoId &&
                      ((tipoVinculo === "etapa" &&
                        marco.etapaId === vinculoId &&
                        !apoios.data?.etapas.some((e) => e.id === vinculoId)) ||
                        (tipoVinculo === "atividade" &&
                          marco.atividadeId === vinculoId &&
                          !apoios.data?.atividades.some((a) => a.id === vinculoId))) && (
                        <option value={vinculoId}>
                          Vínculo atual — aguardando confirmação dos dados
                        </option>
                      )}
                    {tipoVinculo === "etapa"
                      ? apoios.data?.etapas.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.codigo} — {e.nome}
                          </option>
                        ))
                      : apoios.data?.atividades.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.codigo} — {a.nome}
                            {a.cancelada ? " (cancelada)" : ""}
                          </option>
                        ))}
                  </select>
                  {erro("vinculoId")}
                </div>
              )}
            </>
          )}
          <div className="pex-acoes">
            <button type="submit" disabled={conflito}>
              {envio.isPending
                ? "Gravando marco…"
                : acao === "cadastrar"
                  ? "Cadastrar marco"
                  : acao === "editar"
                    ? "Salvar alterações do marco"
                    : "Confirmar cancelamento do marco"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isDirty || window.confirm("Descartar os dados não salvos do Marco?")) {
                  if (acao === "cadastrar") {
                    reset(defaults);
                    aoMensagem("");
                  } else aoFechar();
                }
              }}
            >
              {acao === "cadastrar" ? "Limpar formulário do marco" : "Fechar sem salvar"}
            </button>
            {conflito && aoRecarregar && (
              <button
                type="button"
                onClick={async () => {
                  if (
                    isDirty &&
                    !window.confirm("Descartar os dados digitados e carregar a versão atual?")
                  )
                    return;
                  setRecarregando(true);
                  aoPendente?.(true);
                  try {
                    await aoRecarregar();
                  } catch (e) {
                    aoMensagem(e instanceof Error ? e.message : "Falha ao recarregar.");
                  } finally {
                    setRecarregando(false);
                    aoPendente?.(false);
                  }
                }}
              >
                Recarregar marco atual
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
}
