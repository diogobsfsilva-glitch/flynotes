/** Tipos de letra das notas. O predefinido escolhe-se nas Definições; os outros aplicam-se ao texto selecionado. */
export const FONTS: { id: string; label: string; css: string }[] = [
  { id: 'sans', label: 'Sans Serif', css: 'Inter, "Segoe UI", system-ui, sans-serif' },
  { id: 'serif', label: 'Serif', css: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Monoespaçada', css: 'ui-monospace, Menlo, Consolas, monospace' },
  { id: 'manuscrita', label: 'Manuscrita', css: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive' },
];
export const fontOf = (id?: string) => FONTS.find((f) => f.id === id) || FONTS[0];
/** Letra de um texto já formatado (compara o primeiro nome da lista). */
export const fontByCss = (css: string) => FONTS.find((f) => css.replace(/["']/g, '').startsWith(f.css.replace(/["']/g, '').split(',')[0]));
