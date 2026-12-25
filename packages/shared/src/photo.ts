import { z } from "zod";

/** The widths in which a page may ask for a photo (`?w=640`). Without `w` the file comes as it was uploaded. */
export const PHOTO_WIDTHS = [320, 640, 1280] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

export const photoQuery = z.object({ w: z.coerce.number().pipe(z.literal(PHOTO_WIDTHS)).optional() });
