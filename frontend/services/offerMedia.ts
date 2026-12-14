import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL, STORAGE_KEYS } from '@/constants/config';

/**
 * Offer photos and videos are uploaded straight from the phone to Cloudinary.
 * Sending them through our server hit Vercel's 4.5 MB request limit, so most
 * videos failed. The server only signs each upload (folder and file types),
 * then gets the offer with the uploaded files' links.
 */

export interface LocalMedia {
  uri: string;
  name: string;
  mimeType: string;
  /** Bytes, when the picker reports it */
  size?: number | null;
}

type Kind = 'image' | 'video';

interface SignedUpload {
  uploadUrl: string;
  fields: Record<string, string | number>;
  maxBytes: number;
}

interface UploadSignature {
  image: SignedUpload;
  video: SignedUpload;
  maxImages: number;
}

/** Largest video the app lets you choose (Cloudinary's limit for our plan). */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

/** A problem the person can act on; its message is safe to show as is. */
export class MediaUploadError extends Error {}

const megabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

async function fetchSignature(endpoint: string): Promise<UploadSignature | null> {
  const token = await AsyncStorage.getItem(STORAGE_KEYS.TOKEN);
  const res = await fetch(`${API_URL}${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  // A server from before direct uploads doesn't have this route
  if (res.status === 404) return null;
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    throw new MediaUploadError(body?.message || 'Could not prepare the upload. Please try again.');
  }
  return body.data;
}

function uploadFile(
  target: SignedUpload,
  kind: Kind,
  file: LocalMedia,
  onProgress: (loaded: number, total: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(target.fields).forEach(([key, value]) => form.append(key, String(value)));
    form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as any);

    const what = kind === 'video' ? 'the video' : 'a photo';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', target.uploadUrl);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded, e.total);
    };
    xhr.onload = () => {
      let body: any = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && body?.secure_url) {
        resolve(body.secure_url);
      } else {
        const reason = body?.error?.message;
        reject(new MediaUploadError(`Couldn't upload ${what}${reason ? `: ${reason}` : '. Please try again.'}`));
      }
    };
    xhr.onerror = () =>
      reject(new MediaUploadError(`Couldn't upload ${what}. Check your connection and try again.`));
    xhr.send(form);
  });
}

/**
 * Uploads the offer's photos and video and returns their links.
 *
 * Returns null when the server is too old to sign uploads: the caller should
 * then send the files with the offer, the old way. Throws MediaUploadError
 * for problems the person can fix (file too large, wrong type, no connection).
 * `onProgress` gets a fraction from 0 to 1 across all files.
 */
export async function uploadOfferMedia({
  signatureEndpoint,
  images,
  video,
  onProgress,
}: {
  signatureEndpoint: string;
  images: LocalMedia[];
  video: LocalMedia | null;
  onProgress?: (fraction: number) => void;
}): Promise<{ imageUrls: string[]; videoUrl: string | null } | null> {
  if (images.length === 0 && !video) return { imageUrls: [], videoUrl: null };

  const signature = await fetchSignature(signatureEndpoint);
  if (!signature) return null;

  if (images.length > signature.maxImages) {
    throw new MediaUploadError(`Please add at most ${signature.maxImages} photos.`);
  }
  const tooBig = (file: LocalMedia, kind: Kind) => !!file.size && file.size > signature[kind].maxBytes;
  if (video && tooBig(video, 'video')) {
    throw new MediaUploadError(
      `The video is ${megabytes(video.size!)}. Please choose one under ${megabytes(signature.video.maxBytes)}.`
    );
  }
  if (images.some((img) => tooBig(img, 'image'))) {
    throw new MediaUploadError(`Each photo must be under ${megabytes(signature.image.maxBytes)}.`);
  }

  // Overall progress by bytes; files whose size is unknown count once their upload reports it
  const jobs: { kind: Kind; file: LocalMedia }[] = [
    ...images.map((file) => ({ kind: 'image' as const, file })),
    ...(video ? [{ kind: 'video' as const, file: video }] : []),
  ];
  const loaded = jobs.map(() => 0);
  const totals = jobs.map(({ file }) => file.size || 0);
  const report = () => {
    const total = totals.reduce((a, b) => a + b, 0);
    if (total > 0) onProgress?.(Math.min(1, loaded.reduce((a, b) => a + b, 0) / total));
  };

  const urls = await Promise.all(
    jobs.map(({ kind, file }, i) =>
      uploadFile(signature[kind], kind, file, (done, total) => {
        loaded[i] = done;
        totals[i] = total;
        report();
      })
    )
  );
  onProgress?.(1);

  return {
    imageUrls: urls.slice(0, images.length),
    videoUrl: video ? urls[urls.length - 1] : null,
  };
}
