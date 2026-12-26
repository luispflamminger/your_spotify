/** The export is three times this size: 1080 x 1920 pixels. */
const EXPORT_WIDTH = 360;
const EXPORT_HEIGHT = 640;
const SCALE = 3;
const PICTURE_SIZE = 640;

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function loadImage(url: string, crossOrigin = false) {
  const image = new Image();
  if (crossOrigin) {
    image.crossOrigin = "anonymous";
  }
  image.src = url;
  await image.decode();
  return image;
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext("2d")! };
}

const pictures = new Map<string, Promise<string>>();

/** The policy of the page only allows covers as <img>, not with fetch. */
function pictureAsDataUrl(url: string) {
  let picture = pictures.get(url);
  if (!picture) {
    picture = loadImage(url, true).then((image) => {
      const { canvas, context } = createCanvas(PICTURE_SIZE, PICTURE_SIZE);
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      context.drawImage(
        image,
        (image.naturalWidth - side) / 2,
        (image.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        PICTURE_SIZE,
        PICTURE_SIZE,
      );
      return canvas.toDataURL("image/jpeg", 0.9);
    });
    pictures.set(url, picture);
  }
  return picture;
}

// The two display fonts, and the letters of western and central Europe. More
// would make the image larger than some browsers accept.
const EXPORTED_FONT = /Bricolage|Geist/;
const LATIN = /U\+0-FF|U\+0000-00FF|U\+0?100-/i;

let styles: Promise<string> | undefined;

/** All style rules of the app in one text, with the fonts inside. */
function collectStyles() {
  styles ??= (async () => {
    const parts: string[] = [];
    for (const sheet of document.styleSheets) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        // A style sheet of a browser extension.
        continue;
      }
      for (const rule of rules) {
        if (!(rule instanceof CSSFontFaceRule)) {
          parts.push(rule.cssText);
          continue;
        }
        const url = /url\("?([^")]+)"?\)/.exec(rule.cssText)?.[1];
        const range = rule.style.getPropertyValue("unicode-range");
        if (url && EXPORTED_FONT.test(rule.cssText) && LATIN.test(range)) {
          const response = await fetch(
            new URL(url, sheet.href ?? location.href),
          );
          const font = await readAsDataUrl(await response.blob());
          parts.push(rule.cssText.replace(url, font));
        }
      }
    }
    return parts.join("\n");
  })();
  styles.catch(() => {
    styles = undefined;
  });
  return styles;
}

/**
 * Draws an element with the size EXPORT_WIDTH x EXPORT_HEIGHT as a PNG. The
 * browser itself renders it, inside an SVG image, so the picture looks like
 * the slide. An SVG image must not load anything: fonts, styles and pictures
 * have to be part of it.
 */
export async function exportImage(element: HTMLElement): Promise<Blob> {
  const copy = element.cloneNode(true) as HTMLElement;
  const [css] = await Promise.all([
    collectStyles(),
    ...[...copy.querySelectorAll("img")].map(async (image) => {
      image.src = await pictureAsDataUrl(image.src);
      image.removeAttribute("crossorigin");
    }),
  ]);
  const wrapper = document.createElement("div");
  wrapper.className = document.body.className;
  const style = document.createElement("style");
  style.textContent = css;
  wrapper.append(style, copy);

  const width = EXPORT_WIDTH * SCALE;
  const height = EXPORT_HEIGHT * SCALE;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${EXPORT_WIDTH} ${EXPORT_HEIGHT}"><foreignObject width="${EXPORT_WIDTH}" height="${EXPORT_HEIGHT}">${new XMLSerializer().serializeToString(wrapper)}</foreignObject></svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  // Safari paints the pictures inside only from the second time on.
  await loadImage(url);
  const image = await loadImage(url);
  const { canvas, context } = createCanvas(width, height);
  context.drawImage(image, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("The image is empty")),
      "image/png",
    );
  });
}
