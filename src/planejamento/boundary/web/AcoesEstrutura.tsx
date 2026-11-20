import { useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Etapa, Atividade } from "../../entity/tipos.ts";
import { PRIORIDADES } from "../../entity/tipos.ts";
import {
  esquemaEdicaoEtapa,
  esquemaEdicaoAtividade,
  esquemaCancelamentoAtividade,
} from "../../entity/esquema-manutencao.ts";
import { buscarAtividades, buscarResponsaveis } from "./cliente-atividades.ts";
import { buscarEtapas } from "./cliente-etapas.ts";
import { manterItem } from "./cliente-manutencao.ts";

type Props = {
  obra: string;
  usuarioId: string;
  item: Etapa | Atividade;
  tipo: "etapas" | "atividades";
  etapas: readonly Etapa[];
};
type Modo = "editar" | "excluir" | "cancelar";
const mensagens: Record<string, string> = {
  Alterada: "Alterações salvas.",
  Excluida: "Etapa excluída.",
  Cancelada: "Atividade cancelada.",
  JaCancelada: "A Atividade já foi cancelada.",
  Conflito:
    "Este item foi alterado por outra pessoa. Recarregue os dados e revise antes de salvar novamente.",
  EtapaReferenciada:
    "A Etapa possui Atividades (inclusive canceladas), Marcos, linha de base ou referências registradas. Ela não pode ser excluída.",
  NomeEmUso: "Já existe uma Etapa com esse nome na Obra.",
  ObraEncerrada: "A Obra foi encerrada e não permite alterações.",
  NaoEncontrada: "O item não existe mais nesta Obra.",
  AtividadeCancelada: "Uma Atividade cancelada não pode ser editada.",
};

export function AcoesEstrutura(props: Props) {
  const cacheAtual = useQueryClient();
  const [edicao, setEdicao] = useState<{ modo: Modo; item: Etapa | Atividade } | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [erroRecarga, setErroRecarga] = useState("");
  const [recarregando, setRecarregando] = useState(false);
  const abrir = (modo: Modo) => {
    setMensagem("");
    setErroRecarga("");
    setEdicao({ modo, item: { ...props.item } });
  };
  const cancelada = "cancelada" in props.item && props.item.cancelada;
  return (
    <div>
      {!cancelada && !edicao && (
        <div className="pex-acoes">
          <button type="button" onClick={() => abrir("editar")}>
            Editar {props.tipo === "etapas" ? "etapa" : "atividade"}
          </button>
          <button
            type="button"
            onClick={() => abrir(props.tipo === "etapas" ? "excluir" : "cancelar")}
          >
            {props.tipo === "etapas" ? "Excluir etapa" : "Cancelar atividade"}
          </button>
        </div>
      )}
      {edicao && (
        <EditorEstrutura
          key={`${edicao.item.id}:${edicao.item.versao ?? 1}:${edicao.modo}`}
          {...props}
          item={edicao.item}
          modo={edicao.modo}
          recarregando={recarregando}
          aoFechar={() => setEdicao(null)}
          aoMensagem={setMensagem}
          aoRecarregar={async () => {
            setRecarregando(true);
            setErroRecarga("");
            try {
              let itens: readonly (Etapa | Atividade)[];
              if (props.tipo === "etapas") {
                const resultado = await buscarEtapas(props.obra);
                itens = resultado.etapas;
                cacheAtual.setQueryData(
                  ["planejamento", props.usuarioId, "etapas", props.obra],
                  resultado,
                );
              } else {
                itens = await buscarAtividades(props.obra);
                cacheAtual.setQueryData(
                  ["planejamento", props.usuarioId, "atividades", props.obra],
                  itens,
                );
              }
              const atual = itens.find((i) => i.id === props.item.id);
              if (!atual) {
                setMensagem("O item não existe mais nesta Obra.");
                setEdicao(null);
              } else {
                setMensagem("");
                setEdicao({ modo: edicao.modo, item: atual });
              }
            } catch (erro) {
              setErroRecarga(erro instanceof Error ? erro.message : "Falha ao recarregar.");
            } finally {
              setRecarregando(false);
            }
          }}
        />
      )}
      {erroRecarga && <p role="alert">{erroRecarga}</p>}
      {mensagem && <p role="status">{mensagem}</p>}
    </div>
  );
}

type EditorProps = Props & {
  modo: Modo;
  recarregando: boolean;
  aoFechar: () => void;
  aoMensagem: (m: string) => void;
  aoRecarregar: () => Promise<void>;
};
function EditorEstrutura({
  obra,
  usuarioId,
  item,
  tipo,
  etapas,
  modo,
  recarregando,
  aoFechar,
  aoMensagem,
  aoRecarregar,
}: EditorProps) {
  const cache = useQueryClient();
  const [conflito, setConflito] = useState(false);
  const atividade = "etapaId" in item ? item : undefined;
  const base: Record<string, string> = {
    nome: item.nome,
    descricao: item.descricao ?? "",
    peso: String(item.peso),
    inicioPlanejado: item.inicioPlanejado,
    terminoPlanejado: item.terminoPlanejado,
    ...(atividade
      ? {
          etapaId: atividade.etapaId,
          prioridade: atividade.prioridade,
          responsavelId: atividade.responsavelId,
        }
      : { ordem: String((item as Etapa).ordem) }),
    motivo: "",
  };
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<Record<string, string>>({ defaultValues: base });
  const responsaveis = useQuery({
    queryKey: ["planejamento", usuarioId, "responsaveis", obra],
    queryFn: () => buscarResponsaveis(obra),
    enabled: tipo === "atividades" && modo === "editar",
  });
  const envio = useMutation({
    mutationFn: (dados: unknown) => manterItem(obra, tipo, item.id, modo, dados),
    onError: (erro: Error) => aoMensagem(erro.message),
    onSuccess: async (r) => {
      if (r.tipo === "CamposInvalidos") {
        for (const [campo, message] of Object.entries(r.erros)) setError(campo, { message });
        aoMensagem("Confira os campos indicados.");
        return;
      }
      if (r.tipo === "NomeEmUso") setError("nome", { message: mensagens.NomeEmUso });
      if (r.tipo === "Conflito") setConflito(true);
      if (["Alterada", "Excluida", "Cancelada", "JaCancelada"].includes(r.tipo)) {
        await Promise.all([
          cache.invalidateQueries({ queryKey: ["planejamento", usuarioId, "etapas", obra] }),
          cache.invalidateQueries({ queryKey: ["planejamento", usuarioId, "atividades", obra] }),
          cache.invalidateQueries({ queryKey: ["planejamento", usuarioId, "dependencias", obra] }),
        ]);
        aoMensagem(mensagens[r.tipo] ?? "Operação concluída.");
        aoFechar();
      } else {
        aoMensagem(
          mensagens[r.tipo] ??
            "Não foi possível gravar. Seus dados foram mantidos para nova tentativa.",
        );
      }
    },
  });
  const fechar = () => {
    if (!isDirty || window.confirm("Descartar os dados não salvos?")) aoFechar();
  };
  const editar = handleSubmit((valores) => {
    const entrada: Record<string, unknown> = { versao: item.versao ?? 1 };
    if (modo === "cancelar") entrada.motivo = valores.motivo;
    else if (modo === "editar")
      for (const campo of [
        "nome",
        "descricao",
        "peso",
        "inicioPlanejado",
        "terminoPlanejado",
        ...(atividade ? ["etapaId", "prioridade", "responsavelId"] : ["ordem"]),
      ])
        entrada[campo] =
          campo === "peso" || campo === "ordem" ? Number(valores[campo]) : valores[campo];
    const schema =
      modo === "cancelar"
        ? esquemaCancelamentoAtividade
        : tipo === "etapas"
          ? esquemaEdicaoEtapa
          : esquemaEdicaoAtividade;
    const validacao = schema.safeParse(entrada);
    if (!validacao.success) {
      for (const issue of validacao.error.issues)
        setError(issue.path.join("."), { message: issue.message });
      return;
    }
    aoMensagem("");
    envio.mutate(validacao.data);
  });
  const prefixo = `edicao-${item.id}`;
  const legend =
    modo === "editar"
      ? `Editar ${tipo === "etapas" ? "etapa" : "atividade"} ${item.codigo}`
      : modo === "excluir"
        ? `Excluir etapa ${item.codigo}`
        : `Cancelar atividade ${item.codigo}`;
  const erro = (campo: string) =>
    errors[campo] && (
      <span id={`${prefixo}-erro-${campo}`} role="alert">
        {errors[campo]?.message}
      </span>
    );
  const aria = (campo: string) => ({
    "aria-invalid": !!errors[campo],
    "aria-describedby": errors[campo] ? `${prefixo}-erro-${campo}` : undefined,
  });
  const campos = [
    { campo: "nome", nome: "Nome", tipo: "text" },
    { campo: "peso", nome: "Peso", tipo: "number" },
    ...(!atividade ? [{ campo: "ordem", nome: "Ordem", tipo: "number" }] : []),
    { campo: "inicioPlanejado", nome: "Início planejado", tipo: "date" },
    { campo: "terminoPlanejado", nome: "Término planejado", tipo: "date" },
  ];
  return (
    <section aria-labelledby={`${prefixo}-titulo`}>
      <h3 id={`${prefixo}-titulo`}>{legend}</h3>
      {responsaveis.error && modo === "editar" && (
        <p role="alert">
          {responsaveis.error.message}
          <button type="button" onClick={() => void responsaveis.refetch()}>
            Tentar carregar responsáveis
          </button>
        </p>
      )}
      <form
        noValidate
        onSubmit={
          modo === "excluir"
            ? (e) => {
                e.preventDefault();
                envio.mutate({ versao: item.versao ?? 1 });
              }
            : editar
        }
      >
        <fieldset disabled={envio.isPending || recarregando}>
          <legend>{legend}</legend>
          {modo === "excluir" ? (
            <p>Confirma a exclusão de {item.nome}? Ela será recusada se houver referências.</p>
          ) : modo === "cancelar" ? (
            <div className="pex-campo">
              <label htmlFor={`${prefixo}-motivo`}>Justificativa do cancelamento</label>
              <textarea
                id={`${prefixo}-motivo`}
                minLength={10}
                maxLength={500}
                required
                {...register("motivo")}
                {...aria("motivo")}
              />
              {erro("motivo")}
            </div>
          ) : (
            <>
              {campos.map((c) => (
                <div className="pex-campo" key={c.campo}>
                  <label htmlFor={`${prefixo}-${c.campo}`}>{c.nome} na edição</label>
                  <input
                    id={`${prefixo}-${c.campo}`}
                    type={c.tipo}
                    step={c.campo === "peso" ? "0.0001" : undefined}
                    {...register(c.campo)}
                    {...aria(c.campo)}
                  />
                  {erro(c.campo)}
                </div>
              ))}
              <div className="pex-campo">
                <label htmlFor={`${prefixo}-descricao`}>Descrição na edição</label>
                <textarea
                  id={`${prefixo}-descricao`}
                  {...register("descricao")}
                  {...aria("descricao")}
                />
                {erro("descricao")}
              </div>
              {atividade && (
                <>
                  <div className="pex-campo">
                    <label htmlFor={`${prefixo}-etapaId`}>Etapa na edição</label>
                    <select id={`${prefixo}-etapaId`} {...register("etapaId")} {...aria("etapaId")}>
                      {etapas.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.codigo} — {e.nome}
                        </option>
                      ))}
                    </select>
                    {erro("etapaId")}
                  </div>
                  <div className="pex-campo">
                    <label htmlFor={`${prefixo}-prioridade`}>Prioridade na edição</label>
                    <select
                      id={`${prefixo}-prioridade`}
                      {...register("prioridade")}
                      {...aria("prioridade")}
                    >
                      {PRIORIDADES.map((prioridade) => (
                        <option key={prioridade}>{prioridade}</option>
                      ))}
                    </select>
                    {erro("prioridade")}
                  </div>
                  <div className="pex-campo">
                    <label htmlFor={`${prefixo}-responsavelId`}>Responsável na edição</label>
                    <select
                      id={`${prefixo}-responsavelId`}
                      {...register("responsavelId")}
                      {...aria("responsavelId")}
                    >
                      <option value="">Selecione um vínculo ativo</option>
                      {!responsaveis.data?.some((r) => r.id === atividade.responsavelId) && (
                        <option value={atividade.responsavelId}>
                          Responsável atual — aguardando confirmação de vínculo
                        </option>
                      )}
                      {responsaveis.data?.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.id} — {r.papeis.join(", ")}
                        </option>
                      ))}
                    </select>
                    {erro("responsavelId")}
                  </div>
                </>
              )}
            </>
          )}
          <div className="pex-acoes">
            <button type="submit" disabled={conflito || envio.isPending}>
              {envio.isPending
                ? "Gravando…"
                : modo === "editar"
                  ? "Salvar alterações"
                  : modo === "excluir"
                    ? "Confirmar exclusão da etapa"
                    : "Confirmar cancelamento da atividade"}
            </button>
            <button type="button" onClick={fechar}>
              Fechar sem salvar
            </button>
            {conflito && (
              <button
                type="button"
                onClick={() => {
                  if (
                    !isDirty ||
                    window.confirm("Descartar os dados informados e carregar a versão atual?")
                  )
                    void aoRecarregar();
                }}
              >
                Recarregar dados atuais
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
}
