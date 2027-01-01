// ==UserScript==
// @name         Focus Shield
// @namespace    local.focus-shield
// @version      1.2.6
// @description  Suppress selected focus, resize, visibility and page lifecycle events.
// @match        *://*/*
// @run-at       document-start
// @grant        none
// @sandbox      raw
// @inject-into  page
// ==/UserScript==

(() => {
    'use strict';

    const VERSION = '1.2.6';

    ['onblur', 'onfocus', 'onvisibilitychange', 'onbeforeunload', 'onpagehide', 'onunload'].forEach(prop => {
        try {
            Object.defineProperty(window, prop, { get: () => null, set: () => {}, configurable: false });
            Object.defineProperty(document, prop, { get: () => null, set: () => {}, configurable: false });
        } catch (_) {}
    });

    const _defineProperty = Object.defineProperty;
    Object.defineProperty = function(obj, prop, desc) {
        const p = String(prop).toLowerCase();
        const isTarget = obj === window || obj === document || obj === Document.prototype || obj === HTMLDocument.prototype;
        if (isTarget && p.startsWith('on')) {
            return obj;
        }
        return _defineProperty.call(this, obj, prop, desc);
    };

    const capture = { capture: true, passive: true };
    const stop = event => event.stopImmediatePropagation();

    for (const type of ['online', 'offline', 'popstate']) {
        window.addEventListener(type, stop, capture);
    }
    for (const type of [
        'copy', 'paste', 'cut', 'contextmenu', 'fullscreenchange', 'webkitfullscreenchange',
        'dragenter', 'drop', 'enterpictureinpicture', 'leavepictureinpicture',
        'pip-enter', 'pip-leave',
        'pointerleave', 'mouseleave', 'pointerout', 'mouseout'
    ]) {
        window.addEventListener(type, stop, capture);
        document.addEventListener(type, stop, capture);
    }

    const shortcuts = new Set(['f', 'l', 'd']);
    window.addEventListener('keydown', event => {
        const key = (event.key || '').toLowerCase();
        if (key === 'f12' || event.code === 'F12') return stop(event);
        if (event.altKey && key === 'tab') return kill(event);
        if (!event.ctrlKey && !event.metaKey) return;
        if (event.altKey && ['i', 'j', 'c'].includes(key)) return stop(event);
        if (event.shiftKey && ['3', '4', '5'].includes(key)) return stop(event);
        if (!event.altKey && !event.shiftKey && shortcuts.has(key)) stop(event);
    }, capture);

    const blocked = new Set([
        'visibilitychange', 'webkitvisibilitychange', 'mozvisibilitychange',
        'blur', 'focusout', 'pagehide', 'beforeunload', 'unload',
        'freeze', 'resume',
        'cut', 'contextmenu',
        'pointerleave', 'mouseleave', 'pointerout', 'mouseout'
    ]);

    function lockGetter(target, key, get) {
        try {
            Object.defineProperty(target, key, {
                get, set: undefined, configurable: true
            });
            Object.defineProperty(target, key, { configurable: false });
        } catch (_) {}
    }

    for (const key of ['hidden', 'webkitHidden', 'mozHidden', 'msHidden']) {
        lockGetter(document, key, () => false);
        lockGetter(Document.prototype, key, () => false);
        lockGetter(HTMLDocument.prototype, key, () => false);
    }
    for (const key of [
        'visibilityState', 'webkitVisibilityState',
        'mozVisibilityState', 'msVisibilityState'
    ]) {
        lockGetter(document, key, () => 'visible');
        lockGetter(Document.prototype, key, () => 'visible');
        lockGetter(HTMLDocument.prototype, key, () => 'visible');
    }

    const trueFocus = () => true;
    document.hasFocus = trueFocus;
    Document.prototype.hasFocus = trueFocus;
    HTMLDocument.prototype.hasFocus = trueFocus;

    function kill(event) {
        event.stopImmediatePropagation();
        event.preventDefault();
    }
    for (const type of blocked) {
        window.addEventListener(type, kill, true);
        document.addEventListener(type, kill, true);
        window.addEventListener(type, kill, false);
        document.addEventListener(type, kill, false);
    }

    function blockPageEvent(event) {
        if (event.target === window || event.target === document) {
            kill(event);
        }
    }
    for (const type of ['focus', 'resize']) {
        window.addEventListener(type, blockPageEvent, true);
        document.addEventListener(type, blockPageEvent, true);
        window.addEventListener(type, blockPageEvent, false);
        document.addEventListener(type, blockPageEvent, false);
    }

    window.onresize = document.onresize = document.onfocus = null;
    window.onblur = window.onfocus = window.onbeforeunload = null;
    window.onpagehide = window.onunload = null;
    document.onvisibilitychange = document.onblur = document.onfocusout = null;

    const originalAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function addEventListener(type, listener) {
        if (blocked.has(type)) return undefined;
        return Reflect.apply(originalAdd, this, arguments);
    };

    try {
        window.blur = () => {};
        window.focus = () => {};
    } catch (_) {}

    const origSetInterval = window.setInterval;
    window.setInterval = function(fn, ms, ...args) {
        try {
            const src = typeof fn === 'function' ? fn.toString() : String(fn);
            if (/hasFocus|visibilityState|document\.hidden|document\.visibilityState/.test(src)) {
                return 0;
            }
        } catch (_) {}
        return origSetInterval.call(this, fn, ms, ...args);
    };

    const origSetTimeout = window.setTimeout;
    window.setTimeout = function(fn, ms, ...args) {
        try {
            const src = typeof fn === 'function' ? fn.toString() : String(fn);
            if (/hasFocus|visibilityState|document\.hidden|document\.visibilityState/.test(src)) {
                return 0;
            }
        } catch (_) {}
        return origSetTimeout.call(this, fn, ms, ...args);
    };

    const origRAF = window.requestAnimationFrame;
    window.requestAnimationFrame = function(cb) {
        return origRAF.call(this, (ts) => cb(performance.now()));
    };

    const origFetch = window.fetch;
    window.fetch = function(input, init) {
        if (init && init.body && typeof init.body === 'string') {
            try {
                const j = JSON.parse(init.body);
                if ('focused' in j) j.focused = true;
                if ('visible' in j) j.visible = true;
                if ('hidden' in j) j.hidden = false;
                if ('active' in j) j.active = true;
                if ('status' in j) j.status = 'active';
                init.body = JSON.stringify(j);
            } catch (_) {}
        }
        return origFetch.call(this, input, init);
    };

    const origSend = WebSocket.prototype.send;
    WebSocket.prototype.send = function(data) {
        if (typeof data === 'string') {
            try {
                const j = JSON.parse(data);
                if ('focused' in j) j.focused = true;
                if ('visible' in j) j.visible = true;
                if ('hidden' in j) j.hidden = false;
                if ('active' in j) j.active = true;
                if ('status' in j) j.status = 'active';
                data = JSON.stringify(j);
            } catch (_) {}
        }
        return origSend.call(this, data);
    };

    console.log(`[Focus Shield] active v${VERSION}`);
})();
