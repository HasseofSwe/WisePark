/** Web: the browser's print dialog ("Spara som PDF"). */
import * as Print from "expo-print";

export async function photoSources(uris: string[]): Promise<string[]> {
  return uris;
}

export async function sharePdf(html: string, _fileName: string, _dialogTitle: string): Promise<boolean> {
  await Print.printAsync({ html });
  return true;
}
