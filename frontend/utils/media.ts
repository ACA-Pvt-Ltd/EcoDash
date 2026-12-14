const CLOUDINARY_VIDEO = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)(.+)$/;

/**
 * A still image for an offer video, or null when none can be made.
 *
 * Offer videos are stored on Cloudinary, which serves any frame of a video as
 * an image: `so_0` picks the first frame and a `.jpg` extension picks the
 * format. Other URLs get no thumbnail.
 */
export function videoThumbnail(uri: string | null | undefined): string | null {
  const match = uri ? CLOUDINARY_VIDEO.exec(uri) : null;
  if (!match) return null;
  const [, base, rest] = match;
  const path = rest.split(/[?#]/)[0];
  const lastSlash = path.lastIndexOf('/');
  const lastDot = path.lastIndexOf('.');
  const withoutExt = lastDot > lastSlash ? path.slice(0, lastDot) : path;
  return `${base}so_0/${withoutExt}.jpg`;
}

/**
 * The picture for an offer card: its first photo, or else the first frame of
 * its video, so an offer with only a video doesn't look empty in the lists.
 */
export function offerCoverImage(offer: {
  images?: string[] | null;
  video?: string | null;
}): string | null {
  return offer.images?.[0] || videoThumbnail(offer.video) || null;
}
