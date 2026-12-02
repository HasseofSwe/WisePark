/** Web: the picked image stays a blob/data URL for this session. */
export async function keepPhoto(uri: string, _id: string): Promise<string> {
  return uri;
}
export async function deletePhoto(_uri: string): Promise<void> {}
