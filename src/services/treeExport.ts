/** Encode a UTF-8 string as a base64 data URL (handles emoji / non-ASCII). */
function svgToDataUrl(xml: string): string {
  const bytes = new TextEncoder().encode(xml);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to rasterize SVG'));
    img.src = src;
  });
}

/**
 * Render an <svg> element into a PNG data URL.
 *
 * The supplied `contentTransform` replaces the tree's pan/zoom transform on the
 * element marked with `data-tree-root`, so the full tree is captured regardless
 * of the current scroll position / zoom level.
 */
export async function svgElementToPng(
  svg: SVGSVGElement,
  contentWidth: number,
  contentHeight: number,
  contentTransform: string,
  scale = 2,
  background = '#ffffff'
): Promise<string> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const root = clone.querySelector('[data-tree-root]');
  if (root) root.setAttribute('transform', contentTransform);

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(contentWidth));
  clone.setAttribute('height', String(contentHeight));
  clone.setAttribute('viewBox', `0 0 ${contentWidth} ${contentHeight}`);

  const xml = new XMLSerializer().serializeToString(clone);
  const img = await loadImage(svgToDataUrl(xml));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(contentWidth * scale);
  canvas.height = Math.round(contentHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/** Trigger a browser download for a data URL. */
export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Create a single-page PDF from a PNG data URL, scaled to fit an A4 page
 * (orientation chosen from the image aspect ratio) and centred.
 */
export async function pngDataUrlToPdf(
  dataUrl: string,
  imageWidthPx: number,
  imageHeightPx: number,
  filename: string
): Promise<void> {
  // Loaded on demand so jspdf isn't pulled into the tree-view bundle
  const { jsPDF } = await import('jspdf');
  const orientation = imageWidthPx >= imageHeightPx ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ orientation, unit: 'pt', format: 'a4' });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 24;
  const maxW = pageW - margin * 2;
  const maxH = pageH - margin * 2;

  const ratio = Math.min(maxW / imageWidthPx, maxH / imageHeightPx);
  const w = imageWidthPx * ratio;
  const h = imageHeightPx * ratio;

  pdf.addImage(dataUrl, 'PNG', (pageW - w) / 2, (pageH - h) / 2, w, h);
  pdf.save(filename);
}
