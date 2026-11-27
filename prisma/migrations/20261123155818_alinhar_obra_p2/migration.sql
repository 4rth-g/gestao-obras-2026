-- AlterTable
ALTER TABLE "obra" ADD COLUMN     "gestor_id" UUID,
ADD COLUMN     "inicio_real" DATE,
ADD COLUMN     "tecnico_id" UUID,
ADD COLUMN     "termino_real" DATE,
ADD COLUMN     "versao" INTEGER NOT NULL DEFAULT 0;
