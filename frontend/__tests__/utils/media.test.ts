import { offerCoverImage, videoThumbnail } from '@/utils/media';

describe('videoThumbnail', () => {
  const base = 'https://res.cloudinary.com/demo/video/upload';

  it('turns a Cloudinary video into its first frame as a JPEG', () => {
    expect(videoThumbnail(`${base}/v1700000000/ecodash/offers/videos/abc123.mp4`))
      .toBe(`${base}/so_0/v1700000000/ecodash/offers/videos/abc123.jpg`);
    expect(videoThumbnail(`${base}/v1/ecodash/offers/videos/clip.mov`))
      .toBe(`${base}/so_0/v1/ecodash/offers/videos/clip.jpg`);
  });

  it('copes with no file extension and with a query string', () => {
    expect(videoThumbnail(`${base}/v1/ecodash/offers/videos/abc`))
      .toBe(`${base}/so_0/v1/ecodash/offers/videos/abc.jpg`);
    expect(videoThumbnail(`${base}/v1/a.b/clip.mp4?x=1`))
      .toBe(`${base}/so_0/v1/a.b/clip.jpg`);
  });

  it('gives no thumbnail for other URLs', () => {
    expect(videoThumbnail('https://example.com/video.mp4')).toBeNull();
    expect(videoThumbnail('https://res.cloudinary.com/demo/image/upload/v1/pic.jpg')).toBeNull();
    expect(videoThumbnail('')).toBeNull();
    expect(videoThumbnail(undefined)).toBeNull();
  });
});

describe('offerCoverImage', () => {
  const photo = 'https://res.cloudinary.com/demo/image/upload/v1/ecodash/offers/images/p.jpg';
  const video = 'https://res.cloudinary.com/demo/video/upload/v1/ecodash/offers/videos/v.mp4';

  it('uses the first photo when there is one', () => {
    expect(offerCoverImage({ images: [photo, 'other.jpg'], video })).toBe(photo);
  });

  it("uses the video's first frame when there are no photos", () => {
    expect(offerCoverImage({ images: [], video }))
      .toBe('https://res.cloudinary.com/demo/video/upload/so_0/v1/ecodash/offers/videos/v.jpg');
  });

  it('has nothing to show for an offer without media', () => {
    expect(offerCoverImage({ images: [], video: null })).toBeNull();
    expect(offerCoverImage({})).toBeNull();
  });
});
