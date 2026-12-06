/** Web: download the JSON file. */
import { exportJson } from "./export-json";
import type { AppState } from "./store";

export async function shareMyData(st: AppState, _dialogTitle: string): Promise<boolean> {
  const { name, json } = exportJson(st);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}
