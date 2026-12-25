/************************************************************************
 *  Module: logic.js                                                    *
 *  Description: Pure survey rules shared by the page and node tests:   *
 *               collection window, B1 skip, the POST body              *
 *  Pipeline: questions.json + answers -> here -> app.js / test/        *
 ************************************************************************/
(function (root) {
  "use strict";

  // "before" | "open" | "after"; end is exclusive (2026-12-18 00:00 KST = 12-17 24:00).
  function windowState(now, win) {
    var t = now.getTime();
    if (t < Date.parse(win.start)) return "before";
    if (t >= Date.parse(win.end)) return "after";
    return "open";
  }

  // {B2: true, …} for items skipped by the current answers (B1 '업무에 AI를 쓰지 않는다').
  function skippedIds(answers, rules) {
    var out = {};
    (rules || []).forEach(function (rule) {
      if (answers[rule.item] === rule.option) rule.targets.forEach(function (id) { out[id] = true; });
    });
    return out;
  }

  // Only {v, qver, mode, example, answers}: no name, time, browser or device information.
  function buildPayload(Q, state, example) {
    var skipped = skippedIds(state.answers, Q.skip);
    var answers = {};
    Q.ids.forEach(function (id) {
      if (skipped[id]) answers[id] = "";  // skipped items are sent and stored blank
      else if (state.answers[id] !== undefined) answers[id] = state.answers[id];
    });
    Q.sections.forEach(function (sec) { sec.items.forEach(function (item) {
      var v = answers[item.id];
      if (!item.other_option || !Array.isArray(v) || v.indexOf(item.other_option) < 0) return;
      // Stored as "보기1, 보기2, 기타: 입력글": the typed text always goes last.
      answers[item.id] = v.filter(function (o) { return o !== item.other_option; })
        .concat([item.other_prefix + ((state.other || {})[item.id] || "").trim().slice(0, item.other_max || 196)]);
    }); });
    return {v: 1, qver: Q.version, mode: "anonymous", example: example === true, answers: answers};
  }

  root.SurveyLogic = {windowState: windowState, skippedIds: skippedIds, buildPayload: buildPayload};
})(typeof window !== "undefined" ? window : this);
