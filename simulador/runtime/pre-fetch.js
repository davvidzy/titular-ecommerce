/* Entra no <head> antes dos scripts do tema. O simulador demora um pouco para ligar; até lá, pedidos da loja
   (carrinho, busca, recomendações) esperam por ele em vez de bater num servidor que não os conhece. */
(function () {
  var original = window.fetch;
  var liberar;
  window.__simPronto = new Promise(function (r) { liberar = r; });
  window.__simLiberar = function () { liberar(); };
  var DA_LOJA = /^\/(cart(\.js|\/)|search\/suggest|recommendations\/)/;
  window.fetch = function (input, init) {
    var url;
    try { url = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (e) { return original.call(window, input, init); }
    if (url.origin === location.origin && DA_LOJA.test(url.pathname) && !window.__simAtivo) {
      return window.__simPronto.then(function () {
        return window.__simAtivo ? window.fetch(input, init) : original.call(window, input, init);
      });
    }
    return original.call(window, input, init);
  };
})();
