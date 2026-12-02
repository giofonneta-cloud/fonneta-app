// Reduce fotos de documentos (celular: 3-8 MB) a unos cientos de KB antes de subirlas.
// Vercel rechaza peticiones de más de ~4,5 MB (413), y el registro envía varios archivos juntos.
const MAX_SIDE_PX = 1800;
const JPEG_QUALITY = 0.8;
const COMPRESSIBLE_TYPES = ['image/jpeg', 'image/jpg', 'image/png'];

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
}

// Tope de una sola petición a Vercel (~4,5 MB) con margen para el resto del formulario.
export const MAX_SINGLE_UPLOAD_BYTES = 4_000_000;

/**
 * Prepara un archivo para subirlo en una sola petición: reduce las fotos y rechaza lo que aún
 * así supere el tope, con un mensaje listo para mostrar.
 */
export async function prepareUploadFile(file: File): Promise<{ file: File } | { error: string }> {
  const prepared = await compressImageFile(file);
  if (prepared.size > MAX_SINGLE_UPLOAD_BYTES) {
    return { error: 'El archivo pesa más de 4 MB. Si es un PDF, comprímelo o súbelo más liviano.' };
  }
  return { file: prepared };
}

/**
 * Devuelve una versión JPEG reducida de la imagen. Los PDF y cualquier archivo que no se pueda
 * mejorar (error al decodificar, resultado más pesado) se devuelven sin cambios.
 */
export async function compressImageFile(file: File): Promise<File> {
  if (!COMPRESSIBLE_TYPES.includes(file.type)) return file;

  try {
    const img = await loadImage(file);
    const scale = Math.min(1, MAX_SIDE_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    // Fondo blanco: los PNG con transparencia se verían negros al pasar a JPEG.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await canvasToBlob(canvas);
    if (!blob || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}
