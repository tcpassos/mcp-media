# mcp-media

Media inside the chat: your MCP server sends a video, and the user watches it in the
conversation, with a player made for looking closely at generated clips; it sends an
audio, and the user hears it there; it sends two
to four pictures, and the user compares them side by side, with one zoom for all; or it
sends one picture or a few, shown large or as a grid. Pictures can come by URL or, for a
server on the user's computer, as bytes. It is an
[MCP App](https://modelcontextprotocol.io/extensions/apps/overview): one HTML file of
about 70 KB, with no dependencies, that any MCP server can serve.

**[Try it in the browser](https://tcpassos.github.io/mcp-media/)**: the page with a
stand-in chat around it, nothing to install.

![A short clip in the player: chips with its frame rate over the top, the timeline, frame 31 of 81, speeds 0.25×, 0.5× and 1×, loop, and the title under it with Download and Open in new tab](docs/player.jpg)

- Play and pause, a timeline that shows what the browser has loaded.
- Frame by frame, with the frame number, when your server gives the frame rate.
- Speeds 0.25×, 0.5× and 1×, and loop, on by default: a short clip is watched many times.
- Chips over the video (its length, size, frame rate), and a title and subtitle under it.
- Sound only when your server says the video has sound (a browser cannot tell): a mute
  button, and a volume bar that opens beside it; the up and down arrows set the volume.
- Open in new tab, which is the full screen where the chat has none; Download where the
  chat program offers it; the whole window where it offers that.
- Starts paused, on its first frame or a poster: chat programs block autoplay with sound.
- Takes the video's shape, never taller than 560 pixels inline, so a portrait clip stays on screen.
- When the video does not load, says so, and offers the link: a signed link may have expired.
- `Space` plays and pauses; the arrows step a frame (a second with `Shift`, or when the
  frame rate is unknown).
- Light and dark, following the chat program; English and Portuguese, following the user.

Text from your server is shown as text, never as HTML, and the page loads a video or a
poster only from an `http` or `https` URL.

## Play an audio

`"kind": "audio"` plays a voice, a sound or a song with the same controls and keys, in a
low card of the chat's own colours: no screen, no frames, and not looped unless your
server says so. Its texts (`details`) open above the controls.

Give it a URL or, for a server with no address the user's browser can reach, the whole
file in the tool result (`full`, from `full_url`: a FLAC, MP3, Ogg or WAV of at most about
6 MB). The latter plays where the chat program follows the content policy of MCP Apps,
which allows media from `data:`; it cannot be downloaded or opened in a new tab from the
page, so your tool's text should give the model the path.

## Compare pictures

The same page compares two to four pictures: an upscale against its original, an edit
against the picture before it, seeds, models, LoRA strengths, a cut-out. Give the config
`"kind": "compare"` (see [below](#the-config-of-a-comparison)).

- Two pictures open side by side where that shows them about as large, as tall ones in a
  wide chat, and otherwise with a slider: one over the other, and a bar to drag. The other
  view, and Swap (one at a time, swapped with a click or `Space`), are a click away.
- Three or four open in a grid. Selecting two opens them on the slider.
- One zoom and one centre for every picture, so the same spot is seen in each: `Ctrl`
  (or `⌘`) and the wheel, a pinch, the buttons, `+` and `-`. The wheel alone scrolls the
  chat. The zoom shows the real scale of the largest picture, and one button goes to its
  real size and back. Close up, pixels are shown hard: smoothing hides what an upscale did.
- Transparent parts show a checkerboard, only where the picture is.
- The whole window where the chat program offers it; the button or `Esc` comes back.
- Each picture has a number on its label. The page only shows: which picture the user
  keeps, they say in the chat ("the 2"), so tell the model in your tool's text which
  picture each number is.
- Download and Open in new tab, for one picture or a choice of them. A picture that does
  not load (a signed link that expired) says so, and the others stay.
- The screen takes the pictures' shape, never taller than 560 pixels inline; past that
  the card narrows to the pictures instead of leaving bars beside them.

Videos to compare will come later.

## Show pictures

`"kind": "gallery"` shows one picture large, with the comparison's zoom, or up to 24 as
a grid of rows that fill the width, each numbered.

- A click opens a picture large; the arrows go to the one before or after it, `Esc`
  back to the grid. The whole window where the chat program offers it.
- The numbers are the ones the user answers with in the chat ("the 7"). To put some of
  them side by side, the server sends a comparison with them.

## Pictures with no URL

A server with no address the user's browser can reach (one that runs on the user's
computer, over stdio) sends pictures as bytes. Give each picture a `resource` (the URI
of one of your server's resources) and a small `thumb`:

- The `thumb` (a `data:` URL of a PNG, JPEG or WebP of about 320 pixels, under 64 KB)
  travels in the tool result's `_meta`, so the page shows it at once. A chat program
  hands `_meta` to the page, not to the language model.
- The picture itself is read when the page needs it, through the chat program
  (`resources/read`), one at a time, and shown as a `data:` URL, which an MCP App's own
  content policy allows (`blob:` it does not). Your resource answers with the bytes in
  `blob` and an image `mimeType`, at most about 16 MB.
- Or send the whole picture in the tool result, as `full` (`full_url`: a `data:` URL,
  at most `FULL_MAX` characters; a WebP at the picture's own size is usually a few
  hundred KB). It shows at once in any chat program, also one that lets the page
  neither read resources nor call tools (the Code tab of the Claude app). It is kept
  with the conversation, so give it to as many pictures as a total you choose allows;
  the others may go with their `thumb` alone, shown reduced with a line that says so.
  With a `resource` too, the page still reads the file and shows it in its place.
- When the read fails or never comes (20 seconds), the thumbnail stays, with a line
  that says so and the reason on hover: an old conversation still shows its pictures
  small.
- Such pictures cannot be downloaded or opened in a new tab from the page: the page
  shows the file name, and your tool's text should give the model the path.

Tested in Claude Desktop (Windows): a 16 MB picture is read and shown in under 0.2 s.
Cursor (3.34) says it shows MCP Apps but does not open the page.

## Texts that go with a picture or a video

Any picture or video can carry up to three texts the user opens on request: a long
caption, the words a picture was made from, notes. Give it `details`, each with the
`text` and a `title` that names it in the user's language ("Caption", "Prompt"). The
page knows nothing of what they are.

- One quiet button among the controls, named after the texts ("Details" when they
  have no title). It opens a glass panel over the top of the picture, with a tab for
  each text, a copy button and a close button; `Esc` or a click outside closes it. In
  a comparison the panel has the texts of every picture on screen, by number.
- A `note` is a short mark beside the title (where the text comes from), and
  `note_title` what it means, on hover.
- A server that does not know the user's language gives `title`, `note` and
  `note_title` by language tag instead (`{"en": "Prompt", "pt-BR": "Prompt"}`): the
  page shows the one of its own language, else English, else the first.
- Plain text, never HTML. Past 16,000 characters the page cuts it and says how long it
  was. A `details` entry the page would not show is left out, never refused.
- A chat program may not let the page write to the clipboard: then Copy selects the
  text for the user to copy.
- In place of `text`, an entry can give `fields`: short named values (the settings a
  picture was made with), each a `label` in the user's language, a `value` and an
  optional quieter `aside` (a weight, a unit). The tab shows them as a list of name and
  value, and Copy writes them one to a line (`Seed: 42`). Up to 40 fields.
- With more than two texts the button says "Details" and names them all in its label.

The same panel can go in another page of your app (an editor, a board) with
`details_script()` (Python) or the package's `details.js`: a script that brings its own
styles and texts and sets `McpMediaDetails` on the page. `McpMediaDetails.attach(surface,
{screen, locale})` puts the panel over `surface` and returns its `button`, to place among
your controls; `set(details)` takes the same `details` as above. `screen`, inside the
surface, is the picture or video a press that only closes the panel leaves alone. `owns(target)`
says whether a key or a click is the panel's, `setLocale` changes its language, and
`destroy` takes it out. Its styles are all under `det-` classes and lean on none of your page's.

## How it works

```
assistant ── calls ──> your tool `play_video`   (declares ui://…/media)
chat program ── shows the page ──> the page reads the config, the browser loads the video
```

1. Your server serves the page as a `ui://` resource, and names in that resource's
   `_meta` the origin the video comes from. A chat program that follows MCP Apps lets
   the page load media from there and nowhere else.
2. The tool answers with a **config** under the key `mcp-media` in its `_meta`: the URL,
   the words to show, the frame rate. The text of the answer is for the language model:
   keep it short.

The video never passes through the language model or the chat program: the user's
browser loads it from your server.

## Use it from Python

```
pip install "git+https://github.com/tcpassos/mcp-media#subdirectory=python"
```

```python
import mcp_media

@mcp.resource("ui://my-server/media", mime_type=mcp_media.RESOURCE_MIME,
              meta=mcp_media.resource_meta(["https://media.example"]))
def media_page() -> str:
    return mcp_media.page()

@mcp.tool(meta={"ui": {"resourceUri": "ui://my-server/media"}}, structured_output=False)
def play_video(video_id: str) -> CallToolResult:
    config = mcp_media.video_config(
        f"https://media.example/v/{video_id}.mp4?sig=…",
        title="Wan 2.2, image to video", subtitle="seed 264244520",
        chips=["5.1 s", "832 × 480", "16 fps"], fps=16, width=832, height=480)
    text, meta = mcp_media.tool_result(config, message="The video is on screen.")
    return CallToolResult(content=[TextContent(type="text", text=text)], meta=meta)
```

To show pictures from your own disk, with no URL:

```python
@mcp.resource("my-server://image/{image_id}", mime_type="image/png")
def image_bytes(image_id: str) -> bytes:  # check image_id: it comes from outside
    return Path(f"renders/{safe(image_id)}.png").read_bytes()

@mcp.tool(meta={"ui": {"resourceUri": "ui://my-server/media"}}, structured_output=False)
def show_images(ids: list[str]) -> CallToolResult:
    config = mcp_media.gallery_config(
        [mcp_media.gallery_image(resource=f"my-server://image/{i}", thumb=mcp_media.data_url(small_webp(i), "image/webp"),
                                 label=f"Seed {i}", filename=f"{i}.png") for i in ids],
        title="Renders")
    text, meta = mcp_media.tool_result(config, pictures={str(n): i for n, i in enumerate(ids, 1)},
                                       message="The pictures are on screen, numbered.")
    return CallToolResult(content=[TextContent(type="text", text=text)], meta=meta)
```

To compare pictures:

```python
@mcp.tool(meta={"ui": {"resourceUri": "ui://my-server/media"}}, structured_output=False)
def compare_images(ids: list[str]) -> CallToolResult:
    config = mcp_media.compare_config(
        [mcp_media.compare_image(f"https://media.example/i/{i}.png", f"Seed {i}") for i in ids],
        title="Variations", subtitle="same prompt")
    text, meta = mcp_media.tool_result(
        config, pictures={str(n): i for n, i in enumerate(ids, 1)},
        message="The pictures are on screen, numbered. Wait for the user to say which to keep.")
    return CallToolResult(content=[TextContent(type="text", text=text)], meta=meta)
```

Texts on request go with `details`, each made with `detail`:

```python
image = mcp_media.gallery_image(url, "Seed 42", details=[mcp_media.detail("a cat on a mat", "Caption")])
```

Named values go with `detail_fields`, each field `(label, value)` or `(label, value, aside)`:

```python
settings = mcp_media.detail_fields([("Sampler", "euler"), ("LoRA", "ink", "0.8"), ("Seed", "42")], "Settings")
```

`resource_meta` keeps only the origin of what you give it (`https://host:port`): that
is what a chat program's content policy names. `video_config` checks what the page
would refuse, so a mistake shows in your server and not in the chat.
[`examples/server.py`](examples/server.py) is a complete server to run and copy from.

## Use it from another language

Serve [`python/mcp_media/media.html`](python/mcp_media/media.html) (or `dist/index.html`
from a build, or `mcp-media/media.html` from `npm install github:tcpassos/mcp-media`)
with the MIME type `text/html;profile=mcp-app`, and this in the resource's `_meta`:

```json
{ "ui": { "csp": { "resourceDomains": ["https://media.example"] } } }
```

Answer the tool with the config in `_meta["mcp-media"]`:

```json
{
  "version": 1,
  "kind": "video",
  "src": "https://media.example/v/a1.mp4?sig=…",
  "title": "Wan 2.2, image to video",
  "subtitle": "seed 264244520",
  "chips": ["5.1 s", "832 × 480", "16 fps"],
  "fps": 16, "width": 832, "height": 480
}
```

| | |
|---|---|
| `src` | Required. The video, at an `http` or `https` URL. |
| `poster` | A picture shown before it plays, at an `http` or `https` URL. |
| `title`, `subtitle` | Under the video. Without a title there is no badge. |
| `chips` | Up to 6 short labels over the top of the video. |
| `fps` | Frames a second: the frame number and the frame-by-frame buttons. |
| `width`, `height` | The video's shape before it loads. Both or neither. |
| `audio` | `true` when the video has sound: a sound button, and it plays with sound. Default `false`: muted, no button. |
| `loop` | Default `true`. |
| `download` | Where the same file is served to be saved. Default: `src`. See [Downloads](#downloads). |
| `filename` | The name offered on download. Default: the last part of the URL's path. |

An **audio** (`"kind": "audio"`) takes `src` or `full` (or both: `full` is what plays),
and `title`, `subtitle`, `chips`, `loop` (default `false`), `download`, `filename` and
`details`.

### The config of a comparison

```json
{
  "version": 1,
  "kind": "compare",
  "title": "Upscale 2x",
  "subtitle": "4x-UltraSharp",
  "items": [
    { "src": "https://media.example/i/11.png", "label": "Original", "meta": "320 × 320", "width": 320, "height": 320 },
    { "src": "https://media.example/i/12.png", "label": "Upscale 2x", "meta": "640 × 640", "width": 640, "height": 640 }
  ]
}
```

| | |
|---|---|
| `items` | Required. 2 to 4 pictures, numbered in this order. A page given more shows the first four. |
| `items[].src` | The picture, at an `http` or `https` URL. This, or `resource`. |
| `items[].resource` | The picture as a resource of your server, read through the chat program (see [Pictures with no URL](#pictures-with-no-url)). |
| `items[].full` | The whole picture, sent in the result, as a `data:` URL (PNG, JPEG or WebP, up to 8,400,000 characters). See [Pictures with no URL](#pictures-with-no-url). |
| `items[].thumb` | A small copy as a `data:` URL (PNG, JPEG or WebP, under 64 KB), shown at once. |
| `items[].label` | What tells it from the others. Up to 60 characters. |
| `items[].meta` | A short, quieter text beside the label, such as the size. |
| `items[].width`, `items[].height` | Its shape before it loads. Both or neither. |
| `items[].download` | Where the file of `src` is served to be saved. Default: `src`. See [Downloads](#downloads). |
| `items[].filename` | The name offered on download. |
| `title`, `subtitle` | Under the pictures. |
| `mode` | How it opens. Two pictures: `slider`, `side` or `blink`. Three or four: `grid`. Without a mode, two pictures open side by side where that shows them about as large as the slider would, and otherwise on the slider. |
| `background` | What shows through transparent parts: `checker` (default), `dark` or `light`. |

A **gallery** (`"kind": "gallery"`) takes the same `items` (1 to 24), `title`, `subtitle`
and `background`, and no `mode`.

[`schema/config.schema.json`](schema/config.schema.json) is the full description of all four.

**Where the config goes.** The page reads it from the result of the tool that opened
it, under `"mcp-media"`, in this order: `_meta`, `structuredContent`, a JSON text
block. Put it in `_meta`: a chat program does not show that to the language model.
Some put `structuredContent` in front of the model as well.

**A config outlives the page.** A chat program may keep the tool's result and show it
again to a newer page, days later. The page reads every config version it ever
accepted, and leaves alone fields it does not know. So a signed URL in an old
conversation may have expired by then: the page says so, and calling the tool again
makes a fresh one.

<a id="downloads"></a>**Downloads need an attachment.** The page asks the chat program to download the file
(`ui/download-file`, with a link). Some, such as Open WebUI, open that link in a new
tab, where a browser shows a picture or plays a video instead of saving it. Serve the
file at a second address with `Content-Disposition: attachment; filename="clip.mp4"`
(the same URL with `?download=1`, say) and give it as `download`: the browser then
saves the file, and Open in new tab still shows `src`.

**Seeking needs `Range`.** The browser asks for parts of the file to jump in it. A
server that answers `Range` requests with the whole file lets the video play but
not step or jump.

## Chat programs

| | |
|---|---|
| Open WebUI | Announces MCP Apps (`io.modelcontextprotocol/ui`), shows the page in the conversation, opens links and downloads (it opens the link to download in a new tab: give [`download`](#downloads)). No full window: it offers only `inline` (0.14.3). |
| Claude Desktop | Shows MCP Apps, also from a server over stdio. In a chat it reads resources for the page (`serverResources`): pictures as bytes work, a 16 MB one in under 0.2 s (tried on Windows, 15/12/2026). In the Code tab (19.39161) it reads only the page's own `ui://` resource and, on the account tried, lets the page call no tools (18/12/2026): give pictures `full`. Blocks `blob:` URLs; offers no download. |
| Cursor | Announces MCP Apps, but 3.34 does not open the page (it never reads it). Also blocks pictures from other sites in markdown. |
| Others | The page speaks MCP Apps `2026-01-26` and uses only `ui/initialize`, `ui/open-link` and `ui/download-file` (where the host offers them), `resources/read` (for pictures given as `resource`), `ui/request-display-mode`, size notifications and the host context (theme, language, height). |

A chat program that does not show MCP Apps still calls your tool; the user just sees
no page. Tell your server's users the link there.

## Languages

The page speaks the language the chat program says (`locale` in the MCP Apps host
context), or the browser's: English and Brazilian Portuguese today, English for any
other. Every text it shows is in one JSON table per language in `src/locales`, by key
(`player.play`). To add a language, copy `en.json` and translate it: no code changes.
See [src/locales/README.md](src/locales/README.md). Titles, subtitles, labels and chips
come from your server, in whatever language it writes them.

## Develop

```
npm install         # builds too
npm run build       # dist/index.html and dist-embed/details.js, copied to python/mcp_media/
npm test            # the config, the time arithmetic and the language tables, without a browser
npm run e2e         # the built page in Chromium, framed by a stand-in chat program
npm run playground  # dist/playground.html: the page with a stand-in chat, to try by hand
pip install -e "python[test,example]" && pytest python
```

The built page and panel are committed in the Python package so that installing from git needs no
Node; CI fails when they are not the ones the sources build. The videos the end-to-end tests
play are in `tests/fixtures`, made by `tests/fixtures/make.py`.

```
src/core/     the config, time and frames, and the texts by language (no DOM)
src/host/     the program that shows the page: `Host`, and MCP Apps over postMessage
src/locales/  the texts of the page, one JSON table per language
src/ui/       the page, the player, the comparison and the gallery, icons and style
python/       the page and the config for a Python server
```

## License

MIT.
