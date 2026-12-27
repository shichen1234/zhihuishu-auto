/**
 * 扩展弹窗（v1.0.0）：
 * 支持用户自行输入硅基流动 / DeepSeek / OpenAI(ChatGPT) / Claude(Claude Code) / Gemini /
 * 通义千问 / 智谱 / Kimi / OpenRouter / xAI / Groq / 自定义中转站 API Key，
 * 点击「提交」实时拉取可用模型列表，在下方选择任意模型作为答题模型。
 */

const DEFAULTS = {
  enabled: true,
  mute: true,
  speed: 1.5,
  autoNext: true,
  skipCompleted: true,
  keepPlaying: true,
  quiz: true,
  answerStrategy: 'first',
  showBadge: false,
  debug: true,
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

const CHECKBOX_FIELDS = [
  'enabled',
  'mute',
  'autoNext',
  'skipCompleted',
  'keepPlaying',
  'quiz',
  'examAutoSolve',
  'examAutoSubmit',
  'showBadge',
  'tinyfishEnabled',
];

const EMPTY_STATS = {
  quizAnswered: 0,
  nextClicked: 0,
  resumeClicked: 0,
  since: Date.now(),
};

let settings = { ...DEFAULTS };
let refreshTimer = 0;

// 当前弹窗表单正在编辑的服务商草稿状态（未提交新服务商前不影响已生效的活跃配置）
let draft = {
  provider: 'siliconflow',
  protocol: 'openai',
  baseUrl: 'https://api.siliconflow.cn/v1',
  apiKey: '',
  models: [],
  model: '',
  searchKeyword: '',
  manualOpen: false,
  loading: false,
};

const $ = (id) => document.getElementById(id);

function fmt(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function saveSettings(next) {
  settings = next;
  try {
    chrome.storage.local.set({ settings });
  } catch (e) {}
}

function getProfile(providerId) {
  const profiles = settings.providerProfiles && typeof settings.providerProfiles === 'object'
    ? settings.providerProfiles
    : {};
  return profiles[providerId] || null;
}

function hasActiveConfig() {
  const baseUrl = String(settings.aiBaseUrl || '').trim();
  const apiKey = String(settings.aiApiKey || '').trim();
  const model = String(settings.aiModel || '').trim();
  const hasKey = Boolean(apiKey || (baseUrl && SKJ_AI.isLocalUrl(baseUrl)));
  return Boolean(hasKey && baseUrl && model);
}

function setFeedback(kind, text) {
  const el = $('aiFeedback');
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.textContent = '';
    el.className = 'ai-feedback';
    return;
  }
  el.hidden = false;
  el.className = `ai-feedback ${kind}`;
  el.textContent = text;
}

function populateProviderSelect() {
  const sel = $('aiProvider');
  if (!sel) return;
  sel.innerHTML = '';
  for (const p of SKJ_AI.PROVIDERS) {
    const opt = document.createElement('option');
    opt.value = p.id;
    const saved = getProfile(p.id);
    const hasSaved = Boolean(saved && saved.model && (saved.apiKey || SKJ_AI.isLocalUrl(saved.baseUrl)));
    opt.textContent = hasSaved ? `${p.name} ✓` : p.name;
    sel.appendChild(opt);
  }
  sel.value = draft.provider;
}

function renderActiveBadge() {
  const badge = $('aiActiveBadge');
  if (!badge) return;
  if (hasActiveConfig()) {
    const p = SKJ_AI.getProvider(settings.aiProvider);
    const label = `${p.shortName} · ${settings.aiModel}`;
    badge.className = 'ai-badge ok';
    badge.textContent = label;
    badge.title = `当前生效答题模型：${p.name} / ${settings.aiModel}`;
  } else {
    badge.className = 'ai-badge warn';
    badge.textContent = '未配置 API';
    badge.title = '请填写大模型 API Key 并点击提交获取可用模型';
  }
}

function renderModelSelect() {
  const sel = $('aiModel');
  const countEl = $('aiModelCount');
  const searchEl = $('aiModelSearch');
  const testBtn = $('testAiModel');
  if (!sel) return;

  const allModels = Array.isArray(draft.models) ? draft.models : [];
  const kw = String(draft.searchKeyword || '').trim().toLowerCase();
  const filtered = kw
    ? allModels.filter(
        (m) =>
          String(m.id || '').toLowerCase().includes(kw) ||
          String(m.label || '').toLowerCase().includes(kw)
      )
    : allModels;

  if (searchEl) {
    searchEl.hidden = allModels.length <= 8;
    if (searchEl.hidden) {
      draft.searchKeyword = '';
      searchEl.value = '';
    }
  }

  if (countEl) {
    countEl.textContent = allModels.length > 0 ? `(共 ${allModels.length} 个可用)` : '';
  }

  sel.innerHTML = '';
  if (allModels.length === 0) {
    if (draft.model) {
      const opt = document.createElement('option');
      opt.value = draft.model;
      opt.textContent = `${draft.model} (手动指定)`;
      sel.appendChild(opt);
      sel.disabled = false;
      sel.value = draft.model;
    } else {
      const opt = document.createElement('option');
      opt.value = '';
      const p = SKJ_AI.getProvider(draft.provider);
      opt.textContent = `-- 请先输入 ${p.shortName} API Key 并点击「提交」 --`;
      sel.appendChild(opt);
      sel.disabled = true;
    }
  } else {
    sel.disabled = false;
    if (filtered.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = `-- 未匹配到包含 "${draft.searchKeyword}" 的模型 --`;
      sel.appendChild(opt);
    } else {
      // 搜索筛选时若当前已选模型不在筛选结果中，增加引导占位项，避免仅剩 1 项时点击无法触发 change 事件
      const currentInFiltered = Boolean(draft.model && filtered.some((m) => m.id === draft.model));
      if (kw && !currentInFiltered) {
        const hintOpt = document.createElement('option');
        hintOpt.value = '';
        hintOpt.textContent = `-- 匹配到 ${filtered.length} 个模型，点击选择 --`;
        sel.appendChild(hintOpt);
      }
      // 若当前选中的是手动模型但不在拉取列表中，也一并展示以免丢失
      if (draft.model && !allModels.some((m) => m.id === draft.model) && !kw) {
        const customOpt = document.createElement('option');
        customOpt.value = draft.model;
        customOpt.textContent = `${draft.model} (手动指定)`;
        sel.appendChild(customOpt);
      }
      for (const m of filtered) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.label || m.id;
        sel.appendChild(opt);
      }
      if (draft.model && Array.from(sel.options).some((o) => o.value === draft.model)) {
        sel.value = draft.model;
      } else {
        sel.value = kw ? '' : (filtered[0]?.id || '');
      }
    }
  }

  if (testBtn) {
    const canTest = Boolean(
      draft.model &&
        draft.baseUrl &&
        (draft.apiKey || SKJ_AI.isLocalUrl(draft.baseUrl))
    );
    testBtn.disabled = !canTest || draft.loading;
  }
}

function renderAiCard() {
  const providerInfo = SKJ_AI.getProvider(draft.provider);
  populateProviderSelect();
  renderActiveBadge();

  const keyInput = $('aiApiKey');
  if (keyInput) {
    keyInput.value = draft.apiKey;
    keyInput.placeholder = providerInfo.keyPlaceholder || '输入 API Key...';
  }

  const baseUrlInput = $('aiBaseUrl');
  if (baseUrlInput) {
    baseUrlInput.value = draft.baseUrl;
    baseUrlInput.placeholder = providerInfo.defaultBaseUrl || '例如 https://your-relay.com/v1';
  }

  const protocolRow = $('aiProtocolRow');
  const protocolSel = $('aiProtocol');
  if (protocolRow && protocolSel) {
    protocolRow.hidden = draft.provider !== 'custom';
    protocolSel.value = draft.protocol || providerInfo.protocol || 'openai';
  }

  const resetBaseBtn = $('resetBaseUrl');
  if (resetBaseBtn) {
    const isCustomUrl = Boolean(
      providerInfo.defaultBaseUrl &&
        draft.baseUrl &&
        draft.baseUrl.replace(/\/+$/, '') !== providerInfo.defaultBaseUrl.replace(/\/+$/, '')
    );
    resetBaseBtn.hidden = !isCustomUrl;
  }

  const adv = $('aiAdvanced');
  if (adv && draft.provider === 'custom') {
    adv.open = true;
  }

  const manualBox = $('manualModelBox');
  const manualInput = $('manualModelInput');
  if (manualBox) {
    manualBox.hidden = !draft.manualOpen;
  }
  if (manualInput && draft.manualOpen && !manualInput.value && draft.model) {
    manualInput.value = draft.model;
  }

  const submitBtn = $('submitApiKey');
  if (submitBtn) {
    submitBtn.disabled = draft.loading;
    submitBtn.textContent = draft.loading ? '获取中...' : '提交';
  }

  renderModelSelect();
}

function loadDraftForProvider(providerId) {
  const p = SKJ_AI.getProvider(providerId);
  const profile = getProfile(providerId);
  if (profile) {
    draft.provider = providerId;
    draft.protocol = profile.protocol || p.protocol || 'openai';
    draft.baseUrl = profile.baseUrl || p.defaultBaseUrl || '';
    draft.apiKey = profile.apiKey || '';
    draft.models = Array.isArray(profile.models) ? profile.models : [];
    draft.model = profile.model || '';
  } else {
    draft.provider = providerId;
    draft.protocol = p.protocol || 'openai';
    draft.baseUrl = p.defaultBaseUrl || '';
    draft.apiKey = '';
    draft.models = [];
    draft.model = '';
  }
  draft.searchKeyword = '';
  draft.manualOpen = false;
  const searchEl = $('aiModelSearch');
  if (searchEl) searchEl.value = '';
}

function commitDraftAsActive() {
  const protocol = SKJ_AI.resolveProtocol(draft.provider, draft.protocol, draft.baseUrl);
  const baseUrl = SKJ_AI.normalizeBaseUrl(draft.provider, draft.baseUrl, protocol);
  const apiKey = String(draft.apiKey || '').trim();
  const model = String(draft.model || '').trim();
  const models = Array.isArray(draft.models) ? draft.models : [];

  const nextProfiles = {
    ...(settings.providerProfiles && typeof settings.providerProfiles === 'object'
      ? settings.providerProfiles
      : {}),
    [draft.provider]: {
      provider: draft.provider,
      protocol,
      baseUrl,
      apiKey,
      model,
      models,
      updatedAt: Date.now(),
    },
  };

  draft.protocol = protocol;
  draft.baseUrl = baseUrl;

  const next = {
    ...settings,
    aiProvider: draft.provider,
    aiProtocol: protocol,
    aiBaseUrl: baseUrl,
    aiApiKey: apiKey,
    aiModel: model,
    aiModels: models,
    providerProfiles: nextProfiles,
  };
  saveSettings(next);
  renderAiCard();
}

async function handleSubmitApiKey() {
  if (draft.loading) return;
  draft.apiKey = String($('aiApiKey')?.value || '').trim();
  draft.baseUrl = String($('aiBaseUrl')?.value || '').trim();
  draft.protocol = SKJ_AI.resolveProtocol(
    draft.provider,
    $('aiProtocol')?.value || draft.protocol,
    draft.baseUrl
  );

  // 如果未手动自定义地址且密钥前缀明确属于某家服务商，自动纠正服务商
  const detected = SKJ_AI.detectProviderFromKey(draft.apiKey);
  const curProviderInfo = SKJ_AI.getProvider(draft.provider);
  const usingDefaultUrl =
    !draft.baseUrl ||
    (curProviderInfo.defaultBaseUrl &&
      draft.baseUrl.replace(/\/+$/, '') === curProviderInfo.defaultBaseUrl.replace(/\/+$/, ''));
  if (detected && detected !== draft.provider && draft.provider !== 'custom' && usingDefaultUrl) {
    const detInfo = SKJ_AI.getProvider(detected);
    draft.provider = detected;
    draft.protocol = detInfo.protocol;
    draft.baseUrl = detInfo.defaultBaseUrl;
  }

  const normalizedUrl = SKJ_AI.normalizeBaseUrl(draft.provider, draft.baseUrl, draft.protocol);
  if (!normalizedUrl) {
    const adv = $('aiAdvanced');
    if (adv) adv.open = true;
    setFeedback('error', '请先在「高级设置」中填写自定义 API 接口地址 (Base URL)');
    return;
  }
  if (!draft.apiKey && !SKJ_AI.isLocalUrl(normalizedUrl)) {
    setFeedback('error', '请先输入 API Key');
    $('aiApiKey')?.focus();
    return;
  }

  draft.baseUrl = normalizedUrl;
  draft.loading = true;
  renderAiCard();
  setFeedback('info', `正在验证 ${SKJ_AI.getProvider(draft.provider).shortName} API Key 并获取可用模型列表…`);

  try {
    const res = await chrome.runtime.sendMessage({
      type: 'ZHS_FETCH_MODELS',
      payload: {
        provider: draft.provider,
        protocol: draft.protocol,
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey,
      },
    });

    if (!res || !res.ok) {
      if (res && res.allowManual) {
        draft.manualOpen = true;
        setFeedback(
          'error',
          `${res.error || '该接口不支持拉取模型列表'}。可在下方手动填写模型 ID 并点击「应用」。`
        );
      } else {
        setFeedback('error', `验证或获取模型失败：${res ? res.error : '后台无响应'}`);
      }
      return;
    }

    draft.models = Array.isArray(res.models) ? res.models : [];
    draft.protocol = res.protocol || draft.protocol;
    draft.baseUrl = res.baseUrl || draft.baseUrl;
    draft.model = SKJ_AI.pickDefaultModel(draft.models, draft.provider, draft.model);
    draft.manualOpen = false;
    draft.searchKeyword = '';
    const searchEl = $('aiModelSearch');
    if (searchEl) searchEl.value = '';

    commitDraftAsActive();
    const p = SKJ_AI.getProvider(draft.provider);
    setFeedback(
      'ok',
      `✓ 验证成功！已获取 ${draft.models.length} 个 ${p.shortName} 可用模型，当前答题模型：${draft.model}`
    );
  } catch (err) {
    setFeedback('error', `请求异常：${err && err.message ? err.message : String(err)}`);
  } finally {
    draft.loading = false;
    renderAiCard();
  }
}

async function handleTestModel() {
  const btn = $('testAiModel');
  if (!btn || btn.disabled) return;
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '测试中...';
  setFeedback('info', `正在向模型 ${draft.model} 发送测试请求…`);

  try {
    const res = await chrome.runtime.sendMessage({
      type: 'ZHS_TEST_AI_MODEL',
      payload: {
        provider: draft.provider,
        protocol: draft.protocol,
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey,
        model: draft.model,
      },
    });
    if (res && res.ok) {
      setFeedback('ok', `✓ 模型 ${draft.model} 连通正常 (${res.latencyMs || 0}ms)`);
    } else {
      setFeedback('error', `✗ 测试失败：${res ? res.error : '无响应'}`);
    }
  } catch (err) {
    setFeedback('error', `✗ 测试异常：${err && err.message ? err.message : String(err)}`);
  } finally {
    btn.textContent = origText;
    renderModelSelect();
  }
}

function handleClearCurrentConfig() {
  const p = SKJ_AI.getProvider(draft.provider);
  const nextProfiles = {
    ...(settings.providerProfiles && typeof settings.providerProfiles === 'object'
      ? settings.providerProfiles
      : {}),
  };
  delete nextProfiles[draft.provider];

  const wasActive = settings.aiProvider === draft.provider;
  const next = {
    ...settings,
    providerProfiles: nextProfiles,
  };
  if (wasActive) {
    next.aiApiKey = '';
    next.aiModel = '';
    next.aiModels = [];
  }

  draft.apiKey = '';
  draft.models = [];
  draft.model = '';
  draft.searchKeyword = '';
  draft.manualOpen = false;
  draft.baseUrl = p.defaultBaseUrl || '';

  saveSettings(next);
  renderAiCard();
  setFeedback('info', `已清空 ${p.shortName} 的 API 配置`);
}

function renderSwitches() {
  for (const key of CHECKBOX_FIELDS) {
    const el = $(key);
    if (el) el.checked = settings[key] !== false;
  }
  const speedEl = $('speed');
  if (speedEl) speedEl.value = String(settings.speed !== undefined ? settings.speed : 1.5);
}

function persistSwitches() {
  const next = { ...settings };
  for (const key of CHECKBOX_FIELDS) {
    const el = $(key);
    if (el) next[key] = el.checked;
  }
  const speedEl = $('speed');
  if (speedEl) next.speed = parseFloat(speedEl.value) || 1.5;
  saveSettings(next);
}

function setStatus(kind, text) {
  const dot = $('dot');
  const t = $('statusText');
  if (!dot || !t) return;
  dot.className = `dot ${kind}`;
  t.textContent = text;
  t.title = text;
}

function renderStats(stats) {
  $('quizAnswered').textContent = stats.quizAnswered || 0;
  $('nextClicked').textContent = stats.nextClicked || 0;
  $('resumeClicked').textContent = stats.resumeClicked || 0;
}

function renderStatus(resp) {
  if (!resp || !resp.ok) {
    setStatus('warn', '当前标签页不是智慧树课程或测验页');
    return;
  }
  const progTag = resp.curDone
    ? ' · 已完成✓'
    : typeof resp.curPercentage === 'number'
      ? ` · 结算进度 ${resp.curPercentage}%${resp.replaying ? `(重播第${resp.replayCount || 1}次)` : ''}`
      : '';
  if (!resp.enabled) {
    setStatus('off', '总开关已关闭（刷课与刷题已全部停止）');
  } else if (resp.blocked) {
    setStatus('off', '检测到平台拦截，已停止；关闭插件并重新进入页面');
  } else if (resp.captchaOpen) {
    const tip = resp.captchaErrorHint
      ? `安全验证：${resp.captchaErrorHint}`
      : '检测到安全验证，请在网页弹窗中手动点击完成验证…';
    setStatus('warn', tip);
  } else if (!resp.hasVideo) {
    setStatus('on', '智慧树助手已就绪（等待播放或进入平时测验）');
  } else if (resp.quizOpen) {
    setStatus('warn', `检测到弹题，正在作答… ${fmt(resp.time)} / ${fmt(resp.duration)}${progTag}`);
  } else if (resp.paused) {
    setStatus('warn', `视频暂停中 ${fmt(resp.time)} / ${fmt(resp.duration)}${progTag}`);
  } else {
    const speedTag = resp.speed ? `[${resp.speed}x] ` : '';
    setStatus('on', `播放中 ${speedTag}${fmt(resp.time)} / ${fmt(resp.duration)}${progTag}`);
  }
  if (resp.stats) renderStats(resp.stats);
}

async function refreshStatus() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || !tab.id) {
      setStatus('off', '没有活动标签页');
      return;
    }
    const resp = await chrome.tabs.sendMessage(tab.id, { type: 'ZHS_GET_STATUS' });
    renderStatus(resp);
  } catch (e) {
    // 非智慧树页面无 app.js 响应
  }
}

async function loadStats() {
  try {
    const { stats } = await chrome.storage.local.get('stats');
    renderStats({ ...EMPTY_STATS, ...(stats || {}) });
  } catch (e) {}
}

function bindAiEvents() {
  // 切换服务商
  $('aiProvider').addEventListener('change', (e) => {
    const nextProvider = e.target.value;
    loadDraftForProvider(nextProvider);

    // 若目标服务商已保存过配置，直接切换并立即生效
    const saved = getProfile(nextProvider);
    if (saved && saved.model && (saved.apiKey || SKJ_AI.isLocalUrl(saved.baseUrl))) {
      commitDraftAsActive();
      const p = SKJ_AI.getProvider(nextProvider);
      setFeedback('ok', `✓ 已切换至 ${p.shortName}，当前答题模型：${draft.model}`);
    } else {
      renderAiCard();
      const p = SKJ_AI.getProvider(nextProvider);
      setFeedback('info', `请输入 ${p.shortName} API Key 并点击「提交」以拉取可用模型`);
    }
  });

  // 输入 API Key 时自动识别无歧义前缀（Gemini / Claude / OpenAI-proj / OpenRouter / xAI / Groq）
  $('aiApiKey').addEventListener('input', (e) => {
    const val = e.target.value;
    draft.apiKey = val;

    const detected = SKJ_AI.detectProviderFromKey(val);
    const curInfo = SKJ_AI.getProvider(draft.provider);
    const usingDefaultUrl =
      !draft.baseUrl ||
      (curInfo.defaultBaseUrl &&
        draft.baseUrl.replace(/\/+$/, '') === curInfo.defaultBaseUrl.replace(/\/+$/, ''));

    if (detected && detected !== draft.provider && draft.provider !== 'custom' && usingDefaultUrl) {
      const detInfo = SKJ_AI.getProvider(detected);
      draft.provider = detected;
      draft.protocol = detInfo.protocol;
      draft.baseUrl = detInfo.defaultBaseUrl;
      draft.models = [];
      draft.model = '';
      renderAiCard();
      setFeedback('info', `已自动识别为 ${detInfo.name}，点击「提交」获取可用模型列表`);
      return;
    }

    const saved = getProfile(draft.provider);
    if (saved && saved.apiKey && val.trim() && val.trim() !== saved.apiKey) {
      setFeedback('info', 'API Key 已修改，请点击「提交」重新验证并更新模型列表');
    }
  });

  $('aiApiKey').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmitApiKey();
    }
  });

  // 显示/隐藏 API Key
  $('toggleKeyVis').addEventListener('click', () => {
    const input = $('aiApiKey');
    const btn = $('toggleKeyVis');
    if (!input || !btn) return;
    const nextType = input.type === 'password' ? 'text' : 'password';
    input.type = nextType;
    btn.textContent = nextType === 'text' ? '隐藏' : '显示';
  });

  // 提交并获取模型列表
  $('submitApiKey').addEventListener('click', handleSubmitApiKey);

  // 搜索筛选模型
  $('aiModelSearch').addEventListener('input', (e) => {
    draft.searchKeyword = e.target.value;
    renderModelSelect();
  });

  // 选择答题模型后立即生效
  $('aiModel').addEventListener('change', (e) => {
    const chosen = String(e.target.value || '').trim();
    if (!chosen) return;
    draft.model = chosen;
    commitDraftAsActive();
    const p = SKJ_AI.getProvider(draft.provider);
    setFeedback('ok', `✓ 已切换答题模型：${p.shortName} · ${chosen}`);
  });

  // 手动输入模型开关
  $('toggleManualModel').addEventListener('click', () => {
    draft.manualOpen = !draft.manualOpen;
    renderAiCard();
    if (draft.manualOpen) {
      $('manualModelInput')?.focus();
    }
  });

  // 应用手动填写的模型
  const applyManualModel = () => {
    const manualModel = String($('manualModelInput')?.value || '').trim();
    draft.apiKey = String($('aiApiKey')?.value || '').trim();
    draft.baseUrl = SKJ_AI.normalizeBaseUrl(
      draft.provider,
      $('aiBaseUrl')?.value || draft.baseUrl,
      $('aiProtocol')?.value || draft.protocol
    );
    if (!draft.baseUrl) {
      setFeedback('error', '请先填写 API 接口地址 (Base URL)');
      return;
    }
    if (!draft.apiKey && !SKJ_AI.isLocalUrl(draft.baseUrl)) {
      setFeedback('error', '请先输入 API Key');
      return;
    }
    if (!manualModel) {
      setFeedback('error', '请输入要使用的模型 ID');
      return;
    }
    draft.model = manualModel;
    if (!draft.models.some((m) => m.id === manualModel)) {
      draft.models = [{ id: manualModel, label: manualModel }, ...draft.models];
    }
    draft.manualOpen = false;
    commitDraftAsActive();
    setFeedback('ok', `✓ 已设置答题模型：${manualModel}`);
  };

  $('saveManualModel').addEventListener('click', applyManualModel);
  $('manualModelInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyManualModel();
    }
  });

  // 高级设置：自定义 Base URL 与协议
  $('aiBaseUrl').addEventListener('input', (e) => {
    draft.baseUrl = e.target.value.trim();
    const p = SKJ_AI.getProvider(draft.provider);
    const resetBtn = $('resetBaseUrl');
    if (resetBtn) {
      resetBtn.hidden = !(
        p.defaultBaseUrl &&
        draft.baseUrl &&
        draft.baseUrl.replace(/\/+$/, '') !== p.defaultBaseUrl.replace(/\/+$/, '')
      );
    }
  });

  $('resetBaseUrl').addEventListener('click', () => {
    const p = SKJ_AI.getProvider(draft.provider);
    draft.baseUrl = p.defaultBaseUrl || '';
    renderAiCard();
  });

  $('aiProtocol').addEventListener('change', (e) => {
    draft.protocol = e.target.value;
  });

  // 测试连通性 / 清空当前配置
  $('testAiModel').addEventListener('click', handleTestModel);
  $('clearAiConfig').addEventListener('click', handleClearCurrentConfig);
}

async function init() {
  try {
    const { settings: s } = await chrome.storage.local.get('settings');
    settings = { ...DEFAULTS, ...(s || {}) };
    let needSave = false;
    if (!settings._migratedV100CustomApi) {
      if (!String(settings.aiApiKey || '').trim()) {
        settings.aiModel = '';
        settings.aiModels = [];
      }
      if (!settings.providerProfiles || typeof settings.providerProfiles !== 'object') {
        settings.providerProfiles = {};
      }
      settings.aiProtocol = SKJ_AI.resolveProtocol(
        settings.aiProvider,
        settings.aiProtocol,
        settings.aiBaseUrl
      );
      settings.aiVisionModel = '';
      settings.autoCaptcha = false;
      delete settings.openaiApiKey;
      delete settings.tavilyApiKey;
      delete settings.tavilyEnabled;
      settings._migratedV100CustomApi = true;
      needSave = true;
    }

    // 确保当前有效配置同步保存在 providerProfiles 中
    if (hasActiveConfig()) {
      if (!settings.providerProfiles || typeof settings.providerProfiles !== 'object') {
        settings.providerProfiles = {};
      }
      if (!settings.providerProfiles[settings.aiProvider]) {
        settings.providerProfiles[settings.aiProvider] = {
          provider: settings.aiProvider,
          protocol: settings.aiProtocol,
          baseUrl: settings.aiBaseUrl,
          apiKey: settings.aiApiKey,
          model: settings.aiModel,
          models: Array.isArray(settings.aiModels) ? settings.aiModels : [],
        };
        needSave = true;
      }
    }

    if (needSave) {
      chrome.storage.local.set({ settings });
    }
  } catch (e) {}

  // 初始化表单草稿为当前生效服务商
  const activeProvider = SKJ_AI.PROVIDER_MAP[settings.aiProvider] ? settings.aiProvider : 'siliconflow';
  loadDraftForProvider(activeProvider);
  if (!draft.apiKey && settings.aiProvider === activeProvider && settings.aiApiKey) {
    draft.apiKey = settings.aiApiKey;
    draft.baseUrl = settings.aiBaseUrl || SKJ_AI.getProvider(activeProvider).defaultBaseUrl;
    draft.protocol = settings.aiProtocol || SKJ_AI.getProvider(activeProvider).protocol;
    draft.models = Array.isArray(settings.aiModels) ? settings.aiModels : [];
    draft.model = settings.aiModel || '';
  }

  renderAiCard();
  renderSwitches();
  bindAiEvents();
  await loadStats();
  await refreshStatus();

  for (const key of [...CHECKBOX_FIELDS, 'speed']) {
    const el = $(key);
    if (!el) continue;
    el.addEventListener('change', persistSwitches);
  }

  $('scan').addEventListener('click', async () => {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs && tabs[0];
      if (tab && tab.id) await chrome.tabs.sendMessage(tab.id, { type: 'ZHS_SCAN_NOW' });
    } catch (e) {}
    await refreshStatus();
  });

  $('reset').addEventListener('click', async () => {
    try {
      await chrome.storage.local.set({ stats: { ...EMPTY_STATS, since: Date.now() } });
    } catch (e) {}
    renderStats(EMPTY_STATS);
  });

  refreshTimer = setInterval(refreshStatus, 1500);
  window.addEventListener('unload', () => clearInterval(refreshTimer));
}

init();
