-- AlterTable
ALTER TABLE "deposito_material" ALTER COLUMN "saldo_fisico" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "estoque_minimo" SET DATA TYPE DECIMAL(18,4);

-- AlterTable
ALTER TABLE "movimentacao_material" ADD COLUMN     "saldo_resultante" DECIMAL(18,4),
ALTER COLUMN "quantidade" SET DATA TYPE DECIMAL(18,4);

-- AlterTable
ALTER TABLE "reserva_material" ALTER COLUMN "quantidade_reservada" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "quantidade_atendida" SET DATA TYPE DECIMAL(18,4);
