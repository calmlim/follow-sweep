import { resolve } from 'path';
import { mergeConfig, defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import baseConfig, { baseManifest, baseBuildOptions } from './vite.config.base'

const outDir = resolve(__dirname, 'dist_firefox');
const firefoxManifest = {
  ...baseManifest,
  browser_specific_settings: {
    gecko: { id: 'xbotremover@vanderwalt.de' }
  },
  background: {
    scripts: ['src/pages/background/index.ts']
  }
};

export default mergeConfig(
  baseConfig,
  defineConfig({
    plugins: [
      crx({
        manifest: firefoxManifest,
        browser: 'firefox',
        contentScripts: {
          injectCss: true,
        }
      })
    ],
    build: {
      ...baseBuildOptions,
      outDir
    },
    publicDir: resolve(__dirname, 'public'),
  })
)
