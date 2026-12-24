import { fileName, type PlayerConfig } from "../core/config.js";
import { clock, frameAt, frameCount, frameTime, SPEEDS, videoHeight } from "../core/time.js";
import type { DisplayMode } from "../host/host.js";
import type { Dom } from "./dom.js";
import { DetailsPanel } from "./details.js";
import { icon, type IconName } from "./icons.js";
import type { Context, View } from "./page.js";

/** The tallest the video gets inline, whatever its shape: a portrait clip stays on screen. */
export const INLINE_MAX_HEIGHT = 560;
/** How long the pointer may rest on a playing video before the controls step aside. */
const IDLE_MS = 2200;

const TYPES: Record<string, string> = { flac: "audio/flac", mp3: "audio/mpeg", opus: "audio/ogg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", ogv: "video/ogg", mkv: "video/x-matroska" };

/** The MIME type to name a download with, from the file's extension. */
export function mimeOf(name: string, fallback = "video/mp4"): string {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return TYPES[extension] ?? fallback;
}

/** What the element plays: the whole file when it came with the result, else its address. */
const sourceOf = (config: PlayerConfig | undefined): string => config?.full ?? config?.src ?? "";

/**
 * The player: one video, or one audio, from the config of the tool that opened the page.
 * An audio takes the same element and controls, in a low card with no screen over them.
 */
export class Player implements View<PlayerConfig> {
  private config: PlayerConfig | undefined;
  private aspect = 16 / 9;
  private seeking = false;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private ticking = false;
  /** The volume the sound button gives back: the last one set above silence. */
  private heard = 1;
  private openTimer: ReturnType<typeof setTimeout> | undefined;

  /** The video's texts, behind a button among the controls. */
  private readonly details: DetailsPanel;

  constructor(
    private readonly context: Context,
    private readonly dom: Dom,
  ) {
    this.details = new DetailsPanel(() => this.context.text, dom.screen);
    // Ahead of the controls it opens over, in the order of the Tab key too.
    const panel = dom.screen.querySelector(".det-panel");
    if (panel) dom.controls.before(panel);
    dom.controls.querySelector(".row")?.append(this.details.button);
    this.wire();
  }

  get root(): HTMLElement {
    return this.dom.app;
  }

  private get t() {
    return this.context.text.t;
  }

  private get sound(): boolean {
    return this.config?.kind === "audio";
  }

  private get host() {
    return this.context.host;
  }

  relabel(): void {
    this.label();
    this.details.relabel();
  }

  hide(): void {
    this.details.dismiss();
    this.dom.video.pause();
    this.dom.app.hidden = true;
  }

  /** Puts the words and icons on the buttons, in the user's language. */
  private label(): void {
    const { dom, t } = this;
    const name = (button: HTMLElement, text: string) => {
      button.setAttribute("aria-label", text);
      button.title = text;
    };
    dom.previous.innerHTML = icon("previous");
    name(dom.previous, dom.previous.dataset["frames"] ? t("player.previous_frame") : t("player.back_second"));
    dom.next.innerHTML = icon("next");
    name(dom.next, dom.next.dataset["frames"] ? t("player.next_frame") : t("player.forward_second"));
    withLabel(dom.loop, "loop", t("player.loop"));
    name(dom.loop, t("player.loop"));
    dom.timeline.setAttribute("aria-label", t(this.sound ? "player.audio_timeline" : "player.timeline"));
    dom.volume.setAttribute("aria-label", t("player.volume"));
    dom.speeds.setAttribute("aria-label", t("player.speed"));
    dom.speeds.replaceChildren(...SPEEDS.map((speed) => {
      const button = document.createElement("button");
      button.textContent = t("player.speed_value", { speed });
      button.dataset["speed"] = String(speed);
      button.title = t("player.speed_title", { speed });
      button.addEventListener("click", () => this.setSpeed(speed));
      return button;
    }));
    withLabel(dom.download, "download", t("common.download"), "label");
    name(dom.download, t("common.download"));
    withLabel(dom.open, "open", t("common.open_new_tab"), "label");
    name(dom.open, t("common.open_new_tab"));
    this.paintState();
    this.paintTime();
  }

  render(config: PlayerConfig): void {
    const { dom } = this;
    // One that failed is loaded again: its link may work now.
    const same = !dom.video.error && this.config?.kind === config.kind && sourceOf(this.config) === sourceOf(config);
    this.config = config;
    dom.app.hidden = false;
    dom.app.classList.toggle("sound", this.sound);
    // The one before may have left the controls aside.
    clearTimeout(this.idleTimer);
    dom.screen.classList.remove("idle");
    this.details.set(config.details ? [{ details: config.details }] : []);

    dom.chips.replaceChildren(...config.chips.map((chip) => {
      const span = document.createElement("span");
      span.textContent = chip;
      return span;
    }));
    dom.title.textContent = config.title ?? "";
    dom.subtitle.textContent = config.subtitle ?? "";
    dom.title.title = config.title ?? "";
    dom.subtitle.title = config.subtitle ?? "";
    dom.badge.textContent = (config.title ?? "").trim().charAt(0).toUpperCase();
    dom.badge.hidden = !config.title;
    // A file that came with the result has no address to open or to save from.
    if (config.src) dom.open.href = config.src;
    else dom.open.removeAttribute("href");
    dom.open.hidden = !config.src;
    dom.download.hidden = !config.src || !this.context.info?.downloadFile;
    dom.expand.hidden = this.sound || !this.context.info?.availableDisplayModes.includes("fullscreen");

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
      video.src = sourceOf(config);
      video.load();
    }
    this.label();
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
      const src = this.config?.src;
      if (!src) return;
      event.preventDefault();
      if (this.context.info?.openLinks) {
        this.host.openLink(src).catch(() => this.note(this.t("common.link_failed")));
        return;
      }
      // No host to ask: the browser opens it where the frame allows new tabs, and says null where it does not.
      const opened = window.open(src, "_blank");
      if (opened) opened.opener = null;
      else this.note(this.t("common.link_failed"));
    });
    dom.download.addEventListener("click", () => {
      const config = this.config;
      if (!config?.src) return;
      const name = fileName(config, config.kind);
      this.host.downloadFile(config.download ?? config.src, name, mimeOf(name, this.sound ? "application/octet-stream" : undefined)).catch(() => this.note(this.t(this.sound ? "player.audio_download_failed" : "player.download_failed")));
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
      if (!this.sound && !this.config?.poster && video.currentTime === 0) video.currentTime = 0.001;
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

    // The controls step aside while a video plays and the pointer rests. An audio's cover nothing.
    const wake = () => {
      dom.screen.classList.remove("idle");
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        if (!this.sound && !video.paused && !dom.controls.contains(document.activeElement)) dom.screen.classList.add("idle");
      }, IDLE_MS);
    };
    dom.screen.addEventListener("pointermove", wake);
    dom.screen.addEventListener("pointerdown", wake);
    dom.screen.addEventListener("focusin", wake);
    dom.screen.addEventListener("pointerleave", (event) => {
      // A finger lifts with a pointerleave: the controls wait for their timer then.
      if (!this.sound && event.pointerType === "mouse" && !video.paused) dom.screen.classList.add("idle");
    });
    video.addEventListener("pause", () => dom.screen.classList.remove("idle"));

  }

  key(event: KeyboardEvent): void {
    if (!this.config || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.details.owns(event.target)) return; // the panel's own keys
    if (event.key === "Escape" && this.details.isOpen) {
      event.preventDefault();
      this.details.setOpen(false);
      return;
    }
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
    const want: DisplayMode = this.context.mode === "fullscreen" ? "inline" : "fullscreen";
    try {
      this.setMode(await this.host.requestDisplayMode(want));
    } catch {
      /* the host said no: stay as we are */
    }
  }

  setMode(mode: DisplayMode): void {
    this.context.mode = mode;
    const full = mode === "fullscreen";
    document.body.classList.toggle("full", full);
    this.dom.expand.innerHTML = icon(full ? "shrink" : "expand");
    const text = full ? this.t("common.leave_full_window") : this.t("common.full_window");
    this.dom.expand.setAttribute("aria-label", text);
    this.dom.expand.title = text;
    this.layout();
  }

  /** The video's height inline: its shape at this width, within the host's room and ours. */
  layout(): void {
    const { dom } = this;
    if (dom.app.hidden) return;
    if (this.sound || this.context.mode === "fullscreen") {
      dom.screen.style.height = "";
    } else {
      const room = this.context.maxHeight ? this.context.maxHeight - dom.info.offsetHeight - 2 : Infinity;
      const height = videoHeight(dom.app.clientWidth, this.aspect, Math.min(INLINE_MAX_HEIGHT, room));
      dom.screen.style.height = `${height}px`;
    }
    dom.screen.classList.toggle("small", !this.sound && dom.screen.clientHeight < 260);
  }

  private failed(): void {
    const { dom, t } = this;
    const error = dom.video.error;
    if (!error || !this.config) return;
    if (this.config.full && this.config.src && dom.video.src === this.config.full) {
      // The chat may refuse a file inside the page and still load one from its address.
      dom.video.src = this.config.src;
      return;
    }
    const undecoded = error.code === MediaError.MEDIA_ERR_DECODE;
    dom.messageText.textContent = t(this.sound ? "player.audio_failed" : "player.failed");
    dom.messageHint.textContent = !this.config.src ? t("player.audio_not_here")
      : this.sound ? t(undecoded ? "player.audio_unsupported" : "player.audio_unreachable")
      : t(undecoded ? "player.unsupported" : "player.unreachable");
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
    // A real space, not only a margin, so a screen reader and a copy read "0:05 frame 1/162".
    dom.frames.textContent = fps && count ? ` ${this.t("player.frame_position", { n: frameAt(time, fps, count) + 1, total: count })}` : "";
    // A screen reader says the time, not the slider's own steps.
    const said = `${clock(time)} / ${clock(duration)}`;
    if (dom.timeline.getAttribute("aria-valuetext") !== said) dom.timeline.setAttribute("aria-valuetext", said);
    dom.timeline.disabled = this.sound && !duration;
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
    const { dom, t } = this;
    const video = dom.video;
    const playing = !video.paused && !video.ended;
    dom.screen.classList.toggle("playing", playing);
    dom.toggle.innerHTML = icon(playing ? "pause" : "play");
    dom.toggle.setAttribute("aria-label", playing ? t("player.pause") : t("player.play"));
    dom.toggle.title = playing ? t("player.pause") : t("player.play");
    dom.bigPlay.innerHTML = icon("play");
    dom.bigPlay.setAttribute("aria-label", t("player.play"));
    dom.bigPlay.hidden = this.sound || !dom.message.hidden;
    dom.loop.setAttribute("aria-pressed", String(video.loop));
    for (const button of dom.speeds.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(Number(button.dataset["speed"]) === video.playbackRate));
    }
    const level = video.muted ? 0 : video.volume;
    dom.sound.innerHTML = icon(level === 0 ? "soundOff" : level < 0.5 ? "soundLow" : "soundOn");
    dom.volume.value = String(Math.round(level * 100));
    dom.volume.style.setProperty("--level", `${Math.round(level * 100)}%`);
    const sound = video.muted ? t("player.sound_on") : t("player.sound_off");
    dom.sound.setAttribute("aria-label", sound);
    dom.sound.title = sound;
  }
}

/** An icon and a text beside it; the text is a text node, never markup. */
function withLabel(element: HTMLElement, iconName: IconName, text: string, className?: string): void {
  element.innerHTML = icon(iconName);
  const label = document.createElement("span");
  if (className) label.className = className;
  label.textContent = text;
  element.append(label);
}
