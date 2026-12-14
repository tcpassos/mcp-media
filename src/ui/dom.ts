/** The page's elements, found once and typed. */
export interface Dom {
  readonly app: HTMLElement;
  readonly screen: HTMLElement;
  readonly video: HTMLVideoElement;
  readonly chips: HTMLElement;
  readonly expand: HTMLButtonElement;
  readonly bigPlay: HTMLButtonElement;
  readonly message: HTMLElement;
  readonly messageText: HTMLElement;
  readonly messageHint: HTMLElement;
  readonly controls: HTMLElement;
  readonly timeline: HTMLInputElement;
  readonly toggle: HTMLButtonElement;
  readonly previous: HTMLButtonElement;
  readonly next: HTMLButtonElement;
  readonly now: HTMLElement;
  readonly total: HTMLElement;
  readonly frames: HTMLElement;
  readonly speeds: HTMLElement;
  readonly loop: HTMLButtonElement;
  readonly audio: HTMLElement;
  readonly sound: HTMLButtonElement;
  readonly volume: HTMLInputElement;
  readonly info: HTMLElement;
  readonly badge: HTMLElement;
  readonly title: HTMLElement;
  readonly subtitle: HTMLElement;
  readonly note: HTMLElement;
  readonly download: HTMLButtonElement;
  readonly open: HTMLAnchorElement;
  readonly status: HTMLElement;
}

function find<T extends HTMLElement>(root: Document, id: string): T {
  const element = root.getElementById(id);
  if (!element) throw new Error(`the page has no #${id}`);
  return element as T;
}

export function findDom(root: Document = document): Dom {
  return {
    app: find(root, "app"),
    screen: find(root, "screen"),
    video: find(root, "video"),
    chips: find(root, "chips"),
    expand: find(root, "expand"),
    bigPlay: find(root, "big-play"),
    message: find(root, "message"),
    messageText: find(root, "message-text"),
    messageHint: find(root, "message-hint"),
    controls: find(root, "controls"),
    timeline: find(root, "timeline"),
    toggle: find(root, "toggle"),
    previous: find(root, "previous"),
    next: find(root, "next"),
    now: find(root, "now"),
    total: find(root, "total"),
    frames: find(root, "frames"),
    speeds: find(root, "speeds"),
    loop: find(root, "loop"),
    audio: find(root, "audio"),
    sound: find(root, "sound"),
    volume: find(root, "volume"),
    info: find(root, "info"),
    badge: find(root, "badge"),
    title: find(root, "title"),
    subtitle: find(root, "subtitle"),
    note: find(root, "note"),
    download: find(root, "download"),
    open: find(root, "open"),
    status: find(root, "status"),
  };
}
