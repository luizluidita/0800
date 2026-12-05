// Depois do `expo export -p web`: deixa o site instalável (manifesto, ícones, service worker)
// e cria o 404.html para os links internos funcionarem no GitHub Pages.
// Uso: node scripts/pwa.js /0800   (caminho base do site; vazio se for na raiz)
const fs = require('fs');
const base = (process.argv[2] || '').replace(/\/$/, '');
const file = 'dist/index.html';
let html = fs.readFileSync(file, 'utf8');
const head = `
    <link rel="manifest" href="${base}/manifest.json" />
    <meta name="theme-color" content="#1D5BFF" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="0800" />
    <link rel="apple-touch-icon" href="${base}/apple-touch-icon.png" />
    <script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('${base}/sw.js');</script>
  </head>`;
html = html.replace('<html lang="en">', '<html lang="pt-BR">').replace('</head>', head);
fs.writeFileSync(file, html);
fs.copyFileSync(file, 'dist/404.html');
fs.writeFileSync('dist/.nojekyll', '');
console.log('PWA pronto em', base || '/');
