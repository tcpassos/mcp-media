# Run with: python tests/fixtures/make.py tests/fixtures   (needs av and pillow)
"""Builds the e2e fixtures: 2 s at 16 fps (32 frames), each frame a different shade, frame number as bars."""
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
