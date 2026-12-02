import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { ManifestV3Export } from '@crxjs/vite-plugin';
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, BuildOptions } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths'
import { stripDevIcons } from './custom-vite-plugins';
import manifest from './manifest.json';
import pkg from './package.json';
import { sidebarFragment } from './src/displayMode';


const isDev = process.env.__DEV__ === 'true';
export const baseManifest = {
  ...manifest,
  version: pkg.version,
} satisfies ManifestV3Export;

export const sidebarPath = baseManifest.action.default_popup + sidebarFragment;

export const baseBuildOptions: BuildOptions = {
  sourcemap: isDev,
  emptyOutDir: !isDev
}

export default defineConfig({
  plugins: [
    tailwindcss(),
    tsconfigPaths(),
    react(),
    stripDevIcons(isDev),
  ],
  publicDir: resolve(__dirname, 'public'),
});
