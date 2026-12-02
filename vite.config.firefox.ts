import { resolve } from 'path';
import { mergeConfig, defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import baseConfig, { baseManifest, baseBuildOptions, sidebarPath } from './vite.config.base'

const outDir = resolve(__dirname, 'dist_firefox');
const firefoxManifest = {
  ...baseManifest,
  sidebar_action: {
    default_panel: sidebarPath,
    default_title: '__MSG_extName__',
    default_icon: baseManifest.action.default_icon,
    open_at_install: false
  },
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
