/**
 * API 密钥辅助模块（自定义大模型密钥 + 内置免费 TinyFish 联网检索）
 * 说明：
 *  - 已彻底移除内置大模型（硅基流动等）共享密钥，答题大模型必须由用户在扩展弹窗中自行填写 API Key 并选择模型。
 *  - 保留 TinyFish 免费联网检索密钥（Base64 编码），开箱即用无需用户额外配置。
 */
(function (root) {
  'use strict';

  // TinyFish 联网检索 API Key（Base64 编码，免费联网检索增强）
  const SEARCH_KEY_B64 = 'c2stdGlueWZpc2gtMnFmNFVtcWdSLTdfRGhULU9ZZDFiTmM1SjlmcFFPTUk=';

  function decodeB64(b64) {
    const raw = String(b64 || '').trim();
    if (!raw) return '';
    try {
      return atob(raw).trim();
    } catch (e) {
      return '';
    }
  }

  function encodeB64(plain) {
    const raw = String(plain || '').trim();
    if (!raw) return '';
    try {
      return btoa(raw);
    } catch (e) {
      return '';
    }
  }

  root.SKJ_KEYS = {
    getDefaultSearchKey() {
      return decodeB64(SEARCH_KEY_B64);
    },
    getDefaultAiKey() {
      return '';
    },
    hasDefaultSearchKey() {
      return Boolean(decodeB64(SEARCH_KEY_B64));
    },
    hasDefaultAiKey() {
      return false;
    },
    resolveSearchKey(customKey) {
      const k = String(customKey || '').trim();
      return k || decodeB64(SEARCH_KEY_B64);
    },
    resolveAiKey(customKey) {
      return String(customKey || '').trim();
    },
    decodeB64,
    encodeB64,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
