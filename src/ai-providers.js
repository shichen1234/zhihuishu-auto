/**
 * 多模型服务商统一适配模块（运行于 background Service Worker 与 popup 页面）
 * 支持：
 *  - OpenAI 兼容协议：硅基流动、DeepSeek、OpenAI(ChatGPT)、通义千问、智谱GLM、Kimi、OpenRouter、xAI、Groq、自定义中转/Ollama
 *  - Anthropic 原生协议：Claude / Claude Code 官方及中转站（/v1/models + /v1/messages）
 *  - Google Gemini 原生协议：Gemini 官方及反代（/v1beta/models + :generateContent）
 */
(function (root) {
  'use strict';

  const PROVIDERS = [
    {
      id: 'siliconflow',
      name: '硅基流动 (SiliconFlow)',
      shortName: '硅基流动',
      protocol: 'openai',
      defaultBaseUrl: 'https://api.siliconflow.cn/v1',
      keyPlaceholder: '输入硅基流动 API Key (sk-...)',
      preferredModels: [
        'deepseek-ai/DeepSeek-V3',
        'deepseek-ai/DeepSeek-V3.2',
        'deepseek-ai/DeepSeek-V4',
        'Qwen/Qwen3-32B',
        'Qwen/Qwen2.5-72B-Instruct',
        'Qwen/Qwen2.5-7B-Instruct',
      ],
    },
    {
      id: 'deepseek',
      name: 'DeepSeek (深度求索)',
      shortName: 'DeepSeek',
      protocol: 'openai',
      defaultBaseUrl: 'https://api.deepseek.com/v1',
      keyPlaceholder: '输入 DeepSeek API Key (sk-...)',
      preferredModels: ['deepseek-chat', 'deepseek-reasoner'],
    },
    {
      id: 'openai',
      name: 'OpenAI (ChatGPT)',
      shortName: 'OpenAI',
      protocol: 'openai',
      defaultBaseUrl: 'https://api.openai.com/v1',
      keyPlaceholder: '输入 OpenAI API Key (sk-... / sk-proj-...)',
      preferredModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4.1', 'gpt-5-mini', 'gpt-5'],
    },
    {
      id: 'anthropic',
      name: 'Claude (Anthropic / Claude Code)',
      shortName: 'Claude',
      protocol: 'anthropic',
      defaultBaseUrl: 'https://api.anthropic.com/v1',
      keyPlaceholder: '输入 Claude / Claude Code API Key (sk-ant-...)',
      preferredModels: [
        'claude-sonnet-4-6',
        'claude-sonnet-4-5',
        'claude-sonnet-4-20250514',
        'claude-3-7-sonnet',
        'claude-3-5-sonnet',
        'claude-haiku-4-5',
        'claude-3-5-haiku',
      ],
    },
    {
      id: 'gemini',
      name: 'Google Gemini',
      shortName: 'Gemini',
      protocol: 'gemini',
      defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      keyPlaceholder: '输入 Gemini API Key (AIza...)',
      preferredModels: [
        'gemini-2.5-flash',
        'gemini-2.5-pro',
        'gemini-2.0-flash',
        'gemini-flash-latest',
        'gemini-pro-latest',
      ],
    },
    {
      id: 'qwen',
      name: '通义千问 (阿里云百炼)',
      shortName: '通义千问',
      protocol: 'openai',
      defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      keyPlaceholder: '输入阿里云百炼 API Key (sk-...)',
      preferredModels: ['qwen-plus', 'qwen-turbo', 'qwen-max', 'qwen3-max'],
    },
    {
      id: 'zhipu',
      name: '智谱 AI (GLM)',
      shortName: '智谱GLM',
      protocol: 'openai',
      defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      keyPlaceholder: '输入智谱 AI API Key',
      preferredModels: ['glm-4-flash', 'glm-4-plus', 'glm-4-air', 'glm-4.5-flash'],
    },
    {
      id: 'moonshot',
      name: '月之暗面 (Kimi)',
      shortName: 'Kimi',
      protocol: 'openai',
      defaultBaseUrl: 'https://api.moonshot.cn/v1',
      keyPlaceholder: '输入 Moonshot / Kimi API Key (sk-...)',
      preferredModels: ['moonshot-v1-8k', 'kimi-k2-0711-preview', 'kimi-k2-turbo-preview'],
    },
    {
      id: 'openrouter',
      name: 'OpenRouter',
      shortName: 'OpenRouter',
      protocol: 'openai',
      defaultBaseUrl: 'https://openrouter.ai/api/v1',
      keyPlaceholder: '输入 OpenRouter API Key (sk-or-v1-...)',
      preferredModels: [
        'google/gemini-2.5-flash',
        'openai/gpt-4o-mini',
        'deepseek/deepseek-chat',
        'anthropic/claude-sonnet-4',
      ],
    },
    {
      id: 'xai',
      name: 'xAI (Grok)',
      shortName: 'xAI',
      protocol: 'openai',
      defaultBaseUrl: 'https://api.x.ai/v1',
      keyPlaceholder: '输入 xAI API Key (xai-...)',
      preferredModels: ['grok-3-mini', 'grok-3', 'grok-2-latest'],
    },
    {
      id: 'groq',
      name: 'Groq',
      shortName: 'Groq',
      protocol: 'openai',
      defaultBaseUrl: 'https://api.groq.com/openai/v1',
      keyPlaceholder: '输入 Groq API Key (gsk_...)',
      preferredModels: ['llama-3.3-70b-versatile', 'qwen/qwen3-32b', 'llama-3.1-8b-instant'],
    },
    {
      id: 'custom',
      name: '自定义 API (中转站 / Ollama)',
      shortName: '自定义',
      protocol: 'openai',
      defaultBaseUrl: '',
      keyPlaceholder: '输入自定义 API Key（本地 Ollama 可留空）',
      preferredModels: [],
    },
  ];

  const PROVIDER_MAP = Object.fromEntries(PROVIDERS.map((p) => [p.id, p]));

  function getProvider(providerId) {
    return PROVIDER_MAP[providerId] || PROVIDER_MAP.custom;
  }

  /**
   * 根据具有唯一前缀特征的 API Key 自动识别服务商
   * 仅对无歧义前缀触发自动识别，通用 sk- 前缀保持用户当前所选服务商
   */
  function detectProviderFromKey(apiKey) {
    const k = String(apiKey || '').trim();
    if (!k) return null;
    if (/^AIza[0-9A-Za-z_-]{20,}$/.test(k)) return 'gemini';
    if (/^sk-ant-/i.test(k)) return 'anthropic';
    if (/^sk-or-v1-/i.test(k)) return 'openrouter';
    if (/^sk-(?:proj|svcacct)-/i.test(k)) return 'openai';
    if (/^xai-/i.test(k)) return 'xai';
    if (/^gsk_/i.test(k)) return 'groq';
    return null;
  }

  function isLocalUrl(url) {
    return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(\/|$)/i.test(String(url || '').trim());
  }

  function resolveProtocol(providerId, customProtocol, baseUrl) {
    const p = getProvider(providerId);
    if (providerId === 'custom') {
      if (customProtocol === 'anthropic' || customProtocol === 'gemini' || customProtocol === 'openai') {
        return customProtocol;
      }
      const u = String(baseUrl || '');
      if (/generativelanguage\.googleapis\.com/i.test(u)) return 'gemini';
      if (/api\.anthropic\.com/i.test(u)) return 'anthropic';
      return 'openai';
    }
    return p.protocol || 'openai';
  }

  function normalizeBaseUrl(providerId, baseUrl, protocol) {
    const p = getProvider(providerId);
    const proto = protocol || resolveProtocol(providerId, '', baseUrl);
    let raw = String(baseUrl || '').trim();
    if (!raw) raw = p.defaultBaseUrl || '';
    raw = raw.replace(/\/+$/, '');
    if (!raw) return '';

    if (proto === 'openai') {
      raw = raw.replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '');
      return raw;
    }
    if (proto === 'anthropic') {
      raw = raw.replace(/\/messages$/i, '').replace(/\/models$/i, '');
      if (/^https?:\/\/[^/]+$/i.test(raw)) {
        raw += '/v1';
      }
      return raw;
    }
    if (proto === 'gemini') {
      raw = raw
        .replace(/\/models\/[^/]+:(?:generateContent|streamGenerateContent)$/i, '')
        .replace(/\/models$/i, '');
      if (/^https?:\/\/[^/]+$/i.test(raw)) {
        raw += '/v1beta';
      }
      return raw;
    }
    return raw;
  }

  function parseErrorDetail(status, text) {
    const raw = String(text || '').trim();
    if (!raw) return `HTTP ${status}`;
    try {
      const j = JSON.parse(raw);
      const msg =
        j?.error?.message ||
        j?.message ||
        j?.detail ||
        (typeof j?.error === 'string' ? j.error : '');
      if (msg) return `HTTP ${status}: ${String(msg).slice(0, 220)}`;
    } catch (e) {}
    return `HTTP ${status}: ${raw.slice(0, 220)}`;
  }

  async function fetchWithTimeout(url, init, timeoutMs) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const ms = Number(timeoutMs) || 30000;
    const timer = setTimeout(() => {
      try {
        controller?.abort();
      } catch (e) {}
    }, ms);
    try {
      return await fetch(url, {
        ...init,
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error(`请求超时 (${Math.round(ms / 1000)}s)，请检查网络连接或接口地址`);
      }
      throw new Error(`网络请求失败: ${err && err.message ? err.message : String(err)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  // ==================== 非对话模型过滤与排序 ====================

  const NON_CHAT_MODEL_RE = /(?:^|\/|-|_)(?:text-embedding|embedding|embed|rerank|reranker|bge|bce|whisper|tts|speech|audio|transcribe|realtime|dall-e|imagen|veo|lyria|sora|flux|stable-diffusion|sdxl|kolors|midjourney|cogview|wan2|cosyvoice|sensevoice|fish-speech|fun-asr|paraformer|moderation|omni-moderation|aqa|robotics|computer-use|babbage|davinci|curie|ada)(?:$|[-_.\d/])/i;

  function filterAndSortModels(rawModels, providerId, baseUrl) {
    const dedup = new Map();
    for (const item of rawModels) {
      if (!item || !item.id) continue;
      const id = String(item.id).trim();
      if (!id || dedup.has(id)) continue;
      dedup.set(id, {
        id,
        label: item.label ? String(item.label).trim() : id,
      });
    }

    let list = Array.from(dedup.values());
    const isOfficialOpenAI = providerId === 'openai' && /api\.openai\.com/i.test(baseUrl || '');

    let filtered = list.filter((m) => {
      if (isOfficialOpenAI) {
        if (!/^(?:gpt-|o[1-9]|chatgpt-)/i.test(m.id)) return false;
        if (/(?:embedding|tts|whisper|dall-e|moderation|realtime|transcribe|sora|image|audio|instruct|babbage|davinci)/i.test(m.id)) {
          return false;
        }
        return true;
      }
      return !NON_CHAT_MODEL_RE.test(m.id);
    });

    if (filtered.length === 0) {
      filtered = list;
    }

    const p = getProvider(providerId);
    const preferred = Array.isArray(p.preferredModels) ? p.preferredModels : [];

    const scoreModel = (id) => {
      const lower = id.toLowerCase();
      for (let i = 0; i < preferred.length; i++) {
        const pref = preferred[i].toLowerCase();
        if (lower === pref) return 1000 - i * 10;
        if (lower.startsWith(pref)) return 900 - i * 10;
      }
      if (providerId === 'gemini') {
        if (/^gemini-3/i.test(id)) return 620;
        if (/^gemini-2\.5-flash$/i.test(id)) return 610;
        if (/^gemini-2\.5-pro$/i.test(id)) return 605;
        if (/^gemini-2\.5/i.test(id)) return 600;
        if (/^gemini-2\.0/i.test(id)) return 550;
        if (/^gemini-/i.test(id)) return 500;
      }
      if (providerId === 'anthropic') {
        if (/claude-(?:sonnet|opus|haiku)-4/i.test(id)) return 620;
        if (/claude-3-7/i.test(id)) return 580;
        if (/claude-3-5/i.test(id)) return 560;
      }
      if (/deepseek|gpt-5|gpt-4\.1|gpt-4o|claude|gemini|qwen3|qwen2\.5|glm-4|kimi/i.test(lower)) {
        return 300;
      }
      return 0;
    };

    filtered.sort((a, b) => {
      const diff = scoreModel(b.id) - scoreModel(a.id);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });

    return filtered;
  }

  function pickDefaultModel(models, providerId, currentModel) {
    if (!Array.isArray(models) || models.length === 0) return '';
    if (currentModel && models.some((m) => m.id === currentModel)) {
      return currentModel;
    }
    return models[0].id;
  }

  // ==================== 拉取可用模型列表 ====================

  async function fetchGeminiModels(baseUrl, apiKey, timeoutMs) {
    const collected = [];
    let pageToken = '';
    let useQueryKey = false;

    for (let page = 0; page < 5; page++) {
      const qs = new URLSearchParams({ pageSize: '200' });
      if (pageToken) qs.set('pageToken', pageToken);
      if (useQueryKey && apiKey) qs.set('key', apiKey);

      const url = `${baseUrl}/models?${qs.toString()}`;
      const headers = useQueryKey ? {} : { 'x-goog-api-key': apiKey };
      let res = await fetchWithTimeout(url, { method: 'GET', headers }, timeoutMs);

      if ((res.status === 401 || res.status === 403) && !useQueryKey && apiKey) {
        useQueryKey = true;
        const retryQs = new URLSearchParams({ pageSize: '200', key: apiKey });
        if (pageToken) retryQs.set('pageToken', pageToken);
        res = await fetchWithTimeout(`${baseUrl}/models?${retryQs.toString()}`, { method: 'GET' }, timeoutMs);
      }

      const text = await res.text();
      if (!res.ok) {
        throw new Error(parseErrorDetail(res.status, text));
      }

      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        throw new Error('Gemini 模型列表返回非 JSON 格式');
      }

      const items = Array.isArray(data?.models) ? data.models : Array.isArray(data?.data) ? data.data : [];
      for (const m of items) {
        const methods = m?.supportedGenerationMethods;
        if (Array.isArray(methods) && !methods.includes('generateContent')) {
          continue;
        }
        const rawName = String(m?.name || m?.id || '').trim();
        const id = rawName.replace(/^models\//, '');
        if (!id) continue;
        const displayName = String(m?.displayName || m?.display_name || '').trim();
        const label = displayName && displayName.toLowerCase() !== id.toLowerCase()
          ? `${displayName} (${id})`
          : id;
        collected.push({ id, label });
      }

      pageToken = data?.nextPageToken || '';
      if (!pageToken) break;
    }

    return collected;
  }

  async function fetchAnthropicModels(baseUrl, apiKey, timeoutMs) {
    const isOfficial = /api\.anthropic\.com/i.test(baseUrl);
    const tryUrls = [
      `${baseUrl}/models?limit=100`,
      ...(/\/v1$/i.test(baseUrl) ? [] : [`${baseUrl}/v1/models?limit=100`]),
    ];

    let lastErr = null;
    for (const url of tryUrls) {
      const headerVariants = [
        {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        ...(!isOfficial
          ? [
              {
                Authorization: `Bearer ${apiKey}`,
                'anthropic-version': '2023-06-01',
                'anthropic-dangerous-direct-browser-access': 'true',
              },
            ]
          : []),
      ];

      for (const headers of headerVariants) {
        const res = await fetchWithTimeout(url, { method: 'GET', headers }, timeoutMs);
        const text = await res.text();
        if (res.ok) {
          let data;
          try {
            data = JSON.parse(text);
          } catch (e) {
            throw new Error('Claude 模型列表返回非 JSON 格式');
          }
          const items = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
          return {
            resolvedBaseUrl: url.replace(/\/models(?:\?.*)?$/i, ''),
            models: items
              .map((m) => {
                const id = String(m?.id || m?.name || '').trim();
                if (!id) return null;
                const displayName = String(m?.display_name || m?.displayName || '').trim();
                return {
                  id,
                  label: displayName && displayName.toLowerCase() !== id.toLowerCase()
                    ? `${displayName} (${id})`
                    : id,
                };
              })
              .filter(Boolean),
          };
        }
        lastErr = { status: res.status, message: parseErrorDetail(res.status, text) };
        if (res.status !== 401 && res.status !== 403 && res.status !== 404) {
          throw new Error(lastErr.message);
        }
      }
    }

    const err = new Error(lastErr ? lastErr.message : '获取 Claude 模型列表失败');
    if (lastErr) err.status = lastErr.status;
    throw err;
  }

  async function fetchOpenAIModels(providerId, baseUrl, apiKey, timeoutMs) {
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const urls = [];
    if (providerId === 'siliconflow' || /siliconflow/i.test(baseUrl)) {
      urls.push({ url: `${baseUrl}/models?sub_type=chat`, resolvedBaseUrl: baseUrl });
    }
    urls.push({ url: `${baseUrl}/models`, resolvedBaseUrl: baseUrl });
    if (!/\/v\d+(?:alpha|beta)?$/i.test(baseUrl)) {
      urls.push({ url: `${baseUrl}/v1/models`, resolvedBaseUrl: `${baseUrl}/v1` });
    }

    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      const { url, resolvedBaseUrl } = urls[i];
      const res = await fetchWithTimeout(url, { method: 'GET', headers }, timeoutMs);
      const text = await res.text();
      if (!res.ok) {
        lastErr = { status: res.status, message: parseErrorDetail(res.status, text) };
        const hasNext = i < urls.length - 1;
        if (hasNext && (url.includes('sub_type=') || res.status === 404 || res.status === 405)) {
          continue;
        }
        const err = new Error(lastErr.message);
        err.status = res.status;
        throw err;
      }

      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        if (i < urls.length - 1) continue;
        throw new Error('模型列表返回非 JSON 格式，请检查 API 地址是否正确');
      }

      const items = Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data?.models)
          ? data.models
          : Array.isArray(data)
            ? data
            : [];

      const parsed = items
        .map((m) => {
          if (typeof m === 'string') return { id: m, label: m };
          const id = String(m?.id || m?.name || '').trim();
          if (!id) return null;
          const displayName = String(m?.name && m?.name !== id ? m.name : '').trim();
          return {
            id,
            label: displayName && displayName.length <= 40 ? `${id} (${displayName})` : id,
          };
        })
        .filter(Boolean);

      if (parsed.length > 0 || i === urls.length - 1) {
        return { resolvedBaseUrl, models: parsed };
      }
    }

    const err = new Error(lastErr ? lastErr.message : '未能获取到可用模型列表');
    if (lastErr) err.status = lastErr.status;
    throw err;
  }

  async function fetchProviderModels(opts = {}) {
    const providerId = opts.provider || 'siliconflow';
    const apiKey = String(opts.apiKey || '').trim();
    const protocol = resolveProtocol(providerId, opts.protocol, opts.baseUrl);
    let baseUrl = normalizeBaseUrl(providerId, opts.baseUrl, protocol);
    const timeoutMs = Number(opts.timeout) || 20000;

    if (!baseUrl) {
      return { ok: false, error: '请先填写 API 接口地址 (Base URL)' };
    }
    if (!apiKey && !isLocalUrl(baseUrl)) {
      return { ok: false, error: '请先填写 API Key' };
    }

    try {
      let rawModels = [];
      if (protocol === 'gemini') {
        rawModels = await fetchGeminiModels(baseUrl, apiKey, timeoutMs);
      } else if (protocol === 'anthropic') {
        const res = await fetchAnthropicModels(baseUrl, apiKey, timeoutMs);
        rawModels = res.models;
        if (res.resolvedBaseUrl) baseUrl = res.resolvedBaseUrl;
      } else {
        const res = await fetchOpenAIModels(providerId, baseUrl, apiKey, timeoutMs);
        rawModels = res.models;
        if (res.resolvedBaseUrl) baseUrl = res.resolvedBaseUrl;
      }

      const models = filterAndSortModels(rawModels, providerId, baseUrl);
      if (models.length === 0) {
        return {
          ok: false,
          error: '接口返回成功，但未找到可用的对话模型（可尝试手动填写模型名称）',
          allowManual: true,
        };
      }

      return {
        ok: true,
        provider: providerId,
        protocol,
        baseUrl,
        models,
      };
    } catch (err) {
      const status = err && err.status;
      const allowManual = status === 404 || status === 405;
      return {
        ok: false,
        status,
        allowManual,
        error: err && err.message ? err.message : String(err),
      };
    }
  }

  // ==================== 统一对话补全请求 ====================

  function extractPromptText(prompt) {
    if (typeof prompt === 'string') return prompt;
    if (Array.isArray(prompt)) {
      return prompt
        .map((part) => (typeof part === 'string' ? part : part?.text || ''))
        .filter(Boolean)
        .join('\n');
    }
    return String(prompt || '');
  }

  function stripThinkTags(text) {
    return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  }

  async function callGeminiChat({ baseUrl, apiKey, model, systemPrompt, prompt, temperature, maxTokens, jsonMode, timeout }) {
    const cleanModel = String(model || '').trim().replace(/^models\//, '');
    const modelPath = `models/${encodeURIComponent(cleanModel)}`;
    const userParts = [];

    if (Array.isArray(prompt)) {
      for (const item of prompt) {
        if (typeof item === 'string') {
          userParts.push({ text: item });
        } else if (item?.type === 'text' && item.text) {
          userParts.push({ text: item.text });
        } else if (item?.type === 'image_url' && item.image_url?.url) {
          const m = String(item.image_url.url).match(/^data:([^;]+);base64,(.+)$/);
          if (m) {
            userParts.push({ inlineData: { mimeType: m[1], data: m[2] } });
          }
        }
      }
    } else {
      userParts.push({ text: String(prompt || '') });
    }

    const isThinkingGemini = /gemini-2\.5|gemini-3|thinking/i.test(cleanModel);
    const buildBody = (useJsonMime, useSystemInstruction) => {
      const minTokens = isThinkingGemini ? 4096 : 2048;
      const generationConfig = {
        temperature: typeof temperature === 'number' ? temperature : 0.1,
        maxOutputTokens: Math.max(Number(maxTokens) || minTokens, minTokens),
      };
      if (useJsonMime) {
        generationConfig.responseMimeType = 'application/json';
      }
      const partsToSend =
        !useSystemInstruction && systemPrompt
          ? [{ text: `${String(systemPrompt)}\n\n` }, ...userParts]
          : userParts;
      const body = {
        contents: [{ role: 'user', parts: partsToSend }],
        generationConfig,
      };
      if (useSystemInstruction && systemPrompt) {
        body.systemInstruction = { parts: [{ text: String(systemPrompt) }] };
      }
      return body;
    };

    const sendOnce = async (useQueryKey, useJsonMime, useSystemInstruction) => {
      const url = useQueryKey && apiKey
        ? `${baseUrl}/${modelPath}:generateContent?key=${encodeURIComponent(apiKey)}`
        : `${baseUrl}/${modelPath}:generateContent`;
      const headers = { 'Content-Type': 'application/json' };
      if (!useQueryKey && apiKey) headers['x-goog-api-key'] = apiKey;

      const res = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(buildBody(useJsonMime, useSystemInstruction)),
        },
        timeout
      );
      const text = await res.text();
      return { res, text };
    };

    let useQueryKey = false;
    let useJsonMime = Boolean(jsonMode);
    let useSystemInstruction = !/^gemma-/i.test(cleanModel);
    let { res, text } = await sendOnce(useQueryKey, useJsonMime, useSystemInstruction);

    if ((res.status === 401 || res.status === 403) && apiKey) {
      useQueryKey = true;
      ({ res, text } = await sendOnce(useQueryKey, useJsonMime, useSystemInstruction));
    }

    if (res.status === 400) {
      let retry = false;
      if (useJsonMime && /response_mime_type|json|mime/i.test(text)) {
        useJsonMime = false;
        retry = true;
      }
      if (useSystemInstruction && /Developer instruction|system_instruction|systemInstruction/i.test(text)) {
        useSystemInstruction = false;
        retry = true;
      }
      if (retry) {
        ({ res, text } = await sendOnce(useQueryKey, useJsonMime, useSystemInstruction));
      }
    }

    if (!res.ok) {
      throw new Error(parseErrorDetail(res.status, text));
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error(`Gemini 响应解析失败: ${text.slice(0, 120)}`);
    }

    const candidate = data?.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    const nonThought = parts
      .filter((p) => p && typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('');
    const allText = parts
      .filter((p) => p && typeof p.text === 'string')
      .map((p) => p.text)
      .join('');
    const answer = stripThinkTags(nonThought || allText);

    if (!answer) {
      const reason = candidate?.finishReason || data?.promptFeedback?.blockReason || '空回复';
      throw new Error(`Gemini 未返回有效内容 (${reason})`);
    }
    return answer;
  }

  async function callAnthropicChat({ baseUrl, apiKey, model, systemPrompt, prompt, temperature, maxTokens, jsonMode, timeout }) {
    const isOfficial = /api\.anthropic\.com/i.test(baseUrl);
    let userContent;
    if (Array.isArray(prompt)) {
      userContent = prompt
        .map((item) => {
          if (typeof item === 'string') return { type: 'text', text: item };
          if (item?.type === 'text') return { type: 'text', text: item.text || '' };
          if (item?.type === 'image_url' && item.image_url?.url) {
            const m = String(item.image_url.url).match(/^data:([^;]+);base64,(.+)$/);
            if (m) {
              return {
                type: 'image',
                source: { type: 'base64', media_type: m[1], data: m[2] },
              };
            }
          }
          return null;
        })
        .filter(Boolean);
    } else {
      userContent = String(prompt || '');
    }

    let finalSystem = String(systemPrompt || '');
    if (jsonMode && finalSystem && !/纯\s*JSON|合法.*JSON/i.test(finalSystem)) {
      finalSystem += '\n请严格只输出一个合法的 JSON 对象，不要包含任何多余文字或解释。';
    }

    const body = {
      model: String(model || '').trim(),
      max_tokens: Math.max(Number(maxTokens) || 2048, 2048),
      temperature: typeof temperature === 'number' ? temperature : 0.1,
      messages: [{ role: 'user', content: userContent }],
    };
    if (finalSystem) body.system = finalSystem;

    const endpoints = [
      `${baseUrl}/messages`,
      ...(/\/v1$/i.test(baseUrl) ? [] : [`${baseUrl}/v1/messages`]),
    ];

    let lastErr = '';
    for (const endpoint of endpoints) {
      const headerVariants = [
        {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        ...(!isOfficial
          ? [
              {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
                'anthropic-version': '2023-06-01',
                'anthropic-dangerous-direct-browser-access': 'true',
              },
            ]
          : []),
      ];

      for (const headers of headerVariants) {
        const res = await fetchWithTimeout(
          endpoint,
          { method: 'POST', headers, body: JSON.stringify(body) },
          timeout
        );
        const text = await res.text();
        if (res.ok) {
          let data;
          try {
            data = JSON.parse(text);
          } catch (e) {
            throw new Error(`Claude 响应解析失败: ${text.slice(0, 120)}`);
          }
          const blocks = Array.isArray(data?.content) ? data.content : [];
          const answer = stripThinkTags(
            blocks
              .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
              .map((b) => b.text)
              .join('')
          );
          if (!answer) {
            throw new Error('Claude 未返回有效文本内容');
          }
          return answer;
        }

        lastErr = parseErrorDetail(res.status, text);
        if (res.status !== 401 && res.status !== 403 && res.status !== 404) {
          throw new Error(lastErr);
        }
      }
    }

    throw new Error(lastErr || 'Claude 接口调用失败');
  }

  async function callOpenAIChat({ provider, baseUrl, apiKey, model, systemPrompt, prompt, temperature, maxTokens, jsonMode, timeout }) {
    const endpoint = /\/chat\/completions$/i.test(baseUrl) ? baseUrl : `${baseUrl}/chat/completions`;
    const chosenModel = String(model || '').trim();
    const isSiliconFlow = provider === 'siliconflow' || /siliconflow/i.test(endpoint);
    const isOpenAIReasoning = /^(?:o[1-9]|gpt-5)/i.test(chosenModel);
    const isGeneralReasoning = /(?:^|\/|-)(?:r1|reasoner|o[1-9]|thinking|qwq)(?:$|[-_.\d])/i.test(chosenModel);

    const messages = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: String(systemPrompt) });
    }
    messages.push({ role: 'user', content: prompt });

    const buildBody = ({ allowThinkingToggle = true, allowTemperature = true, allowJsonFormat = true, useMaxCompletionTokens = isOpenAIReasoning } = {}) => {
      const minTokens = isGeneralReasoning ? 4096 : 1024;
      const targetMaxTokens = Math.max(Number(maxTokens) || (isGeneralReasoning ? 4096 : 1536), minTokens);
      const body = {
        model: chosenModel,
        messages,
      };
      if (useMaxCompletionTokens) {
        body.max_completion_tokens = targetMaxTokens;
      } else {
        body.max_tokens = targetMaxTokens;
      }
      if (allowTemperature && !isOpenAIReasoning) {
        body.temperature = typeof temperature === 'number' ? temperature : 0.1;
      }
      if (allowThinkingToggle && isSiliconFlow && /qwen3|qwen-3|deepseek-v4|deepseek-v3\.1|glm-4\.5/i.test(chosenModel)) {
        body.enable_thinking = false;
      }
      if (allowJsonFormat && jsonMode === true) {
        body.response_format = { type: 'json_object' };
      }
      return body;
    };

    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const sendReq = async (opts) => {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(buildBody(opts)),
        },
        timeout
      );
      const text = await res.text();
      return { res, text };
    };

    let reqOpts = {
      allowThinkingToggle: true,
      allowTemperature: true,
      allowJsonFormat: true,
      useMaxCompletionTokens: isOpenAIReasoning,
    };

    let { res, text } = await sendReq(reqOpts);

    // 针对不同中转站/推理模型的参数差异自动降级重试一次
    if (res.status === 400) {
      let retry = false;
      if (/max_completion_tokens/i.test(text) && !reqOpts.useMaxCompletionTokens) {
        reqOpts.useMaxCompletionTokens = true;
        retry = true;
      } else if (/max_completion_tokens/i.test(text) && reqOpts.useMaxCompletionTokens) {
        reqOpts.useMaxCompletionTokens = false;
        retry = true;
      }
      if (/temperature/i.test(text) && reqOpts.allowTemperature) {
        reqOpts.allowTemperature = false;
        retry = true;
      }
      if (/response_format|json_object/i.test(text) && reqOpts.allowJsonFormat) {
        reqOpts.allowJsonFormat = false;
        retry = true;
      }
      if (/enable_thinking|thinking/i.test(text) && reqOpts.allowThinkingToggle) {
        reqOpts.allowThinkingToggle = false;
        retry = true;
      }
      if (retry) {
        ({ res, text } = await sendReq(reqOpts));
      }
    }

    if (!res.ok) {
      throw new Error(parseErrorDetail(res.status, text));
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error(`API 响应解析失败: ${text.slice(0, 120)}`);
    }

    const msg = data?.choices?.[0]?.message;
    let answer = '';
    if (typeof msg?.content === 'string') {
      answer = msg.content;
    } else if (Array.isArray(msg?.content)) {
      answer = msg.content
        .map((part) => (typeof part === 'string' ? part : part?.text || ''))
        .join('');
    }
    answer = stripThinkTags(answer);
    if (!answer) {
      throw new Error(data?.error?.message || '模型未返回有效回复内容');
    }
    return answer;
  }

  async function callProviderChat(opts = {}) {
    const provider = opts.provider || 'siliconflow';
    const protocol = resolveProtocol(provider, opts.protocol, opts.baseUrl);
    const baseUrl = normalizeBaseUrl(provider, opts.baseUrl, protocol);
    const apiKey = String(opts.apiKey || '').trim();
    const model = String(opts.model || '').trim();
    const timeout = Math.max(Number(opts.timeout) || 45000, 15000);

    if (!baseUrl) {
      throw new Error('未配置 API 接口地址，请在扩展弹窗中配置！');
    }
    if (!apiKey && !isLocalUrl(baseUrl)) {
      throw new Error('未配置 API Key，请在扩展弹窗中填写并提交！');
    }
    if (!model) {
      throw new Error('未选择答题模型，请在扩展弹窗中提交 API Key 并选择模型！');
    }

    const common = {
      provider,
      baseUrl,
      apiKey,
      model,
      systemPrompt: opts.systemPrompt || '',
      prompt: opts.prompt,
      temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.1,
      maxTokens: opts.maxTokens,
      jsonMode: Boolean(opts.jsonMode),
      timeout,
    };

    if (protocol === 'gemini') {
      return await callGeminiChat(common);
    }
    if (protocol === 'anthropic') {
      return await callAnthropicChat(common);
    }
    return await callOpenAIChat(common);
  }

  root.SKJ_AI = {
    PROVIDERS,
    PROVIDER_MAP,
    getProvider,
    detectProviderFromKey,
    isLocalUrl,
    resolveProtocol,
    normalizeBaseUrl,
    filterAndSortModels,
    pickDefaultModel,
    fetchProviderModels,
    callProviderChat,
    extractPromptText,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
