import { defineConfig } from "vite";
export default defineConfig(({ mode }) => ({
  build: {
    assetsInlineLimit: 120000,
    commonjsOptions: { include: [/node_modules/, /desktop/] },
  },
  plugins:
    mode === "mobile"
      ? [
          {
            name: "mobile-shell",
            transformIndexHtml: {
              order: "pre",
              handler(html) {
                return html
                  .replace(
                    "connect-src 'none'",
                    "connect-src 'self' https: http://127.0.0.1:*",
                  )
                  .replace("/src/App.jsx", "/src/mobile.js")
                  .replace(
                    "</head>",
                    '<link rel="manifest" href="./manifest.webmanifest"><link rel="apple-touch-icon" href="./icon.png"></head>',
                  );
              },
            },
          },
        ]
      : [],
}));
