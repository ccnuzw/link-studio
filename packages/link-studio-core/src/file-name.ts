export function hasAsciiControl(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

const windowsReservedFileName = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

export function sanitizeFileName(value: string, replacement = "_") {
  const sanitized = Array.from(value, (character) =>
    hasAsciiControl(character) || /[\\/:*?"<>|]/.test(character) ? replacement : character,
  )
    .join("")
    .replace(/[ .]+$/u, "");
  return windowsReservedFileName.test(sanitized) ? `${replacement}${sanitized}` : sanitized;
}

export function fileNameCollisionKey(value: string) {
  return sanitizeFileName(value).normalize("NFC").toLocaleLowerCase("en-US");
}
