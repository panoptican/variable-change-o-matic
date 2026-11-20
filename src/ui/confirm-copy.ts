import { publishedSources, rewriteCount, type PreviewReport } from "../preview";

type Named = { id: string; name: string };

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n !== 1 ? "s" : ""}`;
const list = (items: Named[]) => items.map((item) => item.name).join(", ");

/**
 * B-03: every merge deletes variables, so every merge is confirmed. The copy says what moves
 * where, what is deleted, that a version is saved first, and (B-08) what is published.
 */
export function mergeConfirmation(keep: Named, sources: Named[], report: PreviewReport): { title: string; message: string } {
  const total = rewriteCount(report);
  const published = sources.filter((source) => publishedSources(report).published.includes(source.id));
  const one = sources.length === 1;
  let message = `${plural(total, "reference")} will move to ${keep.name}, then ${list(sources)} ${one ? "is" : "are"} deleted. A version is saved to the file’s history first.`;
  if (published.length) {
    const it = published.length === 1 ? "it" : "them";
    message += ` ${list(published)} ${published.length === 1 ? "is" : "are"} published from this library; files that use ${it} lose ${it} once you publish the update.`;
  }
  return { title: `Merge and delete ${plural(sources.length, "variable")}?`, message };
}
