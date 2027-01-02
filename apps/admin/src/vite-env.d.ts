/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AGENT_WORKSPACE?: string;
  readonly VITE_CAPTCHA_PROVIDER?: string;
  readonly VITE_WEB_ORIGIN?: string;
}

declare module 'virtual:desk-contract' {
  const contract: import('./management/contract').DeskContract;
  export default contract;
}
