import { useFocarItemPlano } from "./useFocarItemPlano.ts";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { TIPOS_DEPENDENCIA, type Atividade } from "../../entity/tipos.ts";
import {
  esquemaDadosDependencia,
  esquemaEdicaoDependencia,
  type DependenciaPersistida,
} from "../../entity/esquema-dependencia.ts";
import { buscarDependencias, salvarDependencia } from "./cliente-dependencias.ts";
type Props = { obra: string; usuarioId: string; podeManter: boolean };
const mensagens: Record<string, string> = {
  Cadastrada: "Dependência cadastrada.",
  Alterada: "Dependência alterada.",
  Excluida: "Dependência excluída.",
  Conflito:
    "Esta Dependência foi alterada por outra pessoa. Recarregue os dados antes de salvar novamente.",
  NaoEncontrada: "A Dependência não existe mais nesta Obra. Recarregue os dados.",
  ObraEncerrada: "A Obra foi encerrada e não permite alterações.",
};
export function DependenciasPlano(props: Props) {
  const dados = useQuery({
    queryKey: ["planejamento", props.usuarioId, "dependencias", props.obra],
    queryFn: () => buscarDependencias(props.obra),
  });
  useFocarItemPlano(dados.data, "dependencia");
  const [editor, setEditor] = useState<{
    acao: "editar" | "excluir";
    dep: DependenciaPersistida;
  } | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const atividades = dados.data?.atividades ?? [];
  const nome = (id: string) => {
    const a = atividades.find((a) => a.id === id);
    return a ? `${a.codigo} — ${a.nome}${a.cancelada ? " (cancelada)" : ""}` : id;
  };
  const abrir = (acao: "editar" | "excluir", dep: DependenciaPersistida) => {
    if (editor && !window.confirm("Descartar os dados da edição anterior?")) return;
    setMensagem("");
    setEditor({ acao, dep: { ...dep } });
  };
  return (
    <section aria-labelledby="dependencias-plano">
      <h2 id="dependencias-plano">Relações entre Atividades</h2>
      <p>
        As datas são inclusivas. Na relação Término-Início com defasagem zero, a sucessora começa no
        próximo dia útil. Nenhuma data é alterada automaticamente.
      </p>
      {dados.isPending && <p role="status">Carregando Dependências…</p>}
      {dados.error && (
        <p role="alert">
          {dados.error.message}
          <button type="button" onClick={() => void dados.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {props.podeManter &&
        dados.data &&
        (atividades.length >= 2 ? (
          <EditorDependencia
            {...props}
            atividades={atividades}
            acao="cadastrar"
            aoMensagem={setMensagem}
            aoFechar={() => {}}
          />
        ) : (
          <p>Cadastre pelo menos duas Atividades para definir uma Dependência.</p>
        ))}
      {props.podeManter && editor && (
        <EditorDependencia
          key={`${editor.dep.id}:${editor.dep.versao}:${editor.acao}`}
          {...props}
          atividades={atividades}
          acao={editor.acao}
          dependencia={editor.dep}
          aoMensagem={setMensagem}
          aoFechar={() => setEditor(null)}
          aoPendente={setOcupado}
          aoRecarregar={async () => {
            const r = await dados.refetch();
            if (r.error) throw r.error;
            const atual = r.data?.dependencias.find((d) => d.id === editor.dep.id);
            if (!atual) {
              setMensagem("A Dependência não existe mais nesta Obra.");
              setEditor(null);
            } else {
              setMensagem("");
              setEditor({ acao: editor.acao, dep: atual });
            }
          }}
        />
      )}
      {!!dados.data?.coerencia.ciclo.length && (
        <div role="alert">
          <h3>Há Atividades bloqueadas por um ciclo no plano</h3>
          <ul>
            {dados.data.coerencia.ciclo.map((id) => (
              <li key={id}>{nome(id)}</li>
            ))}
          </ul>
        </div>
      )}
      <section aria-labelledby="conflitos-datas">
        <h3 id="conflitos-datas">Conflitos de datas</h3>
        {dados.data &&
          dados.data.coerencia.conflitos.length === 0 &&
          dados.data.coerencia.foraCalendario.length === 0 && (
            <p>Nenhum conflito de datas nas Dependências vigentes.</p>
          )}
        <ul>
          {dados.data?.coerencia.conflitos.map((c) => (
            <li key={c.dependenciaId}>
              <p>Predecessora: {nome(c.predecessoraId)}</p>
              <p>Sucessora: {nome(c.sucessoraId)}</p>
              <p>
                {c.campo === "inicioPlanejado" ? "Início" : "Término"} informado: {c.dataInformada}.
                Data mínima: {c.dataMinima}. Diferença: {c.diferencaDiasUteis} dia(s) útil(eis).
              </p>
              <Link
                to={`/planejamento?obra=${encodeURIComponent(props.obra)}#atividade-${c.sucessoraId}`}
              >
                {props.podeManter ? "Ajustar datas da sucessora" : "Consultar Atividade sucessora"}
              </Link>
            </li>
          ))}
        </ul>
        {dados.data?.coerencia.foraCalendario.map((id) => (
          <p role="alert" key={id}>
            Uma defasagem produz data fora do calendário suportado.{" "}
            <a href={`#dependencia-${id}`}>Consultar a relação</a>
          </p>
        ))}
      </section>
      <h3>Dependências cadastradas</h3>
      {dados.data?.dependencias.length === 0 && <p>A Obra ainda não possui Dependências.</p>}
      <ul className="pex-etapas">
        {dados.data?.dependencias.map((d) => (
          <li id={`dependencia-${d.id}`} key={d.id}>
            <p>Predecessora: {nome(d.predecessoraId)}</p>
            <p>Sucessora: {nome(d.sucessoraId)}</p>
            <p>
              {d.tipo} · Defasagem: {d.defasagem} dia(s) útil(eis).
            </p>
            {props.podeManter && editor?.dep.id !== d.id && (
              <div className="pex-acoes">
                <button type="button" disabled={ocupado} onClick={() => abrir("editar", d)}>
                  Editar dependência
                </button>
                <button type="button" disabled={ocupado} onClick={() => abrir("excluir", d)}>
                  Excluir dependência
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {mensagem && <p role="status">{mensagem}</p>}
    </section>
  );
}

type EditorProps = Props & {
  atividades: readonly Atividade[];
  acao: "cadastrar" | "editar" | "excluir";
  dependencia?: DependenciaPersistida;
  aoMensagem: (m: string) => void;
  aoFechar: () => void;
  aoPendente?: (p: boolean) => void;
  aoRecarregar?: () => Promise<void>;
};
function EditorDependencia({
  obra,
  usuarioId,
  atividades,
  acao,
  dependencia,
  aoMensagem,
  aoFechar,
  aoPendente,
  aoRecarregar,
}: EditorProps) {
  const cache = useQueryClient();
  const [conflito, setConflito] = useState(false);
  const [ciclo, setCiclo] = useState<string[]>([]);
  const [recarregando, setRecarregando] = useState(false);
  const defaults = {
    predecessoraId: dependencia?.predecessoraId ?? atividades[0]?.id ?? "",
    sucessoraId: dependencia?.sucessoraId ?? atividades[1]?.id ?? "",
    tipo: dependencia?.tipo ?? TIPOS_DEPENDENCIA[0],
    defasagem: String(dependencia?.defasagem ?? 0),
  };
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<typeof defaults>({ defaultValues: defaults });
  const envio = useMutation({
    mutationFn: (dados: unknown) => salvarDependencia(obra, acao, dados, dependencia?.id),
    onMutate: () => aoPendente?.(true),
    onSettled: () => aoPendente?.(false),
    onError: (e: Error) => aoMensagem(e.message),
    onSuccess: async (r) => {
      if (r.tipo === "CamposInvalidos") {
        for (const [campo, message] of Object.entries(r.erros))
          if (["predecessoraId", "sucessoraId", "tipo", "defasagem"].includes(campo))
            setError(campo as keyof typeof defaults, { message });
        aoMensagem("Confira os campos indicados.");
        return;
      }
      if (r.tipo === "Ciclo") {
        setCiclo(r.atividadeIds);
        aoMensagem("A relação produziria um ciclo e não foi gravada.");
        await cache.invalidateQueries({
          queryKey: ["planejamento", usuarioId, "dependencias", obra],
        });
        return;
      }
      if (r.tipo === "Conflito" || r.tipo === "NaoEncontrada") setConflito(true);
      if (["Cadastrada", "Alterada", "Excluida"].includes(r.tipo)) {
        await cache.invalidateQueries({
          queryKey: ["planejamento", usuarioId, "dependencias", obra],
        });
        if (acao === "cadastrar") reset(defaults);
        else aoFechar();
      }
      aoMensagem(
        mensagens[r.tipo] ??
          "Não foi possível gravar. Seus dados foram mantidos para nova tentativa.",
      );
    },
  });
  const prefixo = `dependencia-${dependencia?.id ?? "nova"}-form`;
  const titulo =
    acao === "cadastrar"
      ? "Cadastrar dependência"
      : acao === "editar"
        ? "Editar dependência"
        : "Excluir dependência";
  const enviar = handleSubmit((v) => {
    setCiclo([]);
    if (acao === "excluir") {
      aoMensagem("");
      envio.mutate({ versao: dependencia?.versao });
      return;
    }
    const entrada = {
      predecessoraId: v.predecessoraId,
      sucessoraId: v.sucessoraId,
      tipo: v.tipo,
      defasagem: v.defasagem.trim() === "" ? NaN : Number(v.defasagem),
      ...(acao === "editar" ? { versao: dependencia?.versao } : {}),
    };
    const resultado = (
      acao === "editar" ? esquemaEdicaoDependencia : esquemaDadosDependencia
    ).safeParse(entrada);
    if (!resultado.success) {
      for (const issue of resultado.error.issues)
        setError(issue.path.join(".") as keyof typeof defaults, { message: issue.message });
      return;
    }
    aoMensagem("");
    envio.mutate(resultado.data);
  });
  const erro = (c: keyof typeof defaults) =>
    errors[c] && (
      <span role="alert" id={`${prefixo}-erro-${c}`}>
        {errors[c]?.message}
      </span>
    );
  const aria = (c: keyof typeof defaults) => ({
    "aria-invalid": !!errors[c],
    "aria-describedby": errors[c] ? `${prefixo}-erro-${c}` : undefined,
  });
  return (
    <section aria-labelledby={`${prefixo}-titulo`}>
      <h3 id={`${prefixo}-titulo`}>{titulo}</h3>
      <form noValidate onSubmit={enviar}>
        <fieldset disabled={envio.isPending || recarregando}>
          <legend>{titulo}</legend>
          {acao === "excluir" ? (
            <p>Confirma a exclusão desta relação? As datas e as Atividades serão preservadas.</p>
          ) : (
            <>
              {(["predecessoraId", "sucessoraId"] as const).map((c) => (
                <div className="pex-campo" key={c}>
                  <label htmlFor={`${prefixo}-${c}`}>
                    {c === "predecessoraId" ? "Atividade predecessora" : "Atividade sucessora"}
                  </label>
                  <select id={`${prefixo}-${c}`} {...register(c)} {...aria(c)}>
                    <option value="">Selecione uma Atividade</option>
                    {atividades.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.codigo} — {a.nome}
                        {a.cancelada ? " (cancelada)" : ""}
                      </option>
                    ))}
                  </select>
                  {erro(c)}
                </div>
              ))}
              <div className="pex-campo">
                <label htmlFor={`${prefixo}-tipo`}>Tipo de dependência</label>
                <select id={`${prefixo}-tipo`} {...register("tipo")} {...aria("tipo")}>
                  {TIPOS_DEPENDENCIA.map((tipo) => (
                    <option key={tipo}>{tipo}</option>
                  ))}
                </select>
                {erro("tipo")}
              </div>
              <div className="pex-campo">
                <label htmlFor={`${prefixo}-defasagem`}>Defasagem em dias úteis</label>
                <input
                  id={`${prefixo}-defasagem`}
                  type="number"
                  step="1"
                  required
                  {...register("defasagem")}
                  {...aria("defasagem")}
                />
                {erro("defasagem")}
                <p>Valores negativos permitem antecipação; positivos, postergação.</p>
              </div>
            </>
          )}
          <div className="pex-acoes">
            <button type="submit" disabled={conflito}>
              {envio.isPending
                ? "Gravando dependência…"
                : acao === "cadastrar"
                  ? "Cadastrar dependência"
                  : acao === "editar"
                    ? "Salvar alterações da dependência"
                    : "Confirmar exclusão da dependência"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isDirty || window.confirm("Descartar os dados não salvos da Dependência?")) {
                  if (acao === "cadastrar") {
                    reset(defaults);
                    setCiclo([]);
                    aoMensagem("");
                  } else aoFechar();
                }
              }}
            >
              {acao === "cadastrar" ? "Limpar formulário da dependência" : "Fechar sem salvar"}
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
                Recarregar dependência atual
              </button>
            )}
          </div>
        </fieldset>
      </form>
      {ciclo.length > 0 && (
        <div role="alert">
          <p>Atividades bloqueadas pelo ciclo proposto:</p>
          <ul>
            {ciclo.map((id) => (
              <li key={id}>{atividades.find((a) => a.id === id)?.nome ?? id}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
