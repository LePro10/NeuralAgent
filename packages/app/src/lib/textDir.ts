/** The side a text starts on, from its first letter outside code. (The browser's `dir="auto"` would ask the first letter of all, and that is often a file name.) */
export function textDir(text: string): "rtl" | undefined {
  const letter = /\p{L}/u.exec(text.replace(/```[\s\S]*?(```|$)|`[^`\n]*`/g, ""))?.[0];
  return letter && /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u.test(letter) ? "rtl" : undefined;
}
