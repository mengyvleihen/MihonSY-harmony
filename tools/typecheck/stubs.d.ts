/**
 * Loose ambient declarations for HarmonyOS NEXT kits.
 *
 * These exist only so the plain-TypeScript part of the HarmonyOS service layer
 * (everything under ets/ except .ets ArkUI files) can be type-checked on a
 * machine without the HarmonyOS SDK. They are intentionally permissive: the
 * goal is to catch mistakes in our own modules (signatures, nullability,
 * typos in our helpers), not to re-implement the SDK typings.
 */

declare module '@kit.AbilityKit' {
  export namespace common {
    class Context {
      filesDir: string;
      cacheDir: string;
      [key: string]: any;
    }
    class UIAbilityContext extends Context {
      [key: string]: any;
    }
  }
  export const AbilityConstant: any;
  export const UIAbility: any;
  export type Want = any;
}

declare module '@kit.ArkData' {
  export namespace preferences {
    interface Preferences {
      getSync(key: string, def: any): any;
      putSync(key: string, value: any): void;
      flush(): Promise<void>;
      [key: string]: any;
    }
    function getPreferencesSync(context: any, options: any): Preferences;
  }

  export namespace relationalStore {
    type ValueType = number | string | boolean | Uint8Array | ArrayBuffer | null;
    type ValuesBucket = Record<string, ValueType>;
    class ResultSet {
      goToNextRow(): boolean;
      getColumnIndex(name: string): number;
      getString(index: number): string;
      getLong(index: number): number;
      getDouble(index: number): number;
      isColumnNull(index: number): boolean;
      close(): void;
      [key: string]: any;
    }
    class RdbStore {
      executeSql(sql: string, args?: Array<ValueType>): Promise<void>;
      querySql(sql: string, args?: Array<ValueType>): Promise<ResultSet>;
      insert(table: string, values: ValuesBucket): Promise<number>;
      update(values: ValuesBucket, predicates: any): Promise<number>;
      delete(predicates: any): Promise<number>;
      [key: string]: any;
    }
    interface StoreConfig {
      name: string;
      securityLevel: number;
      [key: string]: any;
    }
    const SecurityLevel: {
      S1: number;
      S2: number;
      S3: number;
      S4: number;
    };
    function getRdbStore(context: any, config: StoreConfig): Promise<RdbStore>;
  }
}

declare module '@kit.NetworkKit' {
  export namespace http {
    export type RequestMethod = any;
    export const RequestMethod: any;
    export const HttpDataType: any;
    export function createHttp(): any;
  }
}

declare module '@kit.ImageKit' {
  export namespace image {
    type PixelMap = any;
    type InitializationOptions = any;
    type DecodingOptions = any;
    const PixelMapFormat: any;
    const AlphaType: any;
    function createImageSource(buf: ArrayBuffer): any;
    function createPixelMapSync(opts: any, init?: any): PixelMap;
    function createImagePacker(): any;
  }
}

declare module '@kit.CoreFileKit' {
  export const fileIo: any;
}

declare module '@kit.ArkUI' {
  export const router: any;
  export const window: any;
}

declare module 'libenhance.so' {
  export function resample(
    src: ArrayBuffer,
    srcWidth: number,
    srcHeight: number,
    dstWidth: number,
    dstHeight: number,
    kernel: number,
  ): ArrayBuffer;
  export function denoise(src: ArrayBuffer, width: number, height: number, radius: number, eps: number): ArrayBuffer;
  export function areaDownscale(
    src: ArrayBuffer,
    srcWidth: number,
    srcHeight: number,
    dstWidth: number,
    dstHeight: number,
  ): ArrayBuffer;
}
