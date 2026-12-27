/**
 * 后台 Service Worker（MV3，v1.0.0）
 * 职责：
 *  1. 首次安装与版本迁移时初始化默认配置
 *  2. 给工具栏图标显示开关状态
 *  3. 维护与内容脚本的长连接（zhs-keepalive），每 1.5s 发送一次不受后台标签页节流影响的心跳
 *  4. 统一提供多模型服务商（硅基流动、DeepSeek、OpenAI/ChatGPT、Claude/Claude Code、Gemini 等）
 *     的模型列表拉取、连通性测试与无视 CSP 的 AI 答题代理服务（密钥仅存于扩展本地存储，不暴露给网页）
 */

importScripts('keys.js', 'ai-providers.js');

const DEFAULTS = {
  enabled: true,
  mute: true,
  speed: 1.5,
  autoNext: true,
  skipCompleted: true,
  keepPlaying: true,
  quiz: true,
  answerStrategy: 'first', // first | random
  showBadge: false,
  debug: true,
  // 平时测试 AI 解题配置（完全由用户自定义服务商、API Key 与模型）
  autoCaptcha: false,
  examAutoSolve: true,
  examAutoSubmit: true,
  aiProvider: 'siliconflow',
  aiProtocol: 'openai',
  aiBaseUrl: 'https://api.siliconflow.cn/v1',
  aiApiKey: '',
  aiModel: '',
  aiModels: [],
  providerProfiles: {},
  aiVisionModel: '',
  tinyfishApiKey: '',
  tinyfishEnabled: true,
};

const activePorts = new Set();
let heartbeatTimer = null;

function ensureHeartbeat() {
  if (activePorts.size > 0 && !heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      const ts = Date.now();
      for (const port of [...activePorts]) {
        try {
          port.postMessage({ type: 'heartbeat', ts });
        } catch (e) {
          activePorts.delete(port);
        }
      }
      if (activePorts.size === 0 && heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    }, 1500);
  } else if (activePorts.size === 0 && heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (!port || port.name !== 'zhs-keepalive') return;
  activePorts.add(port);
  ensureHeartbeat();

  port.onMessage.addListener((msg) => {
    if (msg && msg.type === 'ping') {
      try {
        port.postMessage({ type: 'heartbeat', ts: Date.now() });
      } catch (e) {}
    }
  });

  port.onDisconnect.addListener(() => {
    activePorts.delete(port);
    ensureHeartbeat();
  });
});

chrome.runtime.onInstalled.addListener(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  if (!settings) {
    await chrome.storage.local.set({
      settings: {
        ...DEFAULTS,
        _speedMigrated: true,
        _migratedV100CustomApi: true,
      },
    });
  } else {
    const nextSettings = { ...DEFAULTS, ...settings };
    if (!settings._speedMigrated) {
      nextSettings.speed = 1.5;
      nextSettings._speedMigrated = true;
    }
    if (!settings._migratedV100CustomApi) {
      // 从旧内置密钥版升级：若用户尚未填写自定义 Key，则清空旧版硬编码模型，等待用户提交自己的 API Key
      if (!String(nextSettings.aiApiKey || '').trim()) {
        nextSettings.aiModel = '';
        nextSettings.aiModels = [];
      }
      if (!nextSettings.providerProfiles || typeof nextSettings.providerProfiles !== 'object') {
        nextSettings.providerProfiles = {};
      }
      nextSettings.aiProtocol = SKJ_AI.resolveProtocol(
        nextSettings.aiProvider,
        nextSettings.aiProtocol,
        nextSettings.aiBaseUrl
      );
      nextSettings.autoCaptcha = false;
      nextSettings.aiVisionModel = '';
      delete nextSettings.openaiApiKey;
      delete nextSettings.tavilyApiKey;
      delete nextSettings.tavilyEnabled;
      nextSettings._migratedV100CustomApi = true;
    }
    await chrome.storage.local.set({ settings: nextSettings });
  }
  await refreshBadge();
});

chrome.runtime.onStartup.addListener(refreshBadge);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) refreshBadge();
});

async function refreshBadge() {
  try {
    const { settings } = await chrome.storage.local.get('settings');
    const on = settings ? settings.enabled !== false : true;
    await chrome.action.setBadgeText({ text: on ? 'ON' : 'OFF' });
    await chrome.action.setBadgeBackgroundColor({ color: on ? '#2f9e44' : '#868e96' });
  } catch (e) {
    // 忽略
  }
}

async function solveSpaceCaptchaByAI() {
  return {
    ok: false,
    error: '安全验证需在页面弹窗中手动完成',
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  // 1. 拉取用户所填 API Key 对应的可用模型列表
  if (msg.type === 'ZHS_FETCH_MODELS') {
    const p = msg.payload || {};
    SKJ_AI.fetchProviderModels({
      provider: p.provider || p.aiProvider || 'siliconflow',
      protocol: p.protocol || p.aiProtocol || '',
      baseUrl: p.baseUrl || p.aiBaseUrl || '',
      apiKey: p.apiKey || p.aiApiKey || '',
      timeout: Number(p.timeout) || 20000,
    })
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: String(err && err.message ? err.message : err),
        })
      );
    return true;
  }

  // 2. 统一多模型 AI 答题调用（从 chrome.storage.local 读取用户实时生效的 API Key 与所选模型）
  if (msg.type === 'ZHS_AI_CHAT') {
    const p = msg.payload || {};
    (async () => {
      const { settings } = await chrome.storage.local.get('settings');
      const s = { ...DEFAULTS, ...(settings || {}) };
      const provider = String(s.aiProvider || 'siliconflow').trim();
      const protocol = SKJ_AI.resolveProtocol(provider, s.aiProtocol, s.aiBaseUrl);
      const baseUrl = SKJ_AI.normalizeBaseUrl(provider, s.aiBaseUrl, protocol);
      const apiKey = String(s.aiApiKey || '').trim();
      const model = String(s.aiModel || '').trim();

      if (!apiKey && !SKJ_AI.isLocalUrl(baseUrl)) {
        sendResponse({ ok: false, error: '未配置大模型 API Key，请点击扩展图标输入 API Key 并选择模型' });
        return;
      }
      if (!model) {
        sendResponse({ ok: false, error: '未选择答题模型，请在扩展弹窗中提交 API Key 并在下方选择答题模型' });
        return;
      }

      const content = await SKJ_AI.callProviderChat({
        provider,
        protocol,
        baseUrl,
        apiKey,
        model,
        systemPrompt: p.systemPrompt || '',
        prompt: p.prompt,
        temperature: typeof p.temperature === 'number' ? p.temperature : 0.1,
        maxTokens: p.maxTokens,
        jsonMode: Boolean(p.jsonMode),
        timeout: Math.max(Number(p.timeout) || 45000, 45000),
      });

      sendResponse({ ok: true, content, model, provider });
    })().catch((err) => {
      sendResponse({
        ok: false,
        error: String(err && err.message ? err.message : err),
      });
    });
    return true;
  }

  // 3. 测试当前配置的模型连通性
  if (msg.type === 'ZHS_TEST_AI_KEY' || msg.type === 'ZHS_TEST_AI_MODEL') {
    const p = msg.payload || {};
    const startedAt = Date.now();
    (async () => {
      const { settings } = await chrome.storage.local.get('settings');
      const s = { ...DEFAULTS, ...(settings || {}) };
      const provider = p.provider || p.aiProvider || s.aiProvider || 'siliconflow';
      const protocol = SKJ_AI.resolveProtocol(provider, p.protocol || p.aiProtocol || s.aiProtocol, p.baseUrl || p.aiBaseUrl || s.aiBaseUrl);
      const baseUrl = p.baseUrl !== undefined ? p.baseUrl : (p.aiBaseUrl !== undefined ? p.aiBaseUrl : s.aiBaseUrl);
      const apiKey = p.apiKey !== undefined ? p.apiKey : (p.aiApiKey !== undefined ? p.aiApiKey : s.aiApiKey);
      const model = p.model !== undefined ? p.model : (p.aiModel !== undefined ? p.aiModel : s.aiModel);

      const reply = await SKJ_AI.callProviderChat({
        provider,
        protocol,
        baseUrl,
        apiKey,
        model,
        systemPrompt: 'Reply briefly with OK.',
        prompt: 'Please reply "OK".',
        temperature: 0.1,
        maxTokens: 64,
        jsonMode: false,
        timeout: 25000,
      });
      sendResponse({
        ok: true,
        reply: String(reply || '').slice(0, 80),
        latencyMs: Date.now() - startedAt,
      });
    })().catch((err) => {
      sendResponse({
        ok: false,
        error: String(err && err.message ? err.message : err),
      });
    });
    return true;
  }

  // 4. 通用无视 CSP 的网络代理（不再注入任何内置密钥）
  if (msg.type === 'ZHS_PROXY_FETCH') {
    const p = msg.payload || {};
    const url = String(p.url || '');
    const options = { ...(p.options || {}) };
    const hdrs = { ...(options.headers && typeof options.headers === 'object' ? options.headers : {}) };
    const method = String(options.method || 'GET').toUpperCase();
    const fetchTimeout = Number(options.timeout) || 30000;

    (async () => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => {
        try {
          controller?.abort();
        } catch (e) {}
      }, fetchTimeout);
      try {
        const init = {
          method,
          headers: hdrs,
          ...(controller ? { signal: controller.signal } : {}),
        };
        if (options.body !== undefined && method !== 'GET' && method !== 'HEAD') {
          init.body = options.body;
        }
        const res = await fetch(url, init);
        const text = await res.text();
        sendResponse({
          ok: true,
          status: res.status,
          statusText: res.statusText || '',
          responseText: text,
          finalUrl: res.url,
        });
      } finally {
        clearTimeout(timer);
      }
    })().catch((err) => {
      sendResponse({
        ok: false,
        error: String(err && err.message ? err.message : err),
      });
    });
    return true;
  }

  // 5. TinyFish 免费联网检索增强（默认使用 keys.js 内置 Base64 密钥，开箱即用）
  if (msg.type === 'ZHS_TINYFISH_SEARCH' || msg.type === 'ZHS_TAVILY_SEARCH') {
    const p = msg.payload || {};
    const query = String(p.query || '').trim();
    if (!query) {
      sendResponse({ ok: false, error: 'Query is empty' });
      return false;
    }
    (async () => {
      const { settings } = await chrome.storage.local.get('settings');
      const s = settings || {};
      if (s.tinyfishEnabled === false) {
        sendResponse({ ok: false, error: '已关闭 TinyFish 联网检索增强' });
        return;
      }
      const apiKey = SKJ_KEYS.resolveSearchKey(p.apiKey || s.tinyfishApiKey);
      if (!apiKey) {
        sendResponse({ ok: false, error: 'TinyFish Search API Key missing' });
        return;
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      try {
        const searchUrl = `https://api.search.tinyfish.ai?query=${encodeURIComponent(query)}`;
        const r = await fetch(searchUrl, {
          method: 'GET',
          headers: { 'X-API-Key': apiKey },
          signal: controller.signal,
        });
        if (!r.ok) {
          const errText = await r.text().catch(() => '');
          sendResponse({ ok: false, status: r.status, error: errText || `HTTP ${r.status}` });
          return;
        }
        const data = await r.json();
        sendResponse({ ok: true, data });
      } finally {
        clearTimeout(timeout);
      }
    })().catch((err) => {
      sendResponse({ ok: false, error: err && err.message ? err.message : String(err) });
    });
    return true;
  }

  if (msg.type === 'ZHS_CLOSE_CURRENT_TAB') {
    if (sender.tab && sender.tab.id) {
      chrome.tabs.remove(sender.tab.id, () => {
        sendResponse({ ok: true });
      });
      return true;
    }
    sendResponse({ ok: false });
    return false;
  }

  if (msg.type === 'ZHS_OPEN_TAB' && msg.payload && msg.payload.url) {
    chrome.tabs.create({ url: msg.payload.url }, (tab) => {
      sendResponse({ ok: true, tabId: tab ? tab.id : null });
    });
    return true;
  }

  if (msg.type === 'ZHS_SOLVE_CAPTCHA') {
    solveSpaceCaptchaByAI(msg.payload || {})
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: String(err && err.message ? err.message : err),
        })
      );
    return true;
  }

  return false;
});
