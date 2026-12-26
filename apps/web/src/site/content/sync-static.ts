// Keeps the FAQPage data in the head of /features/ (apps/web/features/index.html) in step with content/faq.ts.
//   node --experimental-strip-types apps/web/src/site/content/sync-static.ts           rewrite the page
//   node --experimental-strip-types apps/web/src/site/content/sync-static.ts --check   exit 1 when it is out of date
// The same functions are used by static.test.ts, so the test and the script cannot disagree.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FAQ, plain } from "./faq.ts";

export const INDEX = fileURLToPath(new URL("../../../features/index.html", import.meta.url));

const json = (o: unknown) => JSON.stringify(o).replace(/</g, "\\u003c");

export function faqJsonLd(): string {
  return `<script type="application/ld+json">\n      ${json({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: plain(f.a) } })),
  })}\n    </script>`;
}

const BLOCKS: [string, () => string][] = [
  ["faq-jsonld", faqJsonLd],
];

/** The page with every `<!-- static:NAME:start -->…<!-- static:NAME:end -->` region regenerated. */
export function synced(html: string): string {
  let out = html;
  for (const [name, make] of BLOCKS) {
    const re = new RegExp(`(<!-- static:${name}:start -->)[\\s\\S]*?(<!-- static:${name}:end -->)`);
    if (!re.test(out)) throw new Error(`features/index.html has no static:${name} markers`);
    out = out.replace(re, (_, a, b) => `${a}\n    ${make()}\n    ${b}`);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cur = readFileSync(INDEX, "utf8");
  const next = synced(cur);
  if (process.argv.includes("--check")) {
    if (next !== cur) {
      console.error("apps/web/features/index.html is out of date with content/faq.ts. Run: node --experimental-strip-types apps/web/src/site/content/sync-static.ts");
      process.exit(1);
    }
    console.log("features/index.html is in step with faq.ts");
  } else if (next !== cur) {
    writeFileSync(INDEX, next);
    console.log("features/index.html updated");
  } else console.log("features/index.html already up to date");
}
