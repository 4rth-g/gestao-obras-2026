import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import {
  CATEGORIAS_OCORRENCIA,
  GRAVIDADES,
  SITUACOES_OCORRENCIA,
  type Ocorrencia,
} from "../../entity/ocorrencia.ts";
import "./controle.css";
type Item = Omit<Ocorrencia, "impressao" | "chaveComando">;
type Dados = {
  ocorrencias: Item[];
  historico: {
    id: string;
    ocorrenciaId: string;
    situacao: string;
    autorId: string;
    instante: string;
  }[];
  evidencias: {
    id: string;
    ocorrenciaId: string;
    tipo: string;
    mime: string;
    tamanho: number;
    hash: string;
  }[];
  etapas: { id: string; codigo: string; nome: string }[];
  atividades: { id: string; codigo: string; nome: string; cancelada: boolean }[];
  podeRegistrar: boolean;
  podeAlterarSituacao: boolean;
  encerrada: boolean;
  financeiroConectado: boolean;
  repasses: {
    id: string;
    ocorrenciaId: string;
    destino: string;
    entregue: boolean;
    tentativas: number;
  }[];
};
const vazio = {
  alvo: "",
  categoria: "Climática",
  gravidade: "Baixa",
  descricao: "",
  impactoDias: "0",
  custo: "0.00",
  indisponibilidadePessoal: false,
  corrigeId: "",
};
const mensagens: Record<string, string> = {
  AcessoNegado: "Sem permissão para esta operação na Obra.",
  ObraEncerrada: "Obra encerrada: novos registros estão bloqueados.",
  AlvoInvalido: "Selecione Etapa ou Atividade desta Obra.",
  CorrecaoInvalida: "A ocorrência original não pertence à Obra.",
  PeriodoInvalido: "O impacto em dias excede o calendário suportado.",
  AtividadeCancelada: "A Atividade está cancelada.",
  ChaveReutilizada: "Comando já utilizado com outros dados.",
  Conflito: "A ocorrência mudou. Recarregue a lista antes de avançar a situação.",
  TransicaoInvalida: "Avance somente para a próxima situação da ocorrência.",
  IntegracaoFinanceiraIndisponivel:
    "O módulo financeiro está indisponível. A ocorrência não foi gravada; os campos foram preservados.",
  FalhaNaIntegracaoOuGravacao:
    "Não foi possível confirmar o registro e seus efeitos. Os campos foram preservados.",
  EvidenciaInvalida: "Envie imagem PNG, JPEG, GIF, WebP ou PDF dentro do limite configurado.",
  FalhaAoAnexar: "Não foi possível anexar a evidência. Selecione o arquivo novamente para tentar.",
  CamposInvalidos: "Confira os campos obrigatórios e os valores informados.",
};
async function obter<T>(url: string): Promise<T> {
  const r = await requisitar(url);
  if (!r.ok)
    throw new Error(
      r.status === 403 ? mensagens.AcessoNegado : "Não foi possível consultar os dados.",
    );
  return r.json() as Promise<T>;
}
export function PaginaOcorrencias() {
  const cache = useQueryClient();
  const [obra, setObra] = useState("");
  const [form, setForm] = useState(vazio);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const envioAtivo = useRef(false);
  const tentativasArquivo = useRef(new Map<string, { arquivo: File; chave: string }>());
  const obras = useQuery({
    queryKey: ["controle", "obras"],
    queryFn: () => obter<{ codigo: string; nome: string }[]>("/api/obras"),
    retry: false,
  });
  const consulta = useQuery({
    queryKey: ["controle", "ocorrencias", obra],
    enabled: !!obra,
    queryFn: () => obter<Dados>(`/api/controle/obras/${encodeURIComponent(obra)}/ocorrencias`),
    retry: false,
  });
  const d = consulta.data;
  function alterar(p: Partial<typeof vazio>) {
    setForm((f) => ({ ...f, ...p }));
    setChave(crypto.randomUUID());
    setErro("");
    setMensagem("");
  }
  async function atualizar() {
    await cache.invalidateQueries({ queryKey: ["controle", "ocorrencias", obra] });
    await cache.invalidateQueries({ queryKey: ["pessoas", "realocacoes", obra] });
    await cache.invalidateQueries({ queryKey: ["planejamento"] });
  }
  async function enviar(url: string, body: BodyInit, headers?: HeadersInit) {
    if (envioAtivo.current) return false;
    envioAtivo.current = true;
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const r = await requisitar(url, { method: "POST", headers, body });
      const resultado = (await r.json()) as {
        tipo: string;
        codigo?: string;
        pendentes?: number;
        campos?: { campo: string; mensagem: string }[];
      };
      if (!r.ok) {
        setErro(
          resultado.campos?.map((c) => `${c.campo}: ${c.mensagem}`).join("; ") ||
            mensagens[resultado.tipo] ||
            "Não foi possível confirmar a operação.",
        );
        return false;
      }
      setMensagem(
        resultado.tipo === "OcorrenciaRegistrada"
          ? `Ocorrência ${resultado.codigo} registrada.`
          : resultado.tipo === "EvidenciaAnexada"
            ? "Evidência anexada."
            : resultado.tipo === "RepassesConsultados"
              ? `Repasses conferidos: ${resultado.pendentes} pendente(s).`
              : "Situação atualizada.",
      );
      await atualizar();
      return true;
    } catch {
      setErro(
        "Falha de conexão. Os campos foram preservados. Recarregue a lista para conferir o resultado antes de repetir.",
      );
      return false;
    } finally {
      envioAtivo.current = false;
      setOcupado(false);
    }
  }
  async function registrar() {
    if (ocupado) return;
    const valor = form.custo.replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(valor)) {
      setErro("Informe estimativa não negativa com até duas casas decimais.");
      return;
    }
    const [inteiro, fracao = ""] = valor.split(".");
    const [tipo, id] = form.alvo.split(":");
    const dados = {
      chaveComando: chave,
      ...(id ? { [tipo === "atividade" ? "atividadeId" : "etapaId"]: id } : {}),
      ...(form.corrigeId ? { corrigeId: form.corrigeId } : {}),
      categoria: form.categoria,
      gravidade: form.gravidade,
      descricao: form.descricao,
      impactoDias: Number(form.impactoDias),
      impactoCentavos: Number(inteiro) * 100 + Number(fracao.padEnd(2, "0")),
      indisponibilidadePessoal: form.indisponibilidadePessoal,
    };
    if (
      await enviar(
        `/api/controle/obras/${encodeURIComponent(obra)}/ocorrencias`,
        JSON.stringify(dados),
        { "content-type": "application/json" },
      )
    ) {
      setForm(vazio);
      setChave(crypto.randomUUID());
    }
  }
  async function baixar(id: string) {
    setErro("");
    try {
      const r = await requisitar(
        `/api/controle/obras/${encodeURIComponent(obra)}/ocorrencias/evidencias/${id}`,
      );
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `evidencia-${id}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setErro("Não foi possível obter a evidência com integridade verificada.");
    }
  }
  async function anexar(ocorrenciaId: string, arquivo: File) {
    if (envioAtivo.current) return;
    const anterior = tentativasArquivo.current.get(ocorrenciaId);
    const mesmoArquivo =
      anterior &&
      anterior.arquivo.name === arquivo.name &&
      anterior.arquivo.lastModified === arquivo.lastModified &&
      anterior.arquivo.size === arquivo.size &&
      anterior.arquivo.type === arquivo.type &&
      (await anterior.arquivo.arrayBuffer().then(async (bytes) => {
        const novos = new Uint8Array(await arquivo.arrayBuffer());
        return new Uint8Array(bytes).every((b, i) => novos[i] === b);
      }));
    const tentativa = mesmoArquivo && anterior ? anterior : { arquivo, chave: crypto.randomUUID() };
    tentativasArquivo.current.set(ocorrenciaId, tentativa);
    const dados = new FormData();
    dados.append("chaveComando", tentativa.chave);
    dados.append("arquivo", arquivo);
    if (
      await enviar(
        `/api/controle/obras/${encodeURIComponent(obra)}/ocorrencias/${ocorrenciaId}/evidencias`,
        dados,
      )
    )
      tentativasArquivo.current.delete(ocorrenciaId);
  }
  return (
    <div className="ctl-pagina">
      <h1>Ocorrências da Obra</h1>
      {erro && <p role="alert">{erro}</p>}
      {mensagem && <p role="status">{mensagem}</p>}
      {obras.error && <p role="alert">{obras.error.message}</p>}
      <label htmlFor="oco-obra">Obra da ocorrência</label>
      <select
        id="oco-obra"
        disabled={ocupado}
        value={obra}
        onChange={(e) => {
          setObra(e.target.value);
          tentativasArquivo.current.clear();
          setForm(vazio);
          setChave(crypto.randomUUID());
          setErro("");
          setMensagem("");
        }}
      >
        <option value="">Selecione</option>
        {obras.data?.map((o) => (
          <option key={o.codigo} value={o.codigo}>
            {o.codigo} — {o.nome}
          </option>
        ))}
      </select>
      {consulta.isFetching && obra && <p role="status">Consultando ocorrências…</p>}
      {consulta.error && <p role="alert">{consulta.error.message}</p>}
      {obra && (
        <button disabled={ocupado} onClick={() => void consulta.refetch()}>
          Recarregar ocorrências
        </button>
      )}
      {d && (
        <>
          {d.encerrada && <p>Obra encerrada: registros preservados para consulta.</p>}
          {!d.financeiroConectado && (
            <p>
              Impactos financeiros são registrados e ficam pendentes de repasse até a conexão com
              Orçamento. Não representam custo realizado.
            </p>
          )}
          {d.podeRegistrar && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void registrar();
              }}
            >
              <fieldset disabled={ocupado || d.encerrada}>
                <legend>Registrar ocorrência</legend>
                {form.corrigeId && (
                  <p>
                    Nova ocorrência vinculada à original {form.corrigeId}. O registro anterior e
                    seus efeitos permanecem preservados.
                  </p>
                )}
                <label htmlFor="oco-alvo">Etapa ou Atividade (opcional)</label>
                <select
                  id="oco-alvo"
                  value={form.alvo}
                  onChange={(e) => alterar({ alvo: e.target.value })}
                >
                  <option value="">Obra inteira</option>
                  <optgroup label="Etapas">
                    {d.etapas.map((t) => (
                      <option value={`etapa:${t.id}`} key={t.id}>
                        {t.codigo} — {t.nome}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Atividades">
                    {d.atividades
                      .filter((a) => !a.cancelada)
                      .map((a) => (
                        <option value={`atividade:${a.id}`} key={a.id}>
                          {a.codigo} — {a.nome}
                        </option>
                      ))}
                  </optgroup>
                </select>
                <label htmlFor="oco-categoria">Categoria</label>
                <select
                  id="oco-categoria"
                  value={form.categoria}
                  onChange={(e) => alterar({ categoria: e.target.value })}
                >
                  {CATEGORIAS_OCORRENCIA.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <label htmlFor="oco-gravidade">Gravidade</label>
                <select
                  id="oco-gravidade"
                  value={form.gravidade}
                  onChange={(e) => alterar({ gravidade: e.target.value })}
                >
                  {GRAVIDADES.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
                <label htmlFor="oco-descricao">Descrição da ocorrência</label>
                <textarea
                  id="oco-descricao"
                  required
                  maxLength={2000}
                  value={form.descricao}
                  onChange={(e) => alterar({ descricao: e.target.value })}
                />
                <label htmlFor="oco-dias">Impacto estimado em prazo (dias)</label>
                <input
                  id="oco-dias"
                  type="number"
                  min="0"
                  max="2147483647"
                  step="1"
                  required
                  value={form.impactoDias}
                  onChange={(e) => alterar({ impactoDias: e.target.value })}
                />
                <label htmlFor="oco-custo">Impacto estimado em custo (R$)</label>
                <input
                  id="oco-custo"
                  inputMode="decimal"
                  required
                  value={form.custo}
                  onChange={(e) => alterar({ custo: e.target.value })}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={form.indisponibilidadePessoal}
                    onChange={(e) => alterar({ indisponibilidadePessoal: e.target.checked })}
                  />
                  Indisponibilidade de mão de obra
                </label>
                <button>Registrar ocorrência</button>
                {form.corrigeId && (
                  <button type="button" onClick={() => alterar({ corrigeId: "" })}>
                    Cancelar vínculo de correção
                  </button>
                )}
              </fieldset>
            </form>
          )}
          <section aria-label="Ocorrências registradas">
            <h2>Ocorrências registradas</h2>
            {d.ocorrencias.length === 0 && <p>Nenhuma ocorrência registrada nesta Obra.</p>}
            <ul>
              {d.ocorrencias.map((o) => {
                const proxima = SITUACOES_OCORRENCIA[SITUACOES_OCORRENCIA.indexOf(o.situacao) + 1];
                return (
                  <li key={o.id}>
                    <h3>
                      {o.codigo} — {o.categoria}
                    </h3>
                    <p>{o.descricao}</p>
                    <p>
                      Gravidade: {o.gravidade} · Situação: {o.situacao} · Prazo estimado:{" "}
                      {o.impactoDias} dia(s) · Custo estimado:{" "}
                      {(o.impactoCentavos / 100).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </p>
                    <p>
                      {o.atividadeId
                        ? `Atividade: ${o.atividadeId}`
                        : o.etapaId
                          ? `Etapa: ${o.etapaId}`
                          : "Obra inteira"}{" "}
                      · Autor: {o.autorId} · Registro: {o.registradaEm}
                    </p>
                    {o.corrigeId && <p>Corrige: {o.corrigeId}</p>}
                    <ul aria-label={`Repasses de ${o.codigo}`}>
                      {d.repasses
                        .filter((e) => e.ocorrenciaId === o.id)
                        .map((e) => (
                          <li key={e.id}>
                            {e.destino}: {e.entregue ? "entregue" : "repasse pendente"}
                          </li>
                        ))}
                    </ul>
                    {d.podeRegistrar &&
                      d.repasses.some((e) => e.ocorrenciaId === o.id && !e.entregue) && (
                        <button
                          disabled={ocupado}
                          onClick={() =>
                            void enviar(
                              `/api/controle/obras/${encodeURIComponent(obra)}/ocorrencias/${o.id}/repasses`,
                              "{}",
                              { "content-type": "application/json" },
                            )
                          }
                        >
                          Reenviar impactos de {o.codigo}
                        </button>
                      )}
                    {d.podeAlterarSituacao && proxima && (
                      <button
                        disabled={ocupado || d.encerrada}
                        onClick={() =>
                          void enviar(
                            `/api/controle/obras/${encodeURIComponent(obra)}/ocorrencias/${o.id}/situacao`,
                            JSON.stringify({ versao: o.versao, situacao: proxima }),
                            { "content-type": "application/json" },
                          )
                        }
                      >
                        Avançar {o.codigo} para {proxima}
                      </button>
                    )}
                    {d.podeRegistrar && (
                      <>
                        <button
                          disabled={ocupado || d.encerrada}
                          onClick={() =>
                            alterar({
                              corrigeId: o.id,
                              categoria: o.categoria,
                              gravidade: o.gravidade,
                              descricao: "",
                              alvo: o.atividadeId
                                ? `atividade:${o.atividadeId}`
                                : o.etapaId
                                  ? `etapa:${o.etapaId}`
                                  : "",
                              impactoDias: "0",
                              custo: "0.00",
                              indisponibilidadePessoal: false,
                            })
                          }
                        >
                          Registrar correção de {o.codigo}
                        </button>
                        <label htmlFor={`arquivo-${o.id}`}>
                          Anexar evidência à ocorrência {o.codigo}
                        </label>
                        <input
                          id={`arquivo-${o.id}`}
                          type="file"
                          accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
                          disabled={ocupado || d.encerrada}
                          onChange={(e) => {
                            const arquivo = e.target.files?.[0];
                            if (!arquivo) return;
                            void anexar(o.id, arquivo);
                            e.target.value = "";
                          }}
                        />
                      </>
                    )}
                    <ul>
                      {d.evidencias
                        .filter((e) => e.ocorrenciaId === o.id)
                        .map((e) => (
                          <li key={e.id}>
                            {e.tipo} — {e.tamanho} bytes{" "}
                            <button onClick={() => void baixar(e.id)}>
                              Baixar evidência {e.id}
                            </button>
                          </li>
                        ))}
                    </ul>
                    <details>
                      <summary>Histórico de {o.codigo}</summary>
                      <ul>
                        {d.historico
                          .filter((h) => h.ocorrenciaId === o.id)
                          .map((h) => (
                            <li key={h.id}>
                              {h.situacao} — {h.autorId} — {h.instante}
                            </li>
                          ))}
                      </ul>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
