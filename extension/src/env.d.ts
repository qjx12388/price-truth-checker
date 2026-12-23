/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PTC_API_BASE_URL?: string;
  readonly VITE_PTC_MANIFEST_PUBKEYS?: string;
  readonly VITE_PTC_SUPPORTER_PUBKEYS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
