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

    // Shared loading-bar markup (component CSS lives in loading.css).
    window.KURO_LOADING = {
        html: function (message, variant) {
            const cls = variant === 'page' ? 'kuro-loading-state kuro-loading-state--page' : 'kuro-loading-state';
            return '<div class="' + cls + '" role="status" aria-live="polite">'
                + '<div class="kuro-loading-track"><div class="kuro-loading-bar"></div></div>'
                + (message ? '<div class="kuro-loading-text">' + message + '</div>' : '')
                + '</div>';
        },
        show: function (el, message, pageVariant) {
            if (!el) return;
            el.setAttribute('aria-busy', 'true');
            el.innerHTML = this.html(message, pageVariant ? 'page' : '');
        },
        hide: function (el) {
            if (!el) return;
            el.removeAttribute('aria-busy');
        }
    };

    // Circular profile picture with initial-letter fallback.
    window.KURO_AVATAR = {
        apply: function (el, user) {
            if (!el || !user) return;
            el.style.borderRadius = '50%';
            el.style.overflow = 'hidden';
            var initial = ((user.name || '?').charAt(0) || '?').toUpperCase();
            var fallback = function () {
                el.innerHTML = '<span class="kuro-avatar-initial">' + initial + '</span>';
            };
            if (user.picture) {
                var img = new Image();
                img.alt = user.name || '';
                img.className = 'kuro-avatar-img';
                img.onload = function () { el.innerHTML = ''; el.appendChild(img); };
                img.onerror = fallback;
                img.src = user.picture;
            } else {
                fallback();
            }
        }
    };

    // Generic mobile drawer wiring for pages with [data-drawer-toggle],
    // [data-drawer] and [data-drawer-backdrop] markup (faculty/reviewer/student).
    window.KURO_DRAWER = {
        init: function () {
            var toggle = document.querySelector('[data-drawer-toggle]');
            var drawer = document.querySelector('[data-drawer]');
            var backdrop = document.querySelector('[data-drawer-backdrop]');
            if (!toggle || !drawer) return;
            if (!drawer.id) drawer.id = 'kuro-drawer';
            toggle.setAttribute('aria-controls', drawer.id);
            var setOpen = function (open) {
                drawer.classList.toggle('open', open);
                if ('inert' in drawer) drawer.inert = !open;
                drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
                if (backdrop) backdrop.classList.toggle('open', open);
                document.body.classList.toggle('kuro-drawer-locked', open);
                toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            };
            setOpen(false);
            toggle.addEventListener('click', function (e) {
                e.stopPropagation();
                setOpen(!drawer.classList.contains('open'));
            });
            if (backdrop) backdrop.addEventListener('click', function () { setOpen(false); });
            drawer.addEventListener('click', function (e) {
                if (e.target.closest('a,button')) setTimeout(function () { setOpen(false); }, 120);
            });
            document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
        }
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { window.KURO_DRAWER.init(); });
    } else {
        window.KURO_DRAWER.init();
    }

    // Attach the signed-in user's token to every API call, including pages
    // that use raw fetch() instead of api.js. Also carries userEmail (used by
    // the local-dev auth bypass; ignored by the API when a token is present).
    var API_BASE = window.KURO_CONFIG.API_BASE;
    var originalFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
        if (typeof input !== 'string' || input.indexOf(API_BASE) !== 0) {
            return originalFetch(input, init);
        }
        try {
            var opts = init ? Object.assign({}, init) : {};
            var headers = new Headers(opts.headers || undefined);
            var token = sessionStorage.getItem('kuro_token');
            if (token && !headers.has('Authorization')) {
                headers.set('Authorization', 'Bearer ' + token);
            }


            var url = input;
            var user = null;
            try { user = JSON.parse(sessionStorage.getItem('kuro_user') || 'null'); } catch (e) { user = null; }
            var isAuthCall = url.indexOf('/auth/google') !== -1;
            if (!isAuthCall && user && user.email) {
                if (!/[?&]userEmail=/.test(url)) {
                    url += (url.indexOf('?') === -1 ? '?' : '&') + 'userEmail=' + encodeURIComponent(user.email);
                }
                if (typeof opts.body === 'string' && opts.body) {
                    try {
                        var parsed = JSON.parse(opts.body);
                        if (parsed && typeof parsed === 'object' && !parsed.userEmail && !parsed.addedBy && !parsed.removedBy) {
                            parsed.userEmail = user.email;
                            opts.body = JSON.stringify(parsed);
                        }
                    } catch (e) { /* not JSON — leave the body alone */ }
                }
            }

            opts.headers = headers;
            return originalFetch(url, opts);
        } catch (e) {
            return originalFetch(input, init);
        }
    };
})();
