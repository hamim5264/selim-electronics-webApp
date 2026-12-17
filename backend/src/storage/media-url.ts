// Public addresses of stored pictures, for views that have no storage at hand. The storage in use says what they are.
let urlOf = (key: string): string => `/api/v1/media/${key}`;
export const useMediaUrls = (f: (key: string) => string): void => void (urlOf = f);
export const mediaUrl = (key: string | null | undefined): string | null => (key ? urlOf(key) : null);
