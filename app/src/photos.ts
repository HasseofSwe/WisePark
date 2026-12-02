/** Keeps sign photos: copies them out of the temporary cache into app storage. */
import * as FS from "expo-file-system/legacy";

export async function keepPhoto(uri: string, id: string): Promise<string> {
  try {
    const dir = `${FS.documentDirectory}signs/`;
    await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const to = `${dir}${id}.jpg`;
    await FS.copyAsync({ from: uri, to });
    return to;
  } catch {
    return uri;
  }
}

export async function deletePhoto(uri: string): Promise<void> {
  if (uri.startsWith(FS.documentDirectory ?? "\0")) await FS.deleteAsync(uri, { idempotent: true }).catch(() => {});
}
