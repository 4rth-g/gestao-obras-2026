import { useState } from "react";
import { requisitar } from "../../../web/clienteHttp.ts";
export function AnexoResiduo({
  base,
  id,
  atualizar,
}: {
  base: string;
  id: string;
  atualizar: () => Promise<unknown>;
}) {
  const [arquivo, Sarquivo] = useState<File>(),
    [chave, Schave] = useState(() => crypto.randomUUID()),
    [erro, Serro] = useState(""),
    [ocupado, Socupado] = useState(false);
  async function enviar() {
    if (!arquivo) return;
    Socupado(true);
    Serro("");
    try {
      const f = new FormData();
      f.append("chaveComando", chave);
      f.append("arquivo", arquivo);
      const r = await requisitar(`${base}/residuos/${id}/evidencias`, { method: "POST", body: f });
      if (!r.ok) {
        const b = (await r.json()) as { tipo: string };
        Serro(`Anexo recusado: ${b.tipo}`);
        return;
      }
      Schave(crypto.randomUUID());
      Sarquivo(undefined);
      await atualizar();
    } catch {
      Serro("Falha de conexão; tente novamente com o mesmo arquivo.");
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
        <legend>Anexar evidência ao resíduo {id}</legend>
        {erro && <p role="alert">{erro}</p>}
        <label>
          Imagem ou PDF do resíduo
          <input
            type="file"
            required
            accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
            onChange={(e) => {
              Sarquivo(e.target.files?.[0]);
              Schave(crypto.randomUUID());
            }}
          />
        </label>
        <button type="submit">Anexar evidência ao resíduo</button>
      </fieldset>
    </form>
  );
}
