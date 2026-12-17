/** "3.4 MB" in the reader's digits. */
export const sizeText = (bytes: number, num: (n: number, decimals?: number) => string): string =>
  bytes < 1024 * 1024 ? `${num(Math.max(1, Math.round(bytes / 1024)))} KB` : `${num(bytes / 1024 / 1024, 1)} MB`;
