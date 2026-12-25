# Run with: python tests/fixtures/make.py tests/fixtures   (needs av and pillow)
"""Builds the e2e fixtures: two videos of 2 s at 16 fps (32 frames), each frame a different shade, frame number as
bars; an audio of 2 s; and pictures to compare, one twice the size of another, one with a transparent background, one wide and one tall."""
import sys
import av
from PIL import Image, ImageDraw

def make(path, codec, w, h):
    with av.open(path, "w") as out:
        s = out.add_stream(codec, rate=16)
        s.codec_context.width, s.codec_context.height, s.codec_context.pix_fmt = w, h, "yuv420p"
        for i in range(32):
            img = Image.new("RGB", (w, h), (20 + i * 7, 40, 160 - i * 4))
            d = ImageDraw.Draw(img)
            d.rectangle([4, 4, 4 + i * 4, 14], fill="white")
            for p in s.encode(av.VideoFrame.from_image(img)):
                out.mux(p)
        for p in s.encode():
            out.mux(p)

make(sys.argv[1] + "/clip.webm", "libvpx-vp9", 160, 90)
make(sys.argv[1] + "/tall.webm", "libvpx-vp9", 90, 160)


def tone(path):
    """Two seconds of a quiet tone that swells three times, mono."""
    import numpy as np
    rate = 16000
    t = np.arange(2 * rate) / rate
    wave = (np.sin(2 * np.pi * 220 * t) * np.sin(3 * np.pi * t / 2) ** 2 * 6000).astype(np.int16)
    with av.open(path, "w") as out:
        s = out.add_stream("flac", rate=rate, layout="mono")
        frame = av.AudioFrame.from_ndarray(wave[None, :], format="s16", layout="mono")
        frame.sample_rate = rate
        for p in [*s.encode(frame), *s.encode()]:
            out.mux(p)

tone(sys.argv[1] + "/tone.flac")


def picture(path, size, alpha=False, height=None):
    """A picture to compare: a diagonal of shades and a white square, at 1x or 2x."""
    img = Image.new("RGBA", (size, height or size), (0, 0, 0, 0) if alpha else (30, 60, 120, 255))
    d = ImageDraw.Draw(img)
    step = size // 8
    for i in range(8):
        d.rectangle([i * step, i * step, (i + 1) * step - 1, (i + 1) * step - 1], fill=(40 + i * 25, 200 - i * 20, 90, 255))
    d.rectangle([size // 2, step, size // 2 + step, 2 * step], fill="white")
    img.save(path)

picture(sys.argv[1] + "/small.png", 80)
picture(sys.argv[1] + "/large.png", 160)
picture(sys.argv[1] + "/cut.png", 160, alpha=True)
picture(sys.argv[1] + "/wide.png", 320, height=90)
picture(sys.argv[1] + "/tall.png", 70, height=90)
