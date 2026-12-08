/************************************************************************
 *  Module: app.js                                                      *
 *  Description: Company-wide survey v2 pages (intro, sections,       *
 *               closed page), anonymous, B1 skip, draft, one JSON POST *
 *  Pipeline: questions.json + config.js + logic.js -> Code.gs doPost   *
 ************************************************************************/
(function () {
  "use strict";
  var CFG = window.SURVEY_CONFIG || {};
  var L = window.SurveyLogic;
  var app = document.getElementById("app");
  var Q = null;
  var state = {page: 0, answers: {}, other: {}};
  var draftKey = "";
  var doneKey = "";

  // ---- small DOM helper: text is always set with textContent (no HTML injection)
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") node.textContent = attrs[k];
      else if (k === "class") node.className = attrs[k];
      else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] === true) node.setAttribute(k, "");
      else if (attrs[k] !== false && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  function store(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* private mode: drafts are simply not kept */ }
  }
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }
  function saveDraft() { store(draftKey, state); }

  function pageCount() { return Q.sections.length + 1; }  // intro + sections

  function setHeader() {
    var total = Q.sections.length;
    var cur = state.page;
    document.getElementById("step").textContent = cur === 0 ? "약 " + Math.ceil(Q.estimated_minutes) + "분" : cur + " / " + total;
    document.getElementById("progress-fill").style.width = (100 * cur / total) + "%";
  }

  // ---- question widgets
  function choiceList(item, multi) {
    var name = "q-" + item.id;
    var current = state.answers[item.id];
    var box = el("div", {class: "opts" + (item.options.length > 5 ? " two" : "")});
    item.options.forEach(function (opt) {
      var checked = multi ? (current || []).indexOf(opt) >= 0 : current === opt;
      var input = el("input", {type: multi ? "checkbox" : "radio", name: name, value: opt, checked: checked,
        onchange: function (ev) { onChoice(item, multi, box, ev.target); }});
      box.appendChild(el("label", {class: "opt"}, [input, el("span", {text: opt})]));
    });
    if (multi) limitChecks(item, box);
    if (multi && item.other_option) return el("div", {}, [box, otherBox(item, box)]);
    return box;
  }

  // "기타(직접 입력)": a text box under the options, shown only while that option is picked.
  function otherBox(item, box) {
    var max = item.other_max || 196;
    var counter = el("div", {class: "count"});
    var input = el("input", {type: "text", maxlength: max, class: "other-input", "aria-label": item.id + " 기타 내용",
      placeholder: "기타 내용을 적어 주세요", oninput: function () {
        if (input.value.length > max) input.value = input.value.slice(0, max);  // script/IME input can skip maxlength
        state.other[item.id] = input.value; counter.textContent = input.value.length + " / " + max;
        if (input.value.trim()) clearMissing(item.id);
        saveDraft();
      }});
    input.value = state.other[item.id] || "";
    counter.textContent = input.value.length + " / " + max;
    var wrap = el("div", {class: "other-wrap", id: "other-" + item.id}, [input, counter]);
    wrap.hidden = (state.answers[item.id] || []).indexOf(item.other_option) < 0;
    return wrap;
  }

  function isSkipped(id) { return !!L.skippedIds(state.answers, Q.skip)[id]; }

  // Hide skipped cards, drop their answers, and show the skip note under the deciding item.
  function applySkip() {
    var skipped = L.skippedIds(state.answers, Q.skip);
    Object.keys(skipped).forEach(function (id) { delete state.answers[id]; delete state.other[id]; });
    (Q.skip || []).forEach(function (rule) {
      rule.targets.forEach(function (id) {
        var c = document.getElementById("card-" + id);
        if (c) { c.hidden = !!skipped[id]; if (skipped[id]) resetCard(c); }
      });
      var note = document.getElementById("skip-" + rule.item);
      if (note) note.hidden = state.answers[rule.item] !== rule.option;
    });
  }
  function resetCard(c) {
    c.classList.remove("missing");
    [].slice.call(c.querySelectorAll("input")).forEach(function (i) {
      if (i.type === "text") i.value = ""; else { i.checked = false; i.disabled = false; }
    });
    var wrap = c.querySelector(".other-wrap");
    if (wrap) wrap.hidden = true;
  }

  function onChoice(item, multi, box, changed) {
    if (multi && item.exclusive && changed && changed.checked) {
      // The exclusive option ("어려운 점 없다") clears the others, and any other pick clears it.
      [].slice.call(box.querySelectorAll("input")).forEach(function (i) {
        if (i !== changed && (changed.value === item.exclusive || i.value === item.exclusive)) i.checked = false;
      });
    }
    var picked = [].slice.call(box.querySelectorAll("input:checked")).map(function (i) { return i.value; });
    state.answers[item.id] = multi ? picked : picked[0];
    if (multi) limitChecks(item, box);
    if (multi && item.other_option) {
      var wrap = document.getElementById("other-" + item.id);
      var on = picked.indexOf(item.other_option) >= 0;
      if (wrap) { wrap.hidden = !on; if (on && changed && changed.value === item.other_option) wrap.querySelector("input").focus(); }
    }
    if (isAnswered(item)) clearMissing(item.id);
    applySkip();
    saveDraft();
  }

  function limitChecks(item, box) {
    if (!item.max_select) return;
    var inputs = [].slice.call(box.querySelectorAll("input"));
    var full = inputs.filter(function (i) { return i.checked; }).length >= item.max_select;
    // The exclusive option stays clickable when the limit is reached: picking it clears the others.
    inputs.forEach(function (i) { i.disabled = full && !i.checked && i.value !== item.exclusive; });
  }

  function chipRow(item, cls) {
    var row = el("div", {class: cls, role: "radiogroup"});
    item.options.forEach(function (opt) {
      var input = el("input", {type: "radio", name: "q-" + item.id, value: opt, checked: state.answers[item.id] === opt,
        "aria-label": opt, onchange: function () {
          state.answers[item.id] = opt; clearMissing(item.id); saveDraft();
        }});
      row.appendChild(el("label", {class: "chip"}, [input, el("span", {text: opt})]));
    });
    return row;
  }

  function textBox(item) {
    var max = Q.max_text_chars;
    var counter = el("div", {class: "count"});
    var area = el("textarea", {maxlength: max, rows: 4, oninput: function () {
      state.answers[item.id] = area.value; counter.textContent = area.value.length + " / " + max;
      if (area.value.trim()) clearMissing(item.id);
      saveDraft();
    }});
    area.value = state.answers[item.id] || "";
    counter.textContent = area.value.length + " / " + max;
    return el("div", {}, [area, counter]);
  }

  function card(item) {
    var head = el("p", {class: "qtext"}, [el("span", {class: "qid", text: item.id}),
      document.createTextNode(item.text), item.required ? el("span", {class: "req", text: "*"}) : null]);
    var body;
    if (item.type === "single") body = choiceList(item, false);
    else if (item.type === "multi") body = choiceList(item, true);
    else if (item.type === "grid") body = chipRow(item, "chips");
    else if (item.type === "scale") body = chipRow(item, "scale");
    else body = textBox(item);
    var msg = item.type === "multi" ? "하나 이상 골라 주세요." : (item.type === "text" ? "적어 주세요." : "하나를 골라 주세요.");
    var skipRule = (Q.skip || []).filter(function (r) { return r.item === item.id; })[0];
    var skipNote = skipRule ? el("p", {class: "notice skip", id: "skip-" + item.id, text: skipRule.note}) : null;
    var node = el("section", {class: "card", id: "card-" + item.id}, [
      head, item.note ? el("p", {class: "note", text: item.note}) : null,
      item.scale_note ? el("p", {class: "note", text: item.scale_note}) : null,
      body, el("p", {class: "err", text: msg, "data-msg": msg}), skipNote]);
    node.hidden = isSkipped(item.id);
    if (skipNote) skipNote.hidden = state.answers[item.id] !== skipRule.option;
    return node;
  }

  // ---- required check
  function isAnswered(item) {
    var v = state.answers[item.id];
    if (item.type === "multi") return Array.isArray(v) && v.length > 0 && !otherMissing(item);
    return typeof v === "string" && v.trim() !== "";
  }
  function otherMissing(item) {
    var v = state.answers[item.id] || [];
    return !!item.other_option && v.indexOf(item.other_option) >= 0 && !(state.other[item.id] || "").trim();
  }
  function clearMissing(id) {
    var c = document.getElementById("card-" + id);
    if (c) c.classList.remove("missing");
  }
  function checkSection(sec) {
    var first = null;
    sec.items.forEach(function (item) {
      var miss = item.required && !isSkipped(item.id) && !isAnswered(item);
      var c = document.getElementById("card-" + item.id);
      var err = c.querySelector(".err");
      err.textContent = otherMissing(item) ? "'기타(직접 입력)'를 골랐으면 내용을 적어 주세요." : err.getAttribute("data-msg");
      c.classList.toggle("missing", miss);
      if (miss && !first) first = item;
    });
    if (first) document.getElementById("card-" + first.id).scrollIntoView({behavior: "smooth", block: "center"});
    return !first;
  }

  // ---- pages
  function nav(buttons) {
    return el("nav", {class: "nav"}, [el("div", {class: "nav-inner"}, buttons)]);
  }

  function renderIntro() {
    var kids = [el("h1", {text: Q.title})];
    if (load(doneKey)) {
      kids.push(el("div", {class: "notice", text: "이 브라우저에서 이미 제출하셨습니다. 다시 낼 필요는 없습니다. " +
        "다른 사람이 이 기기로 답하는 경우에만 계속하세요."}));
    }
    var intro = el("div", {class: "intro"});
    Q.intro.forEach(function (t) { intro.appendChild(el("p", {text: t})); });
    intro.appendChild(el("p", {text: "소요 시간: 약 " + Math.ceil(Q.estimated_minutes) + "분, " + Q.sections.length + "개 절입니다."}));
    kids.push(el("div", {class: "card"}, [intro]));
    kids.push(draftCard());
    if (CFG.example) kids.push(el("div", {class: "notice warn", text: "시험용 화면입니다(예시 응답으로 저장되고 집계에서 빠집니다)."}));
    kids.push(nav([el("button", {class: "primary", text: "시작하기", onclick: function () { go(1); }})]));
    return kids;
  }

  // Shared/office PCs: the draft stays in localStorage until submit or this button.
  function draftCard() {
    var msg = el("p", {class: "small", id: "draft-msg"});
    var clear = el("button", {type: "button", id: "clear-draft", text: "임시 저장 지우기", onclick: function () {
      store(draftKey, null);
      state = {page: 0, answers: {}, other: {}};
      go(0);
      store(draftKey, null);  // go() re-saves an empty draft; remove that too
      document.getElementById("draft-msg").textContent = "이 기기에 저장된 답을 지웠습니다.";
    }});
    return el("section", {class: "card"}, [el("p", {class: "note", text: Q.texts.draft_note}), clear, msg]);
  }

  function renderSection(sec) {
    var kids = [el("h2", {text: sec.title})];
    if (sec.note) kids.push(el("p", {class: "lead", text: sec.note}));
    if (sec.grid_question) kids.push(el("div", {class: "grid-head", text: sec.grid_question}));
    sec.items.forEach(function (item) { kids.push(card(item)); });
    var last = state.page === Q.sections.length;
    var next = el("button", {class: "primary", text: last ? "제출하기" : "다음", onclick: function () {
      if (!checkSection(sec)) return;
      if (last) submit(next); else go(state.page + 1);
    }});
    kids.push(el("p", {id: "submit-msg", class: "small"}));
    kids.push(nav([el("button", {text: "이전", onclick: function () { go(state.page - 1); }}), next]));
    return kids;
  }

  function renderDone() {
    document.getElementById("step").textContent = "완료";
    document.getElementById("progress-fill").style.width = "100%";
    app.replaceChildren(el("div", {class: "done"}, [
      el("h1", {text: "제출되었습니다. 고맙습니다."}),
      el("p", {class: "lead", text: Q.texts.done})]));
  }

  // Outside 12-24 00:00 ~ 01-09 24:00 (KST) real visitors see only this page; test mode (example) skips it.
  function renderClosed(when) {
    document.getElementById("step").textContent = "";
    app.replaceChildren(el("div", {class: "done closed", id: "closed"}, [
      el("h1", {text: Q.window.closed_title}),
      el("p", {class: "lead", text: "수집 기간: " + Q.window.label}),
      el("p", {class: "small", text: when === "before" ? "기간이 되면 이 주소에서 답할 수 있습니다." : "수집이 끝났습니다. 참여해 주셔서 고맙습니다."})]));
  }

  function go(page) {
    state.page = Math.max(0, Math.min(page, pageCount() - 1));
    saveDraft();
    setHeader();
    var kids = state.page === 0 ? renderIntro() : renderSection(Q.sections[state.page - 1]);
    app.replaceChildren.apply(app, kids);
    window.scrollTo(0, 0);
  }

  // ---- submit: text/plain keeps it a CORS "simple request" (no preflight to Apps Script);
  // credentials "omit" sends no Google cookies with the answers.
  function payload() { return L.buildPayload(Q, state, CFG.example === true); }

  function submit(button) {
    var msg = document.getElementById("submit-msg");
    if (!CFG.endpoint) { msg.textContent = "수집 주소가 아직 설정되지 않았습니다(config.js). 관리자에게 알려 주세요."; return; }
    button.disabled = true;
    msg.textContent = "보내는 중…";
    fetch(CFG.endpoint, {method: "POST", credentials: "omit", headers: {"Content-Type": "text/plain;charset=utf-8"},
      body: JSON.stringify(payload())})
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.error === "closed") { renderClosed(L.windowState(new Date(), Q.window)); return; }
        if (!res || res.ok !== true) throw new Error((res && res.error) || "응답 오류");
        store(doneKey, {at: new Date().toISOString()});
        store(draftKey, null);
        renderDone();
      })
      .catch(function (err) {
        button.disabled = false;
        msg.textContent = "보내지 못했습니다(" + err.message + "). 답은 이 기기에 남아 있으니 잠시 뒤 다시 눌러 주세요.";
      });
  }

  function start(questions) {
    Q = questions;
    var prefix = CFG.storagePrefix || "survey-v2";
    draftKey = prefix + "-draft-" + Q.version;
    doneKey = prefix + "-done";
    var draft = load(draftKey);
    if (draft && draft.answers) state = {page: draft.page || 0, answers: draft.answers, other: draft.other || {}};
    document.title = Q.title;
    // CFG.now exists only in the local test server's config.js (to show the closed page); never in site/config.js.
    var when = L.windowState(CFG.now ? new Date(CFG.now) : new Date(), Q.window);
    if (when !== "open" && CFG.example !== true) { renderClosed(when); return; }
    go(state.page);
  }

  fetch("questions.json", {cache: "no-cache"})
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(start)
    .catch(function (err) {
      app.replaceChildren(el("p", {class: "notice warn", text: "설문을 불러오지 못했습니다(" + err.message + "). 새로고침해 주세요."}));
    });
})();
