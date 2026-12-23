/** Native image processing module (Lanczos3 / Catmull-Rom resampling, guided denoise, area downscale). */
export const resample: (src: ArrayBuffer, srcWidth: number, srcHeight: number, dstWidth: number, dstHeight: number, kernel: number) => ArrayBuffer;
/** kernel: 2 = Lanczos3, 3 = Catmull-Rom. */
export const denoise: (src: ArrayBuffer, width: number, height: number, radius: number, eps: number) => ArrayBuffer;
export const areaDownscale: (src: ArrayBuffer, srcWidth: number, srcHeight: number, dstWidth: number, dstHeight: number) => ArrayBuffer;
