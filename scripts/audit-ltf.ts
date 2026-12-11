/**
 * Granskar en nedladdad ptillaten-fil: kan vi förklara varje post?
 *   npx tsx scripts/audit-ltf.ts ptillaten-all.json
 * Slutkod 1 om något är nytt eller oförklarat (se auditProblems).
 */
import { readFileSync } from "node:fs";
import { auditLtf, auditProblems, type LtfCollection } from "../packages/core/src/index.ts";

const file = process.argv[2];
if (!file) { console.error("Ange filen: npx tsx scripts/audit-ltf.ts ptillaten-all.json"); process.exit(2); }
const a = auditLtf(JSON.parse(readFileSync(file, "utf8")) as LtfCollection);
console.log(JSON.stringify(a, null, 2));
const problems = auditProblems(a);
for (const p of problems) console.error("PROBLEM: " + p);
console.log(problems.length ? `${problems.length} problem` : "Alla poster är förklarade eller flaggade");
process.exit(problems.length ? 1 : 0);
