import original from '../../vite.config.ts';

export default options => {
  const config = original(options);
  return {
    ...config,
    cacheDir: 'node_modules/.vite-foldable-layout',
    // Avoid watching the sibling repositories and large local recovery/build caches.
    server: { ...config.server, watch: null, host: '127.0.0.1', port: 8096, strictPort: true },
    optimizeDeps: { entries: ['tests/fixtures/foldable-layout.html'] },
  };
};
