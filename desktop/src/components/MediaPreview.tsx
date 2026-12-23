import { useEffect, useState } from 'react';
import { decodeImagePreview } from '../lib/media-preview';
export function MediaPreview({ text }: { text: string }) {
  const [image, setImage] = useState<{ url: string; width: number; height: number } | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let url = '';
    setImage(null);
    setError('');
    try {
      const data = decodeImagePreview(text);
      url = URL.createObjectURL(new Blob([data.bytes as BlobPart], { type: data.mime }));
      setImage({ url, width: data.width, height: data.height });
    } catch (e) {
      setError(String(e));
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [text]);
  return (
    <section className="media-preview" aria-label="Base64 image preview">
      <p className="muted">
        Local PNG/JPEG preview only. No network, SVG or HTML. Up to 1 MB decoded, 4096 px per side
        and 8 million pixels.
      </p>
      {error ? (
        <p role="status">{error}</p>
      ) : (
        image && (
          <>
            <p>
              {image.width} x {image.height} pixels
            </p>
            <img
              src={image.url}
              alt="Decoded response image"
              onError={() =>
                setError('Image could not be decoded. Use the original text to inspect it.')
              }
            />
          </>
        )
      )}
    </section>
  );
}
