import React from 'react';
import { Image } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useVideoPlayer } from 'expo-video';
import OfferVideoSlide from '@/components/OfferVideoSlide';

const VIDEO = 'https://res.cloudinary.com/demo/video/upload/v1/ecodash/offers/videos/clip.mp4';

describe('OfferVideoSlide', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows a still frame and does not load the video until tapped', () => {
    const { UNSAFE_getByType, UNSAFE_queryAllByType } = render(<OfferVideoSlide uri={VIDEO} />);

    expect(UNSAFE_getByType(Image).props.source).toEqual({
      uri: 'https://res.cloudinary.com/demo/video/upload/so_0/v1/ecodash/offers/videos/clip.jpg',
    });
    expect(UNSAFE_queryAllByType('VideoView' as never)).toHaveLength(0);
    expect(useVideoPlayer).not.toHaveBeenCalled();
  });

  it('plays the video with controls when tapped, and stops showing it when closed', () => {
    const { UNSAFE_getByType, UNSAFE_queryAllByType } = render(<OfferVideoSlide uri={VIDEO} />);

    fireEvent.press(screen.getByLabelText('Play video'));

    const view = UNSAFE_getByType('VideoView' as never);
    expect(view.props.nativeControls).toBe(true);
    expect(view.props.player.source).toBe(VIDEO);
    expect(view.props.player.play).toHaveBeenCalled();

    fireEvent.press(screen.getByLabelText('Close video'));
    expect(UNSAFE_queryAllByType('VideoView' as never)).toHaveLength(0);
  });
});
