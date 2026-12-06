/** Makes a PDF from HTML and opens the share sheet (mail, SMS, Files ...). */
import * as FS from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

/** Photos as data URLs so they end up inside the PDF. Missing files are skipped. */
export async function photoSources(uris: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const uri of uris) {
    try {
      out.push(`data:image/jpeg;base64,${await FS.readAsStringAsync(uri, { encoding: FS.EncodingType.Base64 })}`);
    } catch {
      // photo removed from the phone
    }
  }
  return out;
}

/** A4 PDF, shared with the system share sheet. Returns false if sharing is not available. */
export async function sharePdf(html: string, fileName: string, dialogTitle: string): Promise<boolean> {
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  const to = `${FS.cacheDirectory}${fileName.replace(/[^\w.-]+/g, "-")}.pdf`;
  await FS.moveAsync({ from: uri, to }).catch(() => {});
  const file = (await FS.getInfoAsync(to)).exists ? to : uri;
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle });
  return true;
}
