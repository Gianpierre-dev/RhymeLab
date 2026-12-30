/** Finales de palabra para rimar. La tilde indica dónde cae el acento. */
export const TERMINACIONES: readonly string[] = [
  // Agudas.
  '-ar', '-er', '-ir', '-or', '-al', '-el', '-il', '-ol', '-ad', '-ud', '-az', '-ez', '-iz', '-oz',
  '-uz', '-án', '-én', '-ín', '-ón', '-ún', '-ción', '-sión', '-dad', '-tad', '-tud',
  // Graves en vocal con una consonante.
  '-ado', '-ada', '-ido', '-ida', '-udo', '-uda', '-ano', '-ana', '-eno', '-ena', '-ino', '-ina',
  '-ono', '-ona', '-uno', '-una', '-ato', '-ata', '-eto', '-eta', '-ito', '-ita', '-oto', '-ota',
  '-uto', '-uta', '-ote', '-ama', '-ema', '-ima', '-oma', '-uma', '-ero', '-era', '-oro', '-ora',
  '-uro', '-ura', '-aro', '-ara', '-ario', '-aria', '-orio', '-oria', '-oso', '-osa', '-eza', '-azo',
  '-aza', '-ozo', '-aje', '-ico', '-ica', '-ivo', '-iva', '-ía', '-ío',
  // Graves con grupo de consonantes.
  '-ando', '-endo', '-undo', '-anto', '-ento', '-iento', '-ante', '-ente', '-mente', '-anza',
  '-encia', '-ancia', '-able', '-ible', '-ismo', '-ista', '-esto', '-esta', '-asto', '-osto',
  '-usto', '-arte', '-erte', '-orte', '-erno', '-orno', '-arga', '-erde', '-ambre', '-umbre',
  '-ombre', '-iembre', '-illo', '-illa', '-ello', '-ella', '-alle', '-olla', '-acho', '-echo',
  '-ocho', '-ucha', '-erra', '-orra', '-arro', '-ueda', '-ueño', '-uerte',
  // Esdrújulas.
  '-ático', '-ético', '-ítico', '-ótico', '-ástico', '-ísimo', '-ísima', '-ábamos', '-ología',
];
