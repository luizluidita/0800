// Depois do `expo export -p web`: deixa o site instalável (manifesto, ícones, service worker)
// e cria o 404.html para os links internos funcionarem no GitHub Pages.
// Uso: node scripts/pwa.js [caminho base] [domínio]
//   node scripts/pwa.js "" tafechado.app   (site na raiz do domínio próprio)
const fs = require('fs');
const base = (process.argv[2] || '').replace(/\/$/, '');
const domain = process.argv[3] || '';
const file = 'dist/index.html';
let html = fs.readFileSync(file, 'utf8');
const head = `
    <link rel="manifest" href="${base}/manifest.json" />
    <meta name="theme-color" content="#1D5BFF" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Tá Fechado" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <meta name="application-name" content="Tá Fechado" />
    <link rel="apple-touch-icon" href="${base}/apple-touch-icon.png" />
    <script>
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('${base}/sw.js');
      // Android/Chrome: guarda o pedido "Instalar app" para o botão Instalar da faixa do topo
      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        window.__tfInstall = e;
        window.dispatchEvent(new Event('tf-install-ready'));
      });
    </script>
  </head>`;
html = html.replace('<html lang="en">', '<html lang="pt-BR">').replace('</head>', head);
fs.writeFileSync(file, html);
fs.copyFileSync(file, 'dist/404.html');
fs.writeFileSync('dist/.nojekyll', '');
// Domínio próprio no GitHub Pages: o arquivo CNAME diz ao GitHub qual endereço usar.
// Com ele, o link antigo (luizluidita.github.io/0800/...) passa a levar sozinho ao novo.
if (domain) fs.writeFileSync('dist/CNAME', domain + '\n');
console.log('PWA pronto em', (domain ? 'https://' + domain : '') + (base || '/'));
