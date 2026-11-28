// Local, browser-only preview of the client (no Reddit server).
// Only this preview build enables browser-local scoring.
import { defineConfig } from 'vite';

export default defineConfig({
  define: { __SHUTIN_LOCAL_PREVIEW__: 'true' },
  root: 'src/client',
  server: { port: 5174, strictPort: true },
});
