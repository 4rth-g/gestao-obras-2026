import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
type M = { id: string; codigo: string; versao: number; situacao: string };
export function DecisaoMedicao({
  obra,
  medicao: m,
  podeDecidir,
  podeComplementar,
}: {
  obra: string;
  medicao: M;
  podeDecidir: boolean;
  podeComplementar: boolean;
}) {
  const qc = useQueryClient();
  const [decisao, Sdecisao] = useState("Aprovada"),
    [motivo, Smotivo] = useState(""),
    [chave, Schave] = useState(() => crypto.randomUUID()),
    [erro, Serro] = useState(""),
    [aviso, Saviso] = useState(""),
    [ocupado, Socupado] = useState(false),
    [arquivos, Sarquivos] = useState<{ file: File; chave: string; id?: string }[]>([]);
  const complemento = m.situacao === "Complementação solicitada";
  if (!(podeDecidir && m.situacao === "Aguardando decisão") && !(podeComplementar && complemento))
    return null;
  async function enviar() {
    Socupado(true);
    Serro("");
    Saviso("");
    try {
      const dados: Record<string, unknown> = { chaveComando: chave, versao: m.versao };
      if (complemento) {
        const ids: string[] = [];
        const novos = [...arquivos];
        for (let i = 0; i < novos.length; i++) {
          const a = novos[i]!;
          if (a.id) {
            ids.push(a.id);
            continue;
          }
          const form = new FormData();
          form.append("chaveComando", a.chave);
          form.append("arquivo", a.file);
          const r = await requisitar(
            `/api/controle/obras/${encodeURIComponent(obra)}/medicoes/preparacoes/${chave}/evidencias`,
            { method: "POST", body: form },
          );
          const b = (await r.json()) as { id?: string; tipo: string };
          if (!r.ok || !b.id) throw new Error(`Envio recusado: ${b.tipo}`);
          novos[i] = { ...a, id: b.id };
          ids.push(b.id);
          Sarquivos([...novos]);
        }
        dados.evidencias = ids;
      } else {
        dados.decisao = decisao;
        dados.justificativa = motivo;
      }
      const r = await requisitar(
        `/api/controle/obras/${encodeURIComponent(obra)}/operacional/medicoes/${m.id}/${complemento ? "complementacao" : "decisao"}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(dados),
        },
      );
      const b = (await r.json()) as { tipo: string };
      if (!r.ok) {
        Serro(
          b.tipo === "Conflito"
            ? "Medição alterada. Atualize a consulta antes de decidir."
            : `Operação recusada: ${b.tipo}`,
        );
        return;
      }
      Saviso(complemento ? "Complementação enviada." : "Decisão registrada.");
      await qc.invalidateQueries({ queryKey: ["controle", "medicoes", obra] });
      await qc.invalidateQueries({ queryKey: ["painel-operacional", obra] });
    } catch (e) {
      Serro(
        e instanceof Error
          ? `${e.message}. Os dados foram preservados para nova tentativa.`
          : "Falha de comunicação.",
      );
    } finally {
      Socupado(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void enviar();
      }}
    >
      <fieldset disabled={ocupado}>
        <legend>
          {complemento ? "Complementar" : "Decidir"} {m.codigo}
        </legend>
        {erro && <p role="alert">{erro}</p>}
        {aviso && <p role="status">{aviso}</p>}
        {complemento ? (
          <label>
            Evidências complementares
            <input
              type="file"
              multiple
              required
              accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
              onChange={(e) => {
                Sarquivos(
                  Array.from(e.target.files ?? []).map((file) => ({
                    file,
                    chave: crypto.randomUUID(),
                  })),
                );
                Schave(crypto.randomUUID());
              }}
            />
          </label>
        ) : (
          <>
            <label>
              Decisão da medição
              <select
                value={decisao}
                onChange={(e) => {
                  Sdecisao(e.target.value);
                  Schave(crypto.randomUUID());
                }}
              >
                <option>Aprovada</option>
                <option>Reprovada</option>
                <option>Complementação solicitada</option>
              </select>
            </label>
            <label>
              Justificativa da medição
              <textarea
                value={motivo}
                required={decisao !== "Aprovada"}
                maxLength={2000}
                onChange={(e) => {
                  Smotivo(e.target.value);
                  Schave(crypto.randomUUID());
                }}
              />
            </label>
          </>
        )}
        <button type="submit">
          {complemento ? "Enviar complementação" : "Confirmar decisão de medição"}
        </button>
      </fieldset>
    </form>
  );
}
