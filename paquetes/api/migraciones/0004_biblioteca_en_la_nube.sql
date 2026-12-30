CREATE TABLE "archivo" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"clave" text NOT NULL,
	"clase" text NOT NULL,
	"nombre" text NOT NULL,
	"tipo_mime" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"confirmado_en" timestamp with time zone,
	"vence_en" timestamp with time zone,
	"borrar_desde" timestamp with time zone,
	CONSTRAINT "archivo_pk" PRIMARY KEY("usuario_id","id"),
	CONSTRAINT "archivo_clave_unique" UNIQUE("clave"),
	CONSTRAINT "archivo_clase_valida" CHECK ("archivo"."clase" in ('pista', 'toma')),
	CONSTRAINT "archivo_tamano_valido" CHECK ("archivo"."tamano_bytes" >= 0),
	CONSTRAINT "archivo_reserva_vence" CHECK ("archivo"."confirmado_en" is not null or "archivo"."vence_en" is not null)
);
--> statement-breakpoint
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Escrito a mano: los archivos que ya tenían las pistas y las tomas; los de registros eliminados quedan por borrar.
INSERT INTO "archivo" ("usuario_id", "id", "clave", "clase", "nombre", "tipo_mime", "tamano_bytes", "creado_en", "confirmado_en", "borrar_desde")
SELECT "usuario_id", gen_random_uuid(), "clave_archivo", 'pista', "nombre", "tipo_mime", "tamano_bytes", "creado_en", "creado_en", "eliminado_en" FROM "pista"
UNION ALL
SELECT "usuario_id", gen_random_uuid(), "clave_archivo", 'toma', "nombre", "tipo_mime", "tamano_bytes", "creado_en", "creado_en", "eliminado_en" FROM "toma";
--> statement-breakpoint
ALTER TABLE "pista" ADD COLUMN "archivo_id" uuid;
--> statement-breakpoint
ALTER TABLE "pista" ADD COLUMN "duracion_segundos" double precision;
--> statement-breakpoint
ALTER TABLE "pista" ADD COLUMN "primer_tiempo_segundos" double precision;
--> statement-breakpoint
UPDATE "pista" SET
	"archivo_id" = (SELECT "id" FROM "archivo" WHERE "clave" = "clave_archivo" AND "pista"."eliminado_en" IS NULL),
	"duracion_segundos" = "duracion_ms" / 1000.0,
	"primer_tiempo_segundos" = "primer_tiempo_ms" / 1000.0;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "archivo_id" uuid;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "duracion_segundos" double precision;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "inicio_de_pista" double precision;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "latencia" double precision;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "desfase" integer;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "grabada_en" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "beat_nombre" text;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "beat_duracion" double precision;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "bpm" double precision;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "compas_pulsos" integer;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "compas_figura" integer;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "primer_tiempo_segundos" double precision;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "loop_activo" boolean;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "loop_compas_inicial" integer;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "loop_compases" integer;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "velocidad" double precision;
--> statement-breakpoint
ALTER TABLE "toma" ADD COLUMN "tono" double precision;
--> statement-breakpoint
-- Las tomas anteriores no guardaban su beat: se toma el de su pista o, sin ella, el inicial del reproductor.
UPDATE "toma" SET
	"archivo_id" = (SELECT "id" FROM "archivo" WHERE "clave" = "clave_archivo" AND "toma"."eliminado_en" IS NULL),
	"duracion_segundos" = "duracion_ms" / 1000.0,
	"inicio_de_pista" = 0,
	"latencia" = 0,
	"desfase" = 0,
	"grabada_en" = "creado_en",
	"bpm" = 90,
	"compas_pulsos" = 4,
	"compas_figura" = 4,
	"primer_tiempo_segundos" = 0,
	"loop_activo" = false,
	"loop_compas_inicial" = 0,
	"loop_compases" = 4,
	"velocidad" = 1,
	"tono" = 0;
--> statement-breakpoint
UPDATE "toma" SET
	"beat_nombre" = "pista"."nombre",
	"beat_duracion" = "pista"."duracion_segundos",
	"bpm" = "pista"."bpm",
	"compas_pulsos" = "pista"."compas_pulsos",
	"compas_figura" = "pista"."compas_figura",
	"primer_tiempo_segundos" = "pista"."primer_tiempo_segundos"
FROM "pista"
WHERE "pista"."usuario_id" = "toma"."usuario_id" AND "pista"."id" = "toma"."pista_id";
--> statement-breakpoint
ALTER TABLE "toma" DROP CONSTRAINT "toma_pista_fk";
--> statement-breakpoint
ALTER TABLE "toma" DROP CONSTRAINT "toma_tamano_valido";
--> statement-breakpoint
ALTER TABLE "toma" DROP CONSTRAINT "toma_clave_archivo_unique";
--> statement-breakpoint
ALTER TABLE "pista" DROP CONSTRAINT "pista_tamano_valido";
--> statement-breakpoint
ALTER TABLE "pista" DROP CONSTRAINT "pista_clave_archivo_unique";
--> statement-breakpoint
ALTER TABLE "pista" DROP COLUMN "clave_archivo";
--> statement-breakpoint
ALTER TABLE "pista" DROP COLUMN "tipo_mime";
--> statement-breakpoint
ALTER TABLE "pista" DROP COLUMN "tamano_bytes";
--> statement-breakpoint
ALTER TABLE "pista" DROP COLUMN "duracion_ms";
--> statement-breakpoint
ALTER TABLE "pista" DROP COLUMN "primer_tiempo_ms";
--> statement-breakpoint
ALTER TABLE "toma" DROP COLUMN "pista_id";
--> statement-breakpoint
ALTER TABLE "toma" DROP COLUMN "clave_archivo";
--> statement-breakpoint
ALTER TABLE "toma" DROP COLUMN "nombre";
--> statement-breakpoint
ALTER TABLE "toma" DROP COLUMN "tipo_mime";
--> statement-breakpoint
ALTER TABLE "toma" DROP COLUMN "tamano_bytes";
--> statement-breakpoint
ALTER TABLE "toma" DROP COLUMN "duracion_ms";
--> statement-breakpoint
ALTER TABLE "pista" ALTER COLUMN "duracion_segundos" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "pista" ALTER COLUMN "primer_tiempo_segundos" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "toma"
	ALTER COLUMN "duracion_segundos" SET NOT NULL,
	ALTER COLUMN "inicio_de_pista" SET NOT NULL,
	ALTER COLUMN "latencia" SET NOT NULL,
	ALTER COLUMN "desfase" SET NOT NULL,
	ALTER COLUMN "grabada_en" SET NOT NULL,
	ALTER COLUMN "bpm" SET NOT NULL,
	ALTER COLUMN "compas_pulsos" SET NOT NULL,
	ALTER COLUMN "compas_figura" SET NOT NULL,
	ALTER COLUMN "primer_tiempo_segundos" SET NOT NULL,
	ALTER COLUMN "loop_activo" SET NOT NULL,
	ALTER COLUMN "loop_compas_inicial" SET NOT NULL,
	ALTER COLUMN "loop_compases" SET NOT NULL,
	ALTER COLUMN "velocidad" SET NOT NULL,
	ALTER COLUMN "tono" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "pista" ADD CONSTRAINT "pista_archivo_fk" FOREIGN KEY ("usuario_id","archivo_id") REFERENCES "public"."archivo"("usuario_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "toma" ADD CONSTRAINT "toma_archivo_fk" FOREIGN KEY ("usuario_id","archivo_id") REFERENCES "public"."archivo"("usuario_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "pista_archivo_idx" ON "pista" USING btree ("usuario_id","archivo_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "toma_archivo_idx" ON "toma" USING btree ("usuario_id","archivo_id");
--> statement-breakpoint
ALTER TABLE "toma" ADD CONSTRAINT "toma_bpm_valido" CHECK ("toma"."bpm" > 0);
--> statement-breakpoint
ALTER TABLE "toma" ADD CONSTRAINT "toma_beat_valido" CHECK (("toma"."beat_nombre" is null) = ("toma"."beat_duracion" is null));
--> statement-breakpoint
ALTER TABLE "cambio_aplicado" DROP CONSTRAINT "cambio_aplicado_recurso_valido";
--> statement-breakpoint
ALTER TABLE "cambio_aplicado" ADD CONSTRAINT "cambio_aplicado_recurso_valido" CHECK ("cambio_aplicado"."recurso" in ('libretas', 'letras', 'ajustes', 'sesiones', 'estimulos', 'pistas', 'tomas'));
