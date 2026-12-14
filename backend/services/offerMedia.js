const cloudinary = require('cloudinary').v2;

cloudinary.config({ cloudinary_url: process.env.CLOUDINARY_URL });

/**
 * Offer photos and videos are uploaded by the app straight to Cloudinary.
 * Sending them through this server hit Vercel's 4.5 MB request limit, so most
 * phone videos could not be uploaded at all. The server signs each upload so
 * that it can only go into our offer folders, as an allowed file type, and
 * then only accepts offer media that lives in those folders.
 */
const MAX_IMAGES = 5;

const MEDIA = {
  image: {
    folder: 'ecodash/offers/images',
    allowedFormats: 'jpg,jpeg,png,webp,gif',
    maxBytes: 10 * 1024 * 1024,
  },
  video: {
    folder: 'ecodash/offers/videos',
    allowedFormats: 'mp4,mov,avi,mkv,webm',
    maxBytes: 100 * 1024 * 1024,
  },
};

const httpError = (status, message) => Object.assign(new Error(message), { status });

const cloudinaryAccount = () => {
  const { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret } = cloudinary.config();
  if (!cloudName || !apiKey || !apiSecret) {
    throw httpError(503, 'Uploads are not available right now. Please try again later.');
  }
  return { cloudName, apiKey, apiSecret };
};

/**
 * Signed parameters for uploading one photo or video. The app posts the file
 * to `uploadUrl` together with every entry of `fields`. Cloudinary rejects the
 * upload if any signed field is changed, and the signature expires after an hour.
 */
const signOfferUploads = () => {
  const { cloudName, apiKey, apiSecret } = cloudinaryAccount();
  const timestamp = Math.round(Date.now() / 1000);

  const sign = (kind) => {
    const { folder, allowedFormats, maxBytes } = MEDIA[kind];
    const params = { allowed_formats: allowedFormats, folder, timestamp };
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${kind}/upload`,
      fields: {
        ...params,
        api_key: apiKey,
        signature: cloudinary.utils.api_sign_request(params, apiSecret),
      },
      maxBytes,
    };
  };

  return { image: sign('image'), video: sign('video'), maxImages: MAX_IMAGES };
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True for a delivery URL of a file in our own offer folder for this kind. */
const isOwnOfferMedia = (url, kind) => {
  if (typeof url !== 'string') return false;
  const { cloudName } = cloudinaryAccount();
  const { folder } = MEDIA[kind];
  const pattern = new RegExp(
    `^https://res\\.cloudinary\\.com/${escapeRegExp(cloudName)}/${kind}/upload/` +
    `(?:v\\d+/)?${escapeRegExp(folder)}/[A-Za-z0-9_-]+\\.[A-Za-z0-9]+$`
  );
  return pattern.test(url);
};

/** Accepts an array, or the JSON text of one as sent in a multipart form. */
const parseUrlList = (value) => {
  if (value === undefined || value === null || value === '') return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [value];
    } catch {
      return [value];
    }
  }
  return [value];
};

/**
 * The photo and video URLs for a new offer. Current apps send the Cloudinary
 * URLs of files they uploaded themselves (`imageUrls`, `videoUrl`); older apps
 * still upload the files through this server (multer puts them in req.files).
 * Throws a 400 error for anything that is not our own offer media.
 */
const offerMediaFromRequest = (req) => {
  const files = req.files || {};
  if (files.images?.length || files.video?.length) {
    return {
      images: (files.images || []).map((f) => f.path),
      video: files.video?.[0]?.path || null,
    };
  }

  const images = parseUrlList(req.body?.imageUrls);
  const video = req.body?.videoUrl || null;

  if (images.length > MAX_IMAGES) {
    throw httpError(400, `Please add at most ${MAX_IMAGES} photos`);
  }
  if (!images.every((url) => isOwnOfferMedia(url, 'image'))) {
    throw httpError(400, 'One of the photos was not uploaded correctly. Please add it again.');
  }
  if (video && !isOwnOfferMedia(video, 'video')) {
    throw httpError(400, 'The video was not uploaded correctly. Please add it again.');
  }
  return { images, video };
};

/** POST .../offers/media-signature: signed upload parameters for the app. */
const offerUploadSignature = (req, res) => {
  try {
    res.status(200).json({ success: true, data: signOfferUploads() });
  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : 'Could not prepare the upload. Please try again.',
    });
  }
};

module.exports = {
  MAX_IMAGES,
  MEDIA,
  signOfferUploads,
  isOwnOfferMedia,
  offerMediaFromRequest,
  offerUploadSignature,
};
