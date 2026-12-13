// Runtime configuration: local development vs the deployed site.
// Loaded before api.js and page scripts on every page.
(function () {
    var host = window.location.hostname;
    var isDev = host === 'localhost' || host === '127.0.0.1' || host === '';

    window.KURO_CONFIG = {
        DEV: isDev,
        API_BASE: isDev
            ? 'http://127.0.0.1:5000'
            : 'https://kuro-api-m4mb.onrender.com'
    };
})();
