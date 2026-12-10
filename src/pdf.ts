const encoder = new TextEncoder();

function predictRows(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const rowLength = width * 3;
  const filtered = new Uint8Array((rowLength + 1) * height);
  let previous = new Uint8Array(rowLength);
  let current = new Uint8Array(rowLength);
  for (let row = 0; row < height; row++) {
    const source = row * width * 4;
    for (let column = 0, offset = 0; column < width; column++, offset += 3) {
      const pixel = source + column * 4;
      current[offset] = rgba[pixel];
      current[offset + 1] = rgba[pixel + 1];
      current[offset + 2] = rgba[pixel + 2];
    }
    const start = row * (rowLength + 1);
    filtered[start] = 2;
    for (let byte = 0; byte < rowLength; byte++) filtered[start + 1 + byte] = (current[byte] - previous[byte]) & 0xff;
    [previous, current] = [current, previous];
  }
  return filtered;
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function imagePdf(
  canvas: HTMLCanvasElement,
  page: { width: number; height: number },
  title: string,
  bleed = 0,
): Promise<Blob> {
  const { width: pixelWidth, height: pixelHeight } = canvas;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, pixelWidth, pixelHeight).data;
  const image = await deflate(predictRows(pixels, pixelWidth, pixelHeight));

  const pageWidth = page.width.toFixed(2);
  const pageHeight = page.height.toFixed(2);
  const content = `q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Map Do Q`;
  const inset = bleed.toFixed(2);
  const trimBox = bleed > 0
    ? ` /BleedBox [0 0 ${pageWidth} ${pageHeight}] /TrimBox [${inset} ${inset} ${(page.width - bleed).toFixed(2)} ${(page.height - bleed).toFixed(2)}]`
    : '';
  const safeTitle = title.replace(/[^\x20-\x7e]/g, '').replace(/([\\()])/g, '\\$1');

  const objects: (string | Uint8Array)[][] = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}]${trimBox} /Resources << /XObject << /Map 5 0 R >> >> /Contents 4 0 R >>`],
    [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`],
    [
      `<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 ` +
        `/Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${pixelWidth} >> /Length ${image.length} >>\nstream\n`,
      image,
      '\nendstream',
    ],
    [`<< /Title (${safeTitle}) /Producer (roughMaps) >>`],
  ];

  const parts: Uint8Array[] = [];
  let offset = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    parts.push(bytes);
    offset += bytes.length;
  };

  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(offset);
    push(`${index + 1} 0 obj\n`);
    body.forEach(push);
    push('\nendobj\n');
  });
  const tableOffset = offset;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const start of offsets) push(`${String(start).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${tableOffset}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}
