CREATE TABLE "sesion_estimulo" (
	"usuario_id" uuid NOT NULL,
	"sesion_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	"texto" text NOT NULL,
	CONSTRAINT "sesion_estimulo_pk" PRIMARY KEY("usuario_id","sesion_id","orden")
);
--> statement-breakpoint
ALTER TABLE "cambio_aplicado" DROP CONSTRAINT "cambio_aplicado_recurso_valido";
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD COLUMN "intervalo_unidad" text;
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD COLUMN "intervalo_cada" integer;
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD COLUMN "finalizada_en" timestamp with time zone;
--> statement-breakpoint
-- Escrito a mano: las sesiones anteriores no guardaban el intervalo; se les pone el inicial del entrenador.
UPDATE "sesion_entrenamiento" SET
	"intervalo_unidad" = 'compases',
	"intervalo_cada" = 4,
	"finalizada_en" = "iniciada_en" + "duracion_segundos" * interval '1 second';
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ALTER COLUMN "intervalo_unidad" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ALTER COLUMN "intervalo_cada" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ALTER COLUMN "finalizada_en" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "sesion_estimulo" ADD CONSTRAINT "sesion_estimulo_sesion_fk" FOREIGN KEY ("usuario_id","sesion_id") REFERENCES "public"."sesion_entrenamiento"("usuario_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD CONSTRAINT "sesion_entrenamiento_unidad_valida" CHECK ("sesion_entrenamiento"."intervalo_unidad" in ('compases', 'segundos'));
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD CONSTRAINT "sesion_entrenamiento_intervalo_valido" CHECK ("sesion_entrenamiento"."intervalo_cada" > 0);
--> statement-breakpoint
ALTER TABLE "cambio_aplicado" ADD CONSTRAINT "cambio_aplicado_recurso_valido" CHECK ("cambio_aplicado"."recurso" in ('libretas', 'letras', 'ajustes', 'sesiones', 'estimulos'));
--> statement-breakpoint
-- Escrito a mano: la columna pasa a guardar el resumen del token, y los enlaces anteriores siguen abriendo.
ALTER TABLE "enlace_compartido" RENAME COLUMN "token" TO "resumen_token";
--> statement-breakpoint
-- Lo mismo que `resumirToken`: SHA-256 en base64url, sin relleno.
UPDATE "enlace_compartido" SET "resumen_token" =
	translate(rtrim(encode(sha256(convert_to("resumen_token", 'UTF8')), 'base64'), '='), '+/', '-_');
--> statement-breakpoint
ALTER TABLE "enlace_compartido" RENAME CONSTRAINT "enlace_compartido_token_unique" TO "enlace_compartido_resumen_token_unique";
--> statement-breakpoint
CREATE TABLE "letra_busqueda" (
	"usuario_id" uuid NOT NULL,
	"letra_id" uuid NOT NULL,
	"palabras" "tsvector" NOT NULL,
	CONSTRAINT "letra_busqueda_pk" PRIMARY KEY("usuario_id","letra_id")
);
--> statement-breakpoint
ALTER TABLE "letra_busqueda" ADD CONSTRAINT "letra_busqueda_letra_fk" FOREIGN KEY ("usuario_id","letra_id") REFERENCES "public"."letra"("usuario_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "letra_busqueda_palabras_idx" ON "letra_busqueda" USING gin ("palabras");
--> statement-breakpoint
-- Escrito a mano: las letras que ya existían, con las mismas equivalencias que `normalizar`.
INSERT INTO "letra_busqueda" ("usuario_id", "letra_id", "palabras")
SELECT "usuario_id", "id",
	setweight(to_tsvector('simple', translate(normalize("titulo", NFC),
		'ÁÀÂÄÃáàâäãÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÇçÑ!"#$%&''()*+,-./:;<=>?@[\]^_`{|}~',
		'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccñ' || repeat(' ', 32))), 'A') ||
	setweight(to_tsvector('simple', translate(normalize("texto", NFC),
		'ÁÀÂÄÃáàâäãÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÇçÑ!"#$%&''()*+,-./:;<=>?@[\]^_`{|}~',
		'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccñ' || repeat(' ', 32))), 'B')
FROM "letra";
