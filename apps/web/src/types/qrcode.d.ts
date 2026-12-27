declare module 'qrcode' {
  export interface QRCodeBitMatrix {
    readonly size: number;
    readonly data: Uint8Array;
    get(row: number, col: number): number;
  }

  export interface QRCodeObject {
    readonly modules: QRCodeBitMatrix;
  }

  export interface QRCodeRenderOptions {
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
    type?: 'svg' | 'utf8' | 'terminal';
    margin?: number;
    width?: number;
    color?: { dark?: string; light?: string };
  }

  export function create(
    text: string,
    options?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' },
  ): QRCodeObject;

  export function toDataURL(text: string, options?: QRCodeRenderOptions): Promise<string>;
  export function toString(text: string, options?: QRCodeRenderOptions): Promise<string>;
}
