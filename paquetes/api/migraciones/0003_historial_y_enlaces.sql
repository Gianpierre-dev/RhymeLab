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
ALTER TABLE "sesion_entrenamiento" ADD COLUMN "intervalo_unidad" text NOT NULL;
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD COLUMN "intervalo_cada" integer NOT NULL;
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD COLUMN "finalizada_en" timestamp with time zone NOT NULL;
--> statement-breakpoint
ALTER TABLE "sesion_estimulo" ADD CONSTRAINT "sesion_estimulo_sesion_fk" FOREIGN KEY ("usuario_id","sesion_id") REFERENCES "public"."sesion_entrenamiento"("usuario_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD CONSTRAINT "sesion_entrenamiento_unidad_valida" CHECK ("sesion_entrenamiento"."intervalo_unidad" in ('compases', 'segundos'));
--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD CONSTRAINT "sesion_entrenamiento_intervalo_valido" CHECK ("sesion_entrenamiento"."intervalo_cada" > 0);
--> statement-breakpoint
ALTER TABLE "cambio_aplicado" ADD CONSTRAINT "cambio_aplicado_recurso_valido" CHECK ("cambio_aplicado"."recurso" in ('libretas', 'letras', 'ajustes', 'sesiones', 'estimulos'));
--> statement-breakpoint
-- Escrito a mano: la columna solo cambia de nombre. Todavía ninguna ruta había creado enlaces.
ALTER TABLE "enlace_compartido" RENAME COLUMN "token" TO "resumen_token";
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
-- Escrito a mano: las letras que ya existían. Las demás las agrega la aplicación al guardarlas.
INSERT INTO "letra_busqueda" ("usuario_id", "letra_id", "palabras")
SELECT "usuario_id", "id",
	setweight(to_tsvector('simple', translate("titulo", 'ÁÀÂÄÃáàâäãÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÇçÑ', 'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccñ')), 'A') ||
	setweight(to_tsvector('simple', translate("texto", 'ÁÀÂÄÃáàâäãÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÇçÑ', 'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccñ')), 'B')
FROM "letra";
