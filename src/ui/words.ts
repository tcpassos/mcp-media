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
  readonly noMedia: string;
  readonly nothing: string;
  readonly cancelled: string;
  readonly unreachable: string;
  readonly failed: string;
  readonly unsupported: string;
  readonly linkFailed: string;
  readonly downloadFailed: string;
  // The comparison
  readonly compare: string;
  readonly modes: string;
  readonly slider: string;
  readonly side: string;
  readonly swap: string;
  readonly divider: string;
  readonly backToGrid: string;
  readonly backToAll: string;
  readonly pickTwo: string;
  readonly pickSecond: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly scale: string;
  readonly realSize: string;
  readonly fit: string;
  readonly fitTitle: string;
  readonly wheelHint: string;
  readonly swapHint: string;
  readonly imageFailed: string;
  readonly imageFailedHint: string;
  readonly imageDownloadFailed: string;
  readonly picture: string;
  // The gallery
  readonly pictures: string;
  readonly picturesCount: string;
  readonly backToGallery: string;
  readonly previousPicture: string;
  readonly nextPicture: string;
  readonly pickToCompare: string;
  readonly pickMost: string;
  readonly cancel: string;
  readonly reduced: string;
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
  waiting: "Waiting for the server…",
  noMedia: "The server sent nothing to show",
  nothing: "Nothing to show here: the assistant says why.",
  cancelled: "Nothing was sent.",
  unreachable: "The link may have expired, or the chat did not let the page load it. Open it in a new tab, or ask the assistant to show it again.",
  failed: "The video could not be loaded.",
  unsupported: "This browser cannot play this kind of video. Open it in a new tab or download it.",
  linkFailed: "The chat did not open the link.",
  downloadFailed: "The chat did not download the video.",
  compare: "Compare",
  modes: "View",
  slider: "Slider",
  side: "Side by side",
  swap: "Swap",
  divider: "Divider",
  backToGrid: "Back to the grid",
  backToAll: "Back",
  pickTwo: "Select two pictures to compare",
  pickSecond: "Now select another",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  scale: "Real scale of the largest picture",
  realSize: "Real size of the largest picture",
  fit: "Fit",
  fitTitle: "Fit to the screen",
  wheelHint: "Ctrl + wheel to zoom",
  swapHint: "Click the picture or press space to swap",
  imageFailed: "The picture did not load.",
  imageFailedHint: "The link may have expired. Ask for the comparison again.",
  imageDownloadFailed: "The chat did not download the picture.",
  picture: "Picture",
  pictures: "Pictures",
  picturesCount: "pictures",
  backToGallery: "All pictures",
  previousPicture: "Previous picture",
  nextPicture: "Next picture",
  pickToCompare: "Select two to four pictures to compare",
  pickMost: "Four at most",
  cancel: "Cancel",
  reduced: "A reduced copy: the full picture is not available.",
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
  waiting: "Esperando o servidor…",
  noMedia: "O servidor não mandou nada para mostrar",
  nothing: "Nada para mostrar aqui: o assistente diz por quê.",
  cancelled: "Nada foi enviado.",
  unreachable: "O link pode ter vencido, ou o chat não deixou a página carregá-lo. Abra em nova aba, ou peça ao assistente para mostrar de novo.",
  failed: "Não foi possível carregar o vídeo.",
  unsupported: "Este navegador não toca este tipo de vídeo. Abra em nova aba ou baixe.",
  linkFailed: "O chat não abriu o link.",
  downloadFailed: "O chat não baixou o vídeo.",
  compare: "Comparar",
  modes: "Modo",
  slider: "Deslizador",
  side: "Lado a lado",
  swap: "Trocar",
  divider: "Divisão",
  backToGrid: "Voltar à grade",
  backToAll: "Voltar",
  pickTwo: "Selecione duas imagens para comparar",
  pickSecond: "Selecione a segunda",
  zoomIn: "Mais zoom",
  zoomOut: "Menos zoom",
  scale: "Escala real da maior imagem",
  realSize: "Tamanho real da maior imagem",
  fit: "Ajustar",
  fitTitle: "Ajustar à tela",
  wheelHint: "Ctrl + roda para dar zoom",
  swapHint: "Clique na imagem ou aperte espaço para trocar",
  imageFailed: "A imagem não carregou.",
  imageFailedHint: "O link pode ter expirado. Peça a comparação de novo.",
  imageDownloadFailed: "O chat não baixou a imagem.",
  picture: "Imagem",
  pictures: "Imagens",
  picturesCount: "imagens",
  backToGallery: "Todas as imagens",
  previousPicture: "Imagem anterior",
  nextPicture: "Próxima imagem",
  pickToCompare: "Selecione de duas a quatro imagens para comparar",
  pickMost: "No máximo quatro",
  cancel: "Cancelar",
  reduced: "Cópia reduzida: a imagem inteira não está disponível.",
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
