import { date, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";

// Mapeamento objeto-relacional da classe Obra (Anexo A da P2).
// Depois de alterar: pnpm db:generate && pnpm db:migrate
export const obra = pgTable("obra", {
  codigo: varchar("codigo", { length: 20 }).primaryKey(),
  nome: varchar("nome", { length: 120 }).notNull(),
  tipo: varchar("tipo", { length: 20 }).notNull(),
  cidade: varchar("cidade", { length: 120 }).notNull(),
  uf: varchar("uf", { length: 2 }).notNull(),
  inicioPrevisto: date("inicio_previsto").notNull(),
  terminoPrevisto: date("termino_previsto").notNull(),
  descricao: text("descricao"),
  criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow(),
});
