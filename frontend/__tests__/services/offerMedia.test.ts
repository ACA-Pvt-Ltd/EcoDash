import AsyncStorage from '@react-native-async-storage/async-storage';
import { MediaUploadError, uploadOfferMedia } from '@/services/offerMedia';
import { fetchResponse } from '../setup/apiMock';

const SIGNATURE = {
  image: {
    uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
    fields: { api_key: 'k', timestamp: 1, folder: 'ecodash/offers/images', allowed_formats: 'jpg', signature: 'si' },
    maxBytes: 10 * 1024 * 1024,
  },
  video: {
    uploadUrl: 'https://api.cloudinary.com/v1_1/demo/video/upload',
    fields: { api_key: 'k', timestamp: 1, folder: 'ecodash/offers/videos', allowed_formats: 'mp4', signature: 'sv' },
    maxBytes: 100 * 1024 * 1024,
  },
  maxImages: 5,
};

/** A fake XMLHttpRequest that answers each upload like Cloudinary does. */
type Answer = { status: number; body: unknown } | 'network-error';
let answerFor: (url: string) => Answer;
const sent: { url: string; form: FormData }[] = [];

class FakeXHR {
  url = '';
  status = 0;
  responseText = '';
  upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  open(_method: string, url: string) { this.url = url; }
  send(form: FormData) {
    sent.push({ url: this.url, form });
    const answer = answerFor(this.url);
    setTimeout(() => {
      if (answer === 'network-error') return this.onerror?.();
      this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
      this.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
      this.status = answer.status;
      this.responseText = JSON.stringify(answer.body);
      this.onload?.();
    }, 0);
  }
}

const photo = { uri: 'file:///p.jpg', name: 'p.jpg', mimeType: 'image/jpeg', size: 100 };
const clip = { uri: 'file:///v.mp4', name: 'v.mp4', mimeType: 'video/mp4', size: 100 };

/** Records what the service appends, like React Native's FormData. */
class FakeFormData {
  parts: [string, any][] = [];
  append(key: string, value: any) { this.parts.push([key, value]); }
}
const entries = (form: FormData) => (form as unknown as FakeFormData).parts;

describe('uploadOfferMedia', () => {
  const realXHR = global.XMLHttpRequest;
  const realFormData = global.FormData;
  afterAll(() => {
    (global as any).XMLHttpRequest = realXHR;
    (global as any).FormData = realFormData;
  });

  beforeEach(() => {
    sent.length = 0;
    (global as any).XMLHttpRequest = FakeXHR;
    (global as any).FormData = FakeFormData;
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue('tok');
    (global.fetch as jest.Mock).mockImplementation(() => fetchResponse({ success: true, data: SIGNATURE }));
    answerFor = (url) => ({
      status: 200,
      body: { secure_url: url.includes('/video/') ? 'https://res.cloudinary.com/demo/video/upload/v1/v.mp4' : 'https://res.cloudinary.com/demo/image/upload/v1/p.jpg' },
    });
  });

  it('does nothing when there are no photos or video', async () => {
    await expect(uploadOfferMedia({ signatureEndpoint: '/sig', images: [], video: null }))
      .resolves.toEqual({ imageUrls: [], videoUrl: null });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('uploads each file straight to Cloudinary with the signed fields and returns the links', async () => {
    const progress: number[] = [];
    const result = await uploadOfferMedia({
      signatureEndpoint: '/users/offers/media-signature',
      images: [photo],
      video: clip,
      onProgress: (f) => progress.push(f),
    });

    expect(result).toEqual({
      imageUrls: ['https://res.cloudinary.com/demo/image/upload/v1/p.jpg'],
      videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/v.mp4',
    });
    const [sigUrl, sigInit] = (global.fetch as jest.Mock).mock.calls[0];
    expect(sigUrl).toMatch(/\/users\/offers\/media-signature$/);
    expect(sigInit.headers.Authorization).toBe('Bearer tok');

    expect(sent.map((s) => s.url)).toEqual([SIGNATURE.image.uploadUrl, SIGNATURE.video.uploadUrl]);
    const videoForm = Object.fromEntries(entries(sent[1].form));
    expect(videoForm).toMatchObject({ folder: 'ecodash/offers/videos', signature: 'sv', api_key: 'k' });
    expect(videoForm.file).toMatchObject({ uri: clip.uri, type: 'video/mp4' });
    expect(progress[progress.length - 1]).toBe(1);
  });

  it('tells the caller to fall back when the server has no signature route', async () => {
    (global.fetch as jest.Mock).mockImplementation(() => fetchResponse('Cannot POST', { ok: false, status: 404 }));
    await expect(uploadOfferMedia({ signatureEndpoint: '/sig', images: [photo], video: null })).resolves.toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('refuses a video over the size limit before uploading anything', async () => {
    const huge = { ...clip, size: 150 * 1024 * 1024 };
    await expect(uploadOfferMedia({ signatureEndpoint: '/sig', images: [], video: huge }))
      .rejects.toThrow(new MediaUploadError('The video is 150 MB. Please choose one under 100 MB.'));
    expect(sent).toHaveLength(0);
  });

  it("passes on Cloudinary's reason when it refuses a file", async () => {
    answerFor = () => ({ status: 400, body: { error: { message: 'Video format avi not allowed' } } });
    await expect(uploadOfferMedia({ signatureEndpoint: '/sig', images: [], video: clip }))
      .rejects.toThrow("Couldn't upload the video: Video format avi not allowed");
  });

  it('explains a dropped connection', async () => {
    answerFor = () => 'network-error';
    await expect(uploadOfferMedia({ signatureEndpoint: '/sig', images: [photo], video: null }))
      .rejects.toThrow("Couldn't upload a photo. Check your connection and try again.");
  });

  it("shows the server's message when it won't sign", async () => {
    (global.fetch as jest.Mock).mockImplementation(() =>
      fetchResponse({ success: false, message: 'Your account is waiting for approval' }, { ok: false, status: 403 })
    );
    await expect(uploadOfferMedia({ signatureEndpoint: '/sig', images: [photo], video: null }))
      .rejects.toThrow('Your account is waiting for approval');
  });
});
