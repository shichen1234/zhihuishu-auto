/**
 * gm-polyfill.js - 油猴 GM_* API 浏览器扩展兼容垫片
 * 用于将油猴脚本（shuakejiang.user.js）无缝运行在原生 MV3 浏览器扩展中
 */
(function () {
  'use strict';

  if (window.__SKJ_GM_POLYFILL__) return;
  window.__SKJ_GM_POLYFILL__ = true;

  // 0. 穿透 Shadow DOM (Hook attachShadow，将 closed 转为 open)
  try {
    const origAttachShadow = Element.prototype.attachShadow;
    if (origAttachShadow && !origAttachShadow.__skj_hooked__) {
      Element.prototype.attachShadow = function (init) {
        const forced = Object.assign({}, init, { mode: 'open' });
        const root = origAttachShadow.call(this, forced);
        try {
          this.__skj_shadow__ = root;
          this.setAttribute('data-skj-shadow', 'true');
        } catch (e) {}
        return root;
      };
      Element.prototype.attachShadow.__skj_hooked__ = true;
      try {
        Element.prototype.attachShadow.toString = () => 'function attachShadow() { [native code] }';
      } catch (e) {}
    }
  } catch (e) {}

  // 1. 映射 unsafeWindow
  window.unsafeWindow = window;

  // 2. 存储接口映射（优先 localStorage，同时派发事件通知扩展背景/隔离上下文同步）
  window.GM_getValue = function (key, defaultValue) {
    try {
      const raw = localStorage.getItem('__skj_gm_' + key);
      if (raw === null || raw === undefined) return defaultValue;
      return JSON.parse(raw);
    } catch (e) {
      return defaultValue;
    }
  };

  window.GM_setValue = function (key, value) {
    try {
      localStorage.setItem('__skj_gm_' + key, JSON.stringify(value));
      // 派发同步事件给隔离层 bridge，用于同步至 chrome.storage.local
      window.dispatchEvent(
        new CustomEvent('__skj_gm_storage_changed__', {
          detail: { key, value }
        })
      );
    } catch (e) {
      console.error('[GM_Polyfill] GM_setValue 异常:', e);
    }
  };

  window.GM_deleteValue = function (key) {
    try {
      localStorage.removeItem('__skj_gm_' + key);
      window.dispatchEvent(
        new CustomEvent('__skj_gm_storage_changed__', {
          detail: { key, value: undefined, deleted: true }
        })
      );
    } catch (e) {}
  };

  window.GM_listValues = function () {
    const keys = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('__skj_gm_')) {
          keys.push(k.slice('__skj_gm_'.length));
        }
      }
    } catch (e) {}
    return keys;
  };

  // 3. 菜单注册接口
  window.GM_registerMenuCommand = function (name, fn) {
    return name;
  };

  // 4. 脚本信息元数据垫片
  window.GM_info = {
    script: {
      name: '刷课酱',
      version: '2.2.6',
      description: '大学刷题酱免广告整合版'
    },
    scriptHandler: 'Antigravity-Integrator'
  };

  // 5. 跨域网络请求 GM_xmlhttpRequest 垫片
  // 外部 API（如硅基流动 SiliconFlow）直接走扩展 background 通道以避开网页 CSP 限制并避免报错
  window.GM_xmlhttpRequest = function (details) {
    let isAborted = false;
    let bridgeTimer = null;
    const reqTimeout = details.timeout || 25000;

    function tryBridgeFetch(details, origError) {
      const reqId = 'gm_req_' + Math.random().toString(36).slice(2) + Date.now();
      const handler = (e) => {
        if (!e.detail || e.detail.reqId !== reqId) return;
        if (bridgeTimer) {
          clearTimeout(bridgeTimer);
          bridgeTimer = null;
        }
        window.removeEventListener('__skj_proxy_fetch_res__', handler);

        const res = e.detail;
        if (res.ok) {
          let resObj = res.responseText;
          if (details.responseType === 'json') {
            try { resObj = JSON.parse(res.responseText); } catch (err) {}
          }
          if (typeof details.onload === 'function') {
            details.onload({
              status: res.status,
              statusText: res.statusText || (res.status >= 200 && res.status < 300 ? 'OK' : `HTTP ${res.status}`),
              responseText: res.responseText,
              response: resObj,
              finalUrl: res.finalUrl || details.url
            });
          }
        } else {
          if (typeof details.onerror === 'function') {
            details.onerror(new Error(res.error || origError?.message || '网络请求失败'));
          }
        }
      };

      window.addEventListener('__skj_proxy_fetch_res__', handler);

      window.dispatchEvent(
        new CustomEvent('__skj_proxy_fetch_req__', {
          detail: {
            reqId,
            url: details.url,
            options: {
              method: details.method || 'GET',
              headers: details.headers || {},
              body: details.data,
              timeout: reqTimeout
            }
          }
        })
      );

      // 设置超时保护，超时必须通知调用方 reject，严禁静默挂起
      bridgeTimer = setTimeout(() => {
        window.removeEventListener('__skj_proxy_fetch_res__', handler);
        if (typeof details.ontimeout === 'function') {
          details.ontimeout(new Error(`API 请求响应超时 (${Math.round(reqTimeout / 1000)}s)`));
        } else if (typeof details.onerror === 'function') {
          details.onerror(new Error(`API 请求响应超时 (${Math.round(reqTimeout / 1000)}s)`));
        }
      }, reqTimeout);
    }

    // 检查是否为同源请求；外链 API 一律直接走 bridge，绝不触发页面 CSP 报错
    const isSameOrigin = (() => {
      try {
        const u = new URL(details.url, location.href);
        return u.origin === location.origin;
      } catch (e) {
        return false;
      }
    })();

    if (!isSameOrigin) {
      // 跨域或外链 API，直接通过扩展后台中继请求
      tryBridgeFetch(details);
    } else {
      // 同源请求才使用页面 fetch
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      let timeoutId = null;
      if (reqTimeout && controller) {
        timeoutId = setTimeout(() => {
          try { controller.abort(); } catch (e) {}
        }, reqTimeout);
      }

      const fetchOptions = {
        method: details.method || 'GET',
        headers: details.headers || {},
        ...(controller ? { signal: controller.signal } : {})
      };

      if (details.data !== undefined && details.method !== 'GET' && details.method !== 'HEAD') {
        fetchOptions.body = details.data;
      }

      fetch(details.url, fetchOptions)
        .then(async (response) => {
          if (timeoutId) clearTimeout(timeoutId);
          const text = await response.text();
          let resObj = text;
          if (details.responseType === 'json') {
            try { resObj = JSON.parse(text); } catch (e) {}
          }
          if (typeof details.onload === 'function') {
            details.onload({
              status: response.status,
              statusText: response.statusText,
              responseText: text,
              response: resObj,
              finalUrl: response.url
            });
          }
        })
        .catch((error) => {
          if (timeoutId) clearTimeout(timeoutId);
          if (error && error.name === 'AbortError') {
            if (typeof details.ontimeout === 'function') details.ontimeout(error);
            return;
          }
          tryBridgeFetch(details, error);
        });
    }

    return {
      abort: () => {
        isAborted = true;
        if (bridgeTimer) {
          clearTimeout(bridgeTimer);
          bridgeTimer = null;
        }
        try { controller?.abort(); } catch (e) {}
      }
    };
  };

  console.log('[GM_Polyfill] 油猴 API 兼容环境已成功加载！');
})();
