// Parte que solo corre en el navegador: decodifica la foto y la codifica con canvas.
// Se prefiere WebP; si el navegador no lo soporta devuelve JPEG (el tipo del blob lo dice).
import { comprimir, type FotoComprimida } from './fotos.ts';

export async function comprimirArchivo(archivo: Blob): Promise<FotoComprimida> {
  const img = await createImageBitmap(archivo, { imageOrientation: 'from-image' }); // respeta la rotación del celular
  try {
    return await comprimir({ ancho: img.width, alto: img.height }, async (ancho, alto, calidad) => {
      const lienzo = new OffscreenCanvas(ancho, alto);
      lienzo.getContext('2d')!.drawImage(img, 0, 0, ancho, alto);
      let blob = await lienzo.convertToBlob({ type: 'image/webp', quality: calidad });
      if (blob.type !== 'image/webp') blob = await lienzo.convertToBlob({ type: 'image/jpeg', quality: calidad });
      return blob;
    });
  } finally { img.close(); }
}
