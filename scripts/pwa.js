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
    <script>
      // Tema da tela de abertura (antes de desenhar a página, para não piscar)
      try {
        var t = localStorage.getItem('0800-tema'), h = document.documentElement.classList;
        if (t === 'escuro' || (t !== 'claro' && matchMedia('(prefers-color-scheme: dark)').matches)) h.add('tf-dark');
        if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) h.add('tf-app');
      } catch (e) {}
    </script>
  </head>`;
// Tela de abertura animada: aparece assim que o HTML chega (antes do app carregar),
// no mesmo lugar do ícone que o celular mostra, e some quando o app fica pronto
// (o app chama window.__tfSplashHide). A etiqueta balança e brilha, e três bolinhas pulam.
// A primeira tela do app instalado é montada pelo Android com uma cor só (background_color
// do manifest.json, o azul da marca), que não segue o tema. Por isso, no app instalado, esta
// tela começa azul e passa suavemente para a cor do tema do celular (claro ou escuro).
const splash = `
    <style>
      #tf-splash{position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#F5F7FC;transition:opacity .35s ease}
      html.tf-dark #tf-splash{background:#0A111E}
      html.tf-app #tf-splash{animation:tf-bg .5s ease .2s both}
      #tf-splash.tf-out{opacity:0;pointer-events:none}
      #tf-splash .tf-box{position:relative;width:min(62vw,260px);aspect-ratio:1;border-radius:30%;background:#1D5BFF;animation:tf-in .45s cubic-bezier(.2,.9,.3,1.2) both}
      #tf-splash.tf-out .tf-box{transform:scale(1.08);transition:transform .35s ease}
      #tf-splash .tf-swing{position:absolute;inset:0;transform-origin:20.5% 53.7%;animation:tf-swing 2s ease-in-out .3s infinite}
      #tf-splash .tf-tag{position:absolute;inset:0;width:100%;height:100%}
      #tf-splash .tf-shine{position:absolute;inset:0;-webkit-mask:url(${base}/splash-tag.png) center/100% 100%;mask:url(${base}/splash-tag.png) center/100% 100%;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.75) 50%,transparent 65%) no-repeat;background-size:250% 100%;animation:tf-shine 2s ease-in-out .3s infinite}
      #tf-splash .tf-dots{display:flex;gap:10px;margin-top:36px;height:12px}
      #tf-splash .tf-dots i{width:10px;height:10px;border-radius:50%;background:#1D5BFF;animation:tf-dot 1s ease-in-out infinite}
      #tf-splash .tf-dots i:nth-child(2){animation-delay:.15s}
      #tf-splash .tf-dots i:nth-child(3){animation-delay:.3s}
      @keyframes tf-bg{from{background-color:#1D5BFF}}
      @keyframes tf-in{from{transform:scale(.9);opacity:.6}to{transform:scale(1);opacity:1}}
      @keyframes tf-swing{0%{transform:rotate(0)}15%{transform:rotate(-9deg)}32%{transform:rotate(6deg)}50%{transform:rotate(-3.5deg)}66%{transform:rotate(1.5deg)}80%,100%{transform:rotate(0)}}
      @keyframes tf-shine{0%,45%{background-position:120% 0}85%,100%{background-position:-20% 0}}
      @keyframes tf-dot{0%,100%{transform:translateY(0);opacity:.35}40%{transform:translateY(-9px);opacity:1}}
      @media (prefers-reduced-motion:reduce){#tf-splash *{animation:none!important}}
    </style>
    <div id="tf-splash" aria-label="Carregando Tá Fechado" role="img">
      <div class="tf-box"><div class="tf-swing"><img class="tf-tag" src="${base}/splash-tag.png" alt="" /><div class="tf-shine"></div></div></div>
      <div class="tf-dots"><i></i><i></i><i></i></div>
    </div>
    <script>
      (function () {
        var el = document.getElementById('tf-splash'), start = Date.now(), done = false;
        window.__tfSplashHide = function () {
          if (done) return; done = true;
          // fica pelo menos 1 balanço da etiqueta, para não piscar
          setTimeout(function () {
            el.className += ' tf-out';
            setTimeout(function () { el.remove(); }, 400);
          }, Math.max(0, 1200 - (Date.now() - start)));
        };
        setTimeout(window.__tfSplashHide, 15000); // nunca prende a tela
      })();
    </script>`;
html = html
  .replace('<html lang="en">', '<html lang="pt-BR">')
  .replace('</head>', head)
  .replace(/<body([^>]*)>/, (m) => m + splash);
fs.writeFileSync(file, html);
fs.copyFileSync(file, 'dist/404.html');
fs.writeFileSync('dist/.nojekyll', '');
// Domínio próprio no GitHub Pages: o arquivo CNAME diz ao GitHub qual endereço usar.
// Com ele, o link antigo (luizluidita.github.io/0800/...) passa a levar sozinho ao novo.
if (domain) fs.writeFileSync('dist/CNAME', domain + '\n');
console.log('PWA pronto em', (domain ? 'https://' + domain : '') + (base || '/'));
