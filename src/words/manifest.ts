// What the speech model page downloads. Where it comes from is one constant, so that storage can
// change later; every file is checked against its size and SHA-256 after download.

/**
 * The model files, from the Pages site of the models repo (the same origin as the deployed game, and
 * the place to find their licence). A published folder never changes there.
 */
export const MODEL_BASE = 'https://m0tive.github.io/two-beat-models/sanoasr-2m-v1/';

export interface FileSpec {
  name: string;
  bytes: number;
  sha256: string;
}

export const MODEL_FILES: readonly FileSpec[] = [
  {
    name: 'encoder.int8.onnx',
    bytes: 5035263,
    sha256: '92ed0d0103fea0615b0de403b041a09ffe9e39540fa60f0dbd46143be017f82a',
  },
  {
    name: 'decoder.int8.onnx',
    bytes: 355169,
    sha256: '6a7f12681cac683d475529920a9abf70c98130f3dc7b9d8f4f110efc44e1fd1d',
  },
  {
    name: 'joiner.int8.onnx',
    bytes: 83496,
    sha256: '4d647e4e4e2a858a5a1b85943da8d3063ff793c40325e62706f302fba74ac312',
  },
  {
    name: 'tokens.txt',
    bytes: 5048,
    sha256: '49e3c2646595fd907228b3c6787069658f67b17377c60aeb8619c4551b2316fb',
  },
];

/** ONNX Runtime Web's WebAssembly (the version pinned in package.json), built into our assets. */
export const RUNTIME_FILE: FileSpec = {
  name: 'ort-wasm-simd-threaded.wasm',
  bytes: 11210254,
  sha256: '71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4',
};

/**
 * What the download costs on the wire (MB), measured with gzip. A server that sends the model
 * files uncompressed makes it about DOWNLOAD_RAW_MB.
 */
export const DOWNLOAD_GZIP_MB = 6.3;
export const DOWNLOAD_RAW_MB = 8.4;
