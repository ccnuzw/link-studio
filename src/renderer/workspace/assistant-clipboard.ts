export function clipboardImageFiles(data: DataTransfer): FileList | File[] | null {
  if (data.files.length > 0) return data.files;
  const images = Array.from(data.items ?? []).flatMap((item) => {
    if (item.kind !== "file" || !item.type.startsWith("image/")) return [];
    const file = item.getAsFile();
    return file ? [file] : [];
  });
  return images.length ? images : null;
}
