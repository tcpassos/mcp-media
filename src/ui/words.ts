/** The page's words, in English and Portuguese, picked by the user's language. */
export interface Words {
  readonly play: string;
  readonly pause: string;
  readonly previousFrame: string;
  readonly nextFrame: string;
  readonly back: string;
  readonly forward: string;
  readonly frame: string;
  readonly speed: string;
  readonly loop: string;
  readonly soundOn: string;
  readonly soundOff: string;
  readonly volume: string;
  readonly fullWindow: string;
  readonly leaveFullWindow: string;
  readonly download: string;
  readonly openNewTab: string;
  readonly timeline: string;
  readonly waiting: string;
  readonly noVideo: string;
  readonly nothing: string;
  readonly cancelled: string;
  readonly unreachable: string;
  readonly failed: string;
  readonly unsupported: string;
  readonly linkFailed: string;
  readonly downloadFailed: string;
}

const EN: Words = {
  play: "Play",
  pause: "Pause",
  previousFrame: "Previous frame",
  nextFrame: "Next frame",
  back: "Back a second",
  forward: "Forward a second",
  frame: "frame",
  speed: "Speed",
  loop: "Loop",
  soundOn: "Turn sound on",
  soundOff: "Turn sound off",
  volume: "Volume",
  fullWindow: "Full window",
  leaveFullWindow: "Leave full window",
  download: "Download",
  openNewTab: "Open in new tab",
  timeline: "Position in the video",
  waiting: "Waiting for the video…",
  noVideo: "The server sent no video to play",
  nothing: "Nothing to play here: the assistant says why.",
  cancelled: "The video was not sent.",
  unreachable: "The link may have expired, or the chat did not let the page load it. Open it in a new tab, or ask the assistant to show it again.",
  failed: "The video could not be loaded.",
  unsupported: "This browser cannot play this kind of video. Open it in a new tab or download it.",
  linkFailed: "The chat did not open the link.",
  downloadFailed: "The chat did not download the video.",
};

const PT: Words = {
  play: "Tocar",
  pause: "Pausar",
  previousFrame: "Quadro anterior",
  nextFrame: "Próximo quadro",
  back: "Voltar um segundo",
  forward: "Avançar um segundo",
  frame: "quadro",
  speed: "Velocidade",
  loop: "Loop",
  soundOn: "Ligar o som",
  soundOff: "Desligar o som",
  volume: "Volume",
  fullWindow: "Tela cheia",
  leaveFullWindow: "Sair da tela cheia",
  download: "Baixar",
  openNewTab: "Abrir em nova aba",
  timeline: "Posição no vídeo",
  waiting: "Esperando o vídeo…",
  noVideo: "O servidor não mandou um vídeo para tocar",
  nothing: "Nada para tocar aqui: o assistente diz por quê.",
  cancelled: "O vídeo não foi enviado.",
  unreachable: "O link pode ter vencido, ou o chat não deixou a página carregá-lo. Abra em nova aba, ou peça ao assistente para mostrar de novo.",
  failed: "Não foi possível carregar o vídeo.",
  unsupported: "Este navegador não toca este tipo de vídeo. Abra em nova aba ou baixe.",
  linkFailed: "O chat não abriu o link.",
  downloadFailed: "O chat não baixou o vídeo.",
};

/** The words for a language tag; English for any language the page does not have. */
export function wordsFor(locale: string | undefined): Words {
  return /^pt\b/i.test(locale ?? "") ? PT : EN;
}

/** A speed as the language writes it: `0,25×` or `0.25×`. */
export function speedLabel(speed: number, locale: string | undefined): string {
  const text = String(speed);
  return `${/^pt\b/i.test(locale ?? "") ? text.replace(".", ",") : text}×`;
}
