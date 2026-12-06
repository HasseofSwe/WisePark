/** "Ladda ner mina uppgifter": everything the app keeps, as a JSON file to share. */
import * as FS from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { exportJson } from "./export-json";
import type { AppState } from "./store";

export async function shareMyData(st: AppState, dialogTitle: string): Promise<boolean> {
  const { name, json } = exportJson(st);
  const to = `${FS.cacheDirectory}${name}`;
  await FS.writeAsStringAsync(to, json);
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(to, { mimeType: "application/json", UTI: "public.json", dialogTitle });
  return true;
}
