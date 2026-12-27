/**
 * bridge.js - 隔离层桥接脚本（运行于 ISOLATED 内容脚本环境）
 * 职责：
 * 1. 跨子域名配置同步：将 chrome.storage.local 中的非敏感 AI 配置（服务商、接口地址、所选模型、已配置状态等）
 *    自动同步到当前页面 localStorage；用户 API Key 始终留在扩展隔离存储内，不落入网页 localStorage。
 * 2. 页面与扩展双向同步：监听主页面基础开关变动并持久化到 chrome.storage.local。
 * 3. 多模型 AI 请求与网络中继：通过 background Service Worker 发起跨站 AI 解题与可选联网搜索请求。
 */
(() => {
  'use strict';

  if (window.__SKJ_BRIDGE_LOADED__) return;
  window.__SKJ_BRIDGE_LOADED__ = true;

  function isLocalUrl(url) {
    return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(\/|$)/i.test(String(url || '').trim());
  }

  // 0. 清理网页 localStorage 中可能残留的历史明文密钥，防止密钥暴露给网页脚本
  function purgeLegacyLocalSecrets() {
    try {
      const secretKeys = [
        '__skj_gm_openaiApiKey',
        '__skj_gm_cxVisionApiKey',
        '__skj_gm_cxVisionModel',
        '__skj_gm_tinyfishApiKey',
        '__skj_gm_tavilyApiKey',
        'skj_openaiApiKey',
        'skj_cxVisionApiKey',
        'skj_cxVisionModel',
        'skj_tinyfishApiKey',
        'skj_tavilyApiKey',
      ];
      for (const k of secretKeys) {
        localStorage.removeItem(k);
      }
      for (const snapKey of ['__skj_gm_configSnapshotV1', 'skj_configSnapshotV1']) {
        const raw = localStorage.getItem(snapKey);
        if (!raw) continue;
        try {
          const obj = JSON.parse(raw);
          if (obj && typeof obj === 'object') {
            delete obj.openaiApiKey;
            delete obj.tinyfishApiKey;
            delete obj.cxVisionApiKey;
            delete obj.cxVisionModel;
            delete obj.tavilyApiKey;
            localStorage.setItem(snapKey, JSON.stringify(obj));
          }
        } catch (e) {}
      }
    } catch (e) {}
  }

  purgeLegacyLocalSecrets();

  // 1. 同步扩展配置到当前页面 localStorage（仅同步非敏感元数据与开关状态）
  function syncStorageToPage() {
    purgeLegacyLocalSecrets();
    try {
      chrome.storage.local.get(['settings'], (res) => {
        const s = res?.settings || {};

        const isMasterEnabled = s.enabled !== false;
        const isExamEnabled = isMasterEnabled && s.examAutoSolve !== false && s.examEnabled !== false;
        const isVideoEnabled = isMasterEnabled && s.videoEnabled !== false;
        const autoSubmit = s.autoSubmit !== false && s.examAutoSubmit !== false;

        const aiProvider = String(s.aiProvider || 'siliconflow').trim();
        const aiProtocol = String(s.aiProtocol || 'openai').trim();
        const baseUrl = String(s.aiBaseUrl || '').trim();
        const apiKey = String(s.aiApiKey || '').trim();
        const model = String(s.aiModel || '').trim();
        const hasKey = Boolean(apiKey || (baseUrl && isLocalUrl(baseUrl)));
        const aiConfigured = Boolean(hasKey && baseUrl && model);

        const hasTinyfish =
          s.tinyfishEnabled !== false &&
          Boolean(
            typeof SKJ_KEYS !== 'undefined'
              ? SKJ_KEYS.resolveSearchKey(s.tinyfishApiKey)
              : String(s.tinyfishApiKey || '').trim()
          );

        try {
          localStorage.setItem('__skj_gm_enabled', JSON.stringify(isMasterEnabled));
          localStorage.setItem('__skj_gm_examEnabled', JSON.stringify(isExamEnabled));
          localStorage.setItem('__skj_gm_videoEnabled', JSON.stringify(isVideoEnabled));
          localStorage.setItem('__skj_gm_autoSubmit', JSON.stringify(autoSubmit));
          localStorage.setItem('__skj_gm_aiProvider', JSON.stringify(aiProvider));
          localStorage.setItem('__skj_gm_aiProtocol', JSON.stringify(aiProtocol));
          localStorage.setItem('__skj_gm_aiConfigured', JSON.stringify(aiConfigured));
          localStorage.setItem('__skj_gm_openaiBaseUrl', JSON.stringify(baseUrl));
          localStorage.setItem('__skj_gm_openaiModel', JSON.stringify(model));
          localStorage.setItem('__skj_gm_tinyfishEnabled', JSON.stringify(hasTinyfish));

          localStorage.removeItem('__skj_gm_openaiApiKey');
          localStorage.removeItem('__skj_gm_tinyfishApiKey');
          localStorage.removeItem('__skj_gm_tavilyApiKey');
          localStorage.removeItem('__skj_gm_cxVisionApiKey');
          localStorage.removeItem('__skj_gm_cxVisionModel');

          const rawSnapshot = localStorage.getItem('__skj_gm_configSnapshotV1');
          let snapshot = {};
          if (rawSnapshot) {
            try {
              snapshot = JSON.parse(rawSnapshot) || {};
            } catch (e) {}
          }
          delete snapshot.openaiApiKey;
          delete snapshot.tinyfishApiKey;
          delete snapshot.tavilyApiKey;
          delete snapshot.cxVisionApiKey;
          delete snapshot.cxVisionModel;

          snapshot.aiProvider = aiProvider;
          snapshot.aiProtocol = aiProtocol;
          snapshot.aiConfigured = aiConfigured;
          snapshot.openaiBaseUrl = baseUrl;
          snapshot.openaiModel = model;
          snapshot.tinyfishEnabled = hasTinyfish;
          snapshot.enabled = isMasterEnabled;
          snapshot.examEnabled = isExamEnabled;
          snapshot.videoEnabled = isVideoEnabled;
          snapshot.autoSubmit = autoSubmit;

          localStorage.setItem('__skj_gm_configSnapshotV1', JSON.stringify(snapshot));
        } catch (e) {
          console.warn('[Bridge] 写入 localStorage 失败:', e);
        }
      });
    } catch (e) {}
  }

  syncStorageToPage();

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.settings) {
        syncStorageToPage();
      }
    });
  } catch (e) {}

  // 2. 监听网页端（gm-polyfill.js）派发的存储变动事件，仅回写基础开关
  window.addEventListener('__skj_gm_storage_changed__', (e) => {
    const detail = e.detail;
    if (!detail || !detail.key) return;

    try {
      chrome.storage.local.get(['settings'], (res) => {
        const s = { ...(res?.settings || {}) };
        if (detail.key === 'configSnapshotV1' && detail.value && typeof detail.value === 'object') {
          const snap = detail.value;
          if (snap.autoSubmit !== undefined) s.autoSubmit = !!snap.autoSubmit;
        }
        chrome.storage.local.set({ settings: s });
      });
    } catch (err) {}
  });

  // 3. 监听页面端统一多模型 AI 解题请求（由 background 按当前所选服务商与模型发送请求）
  window.addEventListener('__skj_ai_chat_req__', (e) => {
    const detail = e.detail;
    if (!detail || !detail.reqId) return;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'ZHS_AI_CHAT',
          payload: {
            prompt: detail.prompt,
            systemPrompt: detail.systemPrompt || '',
            temperature: detail.temperature,
            maxTokens: detail.maxTokens,
            jsonMode: Boolean(detail.jsonMode),
            timeout: detail.timeout,
          },
        },
        (res) => {
          const lastErr = chrome.runtime.lastError;
          window.dispatchEvent(
            new CustomEvent('__skj_ai_chat_res__', {
              detail: {
                reqId: detail.reqId,
                ok: Boolean(res && res.ok),
                content: res ? res.content : '',
                model: res ? res.model : '',
                provider: res ? res.provider : '',
                error: res ? res.error : (lastErr ? lastErr.message : '扩展通信无响应'),
              },
            })
          );
        }
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('__skj_ai_chat_res__', {
          detail: {
            reqId: detail.reqId,
            ok: false,
            error: err && err.message ? err.message : String(err),
          },
        })
      );
    }
  });

  // 4. 监听通用网络中继代理请求（用于页面受 CSP 限制时由 background 跨域发起）
  window.addEventListener('__skj_proxy_fetch_req__', (e) => {
    const detail = e.detail;
    if (!detail || !detail.reqId || !detail.url) return;

    try {
      chrome.runtime.sendMessage(
        {
          type: 'ZHS_PROXY_FETCH',
          payload: {
            url: detail.url,
            options: detail.options,
          },
        },
        (res) => {
          const lastErr = chrome.runtime.lastError;
          window.dispatchEvent(
            new CustomEvent('__skj_proxy_fetch_res__', {
              detail: {
                reqId: detail.reqId,
                ok: res ? res.ok : false,
                status: res ? res.status : 0,
                statusText: res ? res.statusText : '',
                responseText: res ? res.responseText : '',
                error: res ? res.error : (lastErr ? lastErr.message : '扩展通信无响应'),
              },
            })
          );
        }
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('__skj_proxy_fetch_res__', {
          detail: {
            reqId: detail.reqId,
            ok: false,
            error: err && err.message ? err.message : String(err),
          },
        })
      );
    }
  });

  // 5. 监听页面端请求关闭当前标签页
  window.addEventListener('__skj_close_tab__', () => {
    try {
      chrome.runtime.sendMessage({ type: 'ZHS_CLOSE_CURRENT_TAB' });
    } catch (e) {}
  });

  // 6. 监听页面端请求打开新标签页
  window.addEventListener('__skj_open_tab__', (e) => {
    const url = e.detail?.url;
    if (url) {
      try {
        chrome.runtime.sendMessage({ type: 'ZHS_OPEN_TAB', payload: { url } });
      } catch (err) {}
    }
  });

  // 7. 监听页面端请求 TinyFish 联网检索（密钥保留在 Service Worker 内存中，不在网页侧暴露）
  window.addEventListener('__skj_tinyfish_search_req__', (e) => {
    const detail = e.detail;
    if (!detail || !detail.reqId || !detail.query) return;
    try {
      chrome.runtime.sendMessage(
        {
          type: 'ZHS_TINYFISH_SEARCH',
          payload: {
            apiKey: detail.apiKey || '',
            query: detail.query,
          },
        },
        (res) => {
          const lastErr = chrome.runtime.lastError;
          window.dispatchEvent(
            new CustomEvent('__skj_tinyfish_search_res__', {
              detail: {
                reqId: detail.reqId,
                ok: Boolean(res && res.ok),
                data: res ? res.data : null,
                error: res ? res.error : (lastErr ? lastErr.message : '搜索通信无响应'),
              },
            })
          );
        }
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('__skj_tinyfish_search_res__', {
          detail: {
            reqId: detail.reqId,
            ok: false,
            error: err && err.message ? err.message : String(err),
          },
        })
      );
    }
  });
})();
