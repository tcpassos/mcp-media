import { ConfigError, fileName, findConfig, parseConfig, type PlayerConfig } from "../core/config.js";
import { clock, frameAt, frameCount, frameTime, SPEEDS, videoHeight } from "../core/time.js";
import type { DisplayMode, Host, HostInfo, ToolResult } from "../host/host.js";
import { mergeLook, type Look } from "../host/look.js";
import type { Dom } from "./dom.js";
import { icon } from "./icons.js";
import { applyLook } from "./theme.js";
import { speedLabel, wordsFor, type Words } from "./words.js";

/** The tallest the video gets inline, whatever its shape: a portrait clip stays on screen. */
export const INLINE_MAX_HEIGHT = 560;
/** How long the pointer may rest on a playing video before the controls step aside. */
const IDLE_MS = 2200;

const VIDEO_TYPES: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", ogv: "video/ogg", mkv: "video/x-matroska" };

/** The MIME type to name a download with, from the file's extension. */
export function mimeOf(name: string): string {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return VIDEO_TYPES[extension] ?? "video/mp4";
}

/** The player: one video from the config of the tool that opened the page. */
export class Player {
  private info: HostInfo | undefined;
  private look: Look = {};
  private words: Words = wordsFor(undefined);
  private config: PlayerConfig | undefined;
  private mode: DisplayMode = "inline";
  private maxHeight: number | undefined;
  private aspect = 16 / 9;
  private seeking = false;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private ticking = false;
  /** The volume the sound button gives back: the last one set above silence. */
  private heard = 1;
  private openTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly host: Host,
    private readonly dom: Dom,
  ) {}

  async start(): Promise<void> {
    // Listen before the handshake: the tool result may follow it at once.
    this.host.onToolResult((result) => this.show(result));
    this.host.onToolCancelled?.(() => {
      if (!this.config) this.status(this.words.cancelled);
    });
    this.host.onDisplayMode((mode) => this.setMode(mode));
    this.host.onLook?.((change) => {
      this.look = mergeLook(this.look, change);
      applyLook(document.documentElement, this.look);
    });
    this.host.onMaxHeight?.((height) => {
      this.maxHeight = height;
      this.layout();
    });
    this.wire();
    new ResizeObserver(() => this.layout()).observe(document.body);
    new ResizeObserver(() => this.reportSize()).observe(this.dom.app);
    try {
      this.info = await this.host.connect();
    } catch (error) {
      this.status(error instanceof Error ? error.message : String(error));
      return;
    }
    this.look = this.info.look ?? {};
    applyLook(document.documentElement, this.look);
    this.words = wordsFor(this.info.locale ?? navigator.language);
    document.documentElement.lang = /^pt\b/i.test(this.info.locale ?? navigator.language) ? "pt" : "en";
    this.maxHeight = this.info.maxHeight;
    this.mode = this.info.displayMode;
    this.label();
    if (!this.config) this.status(this.words.waiting);
    else this.layout();
    this.reportSize();
  }

  /** Puts the words and icons on the buttons, in the user's language. */
  private label(): void {
    const { dom, words } = this;
    const name = (button: HTMLElement, text: string) => {
      button.setAttribute("aria-label", text);
      button.title = text;
    };
    dom.previous.innerHTML = icon("previous");
    name(dom.previous, dom.previous.dataset["frames"] ? words.previousFrame : words.back);
    dom.next.innerHTML = icon("next");
    name(dom.next, dom.next.dataset["frames"] ? words.nextFrame : words.forward);
    dom.loop.innerHTML = `${icon("loop")}<span>${words.loop}</span>`;
    dom.timeline.setAttribute("aria-label", words.timeline);
    dom.volume.setAttribute("aria-label", words.volume);
    dom.speeds.setAttribute("aria-label", words.speed);
    dom.speeds.replaceChildren(...SPEEDS.map((speed) => {
      const button = document.createElement("button");
      button.textContent = speedLabel(speed, this.info?.locale ?? navigator.language);
      button.dataset["speed"] = String(speed);
      button.title = `${words.speed} ${button.textContent}`;
      button.addEventListener("click", () => this.setSpeed(speed));
      return button;
    }));
    dom.download.innerHTML = `${icon("download")}<span class="label">${words.download}</span>`;
    name(dom.download, words.download);
    dom.open.innerHTML = `${icon("open")}<span class="label">${words.openNewTab}</span>`;
    name(dom.open, words.openNewTab);
    this.paintState();
  }

  /** The config of a tool result, or what is wrong with it, on the page. */
  private show(result: ToolResult): void {
    if (result.isError) {
      const block = result.content?.find((c) => c.type === "text");
      this.status(block?.text ?? this.words.noVideo);
      return;
    }
    const found = findConfig(result as Record<string, unknown>);
    if (found === undefined) {
      // A tool that answered in words only (not ready yet, no address): the assistant says why.
      if (!this.config) this.status(this.words.nothing);
      return;
    }
    try {
      this.render(parseConfig(found));
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
      this.status(`${this.words.noVideo}: ${error.message}`);
    }
  }

  private status(text: string): void {
    this.dom.status.textContent = text;
    this.dom.status.hidden = false;
    if (!this.dom.app.hidden) {
      this.dom.video.pause();
      this.dom.app.hidden = true;
    }
    this.reportSize();
  }

  private render(config: PlayerConfig): void {
    const { dom } = this;
    const same = this.config?.src === config.src;
    this.config = config;
    dom.status.hidden = true;
    dom.app.hidden = false;

    dom.chips.replaceChildren(...config.chips.map((chip) => {
      const span = document.createElement("span");
      span.textContent = chip;
      return span;
    }));
    dom.title.textContent = config.title ?? "";
    dom.subtitle.textContent = config.subtitle ?? "";
    dom.badge.textContent = (config.title ?? "").trim().charAt(0).toUpperCase();
    dom.badge.hidden = !config.title;
    dom.open.href = config.src;
    dom.open.hidden = false;
    dom.download.hidden = !this.info?.downloadFile;
    dom.expand.hidden = !this.info?.availableDisplayModes.includes("fullscreen");

    if (config.width && config.height) this.aspect = config.width / config.height;
    const video = dom.video;
    if (!same) {
      // The user's own choices stay when the same video is sent again.
      video.loop = config.loop;
      video.muted = !config.audio;
    }
    dom.audio.hidden = !config.audio;
    if (config.poster) video.poster = config.poster;
    else video.removeAttribute("poster");
    if (config.fps) {
      dom.previous.dataset["frames"] = "1";
      dom.next.dataset["frames"] = "1";
    } else {
      delete dom.previous.dataset["frames"];
      delete dom.next.dataset["frames"];
    }
    if (!same) {
      dom.message.hidden = true;
      video.src = config.src;
      video.load();
    }
    this.label();
    this.setMode(this.mode);
    this.layout();
    this.paintTime();
  }

  /** Every listener of the page's controls, once. */
  private wire(): void {
    const { dom } = this;
    const video = dom.video;
    const toggle = () => this.toggle();
    dom.toggle.addEventListener("click", toggle);
    dom.bigPlay.addEventListener("click", toggle);
    video.addEventListener("click", toggle);
    dom.previous.addEventListener("click", () => this.step(-1));
    dom.next.addEventListener("click", () => this.step(1));
    dom.loop.addEventListener("click", () => {
      video.loop = !video.loop;
      this.paintState();
    });
    dom.sound.addEventListener("click", () => {
      if (video.muted) this.setVolume(this.heard);
      else video.muted = true;
    });
    // While the bar is dragged, each step is applied; where it is let go is what is remembered,
    // so a drag down to silence does not leave a whisper for the button to give back.
    dom.volume.addEventListener("input", () => this.setVolume(Number(dom.volume.value) / 100, false));
    dom.volume.addEventListener("change", () => {
      const level = Number(dom.volume.value) / 100;
      if (level > 0) this.heard = level;
    });
    dom.expand.addEventListener("click", () => void this.toggleFull());
    dom.open.addEventListener("click", (event) => {
      if (!this.config) return;
      event.preventDefault();
      const src = this.config.src;
      if (this.info?.openLinks) {
        this.host.openLink(src).catch(() => this.note(this.words.linkFailed));
        return;
      }
      // No host to ask: the browser opens it where the frame allows new tabs, and says null where it does not.
      const opened = window.open(src, "_blank");
      if (opened) opened.opener = null;
      else this.note(this.words.linkFailed);
    });
    dom.download.addEventListener("click", () => {
      const config = this.config;
      if (!config) return;
      const name = fileName(config);
      this.host.downloadFile(config.src, name, mimeOf(name)).catch(() => this.note(this.words.downloadFailed));
    });

    dom.timeline.addEventListener("pointerdown", () => (this.seeking = true));
    const release = () => (this.seeking = false);
    dom.timeline.addEventListener("pointerup", release);
    dom.timeline.addEventListener("pointercancel", release);
    dom.timeline.addEventListener("input", () => {
      const duration = video.duration;
      if (!Number.isFinite(duration)) return;
      video.currentTime = (Number(dom.timeline.value) / 1000) * duration;
      this.paintTime();
    });

    video.addEventListener("loadedmetadata", () => {
      if (video.videoWidth && video.videoHeight && !(this.config?.width && this.config.height)) {
        this.aspect = video.videoWidth / video.videoHeight;
        this.layout();
      }
      // Without a poster, some browsers show nothing until the first frame is asked for.
      if (!this.config?.poster && video.currentTime === 0) video.currentTime = 0.001;
      this.paintTime();
    });
    for (const event of ["timeupdate", "durationchange", "progress", "seeked"]) {
      video.addEventListener(event, () => this.paintTime());
    }
    for (const event of ["play", "pause", "ended", "ratechange", "volumechange"]) {
      video.addEventListener(event, () => this.paintState());
    }
    video.addEventListener("play", () => this.tick());
    video.addEventListener("error", () => this.failed());

    // The controls step aside while a video plays and the pointer rests.
    const wake = () => {
      dom.screen.classList.remove("idle");
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        if (!video.paused && !dom.controls.contains(document.activeElement)) dom.screen.classList.add("idle");
      }, IDLE_MS);
    };
    dom.screen.addEventListener("pointermove", wake);
    dom.screen.addEventListener("pointerdown", wake);
    dom.screen.addEventListener("focusin", wake);
    dom.screen.addEventListener("pointerleave", (event) => {
      // A finger lifts with a pointerleave: the controls wait for their timer then.
      if (event.pointerType === "mouse" && !video.paused) dom.screen.classList.add("idle");
    });
    video.addEventListener("pause", () => dom.screen.classList.remove("idle"));

    window.addEventListener("keydown", (event) => this.key(event), true);
  }

  private key(event: KeyboardEvent): void {
    if (!this.config || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    const arrow = event.key.startsWith("Arrow");
    if (arrow && target === this.dom.volume) return; // its arrows are its own
    if ((event.key === "ArrowUp" || event.key === "ArrowDown") && this.config.audio) {
      event.preventDefault();
      const video = this.dom.video;
      if (event.key === "ArrowUp" && video.muted) this.setVolume(this.heard);
      else this.setVolume(Math.min(1, Math.max(0, (video.muted ? 0 : video.volume) + (event.key === "ArrowUp" ? 0.1 : -0.1))));
      this.showVolume();
      return;
    }
    const onButton = target?.tagName === "BUTTON" || target?.tagName === "A";
    if (event.key === " " || event.key === "k") {
      if (onButton && event.key === " ") return; // the button's own click
      event.preventDefault();
      this.toggle();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const direction = event.key === "ArrowLeft" ? -1 : 1;
      if (event.shiftKey || !this.config.fps) this.seekBy(direction);
      else this.step(direction);
    }
  }

  private toggle(): void {
    const video = this.dom.video;
    if (video.paused || video.ended) void video.play().catch(() => undefined);
    else video.pause();
  }

  /** One frame back or on, paused; a second when the frame rate is unknown. */
  private step(direction: -1 | 1): void {
    const video = this.dom.video;
    const fps = this.config?.fps;
    if (!fps) {
      this.seekBy(direction);
      return;
    }
    video.pause();
    const count = frameCount(video.duration, fps);
    if (!count) return;
    video.currentTime = frameTime(frameAt(video.currentTime, fps, count) + direction, fps, count);
  }

  private seekBy(seconds: number): void {
    const video = this.dom.video;
    if (!Number.isFinite(video.duration)) return;
    video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + seconds));
  }

  /** A volume from 0 to 1: at 0 the video is muted, above it it is not. */
  private setVolume(level: number, remember = true): void {
    const video = this.dom.video;
    const rounded = Math.round(level * 100) / 100;
    if (rounded > 0) {
      video.volume = rounded;
      if (remember) this.heard = rounded;
    }
    video.muted = rounded <= 0;
  }

  /** After a change from the keyboard: the controls and the volume bar show for a moment. */
  private showVolume(): void {
    const { dom } = this;
    dom.screen.classList.remove("idle");
    dom.audio.classList.add("open");
    clearTimeout(this.openTimer);
    this.openTimer = setTimeout(() => dom.audio.classList.remove("open"), 1500);
  }

  private setSpeed(speed: number): void {
    this.dom.video.playbackRate = speed;
    this.paintState();
  }

  private async toggleFull(): Promise<void> {
    const want: DisplayMode = this.mode === "fullscreen" ? "inline" : "fullscreen";
    try {
      this.setMode(await this.host.requestDisplayMode(want));
    } catch {
      /* the host said no: stay as we are */
    }
  }

  private setMode(mode: DisplayMode): void {
    this.mode = mode;
    const full = mode === "fullscreen";
    document.body.classList.toggle("full", full);
    this.dom.expand.innerHTML = icon(full ? "shrink" : "expand");
    const text = full ? this.words.leaveFullWindow : this.words.fullWindow;
    this.dom.expand.setAttribute("aria-label", text);
    this.dom.expand.title = text;
    this.layout();
  }

  /** The video's height inline: its shape at this width, within the host's room and ours. */
  private layout(): void {
    const { dom } = this;
    if (dom.app.hidden) return;
    if (this.mode === "fullscreen") {
      dom.screen.style.height = "";
    } else {
      const room = this.maxHeight ? this.maxHeight - dom.info.offsetHeight - 2 : Infinity;
      const height = videoHeight(dom.app.clientWidth, this.aspect, Math.min(INLINE_MAX_HEIGHT, room));
      dom.screen.style.height = `${height}px`;
    }
    dom.screen.classList.toggle("small", dom.screen.clientHeight < 260);
  }

  private reportSize(): void {
    if (!this.info) return; // before the handshake the host is not listening
    const shown = this.dom.app.hidden ? this.dom.status : this.dom.app;
    const box = shown.getBoundingClientRect();
    if (this.mode !== "fullscreen") {
      this.host.notifySize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    }
  }

  private failed(): void {
    const { dom, words } = this;
    const error = dom.video.error;
    if (!error || !this.config) return;
    dom.messageText.textContent = words.failed;
    dom.messageHint.textContent = error.code === MediaError.MEDIA_ERR_DECODE ? words.unsupported : words.unreachable;
    dom.message.hidden = false;
    this.paintState();
  }

  private note(text: string): void {
    this.dom.note.textContent = text;
    setTimeout(() => {
      if (this.dom.note.textContent === text) this.dom.note.textContent = "";
    }, 5000);
  }

  /** While playing, the time and the frame are painted each animation frame. */
  private tick(): void {
    if (this.ticking) return;
    this.ticking = true;
    const frame = () => {
      this.paintTime();
      if (this.dom.video.paused) this.ticking = false;
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private paintTime(): void {
    const { dom } = this;
    const video = dom.video;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const time = video.currentTime;
    dom.now.textContent = clock(time);
    dom.total.textContent = clock(duration);
    const fps = this.config?.fps;
    const count = fps ? frameCount(duration, fps) : 0;
    dom.frames.textContent = fps && count ? ` · ${this.words.frame} ${frameAt(time, fps, count) + 1}/${count}` : "";
    if (!this.seeking && duration) dom.timeline.value = String(Math.round((time / duration) * 1000));
    const played = duration ? (time / duration) * 100 : 0;
    let buffered = 0;
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.buffered.start(i) <= time + 0.1) buffered = Math.max(buffered, video.buffered.end(i));
    }
    dom.timeline.style.setProperty("--played", `${played.toFixed(2)}%`);
    dom.timeline.style.setProperty("--buffered", `${duration ? ((buffered / duration) * 100).toFixed(2) : 0}%`);
  }

  /** The buttons that show a state: playing, loop, speed, sound. */
  private paintState(): void {
    const { dom, words } = this;
    const video = dom.video;
    const playing = !video.paused && !video.ended;
    dom.screen.classList.toggle("playing", playing);
    dom.toggle.innerHTML = icon(playing ? "pause" : "play");
    dom.toggle.setAttribute("aria-label", playing ? words.pause : words.play);
    dom.toggle.title = playing ? words.pause : words.play;
    dom.bigPlay.innerHTML = icon("play");
    dom.bigPlay.setAttribute("aria-label", words.play);
    dom.bigPlay.hidden = !dom.message.hidden;
    dom.loop.setAttribute("aria-pressed", String(video.loop));
    for (const button of dom.speeds.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(Number(button.dataset["speed"]) === video.playbackRate));
    }
    const level = video.muted ? 0 : video.volume;
    dom.sound.innerHTML = icon(level === 0 ? "soundOff" : level < 0.5 ? "soundLow" : "soundOn");
    dom.volume.value = String(Math.round(level * 100));
    dom.volume.style.setProperty("--level", `${Math.round(level * 100)}%`);
    const sound = video.muted ? words.soundOn : words.soundOff;
    dom.sound.setAttribute("aria-label", sound);
    dom.sound.title = sound;
  }
}
