import { it, expect } from "@jest/globals";
import type { PrismaService } from "../../servidor/prisma.service.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { ConsultaPlanejamentoPrisma } from "./consulta-planejamento-prisma.ts";

/** Diretório em que todo usuário está ativo (o RF-OBR-35 é testado no ObraAplicacao). */
const diretorioTodosAtivos = {
  buscar: async () => [],
  obter: async (id: string) => ({ id, nome: id, ativo: true, perfis: [] }),
};
const usuario: UsuarioAutenticado = {
  id: crypto.randomUUID(),
  nome: "Usuário",
  email: null,
  perfis: ["padrao"],
};
const obra = (codigo: string, papeis: string[] = []) => ({
  codigo,
  nome: `Obra ${codigo}`,
  inicioPrevisto: new Date("2027-01-01T00:00:00Z"),
  terminoPrevisto: new Date("2027-12-31T00:00:00Z"),
  situacao: "Em execução",
  vinculos: papeis.map((papel) => ({ papel })),
});
function ambiente(obras: ReturnType<typeof obra>[], diretorio = diretorioTodosAtivos) {
  const consultas: unknown[] = [];
  let individuais = 0;
  let locks = 0;
  const prisma = {
    executor: {
      obra: {
        findMany: async (q: unknown) => {
          consultas.push(q);
          return obras;
        },
        findUnique: async () => {
          individuais++;
          return obras[0] ?? null;
        },
      },
      $queryRaw: async () => {
        locks++;
        return [];
      },
    },
  } as unknown as PrismaService;
  return {
    fonte: new ConsultaPlanejamentoPrisma(prisma, diretorio),
    consultas,
    individuais: () => individuais,
    locks: () => locks,
  };
}
it("mil Obras usam leitura em lote sem mil consultas individuais", async () => {
  const t = ambiente(Array.from({ length: 1000 }, (_, i) => obra(`OBR-${i}`)));
  const r = await t.fonte.listarContextos({ ...usuario, perfis: ["administrador"] });
  expect(r).toHaveLength(1000);
  expect(t.consultas).toHaveLength(1);
  expect(t.individuais()).toBe(0);
  expect(t.consultas[0]).toMatchObject({
    where: {},
    include: { vinculos: { where: { usuarioId: usuario.id, revogadoEm: null } } },
  });
});
it("não administrador exige vínculo ativo na consulta e não aceita Obra sem vínculo", async () => {
  const t = ambiente([obra("visivel", ["Responsável técnico"]), obra("sem-vinculo")]);
  const r = await t.fonte.listarContextos(usuario);
  expect(r.map((c) => c.codigo)).toEqual(["visivel"]);
  expect(t.consultas[0]).toMatchObject({
    where: { vinculos: { some: { usuarioId: usuario.id, revogadoEm: null } } },
    include: { vinculos: { where: { usuarioId: usuario.id, revogadoEm: null } } },
  });
  expect(r[0]!.usuario).toMatchObject({ administrador: false, gestor: false });
  expect(r[0]!.papeis).toEqual(["Responsável técnico"]);
});
it("a conversão preserva perfil Gestor separado dos papéis da Obra", async () => {
  const t = ambiente([obra("OBR-1", ["Cliente"])]);
  const r = await t.fonte.listarContextos({ ...usuario, perfis: ["gestor"] });
  expect(r[0]!.usuario.gestor).toBe(true);
  expect(r[0]!.papeis).toEqual(["Cliente"]);
  expect(r[0]!.inicioPrevisto).toBe("2027-01-01");
});
it("consulta individual mantém os bloqueios e o mesmo contexto", async () => {
  const t = ambiente([obra("OBR-1", ["Gestor da obra"])]);
  const r = await t.fonte.consultarContexto("OBR-1", { ...usuario, perfis: ["gestor"] }, true);
  expect(r).toMatchObject({ codigo: "OBR-1", papeis: ["Gestor da obra"] });
  expect(t.locks()).toBe(2);
  expect(t.individuais()).toBe(1);
});
it("não consulta banco com identidade ausente", async () => {
  const t = ambiente([obra("OBR-1")]);
  expect(await t.fonte.listarContextos({ ...usuario, id: "" })).toEqual([]);
  expect(await t.fonte.consultarContexto("OBR-1", { ...usuario, id: "" }, true)).toBeUndefined();
  expect(t.consultas).toEqual([]);
  expect(t.individuais()).toBe(0);
  expect(t.locks()).toBe(0);
});
it("mantém rejeição a situação ou papel desconhecido", async () => {
  const invalida = { ...obra("OBR-1", ["Responsável técnico"]), situacao: "Inexistente" };
  await expect(ambiente([invalida]).fonte.listarContextos(usuario)).rejects.toThrow("Situação");
  await expect(
    ambiente([obra("OBR-1", ["Papel inexistente"])]).fonte.listarContextos(usuario),
  ).rejects.toThrow("Papel");
});
it("RF-OBR-35: conta desativada ou diretório fora do ar chegam aos outros módulos como inativa", async () => {
  const desativada = {
    ...diretorioTodosAtivos,
    obter: async (id: string) => ({ id, nome: id, ativo: false, perfis: [] }),
  };
  const foraDoAr = {
    ...diretorioTodosAtivos,
    obter: async (): Promise<never> => {
      throw new Error("fora do ar");
    },
  };
  for (const diretorio of [desativada, foraDoAr]) {
    const contexto = await ambiente(
      [obra("OBR-1", ["Gestor da obra"])],
      diretorio,
    ).fonte.consultarContexto("OBR-1", usuario, false);
    expect(contexto?.usuario.ativo).toBe(false);
  }
});

it("perfil Gestor sem vínculo consulta para Compras e Ferramentas, mas sem papéis na obra", async () => {
  const t = ambiente([obra("OBR-1"), obra("OBR-2", ["Cliente"])]);
  const gestor = { ...usuario, perfis: ["gestor" as const] };
  const lista = await t.fonte.listarContextosCompras(gestor);
  expect(lista.map((contexto) => [contexto.codigo, contexto.papeis])).toEqual([
    ["OBR-1", []],
    ["OBR-2", ["Cliente"]],
  ]);
  expect(t.consultas[0]).toMatchObject({ orderBy: { codigo: "asc" } });
  expect(await t.fonte.consultarContextoCompras("OBR-1", gestor, true)).toMatchObject({
    papeis: [],
    usuario: { gestor: true, ativo: true },
  });
  expect(t.locks()).toBe(1);
  // A consulta genérica continua exigindo vínculo.
  expect(await t.fonte.consultarContexto("OBR-1", gestor, false)).toBeUndefined();
});
it("sem perfil Gestor, a consulta de Compras é a mesma consulta genérica", async () => {
  const t = ambiente([obra("visivel", ["Integrante da equipe"]), obra("sem-vinculo")]);
  const lista = await t.fonte.listarContextosCompras(usuario);
  expect(lista.map((contexto) => contexto.codigo)).toEqual(["visivel"]);
  expect(t.consultas[0]).toMatchObject({
    where: { vinculos: { some: { usuarioId: usuario.id, revogadoEm: null } } },
  });
});
