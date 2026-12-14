/** Minimal namespace-agnostic XML reader (no dependencies, runs in the app and in Deno). Prefixes are dropped: <ns:Foo> becomes "Foo". */
export interface XNode {
  name: string;
  attrs: Record<string, string>;
  children: XNode[];
  text: string;
}
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unesc = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e.toLowerCase()] ?? m;
  });
const local = (n: string) => n.slice(n.indexOf(":") + 1);

export function parseXml(src: string): XNode {
  const root: XNode = { name: "#root", attrs: {}, children: [], text: "" };
  const stack: XNode[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[3] !== undefined) {
      if (m[2]) {
        if (stack.length < 2 || top.name !== local(m[3])) throw new Error(`XML: fel stängande tagg </${m[3]}>`);
        stack.pop();
      } else {
        const attrs: Record<string, string> = {};
        for (const a of m[4]!.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[local(a[1]!)] = unesc(a[2] ?? a[3] ?? "");
        const node: XNode = { name: local(m[3]), attrs, children: [], text: "" };
        top.children.push(node);
        if (!m[5]) stack.push(node);
      }
    } else if (m[6] !== undefined) top.text += unesc(m[6]);
    else if (m[0].startsWith("<!") && !m[0].startsWith("<!--") && !m[0].startsWith("<![CDATA[") && !m[0].startsWith("<!DOCTYPE")) throw new Error("XML: oväntat innehåll");
  }
  if (stack.length !== 1) throw new Error(`XML: ostängd tagg <${stack[stack.length - 1]!.name}>`);
  const el = root.children[0];
  if (!el) throw new Error("XML: tomt dokument");
  return el;
}
export const findAll = (n: XNode, name: string): XNode[] => [...(n.name === name ? [n] : []), ...n.children.flatMap((c) => findAll(c, name))];
export const child = (n: XNode, name: string) => n.children.find((c) => c.name === name);
export const textOf = (n: XNode | undefined) => (n ? n.text.trim() : "");
