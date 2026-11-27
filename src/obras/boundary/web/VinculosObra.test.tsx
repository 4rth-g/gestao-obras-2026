/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConsultaPanorama } from "../../control/obra-aplicacao.ts";
import { VinculosObra } from "./VinculosObra.tsx";

const vinculos = (versao: number) => ({
  versao,
  gestorId: "GESTOR-1",
  vinculos: [
    { id: "V1", usuarioId: "GESTOR-1", papel: "Gestor da obra", nome: "Gabriel", ativo: true },
    { id: "V2", usuarioId: "PADRAO-1", papel: "Cliente", nome: "Paula", ativo: true },
  ],
});

describe("VinculosObra: versão enviada (RF-OBR-20)", () => {
  it("avança após operação própria e avisa, sem adotar, a alteração de outro usuário", async () => {
    let versaoNoServidor = 0;
    const versoesEnviadas: number[] = [];
    globalThis.fetch = jest.fn(async (_caminho: unknown, opcoes?: RequestInit) => {
      if (opcoes?.method === "POST") {
        versoesEnviadas.push(JSON.parse(String(opcoes.body)).versao);
        versaoNoServidor += 1;
        return { ok: true, status: 201, json: async () => ({ tipo: "VinculosAlterados" }) };
      }
      return { ok: true, status: 200, json: async () => vinculos(versaoNoServidor) };
    }) as never;
    const clienteQuery = new QueryClient();
    render(
      <QueryClientProvider client={clienteQuery}>
        <VinculosObra obra={{ codigo: "OBR-1" } as ConsultaPanorama} />
      </QueryClientProvider>,
    );

    // Operação própria: envia a versão 0; depois disso a tela segue sem aviso.
    const [revogarPaula] = (await screen.findAllByRole("button", { name: "Revogar" })).slice(1);
    fireEvent.click(revogarPaula!);
    await waitFor(() => expect(versoesEnviadas).toEqual([0]));
    await screen.findByText("Vínculos atualizados");
    expect(screen.queryByText(/alterada por outro usuário/)).toBeNull();

    // Outro usuário altera a obra (versão 1 → 3); a consulta é recarregada ao fundo.
    versaoNoServidor = 3;
    await act(() => clienteQuery.invalidateQueries());
    expect(await screen.findByText(/alterada por outro usuário/)).toBeTruthy();

    // Sem "Recarregar", a próxima operação ainda envia a versão que o usuário viu (1).
    fireEvent.click(screen.getAllByRole("button", { name: "Revogar" })[1]!);
    await waitFor(() => expect(versoesEnviadas).toEqual([0, 1]));
  });
});
