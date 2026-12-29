// ⚠️ 자동 생성 파일입니다. 직접 고치지 말고 'npm run build:gas'로 다시 만드세요.
// 물품 관리 API · 2026-12-29 16:55 (한국 시간) · 서버 버전 baf308c1
"use strict";
var LabApp = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // server/gas/entry.ts
  var entry_exports = {};
  __export(entry_exports, {
    authorize: () => authorize,
    clearCache: () => clearCache,
    dailyJobs: () => dailyJobs2,
    doGet: () => doGet,
    doPost: () => doPost,
    installTriggers: () => installTriggers,
    onEdit: () => onEdit,
    setup: () => setup
  });

  // server/src/version.ts
  var SERVER_VERSION = "baf308c1";

  // server/src/util.ts
  var AppError = class extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  };
  var fail = (code, message) => {
    throw new AppError(code, message);
  };
  var pad = (n) => String(n).padStart(2, "0");
  function kstIso(d) {
    const k = new Date(d.getTime() + 9 * 36e5);
    return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}T${pad(k.getUTCHours())}:${pad(
      k.getUTCMinutes()
    )}:${pad(k.getUTCSeconds())}+09:00`;
  }
  function kstDate(d) {
    return kstIso(d).slice(0, 10);
  }
  function deadlineEnd(date) {
    return /* @__PURE__ */ new Date(`${date.slice(0, 10)}T23:59:59+09:00`);
  }
  function addMonths(d, months) {
    const r = new Date(d.getTime());
    r.setUTCMonth(r.getUTCMonth() + months);
    return r;
  }
  var seq = 0;
  function newId(prefix) {
    seq = (seq + 1) % 1296;
    return `${prefix}_${Date.now().toString(36)}${seq.toString(36).padStart(2, "0")}${Math.random().toString(36).slice(2, 6)}`;
  }
  function randomToken() {
    let s2 = "";
    for (let i = 0; i < 4; i++) s2 += Math.random().toString(36).slice(2, 12);
    return s2;
  }
  function uniq(xs) {
    return Array.from(new Set(xs));
  }
  function num(v) {
    if (v === null || v === void 0 || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[,\s원₩]/g, ""));
    return Number.isFinite(n) ? n : null;
  }

  // server/src/types.ts
  var teamLeads = (t) => t ? Array.from(new Set([t.lead_user_id || "", t.lead2_user_id || ""].filter(Boolean))) : [];
  var DEFAULT_STORAGE_SETTINGS = {
    facility_no: { "20": "LML 22-75", "81": "LML 18-40", 시흥: "" },
    upcoming: { 시흥: "2027년 2월경" },
    facility_grade: "2등급",
    manager: "신영기",
    cell_host_options: ["Homo sapiens", "Mus musculus", "Cricetulus griseus", "기타"],
    cell_marker_options: ["없음", "Puromycin", "G418", "Blasticidin", "Hygromycin B", "Zeocin", "기타"],
    ecoli_host_options: ["Escherichia coli DH5α", "Escherichia coli TG1", "Escherichia coli BL21(DE3)", "Escherichia coli Stbl3", "기타"],
    ecoli_marker_options: ["Ampicillin", "Kanamycin", "Spectinomycin", "Chloramphenicol", "없음", "기타"]
  };
  var DEFAULT_SETTINGS = {
    freq_window_months: 6,
    freq_min_orders: 4,
    auto_next_round: true,
    deadline_reminder_email: false,
    deadline_pending_reminder: false,
    // 이메일은 고를 때만 (확인 창의 체크박스는 매번 꺼진 상태로 시작)
    email_defaults: {
      submit: false,
      approve: false,
      revise: false,
      reject: false,
      admin_return: false,
      head_change: false,
      ordered: false,
      received: false,
      storage: false,
      delegate: false,
      quote_review: false
    }
  };

  // server/src/domain/scope.ts
  function activeDelegations(db, today) {
    return db.all("approval_delegates").filter((d) => !d.revoked_at && d.starts_on <= today && today <= d.ends_on);
  }
  function ownScope(db, userId) {
    return {
      leadTeamIds: db.all("teams").filter((t) => t.active && teamLeads(t).includes(userId)).map((t) => t.id),
      managerSiteIds: db.all("sites").filter((s2) => s2.active && s2.manager_user_id === userId).map((s2) => s2.id),
      headSiteIds: db.all("sites").filter((s2) => s2.active && s2.head_user_id === userId).map((s2) => s2.id)
    };
  }
  function computeScope(db, user, now = /* @__PURE__ */ new Date()) {
    const roles = user.roles || [];
    const own2 = ownScope(db, user.id);
    const via = {};
    const lead = new Set(own2.leadTeamIds);
    const mgr = new Set(own2.managerSiteIds);
    const head = new Set(own2.headSiteIds);
    for (const d of activeDelegations(db, kstDate(now))) {
      if (d.delegate_id !== user.id || d.approver_id === user.id) continue;
      const o = ownScope(db, d.approver_id);
      o.leadTeamIds.forEach((t) => {
        if (!lead.has(t)) {
          lead.add(t);
          via[`lead:${t}`] = d.approver_id;
        }
      });
      o.managerSiteIds.forEach((s2) => {
        if (!mgr.has(s2)) {
          mgr.add(s2);
          via[`mgr:${s2}`] = d.approver_id;
        }
      });
      o.headSiteIds.forEach((s2) => {
        if (!head.has(s2)) {
          head.add(s2);
          via[`head:${s2}`] = d.approver_id;
        }
      });
    }
    return {
      siteAdmin: roles.includes("site_admin"),
      adminOfficer: roles.includes("admin_officer"),
      leadTeamIds: Array.from(lead),
      managerSiteIds: Array.from(mgr),
      headSiteIds: Array.from(head),
      via,
      workSiteId: user.work_site_id || ""
    };
  }
  function hasOwnApproval(db, userId) {
    const o = ownScope(db, userId);
    return o.leadTeamIds.length + o.managerSiteIds.length + o.headSiteIds.length > 0;
  }
  var isAdminish = (s2) => s2.siteAdmin || s2.adminOfficer;
  var hasApproval = (s2) => s2.leadTeamIds.length + s2.managerSiteIds.length + s2.headSiteIds.length > 0;

  // server/src/domain/refPrice.ts
  function buildLastPriceMap(items) {
    const m = /* @__PURE__ */ new Map();
    for (const it of items) {
      if (it.status !== "ordered" && it.status !== "received") continue;
      if (!it.cat_no_norm || it.unit_price === null || it.unit_price === void 0) continue;
      const prev = m.get(it.cat_no_norm);
      if (!prev || (it.ordered_at || "") > prev.at) m.set(it.cat_no_norm, { price: it.unit_price, at: it.ordered_at || "", vendor: it.vendor_name });
    }
    return m;
  }
  function refPriceOf(it, last) {
    if (it.unit_price !== null && it.unit_price !== void 0) return { price: it.unit_price, source: "admin" };
    const l = it.cat_no_norm ? last.get(it.cat_no_norm) : void 0;
    if (l) return { price: l.price, source: "last_order" };
    if (it.requester_quote_price !== null && it.requester_quote_price !== void 0) return { price: it.requester_quote_price, source: "requester" };
    if (it.approver_price !== null && it.approver_price !== void 0) return { price: it.approver_price, source: "approver" };
    return { price: null, source: "none" };
  }
  function withRef(items, last) {
    return items.map((it) => {
      const r = refPriceOf(it, last);
      return { ...it, ref_price: r.price, ref_source: r.source };
    });
  }

  // server/src/domain/catNorm.ts
  function catNorm(raw) {
    if (raw === null || raw === void 0) return "";
    let s2 = String(raw).trim().toUpperCase();
    s2 = s2.replace(/\.0+$/, "");
    s2 = s2.replace(/[\s\-‐‑–—_]/g, "");
    return s2;
  }

  // server/src/handlers/common.ts
  function getSettings(ctx) {
    const row = ctx.db.get("settings", "app");
    const v = (row == null ? void 0 : row.value) || {};
    return { ...DEFAULT_SETTINGS, ...v, email_defaults: { ...DEFAULT_SETTINGS.email_defaults, ...v.email_defaults || {} } };
  }
  function loadItem(ctx, id) {
    return ctx.db.get("order_items", id) || fail("not_found", "품목을 찾을 수 없습니다. 새로고침 후 다시 시도하세요.");
  }
  function loadItems(ctx, ids) {
    if (!Array.isArray(ids) || ids.length === 0) fail("bad_input", "선택한 품목이 없습니다.");
    return ids.map((id) => loadItem(ctx, id));
  }
  function patchItem(ctx, id, patch) {
    return ctx.db.update("order_items", id, { ...patch, updated_at: kstIso(ctx.now) });
  }
  function requireAdmin(ctx) {
    if (!isAdminish(ctx.scope)) fail("forbidden", "행정담당자 또는 사이트 관리자만 할 수 있습니다.");
  }
  function requireSiteAdmin(ctx) {
    if (!ctx.scope.siteAdmin) fail("forbidden", "사이트 관리자만 할 수 있습니다.");
  }
  function reasonOf(p, required = true) {
    var _a;
    const r = String((_a = p == null ? void 0 : p.reason) != null ? _a : "").trim();
    if (required && !r) fail("bad_input", "사유를 입력하세요.");
    return r.slice(0, 1e3);
  }
  function itemsWithRef(ctx, items) {
    return withRef(items, buildLastPriceMap(ctx.db.all("order_items")));
  }
  function stockMap(ctx) {
    const m = {};
    for (const r of ctx.db.all("inventory_items")) if (r.cat_no_norm) m[`${r.site_id}|${r.cat_no_norm}`] = (m[`${r.site_id}|${r.cat_no_norm}`] || 0) + r.quantity;
    return m;
  }
  var TEMPS = ["RT", "4C", "-20C", "-80C", "-196C", ""];
  var str = (v, max = 300) => String(v != null ? v : "").trim().slice(0, max);
  function cleanItemInput(ctx, p, partial2 = false) {
    var _a;
    const out = {};
    const has = (k) => !partial2 || k in p;
    if (has("kind")) {
      if (p.kind !== "common" && p.kind !== "personal") fail("bad_input", "구분(공용/개인)을 고르세요.");
      out.kind = p.kind;
    }
    if (has("site_id")) {
      const site = ctx.db.get("sites", str(p.site_id));
      if (!site || !site.active) fail("bad_input", "배송 사이트를 고르세요.");
      out.site_id = site.id;
      out.ship_label = site.ship_label;
    }
    if (has("team_id")) {
      const team = ctx.db.get("teams", str(p.team_id) || ctx.user.team_id);
      const kind = (_a = out.kind) != null ? _a : p.kind;
      if (!team && kind !== "common") fail("bad_input", "팀을 고르세요.");
      out.team_id = (team == null ? void 0 : team.id) || "";
    }
    if (has("product_name")) {
      out.product_name = str(p.product_name);
      if (!out.product_name) fail("bad_input", "품명을 입력하세요.");
    }
    if (has("quantity")) {
      const q = num(p.quantity);
      if (q === null || q <= 0) fail("bad_input", "수량은 0보다 커야 합니다.");
      out.quantity = q;
    }
    for (const k of ["product_group", "size", "brand", "exp_type", "project_tag"]) if (has(k)) out[k] = str(p[k]);
    if (has("note")) out.note = str(p.note, 1e3);
    if (has("exp_name")) out.exp_name = str(p.exp_name, 300);
    if (has("exp_purpose")) out.exp_purpose = str(p.exp_purpose, 500);
    if (has("cat_no")) {
      out.cat_no = str(p.cat_no);
      out.cat_no_norm = catNorm(out.cat_no);
    }
    if (has("storage_temp")) out.storage_temp = TEMPS.includes(p.storage_temp) ? p.storage_temp : "";
    if (has("requester_quote_price")) out.requester_quote_price = num(p.requester_quote_price);
    if (has("inventory_ack")) out.inventory_ack = !!p.inventory_ack;
    return out;
  }
  function nextItemNo(ctx, roundId) {
    var _a;
    const round = roundId ? ctx.db.get("order_rounds", roundId) : void 0;
    let prefix = "N";
    if (round) {
      const n = ((_a = /(\d+)\s*차/.exec(round.name)) == null ? void 0 : _a[1]) || "1";
      prefix = `${round.deadline_at.slice(2, 4)}${round.deadline_at.slice(5, 7)}-${n}`;
    }
    let max = 0;
    for (const it of ctx.db.all("order_items")) {
      if (it.round_id !== roundId || !it.item_no) continue;
      const m = /-(\d+)$/.exec(it.item_no);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `${prefix}-${String(max + 1).padStart(2, "0")}`;
  }

  // server/src/domain/notify.ts
  function activeUsers(ctx, ids) {
    const set = new Set(ids);
    return ctx.db.all("users").filter((u) => set.has(u.id) && u.active);
  }
  function itemLine(it) {
    return `${it.product_name}${it.cat_no ? ` (${it.cat_no})` : ""} × ${it.quantity}`;
  }
  function logEmail(ctx, count) {
    const id = kstDate(ctx.now);
    const row = ctx.db.get("email_log", id);
    if (row) ctx.db.update("email_log", id, { count: (row.count || 0) + count });
    else ctx.db.insert("email_log", { id, count });
  }
  function emailQuota(ctx) {
    try {
      return ctx.mailer.quota();
    } catch {
      return 0;
    }
  }
  function deliver(ctx, notices, email) {
    const byUser = /* @__PURE__ */ new Map();
    for (const n of notices) {
      for (const uid of uniq(n.userIds)) {
        if (!uid || uid === ctx.user.id) continue;
        const key = `${uid}|${n.kind}`;
        const cur = byUser.get(key);
        if (cur) {
          cur.lines.push(...n.lines);
          cur.n++;
          cur.itemId = void 0;
          if (n.itemId) cur.ids.push(n.itemId);
        } else byUser.set(key, { kind: n.kind, title: n.title, lines: [...n.lines], itemId: n.itemId, ids: n.itemId ? [n.itemId] : [], n: 1 });
      }
    }
    const at = kstIso(ctx.now);
    let inboxCount = 0;
    const mails = [];
    byUser.forEach((v, key) => {
      const uid = key.split("|")[0];
      const title = v.n > 1 ? `${v.title} (${v.n}건)` : v.title;
      const body = v.lines.join("\n");
      ctx.db.insert("inbox", { id: newId("ibx"), user_id: uid, kind: v.kind, title, body, item_id: v.itemId || "", item_ids: v.ids.join(","), created_at: at, read: false });
      inboxCount++;
      if (email) {
        const u = ctx.db.get("users", uid);
        if ((u == null ? void 0 : u.active) && u.email) mails.push({ to: u.email, subject: `[물품 관리] ${title}`, body: `${body}

${ctx.appUrl}

— ${ctx.user.name}` });
      }
    });
    if (email && mails.length) {
      if (emailQuota(ctx) < mails.length) fail("quota", `오늘 남은 이메일 한도가 부족합니다. 이메일 없이 다시 시도하세요.`);
      for (const m of mails) ctx.mailer.send({ to: [m.to], subject: m.subject, body: m.body });
      logEmail(ctx, mails.length);
    }
    return { inbox: inboxCount, emailed: email ? mails.length : 0 };
  }
  function broadcast(ctx, userIds, kind, subject, body, email) {
    const users = activeUsers(ctx, uniq(userIds));
    const at = kstIso(ctx.now);
    for (const u of users) ctx.db.insert("inbox", { id: newId("ibx"), user_id: u.id, kind, title: subject, body, item_id: "", created_at: at, read: false });
    if (email) {
      const emails = uniq(users.map((u) => u.email.toLowerCase()).filter(Boolean));
      if (emails.length) {
        if (emailQuota(ctx) < emails.length) fail("quota", `오늘 남은 이메일 한도(${emailQuota(ctx)}명)가 받는 사람 수(${emails.length}명)보다 적습니다.`);
        for (let i = 0; i < emails.length; i += 50) ctx.mailer.send({ bcc: emails.slice(i, i + 50), subject: `[물품 관리] ${subject}`, body: `${body}

${ctx.appUrl}` });
        logEmail(ctx, emails.length);
      }
    }
    return users.length;
  }

  // server/src/schema.ts
  var SCHEMA = {
    users: {
      id: "s",
      name: "s",
      email: "s",
      roles: "j",
      team_id: "s",
      work_site_id: "s",
      enrollment: "s",
      active: "b",
      registered_by: "s",
      registered_at: "s",
      last_login_at: "s",
      deleted_at: "s"
    },
    teams: { id: "s", name: "s", lead_user_id: "s", active: "b", sort_order: "n", lead2_user_id: "s", monthly_budget: "n" },
    sites: { id: "s", name: "s", manager_user_id: "s", head_user_id: "s", ship_label: "s", hint: "s", active: "b", sort_order: "n", monthly_budget: "n" },
    storage_places: { id: "s", site_id: "s", name: "s", temp: "s", sort_order: "n" },
    order_rounds: { id: "s", name: "s", deadline_at: "s", status: "s" },
    order_items: {
      id: "s",
      round_id: "s",
      kind: "s",
      site_id: "s",
      team_id: "s",
      requester_id: "s",
      requested_at: "s",
      created_at: "s",
      product_group: "s",
      product_name: "s",
      cat_no: "s",
      cat_no_norm: "s",
      size: "s",
      quantity: "n",
      requested_quantity: "n",
      brand: "s",
      ship_label: "s",
      exp_type: "s",
      project_tag: "s",
      storage_temp: "s",
      note: "s",
      requester_quote_price: "n",
      approver_price: "n",
      ref_price: "n",
      ref_source: "s",
      status: "s",
      revision_from: "s",
      revision_to: "s",
      approver_id: "s",
      approver_role: "s",
      decided_at: "s",
      decision_reason: "s",
      head_action: "s",
      head_user_id: "s",
      head_reason: "s",
      head_at: "s",
      head_from_qty: "n",
      admin_return_mode: "s",
      admin_return_reason: "s",
      admin_returned_at: "s",
      inventory_ack: "b",
      vendor_name: "s",
      vendor_col: "n",
      unit_price: "n",
      amount: "n",
      lead_time: "s",
      ordered_at: "s",
      received_qty: "n",
      received_at: "s",
      receiver_id: "s",
      inventory_item_id: "s",
      issue_flag: "s",
      updated_at: "s",
      item_no: "s",
      receive_closed: "b",
      expected_on: "s",
      acted_for: "s",
      vendor_manual: "b",
      qr_state: "s",
      qr_amount: "n",
      qr_at: "s",
      qr_by: "s",
      qr_note: "s",
      qr_from_qty: "n",
      exp_name: "s",
      exp_purpose: "s",
      receipt_photo: "s"
    },
    quotes: { id: "s", item_id: "s", column_no: "n", unit_price: "n", note: "s", lead_days: "n", source: "s", import_file: "s", updated_by: "s", updated_at: "s" },
    round_vendor_columns: { id: "s", round_id: "s", column_no: "n", vendor_name: "s" },
    vendor_names: { id: "s", name: "s", contact_person: "s", phone: "s", email: "s", prefill_next_round: "b", active: "b" },
    inventory_items: {
      id: "s",
      site_id: "s",
      category: "s",
      product_name: "s",
      brand: "s",
      cat_no: "s",
      cat_no_norm: "s",
      size: "s",
      storage_temp: "s",
      quantity: "n",
      storage_place_id: "s",
      location2: "s",
      location3: "s",
      exp_category: "s",
      last_received_at: "s",
      source_item_id: "s",
      zero_since: "s",
      min_qty: "n",
      low_at: "s",
      low_by: "s"
    },
    inventory_usages: { id: "s", inventory_item_id: "s", user_id: "s", quantity: "n", used_at: "s", undone_at: "s" },
    comments: { id: "s", item_id: "s", user_id: "s", body: "s", created_at: "s" },
    audit_logs: { id: "s", entity: "s", entity_id: "s", action: "s", from: "s", to: "s", user_id: "s", at: "s", reason: "s" },
    options: { id: "s", type: "s", label: "s", sort_order: "n", active: "b" },
    settings: { id: "s", value: "j" },
    notifications: { id: "s", sender_id: "s", subject: "s", body: "s", groups: "j", user_ids: "j", recipient_count: "n", emailed: "b", sent_at: "s" },
    inbox: { id: "s", user_id: "s", kind: "s", title: "s", body: "s", item_id: "s", created_at: "s", read: "b", item_ids: "s" },
    email_log: { id: "s", count: "n" },
    // 예전 주문 목록에서 가져온 품목 (주문 요청 품목명 자동완성용 · 품목마다 가장 최근 주문 한 줄)
    past_items: { id: "s", product_name: "s", cat_no: "s", cat_no_norm: "s", storage_temp: "s", ordered_at: "s", source: "s", brand: "s", size: "s", product_group: "s", exp_type: "s", orderers: "s", order_dates: "s" },
    approval_delegates: { id: "s", approver_id: "s", delegate_id: "s", starts_on: "s", ends_on: "s", note: "s", created_by: "s", created_at: "s", revoked_at: "s" },
    quick_reasons: { id: "s", scope: "s", label: "s", sort_order: "n", active: "b" },
    stock_audits: { id: "s", site_id: "s", user_id: "s", at: "s", checked_count: "n", changed_count: "n" },
    stock_audit_lines: { id: "s", audit_id: "s", inventory_item_id: "s", qty_before: "n", qty_after: "n" },
    // ── 보관 관리 (스펙 3 / 3) ──
    storage_tanks: { id: "s", building: "s", name: "s", layout: "s", racks: "j", units_per_rack: "n", positions: "n", box_overrides: "j", active: "b", sort_order: "n" },
    storage_requests: {
      id: "s",
      target: "s",
      action: "s",
      status: "s",
      requester_id: "s",
      requested_at: "s",
      payload: "j",
      lot_id: "s",
      stock_id: "s",
      places: "j",
      vial_ids: "j",
      quantity: "n",
      decided_by: "s",
      decided_at: "s",
      reject_reason: "s",
      canceled_at: "s"
    },
    cell_lots: {
      id: "s",
      put_in_date: "s",
      name: "s",
      passage: "s",
      selection_marker: "s",
      host: "s",
      insert_gene: "s",
      donor: "s",
      stable: "b",
      source: "s",
      maker: "s",
      building: "s",
      note: "s",
      created_by: "s",
      migrated: "b"
    },
    cell_vials: { id: "s", lot_id: "s", tank_id: "s", rack: "n", box: "n", position: "n", put_log_id: "s", take_log_id: "s" },
    cell_logs: {
      id: "s",
      request_id: "s",
      created_at: "s",
      user_id: "s",
      approved_by: "s",
      approved_at: "s",
      action: "s",
      lot_id: "s",
      name: "s",
      passage: "s",
      selection_marker: "s",
      host: "s",
      insert_gene: "s",
      donor: "s",
      note: "s",
      places: "j",
      count: "n"
    },
    ecoli_stocks: {
      id: "s",
      date: "s",
      name: "s",
      host: "s",
      insert_gene: "s",
      donor: "s",
      selection_marker: "s",
      site_id: "s",
      place_detail: "s",
      quantity: "n",
      maker: "s",
      maker_user_id: "s",
      migrated_kind: "s",
      note: "s",
      created_by: "s"
    },
    ecoli_logs: {
      id: "s",
      stock_id: "s",
      request_id: "s",
      action: "s",
      created_at: "s",
      user_id: "s",
      approved_by: "s",
      approved_at: "s",
      name: "s",
      host: "s",
      insert_gene: "s",
      donor: "s",
      selection_marker: "s",
      site_id: "s",
      place_detail: "s",
      quantity: "n",
      note: "s"
    }
  };
  var TABLES = Object.keys(SCHEMA);
  function columnsOf(t) {
    return Object.keys(SCHEMA[t]);
  }

  // server/src/db.ts
  function decodeCell(type, v) {
    const s2 = v === null || v === void 0 ? "" : String(v);
    switch (type) {
      case "n":
        if (s2.trim() === "") return null;
        return Number.isFinite(Number(s2)) ? Number(s2) : null;
      case "b":
        return s2 === "TRUE" || s2 === "true" || s2 === "1";
      case "j":
        if (!s2) return null;
        try {
          return JSON.parse(s2);
        } catch {
          return null;
        }
      default:
        return s2;
    }
  }
  function encodeCell(type, v) {
    if (v === null || v === void 0) return "";
    switch (type) {
      case "n":
        return String(v);
      case "b":
        return v ? "TRUE" : "FALSE";
      case "j":
        return JSON.stringify(v);
      default:
        return String(v);
    }
  }
  function decodeRow(t, cells) {
    const cols = SCHEMA[t];
    const out = {};
    Object.keys(cols).forEach((c, i) => out[c] = decodeCell(cols[c], cells[i]));
    return out;
  }
  function encodeRow(t, row) {
    const cols = SCHEMA[t];
    const r = row;
    return Object.keys(cols).map((c) => encodeCell(cols[c], r[c]));
  }
  function normalizeRow(t, row) {
    return decodeRow(t, encodeRow(t, row));
  }

  // server/src/domain/rounds.ts
  function openRoundsByDeadline(rounds) {
    return rounds.filter((r) => r.status === "open" && r.deadline_at).sort((a, b) => a.deadline_at.localeCompare(b.deadline_at));
  }
  function assignRound(rounds, at) {
    const r = openRoundsByDeadline(rounds).find((x) => deadlineEnd(x.deadline_at).getTime() >= at.getTime());
    return r ? r.id : "";
  }
  function currentRound(rounds, at) {
    return openRoundsByDeadline(rounds).find((x) => deadlineEnd(x.deadline_at).getTime() >= at.getTime());
  }
  function dday(deadline, at) {
    const today = /* @__PURE__ */ new Date(new Date(at.getTime() + 9 * 36e5).toISOString().slice(0, 10) + "T00:00:00Z");
    const d = /* @__PURE__ */ new Date(deadline.slice(0, 10) + "T00:00:00Z");
    return Math.round((d.getTime() - today.getTime()) / 864e5);
  }

  // server/src/domain/transitions.ts
  var STATUS_LABEL = {
    cart: "담아 둠",
    pending: "승인 대기",
    revision_requested: "수정 요청",
    rejected: "반려",
    canceled: "취소됨",
    quote_wait: "견적 대기",
    quoting: "견적 비교 중",
    ordered: "주문 완료",
    received: "입고 완료"
  };
  var ALLOWED = {
    cart: ["pending"],
    pending: ["quote_wait", "revision_requested", "rejected", "canceled"],
    revision_requested: ["pending", "quote_wait", "revision_requested", "rejected", "canceled"],
    quote_wait: ["quoting", "ordered", "revision_requested", "rejected", "quote_wait"],
    quoting: ["quote_wait", "ordered", "revision_requested", "rejected", "quoting"],
    ordered: ["received", "ordered"],
    received: ["ordered"],
    rejected: [],
    canceled: []
  };
  function canMove(from, to) {
    var _a, _b;
    return (_b = (_a = ALLOWED[from]) == null ? void 0 : _a.includes(to)) != null ? _b : false;
  }
  function assertMove(from, to, what = "이 품목") {
    if (!canMove(from, to)) fail("bad_state", `${what}은(는) 지금 상태(${STATUS_LABEL[from]})에서 ${STATUS_LABEL[to]}(으)로 바꿀 수 없습니다.`);
  }

  // server/src/domain/audit.ts
  function audit(ctx, entity, entityId, action, from = "", to = "", reason = "") {
    ctx.db.insert("audit_logs", {
      id: newId("log"),
      entity,
      entity_id: entityId,
      action,
      from,
      to,
      user_id: ctx.user.id,
      at: kstIso(ctx.now),
      reason
    });
  }

  // server/src/domain/pack.ts
  function pack(rows) {
    const c = rows.length ? Object.keys(rows[0]) : [];
    return { c, r: rows.map((x) => c.map((k) => x[k])) };
  }

  // server/src/domain/storage.ts
  var BUILDINGS = ["20", "81", "시흥"];
  var buildingLabel = (b) => b === "시흥" ? "시흥" : `${b}동`;
  function capacity(t, rack, box) {
    const o = (t.box_overrides || []).find((x) => x.rack === rack && x.box === box);
    return o ? o.positions : t.positions;
  }
  var unitWord = (t) => t.layout === "cane" ? "Cane" : "Box";
  function placeLabel(t, rack, box, pos) {
    return t.layout === "cane" ? `${t.building} ${t.name}_Rack${rack}_Cane${box}_site${pos}` : `${t.building} ${t.name}_Rack${rack}_Box${box}_${pos}`;
  }
  function rangeText(nums) {
    const xs = Array.from(new Set(nums)).sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < xs.length; i++) {
      let j = i;
      while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
      out.push(i === j ? `${xs[i]}` : `${xs[i]}–${xs[j]}`);
      i = j;
    }
    return out.join(", ");
  }
  function placeLines(places, tanks) {
    return (places || []).filter((p) => p.positions.length).map((p) => {
      const t = tanks.find((x) => x.id === p.tank_id);
      return { label: t ? placeLabel(t, p.rack, p.box, rangeText(p.positions)) : `${p.tank_id} ${p.rack}-${p.box}-${rangeText(p.positions)}`, count: p.positions.length };
    });
  }
  var placeCount = (places) => (places || []).reduce((n, p) => n + p.positions.length, 0);
  function vialsToPlaces(vials) {
    const m = /* @__PURE__ */ new Map();
    for (const v of vials) {
      const k = `${v.tank_id}|${v.rack}|${v.box}`;
      const p = m.get(k) || { tank_id: v.tank_id, rack: v.rack, box: v.box, positions: [] };
      p.positions.push(v.position);
      m.set(k, p);
    }
    return Array.from(m.values()).map((p) => ({ ...p, positions: p.positions.sort((a, b) => a - b) }));
  }
  var slotKey = (tank, rack, box, pos) => `${tank}|${rack}|${box}|${pos}`;
  function occupancy(vials, pending) {
    const m = /* @__PURE__ */ new Map();
    for (const v of vials) if (!v.take_log_id) m.set(slotKey(v.tank_id, v.rack, v.box, v.position), { state: "stored", lot_id: v.lot_id, vial_id: v.id });
    for (const r of pending) {
      if (r.status !== "pending" || r.target !== "cell") continue;
      if (r.action === "put_in") for (const p of r.places || []) for (const pos of p.positions) m.set(slotKey(p.tank_id, p.rack, p.box, pos), { state: "put_pending", request_id: r.id, requester_id: r.requester_id });
      if (r.action === "take_out") {
        const ids = new Set(r.vial_ids || []);
        m.forEach((s2, k) => {
          if (s2.state === "stored" && ids.has(s2.vial_id)) m.set(k, { ...s2, hold: r.id });
        });
      }
    }
    return m;
  }
  function checkPutPlaces(tanks, building, places, occ, ignoreRequest) {
    if (!places.length || !placeCount(places)) return "보관위치를 고르세요.";
    const seen = /* @__PURE__ */ new Set();
    for (const p of places) {
      const t = tanks.find((x) => x.id === p.tank_id && x.active !== false);
      if (!t) return "없는 탱크입니다.";
      if (t.building !== building) return "한 신청의 자리는 같은 동 안에서 골라야 합니다.";
      if (!t.racks.includes(p.rack)) return `${t.name}에는 Rack ${p.rack}이 없습니다.`;
      if (!(p.box >= 1 && p.box <= t.units_per_rack)) return `${t.name} Rack ${p.rack}에는 ${unitWord(t)} ${p.box}이 없습니다.`;
      const cap = capacity(t, p.rack, p.box);
      for (const pos of p.positions) {
        if (!(Number.isInteger(pos) && pos >= 1 && pos <= cap)) return `${placeLabel(t, p.rack, p.box, pos)}: 자리 번호가 칸 수(${cap})를 넘습니다.`;
        const k = slotKey(t.id, p.rack, p.box, pos);
        if (seen.has(k)) return `${placeLabel(t, p.rack, p.box, pos)}를 두 번 골랐습니다.`;
        seen.add(k);
        const s2 = occ.get(k);
        if (s2 && !(s2.state === "put_pending" && s2.request_id === ignoreRequest)) return `${placeLabel(t, p.rack, p.box, pos)}는 이미 ${s2.state === "stored" ? "보관 중" : "다른 신청이 승인 대기 중"}인 자리입니다.`;
      }
    }
    return null;
  }

  // server/src/domain/pastImport.ts
  function isUnitLike(v) {
    return /^\(?\d*[.,]?\d*\s*(pk|pack|packs|box|bx|ea|each|kit|vial|vials|bt|btl|bottle|cs|case|set|ml|l|g|kg|mg|ug|µg|μg|test|tests|rxn|reactions|unit|units|roll|bag)s?\.?\)?$/i.test(v.trim()) && v.trim() !== "";
  }

  // server/src/domain/routing.ts
  function approverIdsOf(db, it) {
    if (it.kind === "common") {
      const s2 = db.get("sites", it.site_id);
      return uniq([(s2 == null ? void 0 : s2.manager_user_id) || "", (s2 == null ? void 0 : s2.head_user_id) || ""].filter(Boolean));
    }
    const t = db.get("teams", it.team_id);
    return teamLeads(t);
  }
  function approvalRole(scope, it) {
    if (it.kind === "personal") return scope.leadTeamIds.includes(it.team_id) ? "team_lead" : null;
    if (scope.managerSiteIds.includes(it.site_id)) return "common_manager";
    if (scope.headSiteIds.includes(it.site_id)) return "site_head";
    return null;
  }
  function headCanEdit(scope, it) {
    return (it.status === "quote_wait" || it.status === "quoting") && scope.headSiteIds.includes(it.site_id);
  }
  function canReceive(scope, it) {
    if (scope.siteAdmin || scope.adminOfficer) return true;
    if (scope.managerSiteIds.includes(it.site_id) || scope.headSiteIds.includes(it.site_id)) return true;
    if (scope.workSiteId && scope.workSiteId === it.site_id) return true;
    return it.kind === "personal" && scope.leadTeamIds.includes(it.team_id);
  }
  function actedFor(scope, it) {
    const role = approvalRole(scope, it);
    if (role === "team_lead") return scope.via[`lead:${it.team_id}`] || "";
    if (role === "common_manager") return scope.via[`mgr:${it.site_id}`] || "";
    if (role === "site_head") return scope.via[`head:${it.site_id}`] || "";
    return "";
  }

  // server/src/handlers/notices.ts
  var TITLES = {
    submit: "승인 요청이 들어왔습니다",
    approve: "주문 요청이 승인되었습니다",
    revise: "주문 요청에 수정 요청이 왔습니다",
    forward: "주문 요청에 수정 요청이 왔습니다",
    reject: "주문 요청이 반려되었습니다",
    admin_revise: "행정에서 반송했습니다 (수정 요청)",
    admin_reject: "행정에서 반려했습니다",
    head_edit: "동장이 품목을 조정했습니다",
    head_reject: "동장이 품목을 반려했습니다",
    ordered: "주문이 완료되었습니다",
    received: "물품이 입고되었습니다",
    quote_review: "견적 금액 확인을 요청했습니다",
    quote_request: "승인된 품목의 견적을 요청합니다",
    quote_ok: "승인자가 견적 금액을 확인했습니다",
    quote_reject: "승인자가 견적을 보고 반려했습니다"
  };
  var officerIds = (ctx) => ctx.db.all("users").filter((u) => u.active && (u.roles || []).includes("admin_officer")).map((u) => u.id);
  function noticesFor(ctx, ev, items, reason = "") {
    return items.map((it) => {
      var _a, _b, _c;
      let userIds;
      switch (ev) {
        case "submit":
          userIds = approverIdsOf(ctx.db, it);
          break;
        case "admin_revise":
          userIds = it.approver_id ? [it.approver_id] : approverIdsOf(ctx.db, it);
          break;
        case "admin_reject":
        case "head_edit":
        case "head_reject":
          userIds = uniq([it.requester_id, it.approver_id].filter(Boolean));
          break;
        case "quote_review":
          userIds = approverIdsOf(ctx.db, it);
          break;
        case "quote_ok":
        case "quote_request":
          userIds = officerIds(ctx);
          break;
        case "quote_reject":
          userIds = uniq([it.requester_id, ...officerIds(ctx)]);
          break;
        default:
          userIds = [it.requester_id];
      }
      const where = it.kind === "personal" ? `개인 · ${((_a = ctx.db.get("teams", it.team_id)) == null ? void 0 : _a.name) || ""}` : `공용 · ${((_b = ctx.db.get("sites", it.site_id)) == null ? void 0 : _b.name) || ""}`;
      const lines2 = [ev === "quote_request" ? `${itemLine(it)} — ${where} · 신청 ${((_c = ctx.db.get("users", it.requester_id)) == null ? void 0 : _c.name) || ""}${it.qr_state === "wanted" ? " · 견적 받은 뒤 승인자 재확인" : ""}` : itemLine(it) + (reason ? ` — ${reason}` : "")];
      return { userIds, kind: ev, title: TITLES[ev], lines: lines2, itemId: it.id };
    });
  }
  function notifyItems(ctx, ev, items, email, reason = "") {
    return deliver(ctx, noticesFor(ctx, ev, items, reason), !!email);
  }
  function previewRecipients(ctx, ev, items) {
    const ids = /* @__PURE__ */ new Set();
    for (const n of noticesFor(ctx, ev, items)) for (const u of n.userIds) if (u && u !== ctx.user.id) ids.add(u);
    const users = ctx.db.all("users").filter((u) => ids.has(u.id) && u.active && u.email);
    return { count: users.length, quota: emailQuota(ctx) };
  }

  // server/src/handlers/orders.ts
  function own(ctx, it) {
    if (it.requester_id !== ctx.user.id) fail("forbidden", "본인이 요청한 품목만 고칠 수 있습니다.");
    return it;
  }
  function myItems(ctx) {
    const mine = ctx.db.all("order_items").filter((i) => i.requester_id === ctx.user.id);
    return { items: itemsWithRef(ctx, mine), stock: stockMap(ctx) };
  }
  var REQUIRED = [
    ["product_name", "품목명"],
    ["cat_no", "Cat#"],
    ["brand", "Brand"],
    ["size", "용량"],
    ["exp_type", "실험 분류"],
    ["storage_temp", "보관 온도"],
    ["exp_name", "실험명"],
    ["exp_purpose", "실험 목적"]
  ];
  function requireItemFields(it) {
    const miss = REQUIRED.filter(([k]) => {
      var _a;
      return !String((_a = it[k]) != null ? _a : "").trim();
    }).map(([, l]) => l);
    if (!(Number(it.quantity) > 0)) miss.push("수량");
    if (miss.length) fail("bad_input", `${miss.join(" · ")}을(를) 입력하세요.`);
  }
  function cartAdd(ctx, p) {
    const lines2 = Array.isArray(p == null ? void 0 : p.items) ? p.items : [p];
    if (lines2.length > 200) fail("bad_input", "한 번에 200건까지 담을 수 있습니다.");
    const at = kstIso(ctx.now);
    const added = lines2.map((line) => {
      const input = cleanItemInput(ctx, line);
      requireItemFields(input);
      const row = normalizeRow("order_items", {
        ...input,
        id: newId("itm"),
        requester_id: ctx.user.id,
        created_at: at,
        updated_at: at,
        status: "cart",
        requested_quantity: input.quantity,
        received_qty: 0
      });
      return ctx.db.insert("order_items", row);
    });
    return { items: added };
  }
  function cartUpdate(ctx, p) {
    const it = own(ctx, loadItem(ctx, p.id));
    if (it.status !== "cart") fail("bad_state", "담아 둔 품목만 고칠 수 있습니다.");
    const patch = cleanItemInput(ctx, p.patch || {}, true);
    requireItemFields({ ...it, ...patch });
    if (patch.quantity !== void 0) patch.requested_quantity = patch.quantity;
    return { item: patchItem(ctx, it.id, patch) };
  }
  function cartRemove(ctx, p) {
    const items = loadItems(ctx, p.ids);
    for (const it of items) {
      own(ctx, it);
      if (it.status !== "cart") fail("bad_state", "담아 둔 품목만 뺄 수 있습니다.");
      ctx.db.remove("order_items", it.id);
    }
    return { removed: items.length };
  }
  function cartClear(ctx) {
    const items = ctx.db.all("order_items").filter((i) => i.requester_id === ctx.user.id && i.status === "cart");
    for (const it of items) ctx.db.remove("order_items", it.id);
    return { removed: items.length };
  }
  function submit(ctx, p) {
    const ids = Array.isArray(p == null ? void 0 : p.ids) && p.ids.length ? p.ids : ctx.db.all("order_items").filter((i) => i.requester_id === ctx.user.id && i.status === "cart").map((i) => i.id);
    if (!ids.length) fail("bad_input", "승인 요청할 품목이 없습니다.");
    const roundId = assignRound(ctx.db.all("order_rounds"), ctx.now);
    const at = kstIso(ctx.now);
    const last = buildLastPriceMap(ctx.db.all("order_items"));
    const done = ids.map((id) => {
      const it = own(ctx, loadItem(ctx, id));
      assertMove(it.status, "pending", it.product_name);
      const ref = refPriceOf(it, last);
      const r = patchItem(ctx, it.id, {
        status: "pending",
        round_id: roundId,
        requested_at: at,
        requested_quantity: it.quantity,
        ref_price: ref.price,
        ref_source: ref.source
      });
      audit(ctx, "order_item", it.id, "submit", it.status, "pending");
      return r;
    });
    const sent = notifyItems(ctx, "submit", done, !!(p == null ? void 0 : p.email));
    return { items: done, round_id: roundId, ...sent };
  }
  function cancel(ctx, p) {
    const items = loadItems(ctx, p.ids).map((it) => {
      own(ctx, it);
      if (!(it.status === "pending" || it.status === "revision_requested" && it.revision_to === "requester"))
        fail("bad_state", `${it.product_name}: 승인 전 품목만 취소할 수 있습니다.`);
      audit(ctx, "order_item", it.id, "cancel", it.status, "canceled");
      return patchItem(ctx, it.id, { status: "canceled" });
    });
    return { items };
  }
  function resubmit(ctx, p) {
    var _a;
    const it = own(ctx, loadItem(ctx, p.id));
    if (!(it.status === "revision_requested" && it.revision_to === "requester")) fail("bad_state", "수정 요청 받은 품목만 다시 요청할 수 있습니다.");
    const patch = cleanItemInput(ctx, p.patch || {}, true);
    requireItemFields({ ...it, ...patch });
    const r = patchItem(ctx, it.id, {
      ...patch,
      requested_quantity: (_a = patch.quantity) != null ? _a : it.quantity,
      status: "pending",
      revision_from: "",
      revision_to: "",
      requested_at: kstIso(ctx.now),
      round_id: it.round_id || assignRound(ctx.db.all("order_rounds"), ctx.now)
    });
    audit(ctx, "order_item", it.id, "resubmit", it.status, "pending");
    const sent = notifyItems(ctx, "submit", [r], !!p.email);
    return { item: r, ...sent };
  }
  var pastKey = (cat, name) => cat || `name:${name.toLowerCase()}`;
  function pastHits(ctx, q) {
    const seen = /* @__PURE__ */ new Map();
    const offer = (key, hit) => {
      const prev = seen.get(key);
      if (!prev || hit.at > prev.at) seen.set(key, hit);
    };
    for (const it of ctx.db.all("order_items")) {
      if (it.status === "cart" || it.status === "canceled") continue;
      if (q && !`${it.product_name} ${it.cat_no} ${it.brand}`.toLowerCase().includes(q)) continue;
      offer(pastKey(it.cat_no_norm, it.product_name), { at: (it.requested_at || it.created_at || "").slice(0, 10), order: it });
    }
    for (const x of ctx.db.all("past_items")) {
      if (q && !`${x.product_name} ${x.cat_no} ${x.brand || ""}`.toLowerCase().includes(q)) continue;
      offer(pastKey(x.cat_no_norm, x.product_name), { at: x.ordered_at || "", past: x });
    }
    const hits = Array.from(seen.values()).sort((a, b) => b.at.localeCompare(a.at));
    const byName = /* @__PURE__ */ new Map();
    const nm = (h) => {
      var _a, _b;
      return (((_a = h.order) == null ? void 0 : _a.product_name) || ((_b = h.past) == null ? void 0 : _b.product_name) || "").toLowerCase().replace(/\s+/g, " ").trim();
    };
    const out = [];
    for (const h of hits) {
      const kept = byName.get(nm(h)) || [];
      const r = h.order || h.past;
      const cat = r.cat_no_norm || "";
      const fields = [r.cat_no, r.size, r.brand].map((v) => catNorm(String(v || "")));
      const dup = kept.some((k) => {
        const kc = (k.order || k.past).cat_no_norm || "";
        return !cat || !kc || cat === kc || isUnitLike(r.cat_no || "") || fields.includes(kc);
      });
      if (dup) continue;
      byName.set(nm(h), [...kept, h]);
      out.push(h);
    }
    return out;
  }
  function pastRow(ctx, h, last) {
    var _a, _b, _c, _d;
    const it = h.order, x = h.past;
    return it ? {
      src: "order",
      product_name: it.product_name,
      cat_no: it.cat_no,
      brand: it.brand,
      size: it.size,
      product_group: it.product_group,
      storage_temp: it.storage_temp,
      exp_type: it.exp_type,
      last_price: it.cat_no_norm ? (_b = (_a = last.get(it.cat_no_norm)) == null ? void 0 : _a.price) != null ? _b : null : null,
      last_at: it.cat_no_norm ? (_d = (_c = last.get(it.cat_no_norm)) == null ? void 0 : _c.at) != null ? _d : "" : ""
    } : { src: "past", product_name: x.product_name, cat_no: x.cat_no, brand: x.brand || "", size: x.size || "", product_group: x.product_group || "", storage_temp: x.storage_temp, exp_type: x.exp_type || "", last_price: null, last_at: h.at };
  }
  function pastLookup(ctx, p) {
    const q = String((p == null ? void 0 : p.q) || "").trim().toLowerCase();
    if (q.length < 2) return { results: [] };
    const last = buildLastPriceMap(ctx.db.all("order_items"));
    const rank = (h) => {
      var _a, _b;
      const n = (((_a = h.order) == null ? void 0 : _a.product_name) || ((_b = h.past) == null ? void 0 : _b.product_name) || "").toLowerCase();
      if (n.startsWith(q)) return 0;
      if (n.split(/[\s,()/\-_]+/).some((w) => w.startsWith(q))) return 1;
      if (n.includes(q)) return 2;
      return 3;
    };
    const results = pastHits(ctx, q).sort((a, b) => rank(a) - rank(b) || b.at.localeCompare(a.at)).slice(0, 15).map((h) => pastRow(ctx, h, last));
    return { results };
  }
  function pastCatalog(ctx) {
    const last = buildLastPriceMap(ctx.db.all("order_items"));
    const mine = /* @__PURE__ */ new Map();
    const me = ctx.user.name.trim();
    const mark = (k, at) => {
      var _a;
      if (at >= ((_a = mine.get(k)) != null ? _a : "")) mine.set(k, at);
    };
    for (const it of ctx.db.all("order_items")) {
      if (it.requester_id !== ctx.user.id || it.status === "cart" || it.status === "canceled") continue;
      mark(pastKey(it.cat_no_norm, it.product_name), (it.requested_at || it.created_at || "").slice(0, 10));
    }
    for (const x of ctx.db.all("past_items")) {
      if (me && (x.orderers || "").split(",").some((v) => v.trim() === me)) mark(pastKey(x.cat_no_norm, x.product_name), x.ordered_at || "");
    }
    const rows = pastHits(ctx, "").sort((a, b) => b.at.localeCompare(a.at)).map((h) => {
      var _a, _b, _c, _d;
      const k = pastKey(((_a = h.order) == null ? void 0 : _a.cat_no_norm) || ((_b = h.past) == null ? void 0 : _b.cat_no_norm) || "", ((_c = h.order) == null ? void 0 : _c.product_name) || ((_d = h.past) == null ? void 0 : _d.product_name) || "");
      return { ...pastRow(ctx, h, last), mine_at: mine.has(k) ? mine.get(k) || "-" : "" };
    });
    return { items: pack(rows) };
  }
  function pastImport(ctx, p) {
    requireAdmin(ctx);
    const items = Array.isArray(p.items) ? p.items : [];
    if (!items.length) fail("bad_input", "가져올 품목이 없습니다.");
    if (items.length > 2e4) fail("bad_input", "한 번에 2만 품목까지 가져올 수 있습니다.");
    const clean = (x) => {
      const name = String(x.product_name || "").trim().slice(0, 300);
      const cat = String(x.cat_no || "").trim().slice(0, 100);
      const t = (v) => String(v || "").trim().slice(0, 100);
      return {
        product_name: name,
        cat_no: cat,
        cat_no_norm: catNorm(cat),
        brand: t(x.brand),
        size: t(x.size),
        product_group: t(x.product_group),
        exp_type: t(x.exp_type),
        storage_temp: ["RT", "4C", "-20C", "-80C", "-196C"].includes(x.storage_temp) ? x.storage_temp : "",
        ordered_at: /^\d{4}-\d{2}-\d{2}$/.test(String(x.ordered_at || "")) ? String(x.ordered_at) : "",
        source: String(x.source || "").slice(0, 100),
        orderers: String(x.orderers || "").slice(0, 1e3),
        order_dates: String(x.order_dates || "").split(",").filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-60).join(",")
      };
    };
    const key = (x) => x.cat_no_norm || `name:${x.product_name.toLowerCase()}`;
    const FIELDS = ["cat_no", "brand", "size", "product_group", "exp_type", "storage_temp"];
    const merged = /* @__PURE__ */ new Map();
    let removed = 0;
    if (p.merge) for (const x of ctx.db.all("past_items")) merged.set(key(x), clean(x));
    else removed = ctx.db.all("past_items").length;
    let added = 0, updated = 0;
    for (const raw of items) {
      const x = clean(raw);
      if (!x.product_name) continue;
      const k = key(x);
      const cur = merged.get(k);
      if (!cur) {
        merged.set(k, x);
        added++;
        continue;
      }
      const [newer, older] = x.ordered_at >= cur.ordered_at ? [x, cur] : [cur, x];
      const next = { ...newer };
      for (const f of FIELDS) if (!next[f]) next[f] = older[f];
      next.orderers = Array.from(new Set([...cur.orderers.split(","), ...x.orderers.split(",")].map((v) => v.trim()).filter(Boolean))).join(", ");
      next.order_dates = mergeDates(cur.order_dates, x.order_dates);
      if (JSON.stringify(next) !== JSON.stringify(cur)) updated++;
      merged.set(k, next);
    }
    ctx.db.removeWhere("past_items", () => true);
    let n = 0;
    for (const x of merged.values()) ctx.db.insert("past_items", { id: `past_${++n}`, ...x });
    audit(ctx, "past_items", "import", p.merge ? "merge" : "import", String(removed), String(n));
    return { items: n, added, updated, replaced: removed, merged: !!p.merge };
  }
  function pastList(ctx, p) {
    requireAdmin(ctx);
    const q = String((p == null ? void 0 : p.q) || "").trim().toLowerCase();
    if (q.length < 2) return { items: [], total: ctx.db.all("past_items").length };
    const items = ctx.db.all("past_items").filter((x) => `${x.product_name} ${x.cat_no} ${x.brand || ""} ${x.size || ""}`.toLowerCase().includes(q)).sort((a, b) => a.product_name.localeCompare(b.product_name) || (b.ordered_at || "").localeCompare(a.ordered_at || "")).slice(0, 100);
    return { items, total: ctx.db.all("past_items").length };
  }
  function pastUpdate(ctx, p) {
    requireAdmin(ctx);
    const cur = ctx.db.get("past_items", String((p == null ? void 0 : p.id) || "")) || fail("not_found", "그 품목을 찾을 수 없습니다. 목록을 새로 불러오세요.");
    const t = (v, n = 100) => String(v != null ? v : "").trim().slice(0, n);
    const patch = {};
    if ("product_name" in p) {
      patch.product_name = t(p.product_name, 300);
      if (!patch.product_name) fail("bad_input", "품목명은 비울 수 없습니다.");
    }
    if ("cat_no" in p) {
      patch.cat_no = t(p.cat_no);
      patch.cat_no_norm = catNorm(patch.cat_no);
    }
    for (const k of ["brand", "size", "product_group", "exp_type"]) if (k in p) patch[k] = t(p[k]);
    if ("storage_temp" in p) patch.storage_temp = ["RT", "4C", "-20C", "-80C", "-196C"].includes(p.storage_temp) ? p.storage_temp : "";
    audit(ctx, "past_items", cur.id, "edit", JSON.stringify({ product_name: cur.product_name, cat_no: cur.cat_no, brand: cur.brand, size: cur.size }), JSON.stringify(patch));
    return { item: ctx.db.update("past_items", cur.id, patch) };
  }
  function pastRemove(ctx, p) {
    requireAdmin(ctx);
    const ids = new Set(Array.isArray(p == null ? void 0 : p.ids) ? p.ids.map(String) : []);
    if (!ids.size) fail("bad_input", "지울 품목을 고르세요.");
    const n = ctx.db.removeWhere("past_items", (x) => ids.has(x.id));
    audit(ctx, "past_items", "remove", "remove", String(n), Array.from(ids).join(","));
    return { removed: n };
  }
  function pastCount(ctx) {
    var _a;
    requireAdmin(ctx);
    const all = ctx.db.all("past_items");
    return { count: all.length, source: ((_a = all[0]) == null ? void 0 : _a.source) || "" };
  }
  function mergeDates(a, b) {
    const cnt = (s2) => s2.split(",").filter(Boolean).reduce((m, d) => m.set(d, (m.get(d) || 0) + 1), /* @__PURE__ */ new Map());
    const A = cnt(a), B = cnt(b);
    const out = [];
    for (const d of /* @__PURE__ */ new Set([...A.keys(), ...B.keys()])) for (let i = 0; i < Math.max(A.get(d) || 0, B.get(d) || 0); i++) out.push(d);
    return out.sort().slice(-60).join(",");
  }
  function frequentList(ctx) {
    const st = getSettings(ctx);
    const since = kstIso(new Date(ctx.now.getTime() - st.freq_window_months * 30.5 * 864e5)).slice(0, 10);
    const count = /* @__PURE__ */ new Map();
    const add = (k, d) => {
      if (!k || !d || d < since) return;
      const c = count.get(k) || { n: 0, last: "" };
      c.n++;
      if (d > c.last) c.last = d;
      count.set(k, c);
    };
    for (const it of ctx.db.all("order_items")) if (!["cart", "canceled", "rejected"].includes(it.status)) add(pastKey(it.cat_no_norm, it.product_name), (it.requested_at || it.created_at || "").slice(0, 10));
    for (const x of ctx.db.all("past_items")) for (const d of (x.order_dates || "").split(",").filter(Boolean)) add(pastKey(x.cat_no_norm, x.product_name), d);
    const last = buildLastPriceMap(ctx.db.all("order_items"));
    const rows = pastHits(ctx, "").map((h) => {
      var _a, _b, _c, _d, _e, _f;
      const k = pastKey(((_a = h.order) == null ? void 0 : _a.cat_no_norm) || ((_b = h.past) == null ? void 0 : _b.cat_no_norm) || "", ((_c = h.order) == null ? void 0 : _c.product_name) || ((_d = h.past) == null ? void 0 : _d.product_name) || "");
      return { ...pastRow(ctx, h, last), count: ((_e = count.get(k)) == null ? void 0 : _e.n) || 0, recent_at: ((_f = count.get(k)) == null ? void 0 : _f.last) || "" };
    }).filter((r) => r.count >= 2).sort((a, b) => b.count - a.count || b.recent_at.localeCompare(a.recent_at));
    const hot = rows.filter((r) => r.count >= st.freq_min_orders);
    return { months: st.freq_window_months, min: st.freq_min_orders, strict: hot.length > 0, items: (hot.length ? hot : rows).slice(0, 100) };
  }

  // server/src/handlers/approvals.ts
  var isBounced = (it) => it.status === "revision_requested" && it.revision_from === "admin_officer" && it.revision_to === "approver";
  function inScope(ctx, it) {
    if (it.status === "cart") return false;
    return approvalRole(ctx.scope, it) !== null || headCanEdit(ctx.scope, it) || ctx.scope.headSiteIds.includes(it.site_id) && !!it.head_action;
  }
  function list(ctx) {
    const items = ctx.db.all("order_items").filter((it) => inScope(ctx, it));
    return { items: itemsWithRef(ctx, items), stock: stockMap(ctx) };
  }
  function requireRole(ctx, it) {
    const role = approvalRole(ctx.scope, it);
    if (!role) fail("forbidden", `${it.product_name}: 승인 범위가 아닙니다.`);
    return role;
  }
  function approve(ctx, p) {
    const lines2 = Array.isArray(p == null ? void 0 : p.lines) ? p.lines : [];
    if (!lines2.length) fail("bad_input", "승인할 품목을 고르세요.");
    const at = kstIso(ctx.now);
    const done = lines2.map((l) => {
      const it = loadItem(ctx, l.id);
      const role = requireRole(ctx, it);
      if (!(it.status === "pending" || isBounced(it))) fail("bad_state", `${it.product_name}: 이미 다른 사람이 처리했습니다.`);
      assertMove(it.status, "quote_wait", it.product_name);
      const patch = {
        status: "quote_wait",
        approver_id: ctx.user.id,
        approver_role: role,
        decided_at: at,
        decision_reason: "",
        revision_from: "",
        revision_to: "",
        admin_return_mode: "",
        acted_for: actedFor(ctx.scope, it),
        item_no: it.item_no || nextItemNo(ctx, it.round_id)
      };
      const q = num(l.quantity);
      if (q !== null) {
        if (q <= 0) fail("bad_input", "수량은 0보다 커야 합니다.");
        patch.quantity = q;
      }
      const ap = num(l.approver_price);
      if (ap !== null) patch.approver_price = ap;
      if (it.qr_state) Object.assign(patch, { qr_state: "" });
      audit(ctx, "order_item", it.id, "approve", it.status, "quote_wait", q !== null && q !== it.quantity ? `수량 ${it.quantity} → ${q}` : "");
      return patchItem(ctx, it.id, patch);
    });
    const sent = notifyItems(ctx, "approve", done, !!p.email);
    const toOfficer = notifyItems(ctx, "quote_request", done, !!p.email_officer);
    return { items: done, ...sent, emailed: (sent.emailed || 0) + (toOfficer.emailed || 0) };
  }
  function revise(ctx, p) {
    const reason = reasonOf(p);
    const at = kstIso(ctx.now);
    const items = loadItems(ctx, p.ids);
    const done = items.map((it) => {
      const role = requireRole(ctx, it);
      if (!(it.status === "pending" || isBounced(it))) fail("bad_state", `${it.product_name}: 지금은 수정 요청할 수 없습니다.`);
      audit(ctx, "order_item", it.id, isBounced(it) ? "forward" : "revise", it.status, "revision_requested", reason);
      return patchItem(ctx, it.id, {
        status: "revision_requested",
        revision_from: "approver",
        revision_to: "requester",
        decision_reason: reason,
        approver_id: ctx.user.id,
        approver_role: role,
        decided_at: at,
        acted_for: actedFor(ctx.scope, it)
      });
    });
    const sent = notifyItems(ctx, "revise", done, !!p.email, reason);
    return { items: done, ...sent };
  }
  function reject(ctx, p) {
    const reason = reasonOf(p);
    const at = kstIso(ctx.now);
    const done = loadItems(ctx, p.ids).map((it) => {
      const role = requireRole(ctx, it);
      if (!(it.status === "pending" || isBounced(it))) fail("bad_state", `${it.product_name}: 지금은 반려할 수 없습니다.`);
      audit(ctx, "order_item", it.id, "reject", it.status, "rejected", reason);
      return patchItem(ctx, it.id, {
        status: "rejected",
        decision_reason: reason,
        approver_id: ctx.user.id,
        approver_role: role,
        decided_at: at,
        revision_from: "",
        revision_to: "",
        acted_for: actedFor(ctx.scope, it)
      });
    });
    const sent = notifyItems(ctx, "reject", done, !!p.email, reason);
    return { items: done, ...sent };
  }
  function headEdit(ctx, p) {
    var _a;
    const it = loadItem(ctx, p.id);
    if (!headCanEdit(ctx.scope, it)) fail("forbidden", "내 사이트로 배송되는 견적 단계 품목만 조정할 수 있습니다.");
    const q = num(p.quantity);
    if (q === null || q <= 0) fail("bad_input", "수량은 0보다 커야 합니다.");
    const reason = reasonOf(p, false);
    const r = patchItem(ctx, it.id, {
      quantity: q,
      head_action: "edit",
      head_user_id: ctx.user.id,
      head_reason: reason,
      head_at: kstIso(ctx.now),
      head_from_qty: (_a = it.head_from_qty) != null ? _a : it.quantity,
      amount: it.unit_price !== null ? it.unit_price * q : it.amount
    });
    audit(ctx, "order_item", it.id, "head_edit", String(it.quantity), String(q), reason);
    const sent = notifyItems(ctx, "head_edit", [r], !!p.email, `수량 ${it.quantity} → ${q}${reason ? ` · ${reason}` : ""}`);
    return { item: r, ...sent };
  }
  function headReject(ctx, p) {
    const it = loadItem(ctx, p.id);
    if (!headCanEdit(ctx.scope, it)) fail("forbidden", "내 사이트로 배송되는 견적 단계 품목만 반려할 수 있습니다.");
    const reason = reasonOf(p);
    assertMove(it.status, "rejected");
    const r = patchItem(ctx, it.id, {
      status: "rejected",
      head_action: "reject",
      head_user_id: ctx.user.id,
      head_reason: reason,
      head_at: kstIso(ctx.now)
    });
    audit(ctx, "order_item", it.id, "head_reject", it.status, "rejected", reason);
    const sent = notifyItems(ctx, "head_reject", [r], !!p.email, reason);
    return { item: r, ...sent };
  }
  function quoteApprove(ctx, p) {
    const lines2 = Array.isArray(p == null ? void 0 : p.lines) ? p.lines : [];
    if (!lines2.length) fail("bad_input", "확인할 품목을 고르세요.");
    const at = kstIso(ctx.now);
    const done = lines2.map((l) => {
      const it = loadItem(ctx, l.id);
      requireRole(ctx, it);
      if (it.qr_state !== "requested" || !(it.status === "quoting" || it.status === "quote_wait")) fail("bad_state", `${it.product_name}: 견적 확인을 기다리는 품목이 아닙니다.`);
      const q = num(l.quantity);
      if (q !== null && q <= 0) fail("bad_input", "수량은 0보다 커야 합니다. 주문하지 않으려면 반려하세요.");
      const qty = q != null ? q : it.quantity;
      const amount = it.unit_price !== null ? it.unit_price * qty : it.amount;
      audit(ctx, "order_item", it.id, "quote_approve", String(it.quantity), String(qty), it.vendor_name);
      return patchItem(ctx, it.id, {
        quantity: qty,
        amount,
        qr_state: "approved",
        qr_amount: amount,
        qr_at: at,
        qr_by: ctx.user.id,
        qr_from_qty: qty !== it.quantity ? it.quantity : null
      });
    });
    const sent = notifyItems(ctx, "quote_ok", done, !!p.email);
    return { items: done, ...sent };
  }
  function quoteReject(ctx, p) {
    const reason = reasonOf(p);
    const at = kstIso(ctx.now);
    const done = loadItems(ctx, p.ids).map((it) => {
      const role = requireRole(ctx, it);
      if (it.qr_state !== "requested") fail("bad_state", `${it.product_name}: 견적 확인을 기다리는 품목이 아닙니다.`);
      assertMove(it.status, "rejected", it.product_name);
      audit(ctx, "order_item", it.id, "quote_reject", it.status, "rejected", reason);
      return patchItem(ctx, it.id, {
        status: "rejected",
        decision_reason: reason,
        approver_id: ctx.user.id,
        approver_role: role,
        decided_at: at,
        qr_state: "",
        qr_by: ctx.user.id,
        qr_at: at,
        acted_for: actedFor(ctx.scope, it)
      });
    });
    const sent = notifyItems(ctx, "quote_reject", done, !!p.email, reason);
    return { items: done, ...sent };
  }

  // server/src/domain/lead.ts
  function parseLeadDays(v) {
    if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
    const t = String(v != null ? v : "").toLowerCase().replace(/\s+/g, "");
    if (!t) return null;
    const KO = { 한: 1, 하: 1, 두: 2, 세: 3, 석: 3, 네: 4, 넉: 4, 다섯: 5, 여섯: 6 };
    const n = (x) => {
      var _a;
      return /^\d+$/.test(x) ? Number(x) : (_a = KO[x]) != null ? _a : NaN;
    };
    const num2 = "(\\d{1,3}|한|하|두|세|석|네|넉|다섯|여섯)";
    const range = `${num2}(?:[-~∼]${num2})?`;
    let m = new RegExp(`${range}(?:개월|달|months?)`).exec(t);
    if (m) return n(m[2] || m[1]) * 31;
    m = new RegExp(`${range}(?:주일?|weeks?|wks?)`).exec(t);
    if (m) return n(m[2] || m[1]) * 7;
    if (/일주일/.test(t)) return 7;
    m = new RegExp(`${range}(?:영업일|일|days?|d)(?![a-z])`).exec(t);
    if (m) return n(m[2] || m[1]);
    if (/^\d{1,3}$/.test(t)) return Number(t);
    if (/주문불가|판매불가|단종|품절/.test(t)) return null;
    if (/재고(유|有|있|-유|o)|국내재고|instock|당일|익일/.test(t)) return /익일/.test(t) ? 1 : 3;
    return null;
  }

  // server/src/handlers/finalOrder.ts
  function get(ctx, p) {
    var _a;
    requireAdmin(ctx);
    const roundId = String((_a = p == null ? void 0 : p.roundId) != null ? _a : "");
    const items = ctx.db.all("order_items").filter(
      (it) => it.round_id === roundId && (["quote_wait", "quoting", "ordered", "received"].includes(it.status) || !!it.admin_return_mode || it.status === "rejected" && (it.head_action === "reject" || !!it.qr_by))
    );
    const ids = new Set(items.map((i) => i.id));
    return {
      items: itemsWithRef(ctx, items),
      quotes: ctx.db.all("quotes").filter((q) => ids.has(q.item_id)),
      columns: ctx.db.all("round_vendor_columns").filter((c) => c.round_id === roundId).sort((a, b) => a.column_no - b.column_no),
      vendorNames: ctx.db.all("vendor_names").filter((v) => v.active !== false),
      stock: stockMap(ctx)
    };
  }
  function editable(it) {
    if (it.status !== "quote_wait" && it.status !== "quoting") fail("bad_state", `${it.product_name}: 견적 단계 품목만 고칠 수 있습니다.`);
  }
  function setColumn(ctx, p) {
    var _a, _b;
    requireAdmin(ctx);
    const roundId = String((_a = p.roundId) != null ? _a : "");
    const colNo = num(p.column_no);
    if (colNo === null || colNo < 1 || colNo > 12) fail("bad_input", "업체 열 번호가 올바르지 않습니다.");
    const name = String((_b = p.vendor_name) != null ? _b : "").trim().slice(0, 100);
    const cur = ctx.db.all("round_vendor_columns").find((c) => c.round_id === roundId && c.column_no === colNo);
    const col = cur ? ctx.db.update("round_vendor_columns", cur.id, { vendor_name: name }) : ctx.db.insert("round_vendor_columns", { id: newId("col"), round_id: roundId, column_no: colNo, vendor_name: name });
    if (name && !ctx.db.all("vendor_names").some((v) => v.name === name))
      ctx.db.insert("vendor_names", { id: newId("ven"), name, prefill_next_round: false, active: true });
    for (const it of ctx.db.all("order_items")) if (it.round_id === roundId && it.vendor_col === colNo && it.status !== "ordered" && it.status !== "received") patchItem(ctx, it.id, { vendor_name: name });
    return { column: col };
  }
  function clearColumn(ctx, p) {
    var _a;
    requireAdmin(ctx);
    const roundId = String((_a = p.roundId) != null ? _a : "");
    const colNo = num(p.column_no);
    if (colNo === null || colNo < 1 || colNo > 12) fail("bad_input", "업체 열 번호가 올바르지 않습니다.");
    const items = ctx.db.all("order_items").filter((i) => i.round_id === roundId && i.status !== "ordered" && i.status !== "received");
    const ids = new Set(items.map((i) => i.id));
    const gone = ctx.db.removeWhere("quotes", (q) => ids.has(q.item_id) && q.column_no === colNo);
    for (const it of items) {
      const cur = ctx.db.get("order_items", it.id);
      if (cur.vendor_col === colNo) reselect(ctx, patchItem(ctx, cur.id, { vendor_col: null, vendor_manual: false, vendor_name: "", unit_price: null, amount: null }));
    }
    const col = ctx.db.all("round_vendor_columns").find((c) => c.round_id === roundId && c.column_no === colNo);
    if (col) ctx.db.update("round_vendor_columns", col.id, { vendor_name: "" });
    audit(ctx, "round", roundId, "column_clear", String(colNo), `${gone}칸`);
    return { cleared: gone };
  }
  function expectedOf(it) {
    if (it.expected_on) return it.expected_on;
    const d = parseLeadDays(it.lead_time);
    if (d === null || !it.ordered_at) return "";
    const base = (/* @__PURE__ */ new Date(`${it.ordered_at.slice(0, 10)}T00:00:00+09:00`)).getTime();
    return new Date(base + d * 864e5 + 9 * 36e5).toISOString().slice(0, 10);
  }
  function reselect(ctx, it) {
    const quotes = ctx.db.all("quotes").filter((q) => q.item_id === it.id && q.unit_price !== null);
    const cols = ctx.db.all("round_vendor_columns").filter((c) => c.round_id === it.round_id);
    const lowest = () => quotes.reduce((best, q) => !best || q.unit_price < best.unit_price ? q : best, null);
    const picked = it.vendor_col !== null ? quotes.find((q) => q.column_no === it.vendor_col) : void 0;
    let target = picked;
    if (!it.vendor_manual) target = lowest() || void 0;
    else if (it.vendor_col !== null && !picked) target = lowest() || void 0;
    else if (it.vendor_col === null) return it;
    if (!target) {
      if (it.vendor_col === null && !it.unit_price) return it;
      return patchItem(ctx, it.id, { vendor_col: null, vendor_name: it.vendor_manual ? it.vendor_name : "", unit_price: it.vendor_manual ? it.unit_price : null, amount: it.vendor_manual ? it.amount : null });
    }
    const col = cols.find((c) => c.column_no === target.column_no);
    return patchItem(ctx, it.id, {
      vendor_col: target.column_no,
      vendor_name: (col == null ? void 0 : col.vendor_name) || "",
      unit_price: target.unit_price,
      amount: target.unit_price * it.quantity,
      lead_time: target.note || it.lead_time,
      vendor_manual: it.vendor_manual && it.vendor_col !== null && !!picked,
      status: it.status === "quote_wait" ? "quoting" : it.status
    });
  }
  function applyQuote(ctx, it, colNo, price, note, leadDays, source, file = "") {
    var _a;
    const cur = ctx.db.all("quotes").find((q) => q.item_id === it.id && q.column_no === colNo);
    const at = kstIso(ctx.now);
    if (cur && (cur.unit_price !== price || cur.note !== note))
      audit(ctx, "quote", cur.id, source === "excel" ? "quote_import" : "quote_edit", `${(_a = cur.unit_price) != null ? _a : ""} ${cur.note}`.trim(), `${price != null ? price : ""} ${note}`.trim(), `업체 열 ${colNo}`);
    const fields = { unit_price: price, note, lead_days: leadDays != null ? leadDays : parseLeadDays(note), source, import_file: file, updated_by: ctx.user.id, updated_at: at };
    const quote = cur ? ctx.db.update("quotes", cur.id, fields) : ctx.db.insert("quotes", { id: newId("quo"), item_id: it.id, column_no: colNo, ...fields });
    let item = it;
    if (it.status === "quote_wait" && price !== null) item = patchItem(ctx, it.id, { status: "quoting" });
    item = reselect(ctx, item);
    return { quote, item };
  }
  function setQuote(ctx, p) {
    var _a;
    requireAdmin(ctx);
    const it = loadItem(ctx, p.itemId);
    editable(it);
    const colNo = num(p.column_no);
    if (colNo === null) fail("bad_input", "업체 열이 없습니다.");
    const note = String((_a = p.note) != null ? _a : "").trim().slice(0, 300);
    return applyQuote(ctx, it, colNo, num(p.unit_price), note, "lead_days" in p ? num(p.lead_days) : null, "manual");
  }
  function select(ctx, p) {
    requireAdmin(ctx);
    const it = loadItem(ctx, p.itemId);
    editable(it);
    if (p.column_no === null || p.column_no === void 0) {
      return { item: patchItem(ctx, it.id, { vendor_col: null, vendor_name: "", unit_price: null, amount: null, vendor_manual: true }) };
    }
    const colNo = num(p.column_no);
    const quote = ctx.db.all("quotes").find((q) => q.item_id === it.id && q.column_no === colNo);
    if (!quote || quote.unit_price === null) fail("bad_input", "단가가 입력된 셀만 확정할 수 있습니다.");
    const col = ctx.db.all("round_vendor_columns").find((c) => c.round_id === it.round_id && c.column_no === colNo);
    audit(ctx, "order_item", it.id, "select_vendor", it.vendor_name, (col == null ? void 0 : col.vendor_name) || `업체 ${colNo}`);
    return {
      item: patchItem(ctx, it.id, {
        vendor_col: colNo,
        vendor_name: (col == null ? void 0 : col.vendor_name) || "",
        unit_price: quote.unit_price,
        amount: quote.unit_price * it.quantity,
        lead_time: quote.note || it.lead_time,
        status: "quoting",
        vendor_manual: true
      })
    };
  }
  function confirm(ctx, p) {
    var _a, _b;
    requireAdmin(ctx);
    const it = loadItem(ctx, p.itemId);
    editable(it);
    const patch = { vendor_manual: true };
    if ("vendor_name" in p) patch.vendor_name = String((_a = p.vendor_name) != null ? _a : "").trim().slice(0, 100);
    if ("unit_price" in p) {
      patch.unit_price = num(p.unit_price);
      patch.amount = patch.unit_price === null ? null : patch.unit_price * it.quantity;
    }
    if ("lead_time" in p) patch.lead_time = String((_b = p.lead_time) != null ? _b : "").trim().slice(0, 60);
    if ("vendor_name" in p && p.vendor_col === void 0) patch.vendor_col = null;
    if (patch.vendor_name && !ctx.db.all("vendor_names").some((v) => v.name === patch.vendor_name))
      ctx.db.insert("vendor_names", { id: newId("ven"), name: patch.vendor_name, prefill_next_round: false, active: true });
    return { item: patchItem(ctx, it.id, patch) };
  }
  function assignNumbers(ctx, p) {
    var _a;
    requireAdmin(ctx);
    const roundId = String((_a = p == null ? void 0 : p.roundId) != null ? _a : "");
    const items = ctx.db.all("order_items").filter((i) => i.round_id === roundId && !i.item_no && ["quote_wait", "quoting", "ordered", "received"].includes(i.status)).sort((a, b) => (a.decided_at || a.requested_at).localeCompare(b.decided_at || b.requested_at));
    for (const it of items) patchItem(ctx, it.id, { item_no: nextItemNo(ctx, roundId) });
    return { assigned: items.length };
  }
  function importQuotes(ctx, p) {
    var _a, _b, _c, _d;
    requireAdmin(ctx);
    const roundId = String((_a = p.roundId) != null ? _a : "");
    const colNo = num(p.column_no);
    if (colNo === null || colNo < 1 || colNo > 12) fail("bad_input", "넣을 업체 열을 고르세요.");
    const vendor = String((_b = p.vendor_name) != null ? _b : "").trim().slice(0, 100);
    if (vendor) setColumn(ctx, { roundId, column_no: colNo, vendor_name: vendor });
    const file = String((_c = p.file) != null ? _c : "").slice(0, 120);
    const rows = Array.isArray(p.rows) ? p.rows : [];
    const byNo = new Map(ctx.db.all("order_items").filter((i) => i.round_id === roundId && i.item_no).map((i) => [i.item_no, i]));
    let applied = 0, skipped = 0;
    for (const r of rows) {
      const it = byNo.get(String(r.item_no).trim());
      const price = num(r.unit_price);
      if (!it || price === null || it.status !== "quote_wait" && it.status !== "quoting") {
        skipped++;
        continue;
      }
      const note = String((_d = r.note) != null ? _d : "").trim().slice(0, 300);
      applyQuote(ctx, ctx.db.get("order_items", it.id), colNo, price, note, r.lead_days !== void 0 ? num(r.lead_days) : parseLeadDays(note), "excel", file);
      applied++;
    }
    audit(ctx, "round", roundId, "quote_import", "", `${applied}줄`, `${file} · ${vendor || `업체 ${colNo}`}`);
    return { applied, skipped };
  }
  function returnItems(ctx, p) {
    requireAdmin(ctx);
    const reason = reasonOf(p);
    const mode = p.mode === "reject" ? "reject" : "revise";
    const at = kstIso(ctx.now);
    const done = loadItems(ctx, p.ids).map((it) => {
      editable(it);
      const to = mode === "reject" ? "rejected" : "revision_requested";
      assertMove(it.status, to, it.product_name);
      audit(ctx, "order_item", it.id, `admin_${mode}`, it.status, to, reason);
      return patchItem(ctx, it.id, {
        status: to,
        admin_return_mode: mode,
        admin_return_reason: reason,
        admin_returned_at: at,
        revision_from: mode === "revise" ? "admin_officer" : "",
        revision_to: mode === "revise" ? "approver" : ""
      });
    });
    const sent = notifyItems(ctx, mode === "reject" ? "admin_reject" : "admin_revise", done, !!p.email, reason);
    return { items: done, ...sent };
  }
  function requestReview(ctx, p) {
    var _a;
    requireAdmin(ctx);
    const note = String((_a = p.note) != null ? _a : "").trim().slice(0, 300);
    const at = kstIso(ctx.now);
    const done = loadItems(ctx, p.ids).map((it) => {
      editable(it);
      if (it.unit_price === null) fail("bad_input", `${it.product_name}: 업체와 단가를 먼저 정하세요.`);
      audit(ctx, "order_item", it.id, "quote_review", it.qr_state || "", "requested", note);
      return patchItem(ctx, it.id, { qr_state: "requested", qr_at: at, qr_by: "", qr_note: note, qr_amount: null, qr_from_qty: null });
    });
    const sent = notifyItems(ctx, "quote_review", done, !!p.email, note);
    return { items: done, ...sent };
  }
  function cancelReview(ctx, p) {
    requireAdmin(ctx);
    const done = loadItems(ctx, p.ids).map((it) => {
      editable(it);
      if (it.qr_state !== "requested") return it;
      audit(ctx, "order_item", it.id, "quote_review_cancel", "requested", "");
      return patchItem(ctx, it.id, { qr_state: "", qr_at: "", qr_note: "" });
    });
    return { items: done };
  }
  function order(ctx, p) {
    requireAdmin(ctx);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(p.ordered_at || "")) ? String(p.ordered_at) : kstDate(ctx.now);
    const orderedAt = date === kstDate(ctx.now) ? kstIso(ctx.now) : `${date}T09:00:00+09:00`;
    const done = loadItems(ctx, p.ids).map((it) => {
      var _a;
      editable(it);
      if (!it.vendor_name || it.unit_price === null) fail("bad_input", `${it.product_name}: 업체와 단가를 먼저 확정하세요.`);
      if (it.qr_state === "requested") fail("bad_state", `${it.product_name}: 승인자의 견적 확인을 기다리는 중입니다.`);
      if (it.qr_state !== "approved") fail("bad_state", `${it.product_name}: 승인자의 견적 확인을 받아야 주문할 수 있습니다. 품목을 골라 '견적 확인 요청'을 보내 주세요.`);
      if (it.qr_amount !== it.unit_price * it.quantity) fail("bad_state", `${it.product_name}: 견적 확인 뒤 금액이 바뀌었습니다. 견적 확인을 다시 요청하세요.`);
      assertMove(it.status, "ordered", it.product_name);
      audit(ctx, "order_item", it.id, "order", it.status, "ordered", it.vendor_name);
      const q = it.vendor_col !== null ? ctx.db.all("quotes").find((x) => x.item_id === it.id && x.column_no === it.vendor_col) : void 0;
      const days = (_a = q == null ? void 0 : q.lead_days) != null ? _a : parseLeadDays(it.lead_time);
      const expected = days !== null ? kstDate(new Date((/* @__PURE__ */ new Date(`${date}T00:00:00+09:00`)).getTime() + days * 864e5)) : "";
      return patchItem(ctx, it.id, { status: "ordered", ordered_at: orderedAt, amount: it.unit_price * it.quantity, received_qty: 0, expected_on: expected });
    });
    const sent = notifyItems(ctx, "ordered", done, !!p.email);
    return { items: done, ...sent };
  }

  // server/src/domain/inventory.ts
  function findStock(rows, siteId, catNo) {
    if (!catNo) return void 0;
    return rows.find((r) => r.site_id === siteId && r.cat_no_norm === catNo);
  }
  function setStockQty(ctx, inv, qty) {
    const q = Math.max(0, Math.round(qty * 1e3) / 1e3);
    let zero = inv.zero_since;
    if (q === 0 && inv.quantity > 0) zero = kstDate(ctx.now);
    else if (q === 0 && !zero) zero = kstDate(ctx.now);
    else if (q > 0) zero = "";
    return ctx.db.update("inventory_items", inv.id, { quantity: q, zero_since: zero });
  }
  function addReceivedToStock(ctx, it, delta) {
    const rows = ctx.db.all("inventory_items");
    let inv = it.inventory_item_id && ctx.db.get("inventory_items", it.inventory_item_id) || findStock(rows, it.site_id, it.cat_no_norm);
    if (!inv) {
      inv = ctx.db.insert("inventory_items", {
        id: newId("inv"),
        site_id: it.site_id,
        category: it.product_group,
        product_name: it.product_name,
        brand: it.brand,
        cat_no: it.cat_no,
        cat_no_norm: it.cat_no_norm,
        size: it.size,
        storage_temp: it.storage_temp,
        quantity: 0,
        storage_place_id: "",
        location2: "",
        location3: "",
        exp_category: it.exp_type,
        last_received_at: "",
        source_item_id: it.id,
        zero_since: ""
      });
    }
    inv = setStockQty(ctx, inv, inv.quantity + delta);
    if (delta > 0) inv = ctx.db.update("inventory_items", inv.id, { last_received_at: kstIso(ctx.now), low_at: "", low_by: "" });
    return inv;
  }
  function useStock(ctx, invId, qty) {
    const inv = ctx.db.get("inventory_items", invId) || fail("not_found", "재고 항목을 찾을 수 없습니다.");
    if (!(qty > 0)) fail("bad_input", "소모 수량은 0보다 커야 합니다.");
    if (qty > inv.quantity) fail("bad_input", `남은 수량(${inv.quantity})보다 많이 소모할 수 없습니다.`);
    const after = setStockQty(ctx, inv, inv.quantity - qty);
    const usage = ctx.db.insert("inventory_usages", {
      id: newId("use"),
      inventory_item_id: inv.id,
      user_id: ctx.user.id,
      quantity: qty,
      used_at: kstIso(ctx.now),
      undone_at: ""
    });
    audit(ctx, "inventory", inv.id, "use", String(inv.quantity), String(after.quantity));
    return { inventory: after, usage };
  }
  function undoUsage(ctx, usageId) {
    const u = ctx.db.get("inventory_usages", usageId) || fail("not_found", "소모 기록을 찾을 수 없습니다.");
    if (u.user_id !== ctx.user.id) fail("forbidden", "본인이 처리한 소모만 되돌릴 수 있습니다.");
    if (u.undone_at) fail("bad_state", "이미 되돌린 소모입니다.");
    const inv = ctx.db.get("inventory_items", u.inventory_item_id) || fail("not_found", "재고 항목을 찾을 수 없습니다.");
    const after = setStockQty(ctx, inv, inv.quantity + u.quantity);
    ctx.db.update("inventory_usages", u.id, { undone_at: kstIso(ctx.now) });
    audit(ctx, "inventory", inv.id, "undo_use", String(inv.quantity), String(after.quantity));
    return { inventory: after };
  }

  // server/src/handlers/receiving.ts
  function list2(ctx) {
    const items = ctx.db.all("order_items").filter((it) => (it.status === "ordered" || it.status === "received") && (canReceive(ctx.scope, it) || it.requester_id === ctx.user.id)).map((it) => ({ ...it, can_receive: canReceive(ctx.scope, it) }));
    const invIds = new Set(items.map((i) => i.inventory_item_id).filter(Boolean));
    return { items: items.map((it) => it.expected_on || it.status !== "ordered" ? it : { ...it, expected_on: expectedOf(it) }), inventory: ctx.db.all("inventory_items").filter((r) => invIds.has(r.id)) };
  }
  function check(ctx, it) {
    if (!canReceive(ctx.scope, it)) fail("forbidden", `${it.product_name}: 입고 처리 범위가 아닙니다.`);
  }
  function receiveQty(ctx, it, qty, mode = "wait", opts = {}) {
    if (it.status !== "ordered") fail("bad_state", `${it.product_name}: 주문 완료 품목만 수령할 수 있습니다.`);
    if (!(qty > 0) || qty > 1e5) fail("bad_input", `${it.product_name}: 수령 수량은 1 이상이어야 합니다.`);
    const remain = it.quantity - (it.received_qty || 0);
    const inv = addReceivedToStock(ctx, it, qty);
    const total = (it.received_qty || 0) + qty;
    const full2 = qty >= remain || mode === "close";
    const closed = qty < remain && mode === "close";
    audit(
      ctx,
      "order_item",
      it.id,
      full2 ? "receive" : "receive_partial",
      it.status,
      full2 ? "received" : "ordered",
      `${total}/${it.quantity}${closed ? " · 이 수량으로 입고 완료" : ""}${qty > remain ? ` · ${qty - remain}개 더 받음` : ""}`
    );
    return patchItem(ctx, it.id, {
      received_qty: total,
      status: full2 ? "received" : "ordered",
      received_at: opts.at || kstIso(ctx.now),
      receiver_id: ctx.user.id,
      ...opts.photo ? { receipt_photo: opts.photo } : {},
      inventory_item_id: inv.id,
      issue_flag: full2 ? closed ? "qty_mismatch" : "" : it.issue_flag,
      receive_closed: closed
    });
  }
  function lines(ctx, p) {
    const ls = Array.isArray(p == null ? void 0 : p.lines) ? p.lines : [];
    if (!ls.length) fail("bad_input", "수령할 품목을 고르세요.");
    const today = kstDate(ctx.now);
    const on = /^\d{4}-\d{2}-\d{2}$/.test(String((p == null ? void 0 : p.received_on) || "")) ? String(p.received_on) : "";
    if (on && (on > today || on < kstDate(new Date(ctx.now.getTime() - 30 * 864e5)))) fail("bad_input", "입고일은 오늘부터 30일 전 사이로 적어 주세요.");
    const opts = { at: on && on !== today ? `${on}T09:00:00+09:00` : void 0, photo: String((p == null ? void 0 : p.slip_photo) || "").slice(0, 300) || void 0 };
    const done = ls.map((l) => {
      var _a;
      const it = loadItem(ctx, l.id);
      check(ctx, it);
      const remain = it.quantity - (it.received_qty || 0);
      const q = l.qty === void 0 || l.qty === "" ? remain : (_a = num(l.qty)) != null ? _a : 0;
      return receiveQty(ctx, it, q, l.mode === "close" ? "close" : "wait", opts);
    });
    const sent = notifyItems(ctx, "received", done.filter((i) => i.status === "received"), !!p.email);
    return { items: done, ...sent };
  }
  function full(ctx, p) {
    return lines(ctx, { lines: (Array.isArray(p.ids) ? p.ids : []).map((id) => ({ id })), email: p.email });
  }
  function partial(ctx, p) {
    return lines(ctx, { lines: [{ id: p.id, qty: p.qty, mode: p.mode || "wait" }], email: p.email });
  }
  function setExpected(ctx, p) {
    if (!isAdminish(ctx.scope)) fail("forbidden", "행정담당자 또는 사이트 관리자만 예상 입고일을 고칠 수 있습니다.");
    const it = loadItem(ctx, p.id);
    const d = String(p.date || "");
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) fail("bad_input", "날짜를 YYYY-MM-DD로 입력하세요.");
    audit(ctx, "order_item", it.id, "expected_on", it.expected_on, d);
    return { item: patchItem(ctx, it.id, { expected_on: d }) };
  }
  function undo(ctx, p) {
    const it = loadItem(ctx, p.id);
    check(ctx, it);
    if (!(it.received_qty > 0)) fail("bad_state", "되돌릴 수령 기록이 없습니다.");
    const inv = it.inventory_item_id ? ctx.db.get("inventory_items", it.inventory_item_id) : void 0;
    if (inv) setStockQty(ctx, inv, inv.quantity - it.received_qty);
    audit(ctx, "order_item", it.id, "receive_undo", it.status, "ordered", String(it.received_qty));
    return { item: patchItem(ctx, it.id, { status: "ordered", received_qty: 0, received_at: "", receiver_id: "", receive_closed: false }) };
  }
  var FLAGS = ["backorder", "discontinued", "qty_mismatch", "order_canceled", ""];
  function issue(ctx, p) {
    const it = loadItem(ctx, p.id);
    check(ctx, it);
    const flag = FLAGS.includes(p.flag) ? p.flag : fail("bad_input", "이슈 종류가 올바르지 않습니다.");
    audit(ctx, "order_item", it.id, "issue", it.issue_flag, flag, String(p.note || ""));
    return { item: patchItem(ctx, it.id, { issue_flag: flag }) };
  }
  function setPlace(ctx, p) {
    var _a;
    const inv = ctx.db.get("inventory_items", p.inventoryId) || fail("not_found", "재고 항목을 찾을 수 없습니다.");
    const s2 = ctx.scope;
    if (!(isAdminish(s2) || s2.managerSiteIds.includes(inv.site_id) || s2.headSiteIds.includes(inv.site_id) || s2.leadTeamIds.length))
      fail("forbidden", "보관 장소를 지정할 수 없습니다.");
    const place = p.placeId ? ctx.db.get("storage_places", p.placeId) : void 0;
    if (p.placeId && (!place || place.site_id !== inv.site_id)) fail("bad_input", "이 사이트의 보관 장소가 아닙니다.");
    return { inventory: ctx.db.update("inventory_items", inv.id, { storage_place_id: (place == null ? void 0 : place.id) || "", location2: String((_a = p.location2) != null ? _a : inv.location2) }) };
  }
  function ocr(ctx, p) {
    const can = isAdminish(ctx.scope) || !!ctx.scope.workSiteId || ctx.scope.managerSiteIds.length > 0 || ctx.scope.headSiteIds.length > 0 || ctx.scope.leadTeamIds.length > 0;
    if (!can) fail("forbidden", "수령 처리할 수 있는 사람만 사진을 올릴 수 있습니다. 근무 사이트를 등록해 달라고 하세요.");
    const b64 = String((p == null ? void 0 : p.image) || "");
    if (!b64) fail("bad_input", "사진을 고르세요.");
    if (b64.length > 12e6) fail("bad_input", "사진이 너무 큽니다. 다시 찍어 주세요.");
    const mime = /^image\/(jpeg|png|webp|heic|heif)$/.test(String(p == null ? void 0 : p.mime)) ? String(p.mime) : "image/jpeg";
    if (!ctx.ocr) fail("unsupported", "여기서는 사진 글자 인식을 쓸 수 없습니다(테스트 페이지). 아래 칸에 명세서 글자를 붙여넣어 보세요.");
    const name = `거래명세서_${kstDate(ctx.now)}_${ctx.user.name}.jpg`.replace(/[\\/:*?"<>|]/g, "_");
    const r = ctx.ocr(b64, mime, name);
    audit(ctx, "receive", r.fileId, "slip_ocr", "", `${r.text.length}자`);
    return r;
  }
  function ocrLabel(ctx, p) {
    const b64 = String((p == null ? void 0 : p.image) || "");
    if (!b64) fail("bad_input", "사진을 고르세요.");
    if (b64.length > 12e6) fail("bad_input", "사진이 너무 큽니다. 다시 찍어 주세요.");
    const mime = /^image\/(jpeg|png|webp)$/.test(String(p == null ? void 0 : p.mime)) ? String(p.mime) : "image/jpeg";
    if (!ctx.ocr) fail("unsupported", "여기서는 사진 글자 인식을 쓸 수 없습니다(테스트 페이지). 옆 칸에 Cat#나 품목명을 적어 보세요.");
    const name = `시약병_${kstDate(ctx.now)}_${ctx.user.name}.jpg`.replace(/[\\/:*?"<>|]/g, "_");
    return ctx.ocr(b64, mime, name);
  }

  // server/src/domain/frequent.ts
  function frequentKeys(items, now, months, minOrders) {
    const since = addMonths(now, -months).getTime();
    const count = /* @__PURE__ */ new Map();
    for (const it of items) {
      if (it.status !== "ordered" && it.status !== "received") continue;
      if (!it.cat_no_norm || !it.ordered_at) continue;
      if (new Date(it.ordered_at).getTime() < since) continue;
      const k = `${it.site_id}|${it.cat_no_norm}`;
      count.set(k, (count.get(k) || 0) + 1);
    }
    const out = /* @__PURE__ */ new Set();
    count.forEach((n, k) => n >= minOrders && out.add(k));
    return out;
  }

  // server/src/handlers/extras.ts
  var isBounced2 = (it) => it.status === "revision_requested" && it.revision_to === "approver";
  function needsOrder(inv) {
    return inv.quantity <= 0 || !!inv.low_at;
  }
  function onOrderMap(items) {
    const m = {};
    for (const it of items) {
      if (!["pending", "revision_requested", "quote_wait", "quoting", "ordered"].includes(it.status) || !it.cat_no_norm) continue;
      const k = `${it.site_id}|${it.cat_no_norm}`;
      const e = m[k] || (m[k] = { qty: 0, pending: 0, ordered: 0, expected_on: "", lines: [] });
      const left = it.quantity - (it.received_qty || 0);
      e.qty += left;
      const exp = expectedOf(it);
      if (it.status === "ordered") {
        e.ordered += left;
        if (exp && (!e.expected_on || exp < e.expected_on)) e.expected_on = exp;
      } else e.pending += left;
      e.lines.push({ round_id: it.round_id, requester_id: it.requester_id, vendor_name: it.vendor_name, status: it.status, quantity: left, expected_on: expectedOf(it) });
    }
    return m;
  }
  var isDelayed = (it, today) => it.status === "ordered" && !!expectedOf(it) && expectedOf(it) < today;
  function todo(ctx) {
    var _a;
    const s2 = ctx.scope;
    const today = kstDate(ctx.now);
    const items = ctx.db.all("order_items");
    const me = ctx.user.id;
    const mine = items.filter((i) => i.requester_id === me);
    const approvalItems = items.filter((it) => approvalRole(s2, it) !== null);
    const qrWaiting = (it) => it.qr_state === "requested" && (it.status === "quote_wait" || it.status === "quoting");
    const recv = items.filter((it) => it.status === "ordered" && canReceive(s2, it));
    const since = kstDate(new Date(ctx.now.getTime() - 14 * 864e5));
    const myRejectedStorage = ctx.db.all("storage_requests").filter((r) => r.requester_id === me && r.status === "rejected" && (r.decided_at || "").slice(0, 10) >= since);
    const manageSites = /* @__PURE__ */ new Set([...s2.managerSiteIds, ...s2.headSiteIds, ...isAdminish(s2) ? ctx.db.all("sites").map((x) => x.id) : []]);
    const onOrder = onOrderMap(items);
    const needInv = ctx.db.all("inventory_items").filter((r) => manageSites.has(r.site_id) && needsOrder(r));
    const cur = currentRound(ctx.db.all("order_rounds"), ctx.now);
    const pendingOldest = approvalItems.filter((i) => i.status === "pending").map((i) => i.requested_at).sort()[0] || "";
    const adminQueue = isAdminish(s2) ? items.filter((i) => i.status === "quote_wait" || i.status === "quoting") : [];
    const prevRound = ctx.db.all("order_rounds").filter((r) => r.status !== "open").sort((a, b) => a.deadline_at.localeCompare(b.deadline_at)).pop();
    const viaCount = approvalItems.filter((it) => {
      const key = it.kind === "personal" ? `lead:${it.team_id}` : s2.via[`mgr:${it.site_id}`] ? `mgr:${it.site_id}` : `head:${it.site_id}`;
      return it.status === "pending" && !!s2.via[key];
    }).length;
    return {
      // 일반사용자
      revise: mine.filter((i) => i.status === "revision_requested" && i.revision_to === "requester").length,
      reviseReason: ((_a = mine.find((i) => i.status === "revision_requested" && i.revision_to === "requester")) == null ? void 0 : _a.decision_reason) || "",
      cart: mine.filter((i) => i.status === "cart").length,
      roundDeadline: (cur == null ? void 0 : cur.deadline_at) || "",
      storageRejected: { cell: myRejectedStorage.filter((r) => r.target === "cell").length, ecoli: myRejectedStorage.filter((r) => r.target === "ecoli").length },
      // 승인 역할
      approvals: approvalItems.filter((i) => i.status === "pending").length + approvalItems.filter(isBounced2).length + approvalItems.filter(qrWaiting).length,
      approvalsQuote: approvalItems.filter(qrWaiting).length,
      approvalsPending: approvalItems.filter((i) => i.status === "pending").length,
      approvalsBounced: approvalItems.filter(isBounced2).length,
      approvalsOldest: pendingOldest,
      approvalsVia: viaCount,
      receiving: recv.length,
      receivingDelayed: recv.filter((i) => isDelayed(i, today)).length,
      inventoryNeed: needInv.length,
      inventoryNeedOnOrder: needInv.filter((r) => onOrder[`${r.site_id}|${r.cat_no_norm}`]).length,
      // 행정
      finalQueue: adminQueue.length,
      finalNoQuote: adminQueue.filter((i) => i.status === "quote_wait").length,
      storageApprovals: isAdminish(s2) ? ctx.db.all("storage_requests").filter((r) => r.status === "pending").length : 0,
      storageApprovalsCell: isAdminish(s2) ? ctx.db.all("storage_requests").filter((r) => r.status === "pending" && r.target === "cell").length : 0,
      delayedAll: isAdminish(s2) ? items.filter((i) => isDelayed(i, today)).length : 0,
      prevRound: isAdminish(s2) && prevRound ? { id: prevRound.id, name: prevRound.name } : null
    };
  }
  function search(ctx, p) {
    const raw = String((p == null ? void 0 : p.q) || "").trim();
    const q = raw.toLowerCase().replace(/\s+/g, "");
    if (q.length < 2) return { q: raw, inventory: [], orders: [], cells: [], ecoli: [] };
    const has = (...xs) => xs.some((x) => (x || "").toLowerCase().replace(/\s+/g, "").includes(q)) || catNorm(raw) !== "" && xs.some((x) => catNorm(x) === catNorm(raw));
    const s2 = ctx.scope;
    const admin = isAdminish(s2);
    const items = ctx.db.all("order_items");
    const onOrder = onOrderMap(items);
    const inventory = ctx.db.all("inventory_items").filter((r) => has(r.product_name, r.cat_no, r.brand)).slice(0, 100).map((r) => {
      var _a;
      return { ...r, onOrder: ((_a = onOrder[`${r.site_id}|${r.cat_no_norm}`]) == null ? void 0 : _a.qty) || 0 };
    });
    const visible = (it) => admin || it.requester_id === ctx.user.id || approvalRole(s2, it) !== null || canReceive(s2, it) || it.kind === "common" && it.site_id === ctx.user.work_site_id;
    const orders = itemsWithRef(ctx, items.filter((it) => it.status !== "cart" && visible(it) && has(it.product_name, it.cat_no, it.brand))).sort((a, b) => (b.requested_at || "").localeCompare(a.requested_at || "")).slice(0, 100);
    const vials = ctx.db.all("cell_vials").filter((v) => !v.take_log_id);
    const cells = ctx.db.all("cell_lots").filter((l) => has(l.name, l.insert_gene, l.maker, l.passage)).map((l) => ({ ...l, vials: vials.filter((v) => v.lot_id === l.id) })).filter((l) => l.vials.length > 0).slice(0, 100);
    const ecoli = ctx.db.all("ecoli_stocks").filter((e) => e.quantity > 0 && has(e.name, e.insert_gene, e.maker, e.host)).slice(0, 100);
    return { q: raw, inventory, orders, cells, ecoli };
  }
  function roundSummary(ctx, p) {
    var _a;
    const s2 = ctx.scope;
    const admin = isAdminish(s2);
    if (!admin && s2.leadTeamIds.length + s2.managerSiteIds.length + s2.headSiteIds.length === 0) fail("forbidden", "차수 요약을 볼 권한이 없습니다.");
    const inScope2 = (it) => admin || it.kind === "personal" && s2.leadTeamIds.includes(it.team_id) || it.kind === "common" && (s2.managerSiteIds.includes(it.site_id) || s2.headSiteIds.includes(it.site_id));
    const stages = ["quote_wait", "quoting", "ordered", "received"];
    const rounds = ctx.db.all("order_rounds").slice().sort((a, b) => a.deadline_at.localeCompare(b.deadline_at));
    const roundId = String((_a = p == null ? void 0 : p.roundId) != null ? _a : "");
    const idx = rounds.findIndex((r) => r.id === roundId);
    const prevId = idx > 0 ? rounds[idx - 1].id : null;
    const pick = (rid) => itemsWithRef(ctx, ctx.db.all("order_items").filter((it) => it.round_id === rid && stages.includes(it.status) && inScope2(it)));
    return { items: pick(roundId), prevItems: prevId ? pick(prevId) : [], prevRoundId: prevId, scope: admin ? "all" : "mine" };
  }
  function delegateSave(ctx, p) {
    var _a;
    const approverId = String(p.approver_id || ctx.user.id);
    const admin = isAdminish(ctx.scope);
    if (approverId !== ctx.user.id && !admin) fail("forbidden", "본인의 승인 대리만 지정할 수 있습니다.");
    if (!hasOwnApproval(ctx.db, approverId)) fail("bad_input", "팀장 · 공용물품 관리자 · 동장만 승인 대리를 둘 수 있습니다.");
    const delegateId = String(p.delegate_id || "");
    const del = ctx.db.get("users", delegateId);
    if (!del || !del.active) fail("bad_input", "대리인을 고르세요.");
    if (delegateId === approverId) fail("bad_input", "본인을 대리인으로 지정할 수 없습니다.");
    const startsOn = String(p.starts_on || "").slice(0, 10);
    const endsOn = String(p.ends_on || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || !/^\d{4}-\d{2}-\d{2}$/.test(endsOn) || endsOn < startsOn) fail("bad_input", "기간을 바르게 입력하세요.");
    const overlap = ctx.db.all("approval_delegates").find((d) => !d.revoked_at && d.approver_id === approverId && d.id !== p.id && !(d.ends_on < startsOn || endsOn < d.starts_on));
    if (overlap) fail("bad_input", "같은 기간에 이미 대리인이 있습니다. 먼저 해제하거나 기간을 바꾸세요.");
    const fields = { approver_id: approverId, delegate_id: delegateId, starts_on: startsOn, ends_on: endsOn, note: String(p.note || "").slice(0, 200) };
    let row;
    if (p.id) {
      ctx.db.get("approval_delegates", p.id) || fail("not_found", "대리 지정을 찾을 수 없습니다.");
      row = ctx.db.update("approval_delegates", p.id, fields);
    } else row = ctx.db.insert("approval_delegates", { id: newId("dlg"), ...fields, created_by: ctx.user.id, created_at: kstIso(ctx.now) });
    audit(ctx, "delegate", row.id, p.id ? "update" : "create", "", `${delegateId} ${startsOn}~${endsOn}`);
    const approverName = ((_a = ctx.db.get("users", approverId)) == null ? void 0 : _a.name) || "";
    deliver(ctx, [{ userIds: [delegateId], kind: "delegate", title: `${approverName}님의 승인 대리로 지정되었습니다`, lines: [`${startsOn} ~ ${endsOn}${fields.note ? ` · ${fields.note}` : ""}`] }], !!p.email);
    return { delegate: row };
  }
  function delegateRevoke(ctx, p) {
    const d = ctx.db.get("approval_delegates", String(p.id)) || fail("not_found", "대리 지정을 찾을 수 없습니다.");
    if (d.approver_id !== ctx.user.id && !isAdminish(ctx.scope)) fail("forbidden", "본인의 승인 대리만 해제할 수 있습니다.");
    audit(ctx, "delegate", d.id, "revoke", `${d.delegate_id}`, "");
    return { delegate: ctx.db.update("approval_delegates", d.id, { revoked_at: kstIso(ctx.now) }) };
  }
  function delegateList(ctx) {
    const admin = isAdminish(ctx.scope);
    const today = kstDate(ctx.now);
    return {
      delegates: ctx.db.all("approval_delegates").filter((d) => (admin || d.approver_id === ctx.user.id || d.delegate_id === ctx.user.id) && !d.revoked_at && d.ends_on >= today).sort((a, b) => a.starts_on.localeCompare(b.starts_on))
    };
  }
  var SCOPES = ["order_approval", "final_order", "storage"];
  function reasonSave(ctx, p) {
    requireAdmin(ctx);
    const label = String(p.label || "").trim().slice(0, 80);
    if (!label) fail("bad_input", "문구를 입력하세요.");
    if (p.id) return { reason: ctx.db.update("quick_reasons", p.id, { label }) };
    if (!SCOPES.includes(p.scope)) fail("bad_input", "화면 종류가 올바르지 않습니다.");
    const order2 = ctx.db.all("quick_reasons").filter((r) => r.scope === p.scope).length + 1;
    return { reason: ctx.db.insert("quick_reasons", { id: newId("qr"), scope: p.scope, label, sort_order: order2, active: true }) };
  }
  function reasonRemove(ctx, p) {
    requireAdmin(ctx);
    ctx.db.remove("quick_reasons", String(p.id));
    return { removed: 1 };
  }
  function logExport(ctx, p) {
    var _a;
    audit(ctx, "export", String(p.kind || "").slice(0, 40), "export", "", String((_a = p.rows) != null ? _a : ""), String(p.file || "").slice(0, 120));
    return { ok: true };
  }
  function monthBucket(it, month, isNow) {
    var _a, _b, _c;
    const est = ((_a = it.ref_price) != null ? _a : 0) * it.quantity;
    if ((it.status === "ordered" || it.status === "received") && (it.ordered_at || "").slice(0, 7) === month)
      return { bucket: "ordered", amount: (_c = it.amount) != null ? _c : ((_b = it.unit_price) != null ? _b : 0) * it.quantity, estimate: false };
    if (isNow && (it.status === "quote_wait" || it.status === "quoting"))
      return it.unit_price != null ? { bucket: "planned", amount: it.unit_price * it.quantity, estimate: false } : { bucket: "planned", amount: est, estimate: true };
    if (isNow && it.status === "pending") return { bucket: "pending", amount: est, estimate: true };
    return null;
  }
  function teamMonthItems(ctx, p) {
    const thisMonth = kstDate(ctx.now).slice(0, 7);
    const month = /^\d{4}-\d{2}$/.test(String((p == null ? void 0 : p.month) || "")) ? String(p.month) : thisMonth;
    const isNow = month === thisMonth;
    const kind = (p == null ? void 0 : p.kind) === "site" ? "site" : "team";
    const id = String((p == null ? void 0 : p.id) || "");
    const items = itemsWithRef(ctx, ctx.db.all("order_items").filter((it) => kind === "team" ? it.kind === "personal" && it.team_id === id : it.kind === "common" && it.site_id === id));
    const rows = items.map((it) => ({ it, b: monthBucket(it, month, isNow) })).filter((x) => x.b).map(({ it, b }) => ({
      id: it.id,
      product_name: it.product_name,
      cat_no: it.cat_no,
      size: it.size,
      quantity: it.quantity,
      requester_id: it.requester_id,
      status: it.status,
      vendor_name: it.vendor_name,
      unit_price: it.unit_price,
      ref_price: it.ref_price,
      ordered_at: it.ordered_at,
      lead_time: it.lead_time,
      expected_on: expectedOf(it),
      item_no: it.item_no,
      round_id: it.round_id,
      requested_at: it.requested_at,
      qr_state: it.qr_state,
      bucket: b.bucket,
      amount: b.amount,
      estimate: b.estimate
    })).sort((a, b) => (b.ordered_at || b.requested_at || "").localeCompare(a.ordered_at || a.requested_at || ""));
    return { month, items: rows };
  }
  function teamMonth(ctx, p) {
    const thisMonth = kstDate(ctx.now).slice(0, 7);
    const month = /^\d{4}-\d{2}$/.test(String((p == null ? void 0 : p.month) || "")) ? String(p.month) : thisMonth;
    const isNow = month === thisMonth;
    const zero = () => ({ ordered: 0, planned: 0, pending: 0, count: 0 });
    const teams = /* @__PURE__ */ new Map();
    const sites = /* @__PURE__ */ new Map();
    const common = zero();
    const items = itemsWithRef(ctx, ctx.db.all("order_items").filter((it) => ["pending", "quote_wait", "quoting", "ordered", "received"].includes(it.status)));
    for (const it of items) {
      if (it.kind !== "common" && !it.team_id) continue;
      const bucket = it.kind === "common" ? sites.get(it.site_id) || (sites.set(it.site_id, zero()), sites.get(it.site_id)) : teams.get(it.team_id) || (teams.set(it.team_id, zero()), teams.get(it.team_id));
      const b = monthBucket(it, month, isNow);
      if (!b) continue;
      bucket[b.bucket] += b.amount;
      bucket.count++;
    }
    return {
      month,
      isNow,
      teams: ctx.db.all("teams").filter((t) => t.active).sort((a, b) => a.sort_order - b.sort_order).map((t) => {
        var _a;
        return { team_id: t.id, name: t.name, budget: (_a = t.monthly_budget) != null ? _a : null, ...teams.get(t.id) || zero() };
      }),
      sites: ctx.db.all("sites").filter((x) => x.active).sort((a, b) => a.sort_order - b.sort_order).map((x) => {
        var _a;
        return { site_id: x.id, name: x.name, budget: (_a = x.monthly_budget) != null ? _a : null, ...sites.get(x.id) || zero() };
      }),
      common: Array.from(sites.values()).reduce((a, b) => ({ ordered: a.ordered + b.ordered, planned: a.planned + b.planned, pending: a.pending + b.pending, count: a.count + b.count }), common)
    };
  }

  // server/src/handlers/inventory.ts
  function list3(ctx) {
    const st = getSettings(ctx);
    const usages = ctx.db.all("inventory_usages").filter((u) => u.user_id === ctx.user.id).sort((a, b) => b.used_at.localeCompare(a.used_at)).slice(0, 50);
    const audits = ctx.db.all("stock_audits").slice().sort((a, b) => b.at.localeCompare(a.at));
    const lastAudit = {};
    for (const a of audits) if (!lastAudit[a.site_id]) lastAudit[a.site_id] = a;
    return {
      items: ctx.db.all("inventory_items"),
      myUsages: usages,
      frequent: Array.from(frequentKeys(ctx.db.all("order_items"), ctx.now, st.freq_window_months, st.freq_min_orders)),
      onOrder: onOrderMap(ctx.db.all("order_items")),
      lastAudit
    };
  }
  var use = (ctx, p) => {
    var _a;
    return useStock(ctx, String(p.id), (_a = num(p.qty)) != null ? _a : 0);
  };
  var undoUse = (ctx, p) => undoUsage(ctx, String(p.usageId));
  function canManage(ctx, siteId) {
    const s2 = ctx.scope;
    return isAdminish(s2) || s2.managerSiteIds.includes(siteId) || s2.headSiteIds.includes(siteId) || s2.leadTeamIds.length > 0 && ctx.user.work_site_id === siteId;
  }
  var TEMPS2 = ["RT", "4C", "-20C", "-80C", "-196C", ""];
  function adjust(ctx, p) {
    var _a, _b;
    let inv = ctx.db.get("inventory_items", p.id) || fail("not_found", "재고 항목을 찾을 수 없습니다.");
    if (!canManage(ctx, inv.site_id)) fail("forbidden", "이 사이트 재고를 수정할 권한이 없습니다.");
    const patch = {};
    if ("storage_place_id" in p) patch.storage_place_id = String(p.storage_place_id || "");
    if ("storage_temp" in p && TEMPS2.includes(p.storage_temp)) patch.storage_temp = p.storage_temp;
    for (const k of ["location2", "location3", "product_name", "brand", "size", "category", "exp_category"]) if (k in p) patch[k] = String((_a = p[k]) != null ? _a : "").slice(0, 200);
    if ("product_name" in p && !String(p.product_name || "").trim()) fail("bad_input", "품목명은 비울 수 없습니다.");
    if ("cat_no" in p) {
      patch.cat_no = String((_b = p.cat_no) != null ? _b : "");
      patch.cat_no_norm = catNorm(patch.cat_no);
    }
    if (Object.keys(patch).length) inv = ctx.db.update("inventory_items", inv.id, patch);
    if ("quantity" in p) {
      const q = num(p.quantity);
      if (q === null || q < 0) fail("bad_input", "수량은 0 이상이어야 합니다.");
      audit(ctx, "inventory", inv.id, "adjust", String(inv.quantity), String(q), String(p.reason || ""));
      inv = setStockQty(ctx, inv, q);
    }
    return { inventory: inv };
  }
  function create(ctx, p) {
    var _a;
    const siteId = String(p.site_id || "");
    if (!ctx.db.get("sites", siteId)) fail("bad_input", "사이트를 고르세요.");
    if (!canManage(ctx, siteId)) fail("forbidden", "이 사이트 재고를 추가할 권한이 없습니다.");
    const name = String(p.product_name || "").trim();
    if (!name) fail("bad_input", "품명을 입력하세요.");
    const q = (_a = num(p.quantity)) != null ? _a : 0;
    const inv = ctx.db.insert("inventory_items", {
      id: `inv_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      site_id: siteId,
      category: String(p.category || ""),
      product_name: name,
      brand: String(p.brand || ""),
      cat_no: String(p.cat_no || ""),
      cat_no_norm: catNorm(p.cat_no),
      size: String(p.size || ""),
      storage_temp: TEMPS2.includes(p.storage_temp) ? p.storage_temp : "",
      quantity: 0,
      storage_place_id: String(p.storage_place_id || ""),
      location2: String(p.location2 || ""),
      location3: "",
      exp_category: String(p.exp_category || ""),
      last_received_at: "",
      source_item_id: "",
      zero_since: ""
    });
    return { inventory: setStockQty(ctx, inv, q) };
  }
  function setMin(ctx, p) {
    const lines2 = Array.isArray(p == null ? void 0 : p.lines) ? p.lines : [{ id: p.id, min_qty: p.min_qty }];
    const s2 = ctx.scope;
    const out = lines2.map((l) => {
      var _a;
      const inv = ctx.db.get("inventory_items", String(l.id)) || fail("not_found", "재고 항목을 찾을 수 없습니다.");
      if (!(isAdminish(s2) || s2.headSiteIds.includes(inv.site_id))) fail("forbidden", `${inv.product_name}: 최소 보유 권장 수량을 정할 권한이 없습니다.`);
      const v = l.min_qty === "" || l.min_qty === null || l.min_qty === void 0 ? null : num(l.min_qty);
      if (v !== null && v < 0) fail("bad_input", "권장 수량은 0 이상이어야 합니다.");
      if (v !== inv.min_qty) audit(ctx, "inventory", inv.id, "min_qty", String((_a = inv.min_qty) != null ? _a : ""), String(v != null ? v : ""));
      return ctx.db.update("inventory_items", inv.id, { min_qty: v });
    });
    return { items: out };
  }
  function stockAudit(ctx, p) {
    const siteId = String(p.site_id || "");
    if (!ctx.db.get("sites", siteId)) fail("bad_input", "사이트를 고르세요.");
    const s2 = ctx.scope;
    const can = isAdminish(s2) || s2.managerSiteIds.includes(siteId) || s2.headSiteIds.includes(siteId) || s2.leadTeamIds.length > 0 && ctx.user.work_site_id === siteId;
    if (!can) fail("forbidden", "이 사이트의 재고 실사를 할 권한이 없습니다.");
    const lines2 = Array.isArray(p.lines) ? p.lines : [];
    const checked = Array.isArray(p.checked_ids) ? p.checked_ids : [];
    const auditId = newId("aud");
    let changed = 0;
    for (const l of lines2) {
      const inv = ctx.db.get("inventory_items", String(l.id));
      if (!inv || inv.site_id !== siteId) fail("bad_input", "이 사이트의 재고가 아닌 줄이 있습니다.");
      const q = num(l.qty);
      if (q === null || q < 0) fail("bad_input", `${inv.product_name}: 실제 수량은 0 이상의 숫자여야 합니다.`);
      if (q === inv.quantity) continue;
      ctx.db.insert("stock_audit_lines", { id: newId("aul"), audit_id: auditId, inventory_item_id: inv.id, qty_before: inv.quantity, qty_after: q });
      audit(ctx, "inventory", inv.id, "stock_audit", String(inv.quantity), String(q));
      setStockQty(ctx, inv, q);
      changed++;
    }
    const row = ctx.db.insert("stock_audits", {
      id: auditId,
      site_id: siteId,
      user_id: ctx.user.id,
      at: kstIso(ctx.now),
      checked_count: Math.max(checked.length, lines2.length),
      changed_count: changed
    });
    return { audit: row };
  }
  function flagLow(ctx, p) {
    const inv = ctx.db.get("inventory_items", String(p.id)) || fail("not_found", "재고 항목을 찾을 수 없습니다.");
    const on = p.on !== false;
    audit(ctx, "inventory", inv.id, on ? "low" : "low_clear", inv.low_at || "", on ? kstIso(ctx.now) : "");
    return { inventory: ctx.db.update("inventory_items", inv.id, on ? { low_at: kstIso(ctx.now), low_by: ctx.user.id } : { low_at: "", low_by: "" }) };
  }
  function plusOne(ctx, p) {
    const inv = ctx.db.get("inventory_items", String(p.id)) || fail("not_found", "재고 항목을 찾을 수 없습니다.");
    if (!canManage(ctx, inv.site_id)) fail("forbidden", "수량을 늘리는 것은 공용물품 관리자 · 동장 · 행정담당자가 합니다. 잘못 뺐으면 아래 ‘내가 소모 처리한 내역’에서 되돌리세요.");
    audit(ctx, "inventory", inv.id, "adjust", String(inv.quantity), String(inv.quantity + 1), "+1");
    return { inventory: setStockQty(ctx, inv, inv.quantity + 1) };
  }
  function importStock(ctx, p) {
    if (!isAdminish(ctx.scope)) fail("forbidden", "재고 가져오기는 행정담당자 · 사이트 관리자만 합니다.");
    const items = Array.isArray(p.items) ? p.items : [];
    if (!items.length) fail("bad_input", "가져올 품목이 없습니다.");
    const sites = new Set(ctx.db.all("sites").map((s2) => s2.id));
    const keyOf = (site, cat, name) => `${site}|${catNorm(cat) || "n:" + name.toLowerCase()}`;
    const have = new Map(ctx.db.all("inventory_items").map((r) => [keyOf(r.site_id, r.cat_no, r.product_name), r.id]));
    let added = 0, skipped = 0, updated = 0;
    for (const x of items) {
      const site = String(x.site_id || "");
      const name = String(x.product_name || "").trim().slice(0, 300);
      if (!sites.has(site) || !name) {
        skipped++;
        continue;
      }
      const cat = String(x.cat_no || "").trim().slice(0, 100);
      const key = keyOf(site, cat, name);
      const rec = /^\d{4}-\d{2}-\d{2}/.test(String(x.received_at || "")) ? String(x.received_at).slice(0, 10) : "";
      const existingId = have.get(key);
      if (existingId) {
        const cur = ctx.db.get("inventory_items", existingId);
        if (!rec || rec <= (cur.last_received_at || "").slice(0, 10)) {
          skipped++;
          continue;
        }
        const patch = { last_received_at: `${rec}T09:00:00+09:00`, low_at: "", low_by: "" };
        if (!cur.storage_temp && TEMPS2.includes(x.storage_temp) && x.storage_temp) patch.storage_temp = x.storage_temp;
        if (!cur.location2 && x.detail) patch.location2 = String(x.detail).slice(0, 200);
        const q2 = Math.max(0, Math.round(Number(x.quantity) || 0));
        audit(ctx, "inventory", cur.id, "import_update", String(cur.quantity), String(q2));
        setStockQty(ctx, ctx.db.update("inventory_items", cur.id, patch), q2);
        updated++;
        continue;
      }
      const q = Math.max(0, Math.round(Number(x.quantity) || 0));
      const made = ctx.db.insert("inventory_items", {
        id: newId("inv"),
        site_id: site,
        category: String(x.category || "").slice(0, 100),
        product_name: name,
        brand: String(x.brand || "").slice(0, 100),
        cat_no: cat,
        cat_no_norm: catNorm(cat),
        size: String(x.size || "").slice(0, 100),
        storage_temp: TEMPS2.includes(x.storage_temp) ? x.storage_temp : "",
        quantity: q,
        storage_place_id: "",
        location2: String(x.detail || "").slice(0, 200),
        location3: "",
        exp_category: String(x.exp_category || "").slice(0, 100),
        last_received_at: /^\d{4}-\d{2}-\d{2}/.test(String(x.received_at || "")) ? `${x.received_at}T09:00:00+09:00` : "",
        source_item_id: "import",
        zero_since: q > 0 ? "" : String(x.received_at || ""),
        min_qty: null
      });
      have.set(key, made.id);
      added++;
    }
    audit(ctx, "inventory", "import", "import", "", `${added} added · ${updated} updated · ${skipped} skipped`);
    return { added, updated, skipped };
  }
  function setRemaining(ctx, p) {
    let inv = ctx.db.get("inventory_items", String(p.id)) || fail("not_found", "재고 항목을 찾을 수 없습니다.");
    const q = num(p.qty);
    if (q === null || q < 0 || !Number.isInteger(q)) fail("bad_input", "남은 수량은 0 이상의 정수로 적어 주세요.");
    if (q < inv.quantity) {
      useStock(ctx, inv.id, inv.quantity - q);
    } else if (q > inv.quantity) {
      if (!canManage(ctx, inv.site_id)) fail("forbidden", "수량을 늘리는 것은 공용물품 관리자 · 동장 · 행정담당자가 합니다. 잘못 뺐으면 아래 ‘내가 소모 처리한 내역’에서 되돌리세요.");
      audit(ctx, "inventory", inv.id, "adjust", String(inv.quantity), String(q), "remaining");
      setStockQty(ctx, inv, q);
    }
    inv = ctx.db.get("inventory_items", inv.id);
    if (p.low) inv = ctx.db.update("inventory_items", inv.id, { low_at: kstIso(ctx.now), low_by: ctx.user.id });
    return { inventory: inv };
  }
  function importList(ctx, p) {
    var _a;
    if (!isAdminish(ctx.scope)) fail("forbidden", "재고 가져오기는 행정담당자 · 사이트 관리자만 합니다.");
    const items = Array.isArray(p.items) ? p.items : [];
    if (!items.length) fail("bad_input", "가져올 품목이 없습니다.");
    const sites = new Set(ctx.db.all("sites").map((x) => x.id));
    const norm = (v) => v.toLowerCase().replace(/\s/g, "");
    const places = new Map(ctx.db.all("storage_places").map((pl) => [`${pl.site_id}|${norm(pl.name)}`, pl.id]));
    let placesMade = 0;
    const placeId = (site, name, temp) => {
      const n = String(name || "").trim().slice(0, 100);
      if (!n) return "";
      const k = `${site}|${norm(n)}`;
      if (places.has(k)) return places.get(k);
      const order2 = ctx.db.all("storage_places").filter((x) => x.site_id === site).length + 1;
      const pl = ctx.db.insert("storage_places", { id: newId("plc"), site_id: site, name: n, temp: TEMPS2.includes(temp) ? temp : "", sort_order: order2 });
      places.set(k, pl.id);
      placesMade++;
      return pl.id;
    };
    const keyOf = (site, cat, name) => `${site}|${catNorm(cat) || "n:" + name.toLowerCase()}`;
    const have = new Map(ctx.db.all("inventory_items").map((r) => [keyOf(r.site_id, r.cat_no, r.product_name), r.id]));
    let added = 0, updated = 0, skipped = 0;
    for (const x of items) {
      const site = String(x.site_id || "");
      const name = String(x.product_name || "").trim().slice(0, 300);
      if (!sites.has(site) || !name) {
        skipped++;
        continue;
      }
      const cat = String(x.cat_no || "").trim().slice(0, 100);
      let temp = TEMPS2.includes(x.storage_temp) ? x.storage_temp : "";
      const plc = placeId(site, x.place_name, temp);
      if (!temp && plc) temp = ((_a = ctx.db.get("storage_places", plc)) == null ? void 0 : _a.temp) || "";
      const q = Math.max(0, Math.round(Number(x.quantity) || 0));
      const fields = {
        storage_place_id: plc,
        location2: String(x.location2 || "").slice(0, 200),
        location3: String(x.location3 || "").slice(0, 300),
        ...x.exp_category ? { exp_category: String(x.exp_category).slice(0, 100) } : {},
        ...temp ? { storage_temp: temp } : {}
      };
      const k = keyOf(site, cat, name);
      const existingId = have.get(k);
      if (existingId) {
        const cur = ctx.db.get("inventory_items", existingId);
        const patch = { ...fields, ...x.brand && !cur.brand ? { brand: String(x.brand).slice(0, 100) } : {} };
        if (!plc) delete patch.storage_place_id;
        audit(ctx, "inventory", cur.id, "import_list", String(cur.quantity), String(q));
        setStockQty(ctx, ctx.db.update("inventory_items", cur.id, patch), q);
        updated++;
        continue;
      }
      const made = ctx.db.insert("inventory_items", {
        id: newId("inv"),
        site_id: site,
        category: "",
        product_name: name,
        brand: String(x.brand || "").slice(0, 100),
        cat_no: cat,
        cat_no_norm: catNorm(cat),
        size: "",
        storage_temp: temp,
        quantity: q,
        exp_category: "",
        last_received_at: "",
        source_item_id: "import_list",
        zero_since: "",
        min_qty: null,
        ...fields
      });
      have.set(k, made.id);
      added++;
    }
    const filled = fillFromOrders(ctx);
    audit(ctx, "inventory", "import_list", "import", "", `${added} added · ${updated} updated · ${skipped} skipped · places ${placesMade} · filled ${filled}`);
    return { added, updated, skipped, placesMade, filled };
  }
  function fillFromOrders(ctx, siteId = "") {
    const best = /* @__PURE__ */ new Map();
    const offer = (k, x) => {
      if (!k) return;
      const cur = best.get(k);
      if (!cur) {
        best.set(k, x);
        return;
      }
      const [nw, old] = x.at >= cur.at ? [x, cur] : [cur, x];
      best.set(k, { at: nw.at, category: nw.category || old.category, exp_category: nw.exp_category || old.exp_category, size: nw.size || old.size, brand: nw.brand || old.brand });
    };
    for (const x of ctx.db.all("past_items")) offer(x.cat_no_norm, { at: x.ordered_at || "", category: x.product_group || "", exp_category: x.exp_type || "", size: x.size || "", brand: x.brand || "" });
    for (const it of ctx.db.all("order_items")) if (it.status !== "cart" && it.status !== "canceled") offer(it.cat_no_norm, { at: (it.requested_at || it.created_at || "").slice(0, 10), category: it.product_group || "", exp_category: it.exp_type || "", size: it.size || "", brand: it.brand || "" });
    let n = 0;
    for (const r of ctx.db.all("inventory_items")) {
      if (siteId && r.site_id !== siteId) continue;
      const info = best.get(r.cat_no_norm);
      if (!info) continue;
      const patch = {};
      for (const k of ["category", "exp_category", "size", "brand"]) if (!String(r[k] || "").trim() && info[k]) patch[k] = info[k];
      if (Object.keys(patch).length) {
        ctx.db.update("inventory_items", r.id, patch);
        n++;
      }
    }
    return n;
  }
  function fillInfo(ctx, p) {
    const siteId = String((p == null ? void 0 : p.site_id) || "");
    if (siteId ? !canManage(ctx, siteId) : !isAdminish(ctx.scope)) fail("forbidden", "이 사이트 재고를 고칠 권한이 없습니다.");
    const n = fillFromOrders(ctx, siteId);
    audit(ctx, "inventory", siteId || "all", "fill_info", "", String(n));
    return { filled: n };
  }

  // server/src/handlers/notify.ts
  function resolveGroups(ctx, groups, userIds) {
    const users = ctx.db.all("users").filter((u) => u.active);
    const teams = ctx.db.all("teams");
    const sites = ctx.db.all("sites");
    const out = [...userIds];
    for (const g of groups || []) {
      if (g.type === "all") out.push(...users.map((u) => u.id));
      if (g.type === "team") out.push(...users.filter((u) => u.team_id === g.id).map((u) => u.id));
      if (g.type === "site") out.push(...users.filter((u) => u.work_site_id === g.id).map((u) => u.id));
      if (g.type === "role") {
        if (g.id === "site_admin" || g.id === "admin_officer") out.push(...users.filter((u) => (u.roles || []).includes(g.id)).map((u) => u.id));
        if (g.id === "team_lead") out.push(...teams.filter((t) => t.active).flatMap((t) => teamLeads(t)));
        if (g.id === "common_manager") out.push(...sites.filter((s2) => s2.active).map((s2) => s2.manager_user_id));
        if (g.id === "site_head") out.push(...sites.filter((s2) => s2.active).map((s2) => s2.head_user_id));
        if (g.id === "enrolled") out.push(...users.filter((u) => u.enrollment !== "graduated").map((u) => u.id));
      }
    }
    const active = new Set(users.map((u) => u.id));
    return uniq(out.filter((id) => id && active.has(id)));
  }
  function canSend(ctx) {
    if (!(isAdminish(ctx.scope) || hasApproval(ctx.scope))) fail("forbidden", "알림을 보낼 권한이 없습니다.");
  }
  function preview(ctx, p) {
    if (p.event) {
      const items = loadItems(ctx, p.ids);
      return previewRecipients(ctx, p.event, items);
    }
    const ids = resolveGroups(ctx, p.groups || [], p.user_ids || []);
    const emails = uniq(ctx.db.all("users").filter((u) => ids.includes(u.id) && u.email).map((u) => u.email.toLowerCase()));
    return { count: ids.length, emailCount: emails.length, quota: emailQuota(ctx) };
  }
  function send(ctx, p) {
    canSend(ctx);
    const subject = String(p.subject || "").trim().slice(0, 200);
    const body = String(p.body || "").trim().slice(0, 5e3);
    if (!subject || !body) fail("bad_input", "제목과 내용을 입력하세요.");
    const ids = resolveGroups(ctx, p.groups || [], p.user_ids || []);
    if (!ids.length) fail("bad_input", "받는 사람이 없습니다.");
    const count = broadcast(ctx, ids, "manual", subject, body, !!p.email);
    const row = ctx.db.insert("notifications", {
      id: newId("ntf"),
      sender_id: ctx.user.id,
      subject,
      body,
      groups: p.groups || [],
      user_ids: p.user_ids || [],
      recipient_count: count,
      emailed: !!p.email,
      sent_at: kstIso(ctx.now)
    });
    return { notification: row };
  }
  function history(ctx) {
    canSend(ctx);
    return { notifications: ctx.db.all("notifications").slice().sort((a, b) => b.sent_at.localeCompare(a.sent_at)).slice(0, 50) };
  }
  function inbox(ctx) {
    const rows = ctx.db.all("inbox").filter((r) => r.user_id === ctx.user.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const items = rows.slice(0, 100).map((r) => ({ ...r, done: inboxDone(ctx, r) }));
    return { items, unread: rows.filter((r) => !r.read).length };
  }
  function inboxDone(ctx, r) {
    const waiting = {
      submit: (it) => it.status === "pending",
      quote_review: (it) => it.qr_state === "requested" && (it.status === "quote_wait" || it.status === "quoting"),
      admin_revise: (it) => it.status === "revision_requested" && it.revision_to === "approver",
      revise: (it) => it.status === "revision_requested" && it.revision_to === "requester",
      forward: (it) => it.status === "revision_requested" && it.revision_to === "requester"
    };
    const w = waiting[r.kind];
    if (!w) return false;
    const ids = (r.item_ids || r.item_id || "").split(",").filter(Boolean);
    if (ids.length) return ids.every((id) => {
      const it = ctx.db.get("order_items", id);
      return !it || !w(it);
    });
    const mineScope = (it) => r.kind === "revise" || r.kind === "forward" ? it.requester_id === ctx.user.id : approvalRole(ctx.scope, it) !== null;
    return !ctx.db.all("order_items").some((it) => mineScope(it) && w(it));
  }
  function markRead(ctx, p) {
    const ids = Array.isArray(p == null ? void 0 : p.ids) ? p.ids : null;
    let n = 0;
    for (const r of ctx.db.all("inbox")) {
      if (r.user_id !== ctx.user.id || r.read) continue;
      if (ids && !ids.includes(r.id)) continue;
      ctx.db.update("inbox", r.id, { read: true });
      n++;
    }
    return { updated: n };
  }
  function canSee(ctx, itemId) {
    const it = loadItem(ctx, itemId);
    const s2 = ctx.scope;
    const ok = it.requester_id === ctx.user.id || isAdminish(s2) || approvalRole(s2, it) !== null || headCanEdit(s2, it) || canReceive(s2, it);
    if (!ok) fail("forbidden", "이 품목을 볼 권한이 없습니다.");
    return it;
  }
  function itemThread(ctx, p) {
    const it = canSee(ctx, String(p.itemId));
    return {
      item: it,
      comments: ctx.db.all("comments").filter((c) => c.item_id === it.id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
      history: ctx.db.all("audit_logs").filter((a) => a.entity === "order_item" && a.entity_id === it.id).sort((a, b) => a.at.localeCompare(b.at))
    };
  }
  function addComment(ctx, p) {
    const it = canSee(ctx, String(p.itemId));
    const body = String(p.body || "").trim().slice(0, 2e3);
    if (!body) fail("bad_input", "메모를 입력하세요.");
    const c = ctx.db.insert("comments", { id: newId("cmt"), item_id: it.id, user_id: ctx.user.id, body, created_at: kstIso(ctx.now) });
    return { comment: c };
  }

  // server/src/handlers/settings.ts
  var s = (v, max = 200) => String(v != null ? v : "").trim().slice(0, max);
  var userExists = (ctx, id) => !id || !!ctx.db.get("users", id) || fail("bad_input", "선택한 사용자를 찾을 수 없습니다.");
  function budgetOf(v) {
    if (v === "" || v === null || v === void 0) return null;
    const b = Number(String(v).replace(/[,\s원]/g, ""));
    if (!(Number.isFinite(b) && b >= 0)) fail("bad_input", "한 달 예산은 0 이상의 숫자로 적어 주세요.");
    return Math.round(b);
  }
  function teamSave(ctx, p) {
    requireAdmin(ctx);
    userExists(ctx, s(p.lead_user_id));
    userExists(ctx, s(p.lead2_user_id));
    const name = s(p.name);
    if (!name) fail("bad_input", "팀 이름을 입력하세요.");
    let lead = s(p.lead_user_id), lead2 = s(p.lead2_user_id);
    if (!lead && lead2) {
      lead = lead2;
      lead2 = "";
    }
    if (lead2 === lead) lead2 = "";
    const patch = { name, lead_user_id: lead, lead2_user_id: lead2, active: p.active !== false };
    if (p.monthly_budget !== void 0) patch.monthly_budget = budgetOf(p.monthly_budget);
    if (p.id) {
      const cur = ctx.db.get("teams", p.id) || fail("not_found", "팀을 찾을 수 없습니다.");
      audit(ctx, "team", p.id, "update", JSON.stringify({ name: cur.name, lead: cur.lead_user_id, lead2: cur.lead2_user_id || "" }), JSON.stringify(patch));
      return { team: ctx.db.update("teams", p.id, patch) };
    }
    const order2 = ctx.db.all("teams").length + 1;
    return { team: ctx.db.insert("teams", { id: newId("team"), sort_order: order2, ...patch }) };
  }
  function teamMerge(ctx, p) {
    requireAdmin(ctx);
    const from = ctx.db.get("teams", s(p.from)) || fail("not_found", "합칠 팀을 찾을 수 없습니다.");
    const into = ctx.db.get("teams", s(p.into)) || fail("not_found", "합쳐질 팀을 찾을 수 없습니다.");
    if (from.id === into.id) fail("bad_input", "같은 팀끼리는 합칠 수 없습니다.");
    const users = ctx.db.all("users").filter((u) => u.team_id === from.id);
    users.forEach((u) => ctx.db.update("users", u.id, { team_id: into.id }));
    const items = ctx.db.all("order_items").filter((i) => i.team_id === from.id);
    items.forEach((i) => ctx.db.update("order_items", i.id, { team_id: into.id }));
    const patch = { active: false };
    const name = s(p.name);
    ctx.db.update("teams", from.id, patch);
    const intoPatch = {};
    if (name && name !== into.name) intoPatch.name = name;
    if ("monthly_budget" in p) intoPatch.monthly_budget = budgetOf(p.monthly_budget);
    if (Object.keys(intoPatch).length) ctx.db.update("teams", into.id, intoPatch);
    audit(ctx, "team", into.id, "merge", from.id, JSON.stringify({ from: from.name, into: into.name, ...intoPatch, users: users.length, items: items.length }));
    return { users: users.length, items: items.length };
  }
  function siteSave(ctx, p) {
    requireAdmin(ctx);
    userExists(ctx, s(p.manager_user_id));
    userExists(ctx, s(p.head_user_id));
    const patch = {
      name: s(p.name),
      manager_user_id: s(p.manager_user_id),
      head_user_id: s(p.head_user_id),
      ship_label: s(p.ship_label),
      hint: s(p.hint),
      active: p.active !== false,
      ...p.monthly_budget !== void 0 ? { monthly_budget: budgetOf(p.monthly_budget) } : {}
    };
    if (!patch.name) fail("bad_input", "사이트 이름을 입력하세요.");
    if (p.id) {
      ctx.db.get("sites", p.id) || fail("not_found", "사이트를 찾을 수 없습니다.");
      audit(ctx, "site", p.id, "update", "", JSON.stringify(patch));
      return { site: ctx.db.update("sites", p.id, patch) };
    }
    return { site: ctx.db.insert("sites", { id: newId("site"), sort_order: ctx.db.all("sites").length + 1, ...patch }) };
  }
  var TEMPS3 = ["RT", "4C", "-20C", "-80C", "-196C", ""];
  function placeSave(ctx, p) {
    requireAdmin(ctx);
    const site = ctx.db.get("sites", s(p.site_id)) || fail("bad_input", "사이트를 고르세요.");
    const name = s(p.name);
    if (!name) fail("bad_input", "보관 장소 이름을 입력하세요.");
    const temp = TEMPS3.includes(p.temp) ? p.temp : "";
    if (p.id) return { place: ctx.db.update("storage_places", p.id, { name, temp }) };
    const order2 = ctx.db.all("storage_places").filter((x) => x.site_id === site.id).length + 1;
    return { place: ctx.db.insert("storage_places", { id: newId("plc"), site_id: site.id, name, temp, sort_order: order2 }) };
  }
  function placeRemove(ctx, p) {
    requireAdmin(ctx);
    if (ctx.db.all("inventory_items").some((i) => i.storage_place_id === p.id && i.quantity > 0))
      fail("bad_state", "재고가 남아 있는 보관 장소는 지울 수 없습니다. 먼저 재고를 옮기세요.");
    ctx.db.remove("storage_places", p.id);
    return { removed: 1 };
  }
  function roundSave(ctx, p) {
    requireAdmin(ctx);
    const name = s(p.name);
    const deadline = s(p.deadline_at).slice(0, 10);
    if (!name) fail("bad_input", "차수 이름을 입력하세요.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) fail("bad_input", "마감일을 YYYY-MM-DD로 입력하세요.");
    const status = ["open", "closed", "done"].includes(p.status) ? p.status : "open";
    if (p.id) {
      const cur = ctx.db.get("order_rounds", p.id) || fail("not_found", "차수를 찾을 수 없습니다.");
      audit(ctx, "round", p.id, "update", `${cur.name} ${cur.deadline_at} ${cur.status}`, `${name} ${deadline} ${status}`);
      return { round: ctx.db.update("order_rounds", p.id, { name, deadline_at: deadline, status }) };
    }
    const round = ctx.db.insert("order_rounds", { id: newId("rnd"), name, deadline_at: deadline, status });
    prefillColumns(ctx, round.id);
    return { round };
  }
  function prefillColumns(ctx, roundId) {
    ctx.db.all("vendor_names").filter((v) => v.prefill_next_round && v.active !== false).forEach((v, i) => ctx.db.insert("round_vendor_columns", { id: newId("col"), round_id: roundId, column_no: i + 1, vendor_name: v.name }));
  }
  function vendorSave(ctx, p) {
    requireAdmin(ctx);
    const name = s(p.name, 100);
    if (!name) fail("bad_input", "업체 이름을 입력하세요.");
    const patch = {
      name,
      contact_person: s(p.contact_person, 60),
      phone: s(p.phone, 40),
      email: s(p.email, 120),
      prefill_next_round: !!p.prefill_next_round,
      active: p.active !== false
    };
    if (ctx.db.all("vendor_names").some((v2) => v2.name === name && v2.id !== p.id && v2.active !== false)) fail("bad_input", "이미 있는 업체 이름입니다.");
    if (p.id) {
      const cur = ctx.db.get("vendor_names", p.id) || fail("not_found", "업체를 찾을 수 없습니다.");
      audit(ctx, "vendor", p.id, "update", cur.name, name);
      return { vendor: ctx.db.update("vendor_names", p.id, patch) };
    }
    const old = ctx.db.all("vendor_names").find((v2) => v2.name === name);
    if (old) return { vendor: ctx.db.update("vendor_names", old.id, patch) };
    const v = ctx.db.insert("vendor_names", { id: newId("ven"), ...patch });
    audit(ctx, "vendor", v.id, "create", "", name);
    return { vendor: v };
  }
  function vendorRemove(ctx, p) {
    requireAdmin(ctx);
    const v = ctx.db.get("vendor_names", p.id) || fail("not_found", "업체를 찾을 수 없습니다.");
    audit(ctx, "vendor", v.id, "remove", v.name, "");
    ctx.db.update("vendor_names", v.id, { active: false, prefill_next_round: false });
    return { removed: 1 };
  }
  function vendorList(ctx) {
    requireAdmin(ctx);
    return { vendors: ctx.db.all("vendor_names").filter((v) => v.active !== false).sort((a, b) => a.name.localeCompare(b.name)) };
  }
  var OPTION_TYPES = ["product_group", "exp_type", "project_tag"];
  function optionSave(ctx, p) {
    requireAdmin(ctx);
    const label = s(p.label, 100);
    if (!label) fail("bad_input", "항목 이름을 입력하세요.");
    if (p.id) return { option: ctx.db.update("options", p.id, { label, active: p.active !== false }) };
    if (!OPTION_TYPES.includes(p.type)) fail("bad_input", "항목 종류가 올바르지 않습니다.");
    const order2 = ctx.db.all("options").filter((o) => o.type === p.type).length + 1;
    return { option: ctx.db.insert("options", { id: newId("opt"), type: p.type, label, sort_order: order2, active: true }) };
  }
  function optionRemove(ctx, p) {
    requireAdmin(ctx);
    ctx.db.remove("options", p.id);
    return { removed: 1 };
  }
  function settingsSave(ctx, p) {
    var _a, _b, _c, _d, _e;
    requireAdmin(ctx);
    const cur = getSettings(ctx);
    const v = p.value || {};
    const next = {
      freq_window_months: Math.max(1, Math.min(36, (_a = num(v.freq_window_months)) != null ? _a : cur.freq_window_months)),
      freq_min_orders: Math.max(1, Math.min(50, (_b = num(v.freq_min_orders)) != null ? _b : cur.freq_min_orders)),
      auto_next_round: (_c = v.auto_next_round) != null ? _c : cur.auto_next_round,
      deadline_reminder_email: (_d = v.deadline_reminder_email) != null ? _d : cur.deadline_reminder_email,
      deadline_pending_reminder: (_e = v.deadline_pending_reminder) != null ? _e : cur.deadline_pending_reminder,
      email_defaults: { ...cur.email_defaults, ...v.email_defaults || {} }
    };
    if (ctx.db.get("settings", "app")) ctx.db.update("settings", "app", { value: next });
    else ctx.db.insert("settings", { id: "app", value: next });
    audit(ctx, "settings", "app", "update", JSON.stringify(cur), JSON.stringify(next));
    return { settings: next };
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  function adminUsers(ctx) {
    requireAdmin(ctx);
    return { users: ctx.db.all("users") };
  }
  function upsertUser(ctx, p) {
    const email = s(p.email).toLowerCase();
    if (!EMAIL_RE.test(email)) fail("bad_input", `이메일 형식이 올바르지 않습니다: ${email || "(빈 값)"}`);
    const name = s(p.name, 60);
    if (!name) fail("bad_input", "이름을 입력하세요.");
    const patch = {
      name,
      email,
      team_id: s(p.team_id),
      work_site_id: s(p.work_site_id),
      enrollment: p.enrollment === "graduated" ? "graduated" : "enrolled",
      active: p.active !== false,
      deleted_at: ""
    };
    const dup = ctx.db.all("users").find((u2) => u2.email.toLowerCase() === email && u2.id !== p.id);
    if (p.id) {
      if (dup) fail("bad_input", `이미 등록된 이메일입니다: ${email}`);
      if (p.id === ctx.user.id && !patch.active) fail("bad_input", "본인 로그인은 막을 수 없습니다.");
      audit(ctx, "user", p.id, "update", "", JSON.stringify(patch));
      return ctx.db.update("users", p.id, patch);
    }
    if (dup) return ctx.db.update("users", dup.id, patch);
    const u = ctx.db.insert("users", {
      id: newId("usr"),
      roles: [],
      registered_by: ctx.user.id,
      registered_at: kstIso(ctx.now),
      last_login_at: "",
      ...patch
    });
    audit(ctx, "user", u.id, "register", "", email);
    return u;
  }
  function userSave(ctx, p) {
    requireAdmin(ctx);
    return { user: upsertUser(ctx, p) };
  }
  function userBulk(ctx, p) {
    requireAdmin(ctx);
    const rows = Array.isArray(p.rows) ? p.rows : [];
    if (!rows.length) fail("bad_input", "등록할 사람이 없습니다.");
    if (rows.length > 200) fail("bad_input", "한 번에 200명까지 등록할 수 있습니다.");
    return { users: rows.map((r) => upsertUser(ctx, r)) };
  }
  function userRemove(ctx, p) {
    requireAdmin(ctx);
    const ids = Array.isArray(p.ids) ? p.ids : p.id ? [p.id] : [];
    if (!ids.length) fail("bad_input", "지울 사람을 고르세요.");
    const today = kstDate(ctx.now);
    const problems = [];
    const list4 = ids.map((id) => ctx.db.get("users", id) || fail("not_found", "사용자를 찾을 수 없습니다."));
    for (const u of list4) {
      const why = [];
      if (u.id === ctx.user.id) why.push("본인");
      if ((u.roles || []).length) why.push("행정담당자 · 사이트 관리자 역할");
      ctx.db.all("teams").filter((t) => t.active && teamLeads(t).includes(u.id)).forEach((t) => why.push(`${t.name} 팀장`));
      ctx.db.all("sites").filter((s2) => s2.active && s2.manager_user_id === u.id).forEach((s2) => why.push(`${s2.name} 공용물품 관리자`));
      ctx.db.all("sites").filter((s2) => s2.active && s2.head_user_id === u.id).forEach((s2) => why.push(`${s2.name} 동장`));
      if (ctx.db.all("approval_delegates").some((d) => !d.revoked_at && d.ends_on >= today && (d.approver_id === u.id || d.delegate_id === u.id))) why.push("승인 대리 지정");
      if (why.length) problems.push(`${u.name}: ${why.join(", ")}`);
    }
    if (problems.length) fail("bad_input", `먼저 다른 사람으로 바꾸거나 해제한 뒤 지울 수 있습니다. ${problems.join(" / ")}`);
    const at = kstIso(ctx.now);
    return {
      users: list4.map((u) => {
        audit(ctx, "user", u.id, "delete", u.email, "");
        return ctx.db.update("users", u.id, { active: false, deleted_at: at });
      })
    };
  }
  var ROLES = ["site_admin", "admin_officer"];
  function userRoles(ctx, p) {
    requireSiteAdmin(ctx);
    const u = ctx.db.get("users", p.id) || fail("not_found", "사용자를 찾을 수 없습니다.");
    const roles = (Array.isArray(p.roles) ? p.roles : []).filter((r) => ROLES.includes(r));
    if (u.id === ctx.user.id && !roles.includes("site_admin")) {
      const others = ctx.db.all("users").filter((x) => x.id !== u.id && x.active && (x.roles || []).includes("site_admin"));
      if (!others.length) fail("bad_input", "사이트 관리자가 한 명은 있어야 합니다.");
    }
    audit(ctx, "user", u.id, "roles", JSON.stringify(u.roles), JSON.stringify(roles));
    return { user: ctx.db.update("users", u.id, { roles }) };
  }
  function budgetsSave(ctx, p) {
    requireAdmin(ctx);
    let n = 0;
    for (const [id, v] of Object.entries((p == null ? void 0 : p.teams) || {})) {
      if (ctx.db.get("teams", id)) {
        ctx.db.update("teams", id, { monthly_budget: budgetOf(v) });
        n++;
      }
    }
    for (const [id, v] of Object.entries((p == null ? void 0 : p.sites) || {})) {
      if (ctx.db.get("sites", id)) {
        ctx.db.update("sites", id, { monthly_budget: budgetOf(v) });
        n++;
      }
    }
    audit(ctx, "settings", "budgets", "update", "", JSON.stringify(p));
    return { saved: n };
  }

  // server/src/handlers/storage.ts
  function getStorageSettings(ctx) {
    var _a;
    const v = ((_a = ctx.db.get("settings", "storage")) == null ? void 0 : _a.value) || {};
    return { ...DEFAULT_STORAGE_SETTINGS, ...v, facility_no: { ...DEFAULT_STORAGE_SETTINGS.facility_no, ...v.facility_no || {} } };
  }
  var str2 = (v, max = 200) => String(v != null ? v : "").trim().slice(0, max);
  var isUpcoming = (st, ctx, b) => !!st.upcoming[b] || !ctx.db.all("storage_tanks").some((t) => t.building === b && t.active !== false);
  function storageAdmins(ctx) {
    return ctx.db.all("users").filter((u) => u.active && (u.roles || []).some((r) => r === "admin_officer" || r === "site_admin")).map((u) => u.id);
  }
  function data(ctx) {
    const admin = isAdminish(ctx.scope);
    const reqs = ctx.db.all("storage_requests");
    return {
      settings: getStorageSettings(ctx),
      tanks: ctx.db.all("storage_tanks").slice().sort((a, b) => a.sort_order - b.sort_order),
      // 큰 목록은 열 이름을 한 번만 보내는 형태로 (브라우저에서 useStorage가 풀어 쓴다)
      lots: pack(ctx.db.all("cell_lots")),
      vials: pack(ctx.db.all("cell_vials").filter((v) => !v.take_log_id)),
      pending: reqs.filter((r) => r.status === "pending"),
      mine: reqs.filter((r) => r.requester_id === ctx.user.id).sort((a, b) => b.requested_at.localeCompare(a.requested_at)),
      stocks: pack(ctx.db.all("ecoli_stocks").filter((s2) => s2.quantity > 0)),
      // 기존 시트 · 엑셀에서 가져온 '이관' 줄은 기록에 보이지 않는다 (보관 현황에는 그대로 있음)
      cellLogs: pack(ctx.db.all("cell_logs").filter((l) => l.request_id !== "migrated").sort((a, b) => b.created_at.localeCompare(a.created_at))),
      ecoliLogs: pack(ctx.db.all("ecoli_logs").filter((l) => l.action !== "migrated").sort((a, b) => b.created_at.localeCompare(a.created_at))),
      enrollment: Object.fromEntries(ctx.db.all("users").map((u) => [u.id, u.enrollment])),
      canApprove: admin
    };
  }
  function cellPayload(p, st) {
    const b = str2(p.building);
    if (!BUILDINGS.includes(b)) fail("bad_input", "보관 동을 고르세요.");
    const out = {
      date: /^\d{4}-\d{2}-\d{2}$/.test(str2(p.date)) ? str2(p.date) : "",
      name: str2(p.name, 120),
      passage: str2(p.passage, 40),
      selection_marker: str2(p.selection_marker, 80),
      host: str2(p.host, 80),
      insert_gene: str2(p.insert_gene, 200),
      donor: str2(p.donor, 120),
      note: str2(p.note, 500),
      stable: !!p.stable,
      maker: str2(p.maker, 60),
      source: str2(p.source, 200),
      building: b
    };
    if (!out.name) fail("bad_input", "명칭을 입력하세요.");
    if (!out.date) fail("bad_input", "일자를 입력하세요.");
    if (out.host && !st.cell_host_options.includes(out.host)) fail("bad_input", "숙주생물체는 목록에서 고르세요 (없으면 ‘기타’).");
    if (out.selection_marker && !st.cell_marker_options.includes(out.selection_marker)) fail("bad_input", "Selection marker는 목록에서 고르세요 (없으면 ‘기타’).");
    return out;
  }
  function ecoliPayload(ctx, p, st) {
    const out = {
      date: /^\d{4}-\d{2}-\d{2}$/.test(str2(p.date)) ? str2(p.date) : "",
      name: str2(p.name, 120),
      host: str2(p.host, 80),
      insert_gene: str2(p.insert_gene, 200),
      donor: str2(p.donor, 120),
      selection_marker: str2(p.selection_marker, 80),
      site_id: str2(p.site_id),
      place_detail: str2(p.place_detail, 200),
      maker: str2(p.maker, 60),
      note: str2(p.note, 500)
    };
    if (!out.name) fail("bad_input", "명칭을 입력하세요.");
    if (!out.date) fail("bad_input", "일자를 입력하세요.");
    if (!ctx.db.get("sites", out.site_id)) fail("bad_input", "보관장소(사이트)를 고르세요.");
    if (!out.host || !st.ecoli_host_options.includes(out.host)) fail("bad_input", "숙주생물체를 목록에서 고르세요 (없으면 ‘기타’).");
    if (out.selection_marker && !st.ecoli_marker_options.includes(out.selection_marker)) fail("bad_input", "Selection marker는 목록에서 고르세요.");
    return out;
  }
  function cleanPlaces(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map((p) => ({
      tank_id: str2(p.tank_id),
      rack: Number(p.rack),
      box: Number(p.box),
      positions: uniq((Array.isArray(p.positions) ? p.positions : []).map(Number)).sort((a, b) => a - b)
    })).filter((p) => p.positions.length);
  }
  function ecoliHeld(ctx, stockId, exceptId) {
    return ctx.db.all("storage_requests").filter((r) => r.status === "pending" && r.target === "ecoli" && r.action === "take_out" && r.stock_id === stockId && r.id !== exceptId).reduce((n, r) => n + (r.quantity || 0), 0);
  }
  function checkRequest(ctx, r) {
    var _a;
    const st = getStorageSettings(ctx);
    const tanks = ctx.db.all("storage_tanks");
    if (r.target === "cell") {
      const pending = ctx.db.all("storage_requests").filter((x) => x.status === "pending" && x.id !== r.id);
      const occ = occupancy(ctx.db.all("cell_vials"), pending);
      if (r.action === "put_in") {
        const b = (_a = r.payload) == null ? void 0 : _a.building;
        if (isUpcoming(st, ctx, b)) return `${buildingLabel(b)} Cell 보관은 업데이트 예정이라 아직 신청을 받지 않습니다.`;
        return checkPutPlaces(tanks, b, r.places || [], occ);
      }
      const lot = ctx.db.get("cell_lots", r.lot_id);
      if (!lot) return "세포를 찾을 수 없습니다.";
      const ids = r.vial_ids || [];
      if (!ids.length) return "꺼낼 자리를 고르세요.";
      for (const id of ids) {
        const v = ctx.db.get("cell_vials", id);
        if (!v || v.lot_id !== lot.id || v.take_log_id) return "이미 꺼냈거나 이 세포가 아닌 자리가 있습니다.";
        const s2 = occ.get(`${v.tank_id}|${v.rack}|${v.box}|${v.position}`);
        if ((s2 == null ? void 0 : s2.state) === "stored" && s2.hold) return "다른 Take out 신청이 승인 대기 중인 자리가 있습니다.";
      }
      return null;
    }
    if (r.action === "put_in") return (r.quantity || 0) >= 1 ? null : "보관량은 1 이상이어야 합니다.";
    const stock = ctx.db.get("ecoli_stocks", r.stock_id);
    if (!stock) return "stock을 찾을 수 없습니다.";
    const avail = stock.quantity - ecoliHeld(ctx, stock.id, r.id);
    if (!((r.quantity || 0) >= 1 && (r.quantity || 0) <= avail)) return `꺼낼 수 있는 수량은 ${avail}개입니다.`;
    return null;
  }
  function describe(ctx, r) {
    var _a, _b, _c, _d;
    const tanks = ctx.db.all("storage_tanks");
    const kind = r.target === "cell" ? "Cell" : "E.coli";
    const act = r.action === "put_in" ? "Put in" : "Take out";
    if (r.target === "cell") {
      const name2 = r.action === "put_in" ? (_a = r.payload) == null ? void 0 : _a.name : (_b = ctx.db.get("cell_lots", r.lot_id)) == null ? void 0 : _b.name;
      return `${kind} ${act} · ${name2} · ${r.quantity}개 · ${placeLines(r.places, tanks).map((l) => l.label).join(", ")}`;
    }
    const name = r.action === "put_in" ? (_c = r.payload) == null ? void 0 : _c.name : (_d = ctx.db.get("ecoli_stocks", r.stock_id)) == null ? void 0 : _d.name;
    return `${kind} ${act} · ${name} · ${r.quantity}개`;
  }
  function request(ctx, p) {
    var _a, _b;
    const st = getStorageSettings(ctx);
    const target = p.target === "ecoli" ? "ecoli" : "cell";
    const action = p.action === "take_out" ? "take_out" : "put_in";
    const r = {
      id: newId("srq"),
      target,
      action,
      status: "pending",
      requester_id: ctx.user.id,
      requested_at: kstIso(ctx.now),
      payload: null,
      lot_id: "",
      stock_id: "",
      places: null,
      vial_ids: null,
      quantity: null,
      decided_by: "",
      decided_at: "",
      reject_reason: "",
      canceled_at: ""
    };
    if (target === "cell" && action === "put_in") {
      r.payload = cellPayload(p.payload || {}, st);
      r.places = cleanPlaces(p.places);
      r.quantity = placeCount(r.places);
    } else if (target === "cell") {
      r.lot_id = str2(p.lot_id);
      r.vial_ids = uniq((Array.isArray(p.vial_ids) ? p.vial_ids : []).map(String));
      const vials = r.vial_ids.map((id) => ctx.db.get("cell_vials", id)).filter(Boolean);
      r.places = vialsToPlaces(vials);
      r.quantity = r.vial_ids.length;
      r.payload = { note: str2((_a = p.payload) == null ? void 0 : _a.note, 500) };
    } else if (action === "put_in") {
      r.payload = ecoliPayload(ctx, p.payload || {}, st);
      r.quantity = num(p.quantity);
    } else {
      r.stock_id = str2(p.stock_id);
      r.quantity = num(p.quantity);
      r.payload = { note: str2((_b = p.payload) == null ? void 0 : _b.note, 500) };
    }
    const problem = checkRequest(ctx, r);
    if (problem) fail("bad_input", problem);
    const row = ctx.db.insert("storage_requests", r);
    audit(ctx, "storage", row.id, "request", "", "pending", describe(ctx, row));
    deliver(ctx, [{ userIds: storageAdmins(ctx), kind: "storage_request", title: "보관 신청이 들어왔습니다", lines: [describe(ctx, row)] }], !!p.email);
    return { request: row };
  }
  function cancel2(ctx, p) {
    const r = ctx.db.get("storage_requests", str2(p.id)) || fail("not_found", "신청을 찾을 수 없습니다.");
    if (r.requester_id !== ctx.user.id) fail("forbidden", "본인이 낸 신청만 취소할 수 있습니다.");
    if (r.status !== "pending") fail("bad_state", "승인 대기 중인 신청만 취소할 수 있습니다.");
    audit(ctx, "storage", r.id, "cancel", "pending", "canceled");
    return { request: ctx.db.update("storage_requests", r.id, { status: "canceled", canceled_at: kstIso(ctx.now) }) };
  }
  function requireStorageAdmin(ctx) {
    if (!isAdminish(ctx.scope)) fail("forbidden", "보관 신청은 행정담당자 또는 사이트 관리자가 승인합니다.");
  }
  function approvalsList(ctx) {
    requireStorageAdmin(ctx);
    const all = ctx.db.all("storage_requests");
    return {
      pending: all.filter((r) => r.status === "pending").sort((a, b) => a.requested_at.localeCompare(b.requested_at)).map((r) => ({ ...r, check: checkRequest(ctx, r) })),
      done: all.filter((r) => r.status === "approved" || r.status === "rejected").sort((a, b) => b.decided_at.localeCompare(a.decided_at))
    };
  }
  function applyApproval(ctx, r) {
    var _a, _b;
    const at = kstIso(ctx.now);
    const base = { request_id: r.id, created_at: r.requested_at, user_id: r.requester_id, approved_by: ctx.user.id, approved_at: at };
    if (r.target === "cell" && r.action === "put_in") {
      const pl = r.payload;
      const lot = ctx.db.insert("cell_lots", {
        id: newId("lot"),
        put_in_date: pl.date,
        name: pl.name,
        passage: pl.passage,
        selection_marker: pl.selection_marker,
        host: pl.host,
        insert_gene: pl.insert_gene,
        donor: pl.donor,
        stable: pl.stable,
        source: pl.source,
        maker: pl.maker,
        building: pl.building,
        note: pl.note,
        created_by: r.requester_id
      });
      const log = ctx.db.insert("cell_logs", {
        id: newId("clg"),
        ...base,
        action: "put_in",
        lot_id: lot.id,
        name: pl.name,
        passage: pl.passage,
        selection_marker: pl.selection_marker,
        host: pl.host,
        insert_gene: pl.insert_gene,
        donor: pl.donor,
        note: pl.note,
        places: r.places,
        count: r.quantity || 0
      });
      for (const p of r.places || []) for (const pos of p.positions)
        ctx.db.insert("cell_vials", { id: newId("vial"), lot_id: lot.id, tank_id: p.tank_id, rack: p.rack, box: p.box, position: pos, put_log_id: log.id, take_log_id: "" });
      return ctx.db.update("storage_requests", r.id, { lot_id: lot.id });
    }
    if (r.target === "cell") {
      const lot = ctx.db.get("cell_lots", r.lot_id);
      const log = ctx.db.insert("cell_logs", {
        id: newId("clg"),
        ...base,
        action: "take_out",
        lot_id: lot.id,
        name: lot.name,
        passage: lot.passage,
        selection_marker: lot.selection_marker,
        host: lot.host,
        insert_gene: lot.insert_gene,
        donor: lot.donor,
        note: ((_a = r.payload) == null ? void 0 : _a.note) || "",
        places: r.places,
        count: r.quantity || 0
      });
      for (const id of r.vial_ids || []) ctx.db.update("cell_vials", id, { take_log_id: log.id });
      return r;
    }
    if (r.action === "put_in") {
      const pl = r.payload;
      const maker = ctx.db.all("users").find((u) => u.name === pl.maker);
      const stock = ctx.db.insert("ecoli_stocks", {
        id: newId("eco"),
        date: pl.date,
        name: pl.name,
        host: pl.host,
        insert_gene: pl.insert_gene,
        donor: pl.donor,
        selection_marker: pl.selection_marker,
        site_id: pl.site_id,
        place_detail: pl.place_detail,
        quantity: r.quantity || 0,
        maker: pl.maker,
        maker_user_id: (maker == null ? void 0 : maker.id) || (pl.maker ? "" : r.requester_id),
        migrated_kind: "",
        note: pl.note,
        created_by: r.requester_id
      });
      ctx.db.insert("ecoli_logs", {
        id: newId("elg"),
        ...base,
        stock_id: stock.id,
        action: "put_in",
        name: pl.name,
        host: pl.host,
        insert_gene: pl.insert_gene,
        donor: pl.donor,
        selection_marker: pl.selection_marker,
        site_id: pl.site_id,
        place_detail: pl.place_detail,
        quantity: r.quantity || 0,
        note: pl.note
      });
      return ctx.db.update("storage_requests", r.id, { stock_id: stock.id });
    }
    const s2 = ctx.db.get("ecoli_stocks", r.stock_id);
    ctx.db.update("ecoli_stocks", s2.id, { quantity: s2.quantity - (r.quantity || 0) });
    ctx.db.insert("ecoli_logs", {
      id: newId("elg"),
      ...base,
      stock_id: s2.id,
      action: "take_out",
      name: s2.name,
      host: s2.host,
      insert_gene: s2.insert_gene,
      donor: s2.donor,
      selection_marker: s2.selection_marker,
      site_id: s2.site_id,
      place_detail: s2.place_detail,
      quantity: r.quantity || 0,
      note: ((_b = r.payload) == null ? void 0 : _b.note) || ""
    });
    return r;
  }
  function approve2(ctx, p) {
    requireStorageAdmin(ctx);
    const ids = Array.isArray(p.ids) ? p.ids : [];
    if (!ids.length) fail("bad_input", "승인할 신청을 고르세요.");
    const at = kstIso(ctx.now);
    const done = ids.map((id) => {
      const r = ctx.db.get("storage_requests", id) || fail("not_found", "신청을 찾을 수 없습니다.");
      if (r.status !== "pending") fail("bad_state", "이미 처리된 신청이 있습니다. 새로고침하세요.");
      const problem = checkRequest(ctx, r);
      if (problem) fail("bad_input", `${describe(ctx, r)}: ${problem}`);
      applyApproval(ctx, r);
      audit(ctx, "storage", r.id, "approve", "pending", "approved");
      return ctx.db.update("storage_requests", r.id, { status: "approved", decided_by: ctx.user.id, decided_at: at });
    });
    deliver(ctx, done.map((r) => ({ userIds: [r.requester_id], kind: "storage_approved", title: "보관 신청이 승인되었습니다", lines: [describe(ctx, r)] })), !!p.email);
    return { requests: done };
  }
  function reject2(ctx, p) {
    requireStorageAdmin(ctx);
    const reason = reasonOf(p);
    const ids = Array.isArray(p.ids) ? p.ids : [];
    if (!ids.length) fail("bad_input", "반려할 신청을 고르세요.");
    const at = kstIso(ctx.now);
    const done = ids.map((id) => {
      const r = ctx.db.get("storage_requests", id) || fail("not_found", "신청을 찾을 수 없습니다.");
      if (r.status !== "pending") fail("bad_state", "이미 처리된 신청이 있습니다. 새로고침하세요.");
      audit(ctx, "storage", r.id, "reject", "pending", "rejected", reason);
      return ctx.db.update("storage_requests", r.id, { status: "rejected", decided_by: ctx.user.id, decided_at: at, reject_reason: reason });
    });
    deliver(ctx, done.map((r) => ({ userIds: [r.requester_id], kind: "storage_rejected", title: "보관 신청이 반려되었습니다", lines: [`${describe(ctx, r)} — ${reason}`] })), !!p.email);
    return { requests: done };
  }
  function saveSettings(ctx, p) {
    if (!ctx.scope.siteAdmin) fail("forbidden", "보관 관리 설정은 사이트 관리자만 바꿉니다.");
    const cur = getStorageSettings(ctx);
    const v = p.value || {};
    const list4 = (x, fb) => Array.isArray(x) ? uniq(x.map((s2) => str2(s2, 80)).filter(Boolean)) : fb;
    const next = {
      facility_no: { ...cur.facility_no, ...v.facility_no || {} },
      upcoming: v.upcoming && typeof v.upcoming === "object" ? v.upcoming : cur.upcoming,
      facility_grade: v.facility_grade !== void 0 ? str2(v.facility_grade, 40) : cur.facility_grade,
      manager: v.manager !== void 0 ? str2(v.manager, 40) : cur.manager,
      cell_host_options: list4(v.cell_host_options, cur.cell_host_options),
      cell_marker_options: list4(v.cell_marker_options, cur.cell_marker_options),
      ecoli_host_options: list4(v.ecoli_host_options, cur.ecoli_host_options),
      ecoli_marker_options: list4(v.ecoli_marker_options, cur.ecoli_marker_options)
    };
    if (ctx.db.get("settings", "storage")) ctx.db.update("settings", "storage", { value: next });
    else ctx.db.insert("settings", { id: "storage", value: next });
    audit(ctx, "settings", "storage", "update", JSON.stringify(cur), JSON.stringify(next));
    return { settings: next };
  }
  function tankSave(ctx, p) {
    if (!ctx.scope.siteAdmin) fail("forbidden", "탱크 구성은 사이트 관리자만 바꿉니다.");
    const b = str2(p.building);
    if (!BUILDINGS.includes(b)) fail("bad_input", "동을 고르세요.");
    const name = str2(p.name, 40);
    if (!name) fail("bad_input", "탱크 이름을 입력하세요.");
    const racks = uniq((Array.isArray(p.racks) ? p.racks : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 30)).sort((a, b2) => a - b2);
    if (!racks.length) fail("bad_input", "쓰는 Rack 번호를 입력하세요.");
    const units = num(p.units_per_rack), positions = num(p.positions);
    if (!units || units < 1 || units > 100 || !positions || positions < 1 || positions > 100) fail("bad_input", "Box · Cane 수와 칸 수를 확인하세요.");
    const overrides = (Array.isArray(p.box_overrides) ? p.box_overrides : []).map((o) => ({ rack: Number(o.rack), box: Number(o.box), positions: Number(o.positions) })).filter((o) => o.rack >= 1 && o.box >= 1 && o.positions >= 1 && o.positions <= 100);
    const fields = {
      building: b,
      name,
      layout: p.layout === "cane" ? "cane" : "box",
      racks,
      units_per_rack: units,
      positions,
      box_overrides: overrides,
      active: p.active !== false
    };
    if (p.id) {
      const cur = ctx.db.get("storage_tanks", p.id) || fail("not_found", "탱크를 찾을 수 없습니다.");
      const t = { ...cur, ...fields };
      const outside = ctx.db.all("cell_vials").filter((v) => {
        var _a, _b;
        return !v.take_log_id && v.tank_id === cur.id && (!t.racks.includes(v.rack) || v.box > t.units_per_rack || v.position > ((_b = (_a = t.box_overrides.find((o) => o.rack === v.rack && o.box === v.box)) == null ? void 0 : _a.positions) != null ? _b : t.positions));
      });
      if (outside.length) fail("bad_input", `보관 중인 vial ${outside.length}개가 새 구성 밖에 있습니다. 먼저 옮기세요.`);
      audit(ctx, "tank", cur.id, "update", JSON.stringify(cur), JSON.stringify(fields));
      return { tank: ctx.db.update("storage_tanks", cur.id, fields) };
    }
    const order2 = ctx.db.all("storage_tanks").length + 1;
    return { tank: ctx.db.insert("storage_tanks", { id: newId("tank"), sort_order: order2, ...fields }) };
  }
  function importCells(ctx, p) {
    if (!ctx.scope.siteAdmin) fail("forbidden", "기존 시트 가져오기는 사이트 관리자만 합니다.");
    const lots = Array.isArray(p.lots) ? p.lots : [];
    const vials = Array.isArray(p.vials) ? p.vials : [];
    const logs = Array.isArray(p.logs) ? p.logs : [];
    if (!lots.length || !vials.length) fail("bad_input", "가져올 세포가 없습니다.");
    const isMig = (id) => typeof id === "string" && id.startsWith("mig");
    if (![...lots, ...vials, ...logs].every((x) => isMig(x.id))) fail("bad_input", "가져오기 데이터 형식이 맞지 않습니다.");
    const oldLots = new Set(ctx.db.all("cell_lots").filter((l) => l.migrated || isMig(l.id)).map((l) => l.id));
    if (oldLots.size) {
      if (!p.replace) fail("bad_input", `이미 가져온 세포가 ${oldLots.size}종 있습니다. 다시 가져오려면 ‘전에 가져온 것을 지우고 다시 넣기’를 고르세요.`);
      const used = ctx.db.all("cell_vials").filter((v) => oldLots.has(v.lot_id) && v.take_log_id).length;
      const pend = ctx.db.all("storage_requests").filter((r) => r.status === "pending" && r.target === "cell" && oldLots.has(r.lot_id)).length;
      if (used || pend) fail("bad_input", `가져온 세포로 이미 Take out 기록(${used}건)이나 승인 대기 신청(${pend}건)이 있어 다시 가져올 수 없습니다.`);
      ctx.db.removeWhere("cell_vials", (v) => oldLots.has(v.lot_id));
      ctx.db.removeWhere("cell_logs", (l) => oldLots.has(l.lot_id));
      ctx.db.removeWhere("cell_lots", (l) => oldLots.has(l.id));
    }
    const tanks = new Map(ctx.db.all("storage_tanks").map((t) => [t.id, t]));
    const busy = /* @__PURE__ */ new Set();
    ctx.db.all("cell_vials").filter((v) => !v.take_log_id).forEach((v) => busy.add(`${v.tank_id}|${v.rack}|${v.box}|${v.position}`));
    ctx.db.all("storage_requests").filter((r) => r.status === "pending" && r.target === "cell" && r.action === "put_in").forEach((r) => (r.places || []).forEach((pl) => pl.positions.forEach((pos) => busy.add(`${pl.tank_id}|${pl.rack}|${pl.box}|${pos}`))));
    const lotIds = new Set(lots.map((l) => l.id));
    const clash = [];
    for (const v of vials) {
      const t = tanks.get(v.tank_id);
      if (!t || !lotIds.has(v.lot_id)) fail("bad_input", "가져오기 데이터의 탱크나 세포가 앱과 맞지 않습니다. 새로고침 후 다시 해 주세요.");
      const k = `${v.tank_id}|${v.rack}|${v.box}|${v.position}`;
      if (busy.has(k)) clash.push(placeLabel(t, v.rack, v.box, v.position));
      busy.add(k);
    }
    if (clash.length) fail("bad_input", `앱에 이미 있는 자리와 겹칩니다 (${clash.slice(0, 5).join(", ")}${clash.length > 5 ? ` 외 ${clash.length - 5}곳` : ""}). 새로고침 후 미리보기를 다시 만들어 주세요.`);
    for (const l of lots) ctx.db.insert("cell_lots", { ...l, migrated: true, created_by: "" });
    for (const l of logs) ctx.db.insert("cell_logs", { ...l, approved_by: ctx.user.id });
    for (const v of vials) ctx.db.insert("cell_vials", { ...v, take_log_id: "" });
    audit(ctx, "storage", "cell_import", "import", String(oldLots.size), `${lots.length} lots · ${vials.length} vials`);
    return { lots: lots.length, vials: vials.length, replaced: oldLots.size };
  }
  function importEcoli(ctx, p) {
    if (!ctx.scope.siteAdmin) fail("forbidden", "기존 엑셀 가져오기는 사이트 관리자만 합니다.");
    const stocks = Array.isArray(p.stocks) ? p.stocks : [];
    const logs = Array.isArray(p.logs) ? p.logs : [];
    if (!stocks.length) fail("bad_input", "가져올 stock이 없습니다.");
    const isMig = (id) => typeof id === "string" && id.startsWith("migeco_");
    if (![...stocks, ...logs].every((x) => isMig(x.id))) fail("bad_input", "가져오기 데이터 형식이 맞지 않습니다.");
    const old = new Set(ctx.db.all("ecoli_stocks").filter((x) => isMig(x.id)).map((x) => x.id));
    if (old.size) {
      if (!p.replace) fail("bad_input", `이미 가져온 stock이 ${old.size}건 있습니다. 다시 가져오려면 ‘전에 가져온 것을 지우고 다시 넣기’를 고르세요.`);
      const used = ctx.db.all("ecoli_logs").filter((l) => old.has(l.stock_id) && l.action !== "migrated").length;
      const pend = ctx.db.all("storage_requests").filter((r) => r.status === "pending" && r.target === "ecoli" && old.has(r.stock_id)).length;
      if (used || pend) fail("bad_input", `가져온 stock으로 이미 Take out 기록(${used}건)이나 승인 대기 신청(${pend}건)이 있어 다시 가져올 수 없습니다.`);
      ctx.db.removeWhere("ecoli_logs", (l) => old.has(l.stock_id));
      ctx.db.removeWhere("ecoli_stocks", (x) => old.has(x.id));
    }
    const sites = new Set(ctx.db.all("sites").map((x) => x.id));
    for (const x of stocks) {
      if (x.site_id && !sites.has(x.site_id)) fail("bad_input", "가져오기 데이터의 사이트가 앱과 맞지 않습니다. 새로고침 후 다시 해 주세요.");
      ctx.db.insert("ecoli_stocks", { ...x, quantity: Math.max(1, Math.round(Number(x.quantity) || 1)), created_by: "" });
    }
    for (const l of logs) ctx.db.insert("ecoli_logs", { ...l, approved_by: ctx.user.id });
    audit(ctx, "storage", "ecoli_import", "import", String(old.size), `${stocks.length} stocks`);
    return { stocks: stocks.length, vials: stocks.reduce((n, x) => n + (Number(x.quantity) || 1), 0), replaced: old.size };
  }

  // server/src/router.ts
  var R = (fn) => ({ fn, write: false });
  var W = (fn) => ({ fn, write: true });
  var ROUTES = {
    me: R((ctx) => bootstrap(ctx)),
    myItems: R(myItems),
    pastLookup: R(pastLookup),
    pastCatalog: R(pastCatalog),
    pastList: R(pastList),
    frequentList: R(frequentList),
    "past.update": W(pastUpdate),
    "past.remove": W(pastRemove),
    pastCount: R(pastCount),
    "past.import": W(pastImport),
    "cart.add": W(cartAdd),
    "cart.update": W(cartUpdate),
    "cart.remove": W(cartRemove),
    "cart.clear": W(cartClear),
    "order.submit": W(submit),
    "order.cancel": W(cancel),
    "order.resubmit": W(resubmit),
    approvalsList: R(list),
    "approval.approve": W(approve),
    "approval.revise": W(revise),
    "approval.reject": W(reject),
    "approval.quoteApprove": W(quoteApprove),
    "approval.quoteReject": W(quoteReject),
    "head.edit": W(headEdit),
    "head.reject": W(headReject),
    finalOrder: R(get),
    "final.setColumn": W(setColumn),
    "final.setQuote": W(setQuote),
    "final.select": W(select),
    "final.confirm": W(confirm),
    "final.return": W(returnItems),
    "final.order": W(order),
    "final.requestReview": W(requestReview),
    "final.cancelReview": W(cancelReview),
    "final.assignNumbers": W(assignNumbers),
    "final.clearColumn": W(clearColumn),
    "final.importQuotes": W(importQuotes),
    roundSummary: R(roundSummary),
    receivingList: R(list2),
    "receive.full": W(full),
    "receive.lines": W(lines),
    "receive.ocr": W(ocr),
    "ocr.label": W(ocrLabel),
    "receive.setExpected": W(setExpected),
    "receive.partial": W(partial),
    "receive.undo": W(undo),
    "receive.issue": W(issue),
    "receive.setPlace": W(setPlace),
    inventory: R(list3),
    "inventory.use": W(use),
    "inventory.low": W(flagLow),
    "inventory.remain": W(setRemaining),
    "inventory.plus": W(plusOne),
    "inventory.import": W(importStock),
    "inventory.importList": W(importList),
    "inventory.undoUse": W(undoUse),
    "inventory.adjust": W(adjust),
    "inventory.fillInfo": W(fillInfo),
    "inventory.create": W(create),
    "inventory.setMin": W(setMin),
    "inventory.audit": W(stockAudit),
    todo: R(todo),
    teamMonth: R(teamMonth),
    teamMonthItems: R(teamMonthItems),
    search: R(search),
    delegates: R(delegateList),
    "delegate.save": W(delegateSave),
    "delegate.revoke": W(delegateRevoke),
    "reason.save": W(reasonSave),
    "reason.remove": W(reasonRemove),
    "export.log": W(logExport),
    vendors: R(vendorList),
    storageData: R(data),
    storageApprovals: R(approvalsList),
    "storage.request": W(request),
    "storage.cancel": W(cancel2),
    "storage.approve": W(approve2),
    "storage.reject": W(reject2),
    "storage.settings": W(saveSettings),
    "tank.save": W(tankSave),
    "storage.importCells": W(importCells),
    "storage.importEcoli": W(importEcoli),
    emailPreview: R(preview),
    "notify.send": W(send),
    notifyHistory: R(history),
    inbox: R(inbox),
    "inbox.markRead": W(markRead),
    itemThread: R(itemThread),
    "comments.add": W(addComment),
    adminUsers: R(adminUsers),
    "team.save": W(teamSave),
    "team.merge": W(teamMerge),
    "budgets.save": W(budgetsSave),
    "site.save": W(siteSave),
    "place.save": W(placeSave),
    "place.remove": W(placeRemove),
    "round.save": W(roundSave),
    "vendor.save": W(vendorSave),
    "vendor.remove": W(vendorRemove),
    "option.save": W(optionSave),
    "option.remove": W(optionRemove),
    "settings.save": W(settingsSave),
    "user.save": W(userSave),
    "user.bulk": W(userBulk),
    "user.roles": W(userRoles),
    "user.remove": W(userRemove)
  };
  function bootstrap(ctx) {
    const admin = isAdminish(ctx.scope);
    const byOrder = (xs) => xs.slice().sort((a, b) => a.sort_order - b.sort_order);
    return {
      server_version: SERVER_VERSION,
      user: ctx.user,
      scope: ctx.scope,
      settings: getSettings(ctx),
      teams: byOrder(ctx.db.all("teams")),
      sites: byOrder(ctx.db.all("sites")),
      places: byOrder(ctx.db.all("storage_places")),
      rounds: ctx.db.all("order_rounds").slice().sort((a, b) => a.deadline_at.localeCompare(b.deadline_at)),
      options: byOrder(ctx.db.all("options")),
      directory: ctx.db.all("users").map((u) => ({
        id: u.id,
        name: u.name,
        team_id: u.team_id,
        work_site_id: u.work_site_id,
        ...admin ? { email: u.email } : {},
        ...u.active ? {} : { off: true }
      })),
      emailQuota: emailQuota(ctx),
      quickReasons: ctx.db.all("quick_reasons").filter((r) => r.active).sort((a, b) => a.sort_order - b.sort_order),
      delegations: ctx.db.all("approval_delegates").filter((d) => !d.revoked_at && (admin || d.approver_id === ctx.user.id || d.delegate_id === ctx.user.id))
    };
  }
  function makeCtx(env2, user) {
    return { db: env2.db, mailer: env2.mailer, ocr: env2.ocr, now: env2.now(), user, scope: computeScope(env2.db, user, env2.now()), appUrl: env2.appUrl };
  }
  function findActiveUser(env2, by) {
    return env2.db.all("users").find((u) => u.active && (by.id ? u.id === by.id : u.email.toLowerCase() === by.email));
  }
  function login(env2, p) {
    let user;
    if ((p == null ? void 0 : p.devUserId) && env2.allowDevLogin) user = findActiveUser(env2, { id: String(p.devUserId) });
    else {
      const email = (p == null ? void 0 : p.idToken) ? env2.verifyIdToken(String(p.idToken)) : null;
      if (!email) throw new AppError("auth_failed", "구글 로그인을 확인하지 못했습니다. 다시 시도하세요.");
      user = findActiveUser(env2, { email: email.toLowerCase() });
      if (!user) throw new AppError("unregistered", "등록되지 않은 이메일입니다. 행정담당자에게 등록을 요청하세요.");
    }
    if (!user) throw new AppError("unregistered", "등록되지 않은 사용자입니다.");
    const token = randomToken();
    env2.sessions.put(token, user.id);
    const uid = user.id;
    env2.db.transact(() => env2.db.update("users", uid, { last_login_at: kstIso(env2.now()) }));
    return { token, me: bootstrap(makeCtx(env2, env2.db.get("users", uid))) };
  }
  function handle(env2, req) {
    try {
      if (!req || typeof req.action !== "string") throw new AppError("bad_request", "잘못된 요청입니다.");
      if (req.action === "login") return { ok: true, data: login(env2, req.params) };
      if (req.action === "logout") {
        if (req.token) env2.sessions.remove(req.token);
        return { ok: true, data: {} };
      }
      const route = ROUTES[req.action];
      if (!route) throw new AppError("bad_request", `알 수 없는 요청: ${req.action}`);
      const uid = req.token ? env2.sessions.get(req.token) : null;
      if (!uid) throw new AppError("unauthorized", "로그인이 만료되었습니다. 다시 로그인하세요.");
      const user = findActiveUser(env2, { id: uid });
      if (!user) {
        env2.sessions.remove(req.token);
        throw new AppError("unauthorized", "로그인할 수 없는 계정입니다. 행정담당자에게 문의하세요.");
      }
      const params = req.params || {};
      if (!route.write) return { ok: true, data: route.fn(makeCtx(env2, user), params) };
      const data2 = env2.db.transact(() => {
        const fresh = findActiveUser(env2, { id: uid });
        if (!fresh) throw new AppError("unauthorized", "로그인할 수 없는 계정입니다.");
        return route.fn(makeCtx(env2, fresh), params);
      });
      if (req.withMe) {
        const after = findActiveUser(env2, { id: uid });
        if (after) return { ok: true, data: data2, me: bootstrap(makeCtx(env2, after)) };
      }
      return { ok: true, data: data2 };
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: { code: e.code, message: e.message } };
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false, error: { code: "server_error", message: `서버 오류: ${msg}` } };
    }
  }

  // server/gas/SheetsDb.ts
  var CACHE_TTL = 21600;
  var CHUNK = 9e4;
  var APPEND_DROP = ["audit_logs", "notifications"];
  var PREFETCH = ["users", "teams", "sites", "approval_delegates", "settings", "storage_places", "order_rounds", "options", "quick_reasons", "email_log", "order_items", "quotes", "inventory_items", "inbox"];
  var SheetsDb = class {
    constructor() {
      this.ss = SpreadsheetApp.getActiveSpreadsheet();
      this.cache = CacheService.getScriptCache();
      this.state = /* @__PURE__ */ new Map();
      this.inTx = false;
      /** 한 번에 미리 읽어 둔 캐시 (같은 요청 · 같은 잠금 구간 안에서만 씀) */
      this.pre = /* @__PURE__ */ new Map();
    }
    /** 자주 쓰는 탭의 캐시를 CacheService 호출 2번으로 한꺼번에 읽어 둔다 */
    prefetch(tables = PREFETCH) {
      const want = tables.filter((t) => !this.pre.has(t) && !this.st(t).rows);
      if (!want.length) return;
      try {
        const vers = this.cache.getAll(want.map((t) => `v:${t}`));
        const plan = [];
        for (const t of want) {
          const ver = vers[`v:${t}`];
          if (!ver) {
            this.pre.set(t, null);
            continue;
          }
          const [v, n] = ver.split(":");
          plan.push({ t, keys: Array.from({ length: Number(n) }, (_, i) => `d:${t}:${v}:${i}`) });
        }
        if (!plan.length) return;
        const got = this.cache.getAll(plan.flatMap((x) => x.keys));
        for (const { t, keys } of plan) {
          if (keys.some((k) => got[k] === void 0 || got[k] === null)) {
            this.pre.set(t, null);
            continue;
          }
          try {
            const c = JSON.parse(keys.map((k) => got[k]).join(""));
            this.pre.set(t, c && Array.isArray(c.r) && Array.isArray(c.h) ? c : null);
          } catch {
            this.pre.set(t, null);
          }
        }
      } catch {
      }
    }
    sheet(t) {
      let sh = this.ss.getSheetByName(t);
      if (!sh) {
        if (!TABLES.includes(t)) throw new Error(`시트 탭 '${t}'이 없습니다. Apps Script에서 setup을 실행하세요.`);
        sh = this.ss.insertSheet(t);
        const cols = columnsOf(t);
        sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat("@");
        sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold").setBackground("#FAF8F3");
        sh.setFrozenRows(1);
      }
      return sh;
    }
    st(t) {
      let s2 = this.state.get(t);
      if (!s2) {
        s2 = { rows: null, header: [], dirty: /* @__PURE__ */ new Set(), appended: [], rewrite: false, gap: false };
        this.state.set(t, s2);
      }
      return s2;
    }
    readCache(t) {
      if (this.pre.has(t)) {
        const c = this.pre.get(t);
        this.pre.delete(t);
        if (c) return c;
      }
      const ver = this.cache.get(`v:${t}`);
      if (!ver) return null;
      const [v, n] = ver.split(":");
      const keys = Array.from({ length: Number(n) }, (_, i) => `d:${t}:${v}:${i}`);
      const got = this.cache.getAll(keys);
      if (keys.some((k) => got[k] === void 0 || got[k] === null)) return null;
      try {
        const c = JSON.parse(keys.map((k) => got[k]).join(""));
        return c && Array.isArray(c.r) && Array.isArray(c.h) ? c : null;
      } catch {
        return null;
      }
    }
    writeCache(t, c) {
      const json2 = JSON.stringify(c);
      const v = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const parts = {};
      let n = 0;
      for (let i = 0; i < json2.length; i += CHUNK) parts[`d:${t}:${v}:${n++}`] = json2.slice(i, i + CHUNK);
      try {
        this.cache.putAll(parts, CACHE_TTL);
        this.cache.put(`v:${t}`, `${v}:${n}`, CACHE_TTL);
      } catch {
        this.cache.remove(`v:${t}`);
      }
    }
    readSheet(t) {
      const values = this.sheet(t).getDataRange().getValues();
      const header = (values[0] || []).map((h) => String(h).trim());
      const cols = columnsOf(t);
      const idx = cols.map((c) => header.indexOf(c));
      const rows = [];
      for (let r = 1; r < values.length; r++) {
        const line = values[r];
        if (!line.some((v) => v !== "" && v !== null)) continue;
        rows.push(decodeRow(t, idx.map((i) => i < 0 ? "" : line[i])));
      }
      return { h: header.filter(Boolean).length ? header : cols, r: rows, g: rows.length !== Math.max(0, values.length - 1) };
    }
    load(t) {
      var _a;
      const s2 = this.st(t);
      if (s2.rows) return s2;
      let c = this.readCache(t);
      if (!c) {
        const g0 = this.inTx ? null : this.cache.get(`g:${t}`);
        c = this.readSheet(t);
        if (this.inTx) this.writeCache(t, c);
        else {
          const now = this.cache.getAll([`g:${t}`, `v:${t}`]);
          if (((_a = now[`g:${t}`]) != null ? _a : null) === g0 && !now[`v:${t}`]) this.writeCache(t, c);
        }
      }
      s2.header = c.h;
      s2.gap = c.g;
      if (c.g) s2.rewrite = true;
      s2.rows = [...c.r, ...s2.appended];
      return s2;
    }
    all(t) {
      const s2 = this.load(t);
      return s2.rows;
    }
    get(t, id) {
      return this.all(t).find((r) => r.id === id);
    }
    insert(t, row) {
      if (!this.inTx) throw new Error("쓰기는 transact 안에서만 할 수 있습니다.");
      const s2 = this.st(t);
      const r = normalizeRow(t, row);
      if (s2.rows) s2.rows.push(r);
      s2.appended.push(r);
      return r;
    }
    update(t, id, patch) {
      if (!this.inTx) throw new Error("쓰기는 transact 안에서만 할 수 있습니다.");
      const s2 = this.load(t);
      const i = s2.rows.findIndex((r2) => r2.id === id);
      if (i < 0) throw new Error(`${t} ${id} 없음`);
      const r = { ...s2.rows[i], ...patch };
      s2.rows[i] = r;
      if (!s2.appended.some((a) => a.id === id)) s2.dirty.add(id);
      else s2.appended = s2.appended.map((a) => a.id === id ? r : a);
      return r;
    }
    remove(t, id) {
      if (!this.inTx) throw new Error("쓰기는 transact 안에서만 할 수 있습니다.");
      const s2 = this.load(t);
      s2.rows = s2.rows.filter((r) => r.id !== id);
      s2.appended = s2.appended.filter((r) => r.id !== id);
      s2.rewrite = true;
    }
    removeWhere(t, pred) {
      if (!this.inTx) throw new Error("쓰기는 transact 안에서만 할 수 있습니다.");
      const s2 = this.load(t);
      const before = s2.rows.length;
      s2.rows = s2.rows.filter((r) => !pred(r));
      s2.appended = s2.appended.filter((r) => !pred(r));
      if (s2.rows.length !== before) s2.rewrite = true;
      return before - s2.rows.length;
    }
    encode(t, header, row) {
      const types = SCHEMA[t];
      return header.map((h) => h in types ? encodeCell(types[h], row[h]) : "");
    }
    /** 시트 행 수가 모자라면 늘린다 (새 시트는 1000행이라 그 너머에 쓰면 오류가 난다) */
    ensureRows(sh, lastRowNeeded, width) {
      const max = sh.getMaxRows();
      if (lastRowNeeded <= max) return;
      const add = lastRowNeeded - max + 1e3;
      sh.insertRowsAfter(max, add);
      sh.getRange(max + 1, 1, add, Math.max(width, 1)).setNumberFormat("@");
    }
    flush() {
      const gens = {};
      this.state.forEach((s2, t) => {
        const touched = s2.rewrite || s2.dirty.size || s2.appended.length;
        if (!touched) return;
        gens[`g:${t}`] = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const sh = this.sheet(t);
        if (!s2.header.length) s2.header = columnsOf(t);
        const missing = columnsOf(t).filter((c) => !s2.header.includes(c));
        if (missing.length) {
          const at = Math.max(s2.header.length, sh.getLastColumn());
          while (s2.header.length < at) s2.header.push("");
          sh.getRange(1, at + 1, sh.getMaxRows(), missing.length).setNumberFormat("@");
          sh.getRange(1, at + 1, 1, missing.length).setValues([missing]);
          s2.header = [...s2.header, ...missing];
        }
        const width = s2.header.length;
        if (s2.rows && (s2.rewrite || s2.dirty.size > 15)) {
          const data2 = s2.rows.map((r) => this.encode(t, s2.header, r));
          const last = sh.getLastRow();
          if (last > 1) sh.getRange(2, 1, last - 1, Math.max(width, sh.getLastColumn())).clearContent();
          this.ensureRows(sh, data2.length + 1, width);
          if (data2.length) sh.getRange(2, 1, data2.length, width).setNumberFormat("@").setValues(data2);
          s2.gap = false;
        } else {
          if (s2.rows && s2.dirty.size) {
            const appendedIds = new Set(s2.appended.map((a) => a.id));
            s2.rows.forEach((r, i) => {
              if (s2.dirty.has(r.id) && !appendedIds.has(r.id)) sh.getRange(i + 2, 1, 1, width).setValues([this.encode(t, s2.header, r)]);
            });
          }
          if (s2.appended.length) {
            const data2 = s2.appended.map((r) => this.encode(t, s2.header, r));
            const start = sh.getLastRow() + 1;
            this.ensureRows(sh, start + data2.length - 1, width);
            sh.getRange(start, 1, data2.length, width).setNumberFormat("@").setValues(data2);
          }
        }
        if (s2.rows) {
          this.writeCache(t, { h: s2.header, r: s2.rows, g: s2.gap });
        } else {
          if (APPEND_DROP.includes(t)) {
            this.cache.remove(`v:${t}`);
          } else {
            const c = this.readCache(t);
            if (c) this.writeCache(t, { h: c.h, r: [...c.r, ...s2.appended], g: c.g });
          }
        }
      });
      SpreadsheetApp.flush();
      if (Object.keys(gens).length) {
        try {
          this.cache.putAll(gens, CACHE_TTL);
        } catch {
        }
      }
    }
    transact(fn) {
      if (this.inTx) return fn();
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(25e3)) throw new Error("다른 사용자의 저장이 진행 중입니다. 잠시 후 다시 시도하세요.");
      try {
        this.inTx = true;
        this.state = /* @__PURE__ */ new Map();
        this.pre = /* @__PURE__ */ new Map();
        this.prefetch();
        const result = fn();
        this.flush();
        this.state.forEach((st) => {
          st.dirty.clear();
          st.appended = [];
          st.rewrite = false;
        });
        return result;
      } catch (e) {
        this.state = /* @__PURE__ */ new Map();
        throw e;
      } finally {
        this.inTx = false;
        this.pre = /* @__PURE__ */ new Map();
        lock.releaseLock();
      }
    }
    // ── 설치용 ──
    static ensureSheets() {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const made = [];
      for (const t of TABLES) {
        let sh = ss.getSheetByName(t);
        const cols = columnsOf(t);
        if (!sh) {
          sh = ss.insertSheet(t);
          made.push(t);
        }
        const current = sh.getLastColumn() > 0 ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
        const missing = cols.filter((c) => !current.includes(c));
        if (!current.filter(Boolean).length) sh.getRange(1, 1, 1, cols.length).setValues([cols]);
        else if (missing.length) {
          sh.getRange(1, current.length + 1, 1, missing.length).setValues([missing]);
          const ai = missing.indexOf("active");
          const n = sh.getLastRow() - 1;
          if (ai >= 0 && n > 0) sh.getRange(2, current.length + 1 + ai, n, 1).setValues(Array.from({ length: n }, () => ["TRUE"]));
        }
        const width = Math.max(cols.length, sh.getLastColumn());
        sh.getRange(1, 1, sh.getMaxRows(), width).setNumberFormat("@");
        sh.getRange(1, 1, 1, width).setFontWeight("bold").setBackground("#FAF8F3");
        sh.setFrozenRows(1);
      }
      const blank = ss.getSheetByName("Sheet1") || ss.getSheetByName("시트1");
      if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
      return made;
    }
    static clearCache() {
      CacheService.getScriptCache().removeAll(TABLES.map((t) => `v:${t}`));
    }
  };

  // server/src/seed.ts
  var SEED_TEAMS = ["LBx", "Discovery + Multispecific", "CGT", "Immunomodulation", "Alzheimer's Disease", "Immunocytokine + Others"];
  var SEED_SITES = [
    { id: "site_81", name: "81동", ship_label: "강영임 - (서울대, 81동) 이혁주", hint: "중앙실험실 · 정제실 · 패닝룸 · 생공연" },
    { id: "site_20", name: "20동", ship_label: "강영임 - (서울대, 20동) 박서연", hint: "RT · 시약장 · 4도 챔버 · 컬쳐룸" },
    { id: "site_cichlid", name: "구로", ship_label: "강영임 - (구로) 남궁이서", hint: "실험실 · 셀방 · 창고" },
    { id: "site_abion", name: "에이비온", ship_label: "강영임 - (에이비온) 이윤주", hint: "셀룸 · 915호 · 903호 · Cold Room" },
    { id: "site_siheung", name: "시흥", ship_label: "강영임 - (시흥) 신수민", hint: "" }
  ];
  var SEED_OPTIONS = {
    product_group: ["Culture", "Etc", "Pipet", "Pipet tip", "Plasticwares", "Reagent", "Antibody", "DNA", "RNA", "kit", "buffer", "Medium", "Purification"],
    exp_type: ["ABC assay", "Cell culture", "ELISA", "FACS", "IF", "Western blot", "qPCR", "cloning", "Transfection", "임상", "etc"],
    project_tag: ["New Modality", "IFN", "asiRNA", "TCE", "Omomyc", "Extracellular vesicle", "In vivo"]
  };
  var SEED_TANKS = [
    { building: "20", name: "L Tank", layout: "box", racks: [1, 2, 3], units_per_rack: 10, positions: 100, box_overrides: [{ rack: 1, box: 10, positions: 81 }] },
    { building: "20", name: "CAR Tank", layout: "box", racks: [1, 2, 3, 4], units_per_rack: 5, positions: 100, box_overrides: [] },
    { building: "20", name: "Tank1", layout: "cane", racks: [1, 2, 3, 4, 5, 6], units_per_rack: 40, positions: 5, box_overrides: [] },
    { building: "20", name: "Tank2", layout: "cane", racks: [1, 2, 3, 4, 5, 6], units_per_rack: 40, positions: 5, box_overrides: [] },
    { building: "20", name: "Tank3", layout: "box", racks: [1, 2, 3, 5, 6], units_per_rack: 5, positions: 30, box_overrides: [] },
    { building: "20", name: "Tank4", layout: "cane", racks: [1, 2, 3, 4, 5, 6], units_per_rack: 40, positions: 5, box_overrides: [] },
    { building: "81", name: "L Tank", layout: "box", racks: [1, 2, 3, 4, 5, 6], units_per_rack: 10, positions: 100, box_overrides: [{ rack: 5, box: 9, positions: 81 }] },
    {
      building: "81",
      name: "S Tank",
      layout: "box",
      racks: [1, 2, 3, 4],
      units_per_rack: 5,
      positions: 100,
      box_overrides: [{ rack: 1, box: 1, positions: 81 }, { rack: 1, box: 4, positions: 81 }, { rack: 1, box: 5, positions: 81 }, { rack: 4, box: 5, positions: 81 }]
    }
  ];
  var SEED_REASONS = {
    order_approval: ["Cat# 확인 필요", "규격 · 용량 확인 필요", "재고가 있습니다. 먼저 재고를 써 주세요.", "수량을 줄여 주세요.", "금액이 큽니다. 견적을 확인해 주세요.", "다음 차수에 다시 요청해 주세요."],
    final_order: ["Cat# 확인 필요", "규격 · 용량 확인 필요", "Brand나 제품 링크를 적어 주세요.", "견적을 받을 수 없는 품목입니다.", "단종 · 품절입니다. 대체품을 알려 주세요.", "수량 확인 필요"],
    storage: ["보관위치를 다시 확인해 주세요.", "세부 위치를 box 번호까지 적어 주세요.", "이미 다른 stock이 있는 자리입니다.", "다른 사이트 보관 대상입니다.", "이름을 표준 표기로 고쳐 주세요.", "수량 확인 필요"]
  };
  function seedBase(db, firstAdminEmail, now) {
    if (!db.all("teams").length) SEED_TEAMS.forEach((name, i) => db.insert("teams", { id: `team_${i + 1}`, name, lead_user_id: "", active: true, sort_order: i + 1 }));
    if (!db.all("sites").length) SEED_SITES.forEach((s2, i) => db.insert("sites", { ...s2, manager_user_id: "", head_user_id: "", active: true, sort_order: i + 1 }));
    if (!db.all("options").length)
      Object.keys(SEED_OPTIONS).forEach((type) => SEED_OPTIONS[type].forEach((label, i) => db.insert("options", { id: newId("opt"), type, label, sort_order: i + 1, active: true })));
    if (!db.get("settings", "app")) db.insert("settings", { id: "app", value: DEFAULT_SETTINGS });
    if (!db.get("settings", "storage")) db.insert("settings", { id: "storage", value: DEFAULT_STORAGE_SETTINGS });
    if (!db.all("storage_tanks").length) SEED_TANKS.forEach((t, i) => db.insert("storage_tanks", { ...t, id: `tank_${t.building}_${i + 1}`, active: true, sort_order: i + 1 }));
    if (!db.all("quick_reasons").length)
      Object.keys(SEED_REASONS).forEach((scope) => SEED_REASONS[scope].forEach((label, i) => db.insert("quick_reasons", { id: newId("qr"), scope, label, sort_order: i + 1, active: true })));
    const email = firstAdminEmail.trim().toLowerCase();
    if (email && !db.all("users").some((u) => u.email.toLowerCase() === email)) {
      db.insert("users", {
        id: newId("usr"),
        name: "사이트 관리자",
        email,
        roles: ["site_admin", "admin_officer"],
        team_id: "",
        work_site_id: "",
        enrollment: "enrolled",
        active: true,
        registered_by: "setup",
        registered_at: kstIso(now),
        last_login_at: ""
      });
    }
  }

  // server/src/jobs.ts
  function nextRoundName(deadline, existing) {
    const month = Number(deadline.slice(5, 7));
    let n = 1;
    while (existing.some((r) => r.name === `${month}월 ${n}차`)) n++;
    return `${month}월 ${n}차`;
  }
  function dailyJobs(ctx) {
    const st = getSettings(ctx);
    const log = [];
    const rounds = ctx.db.all("order_rounds");
    for (const r of rounds) {
      if (r.status === "open" && deadlineEnd(r.deadline_at).getTime() < ctx.now.getTime()) {
        ctx.db.update("order_rounds", r.id, { status: "closed" });
        log.push(`closed ${r.name}`);
      }
    }
    if (st.auto_next_round && !currentRound(ctx.db.all("order_rounds"), ctx.now)) {
      const last = ctx.db.all("order_rounds").map((r) => r.deadline_at).sort().pop();
      let base = last ? deadlineEnd(last) : ctx.now;
      let next = new Date(base.getTime() + 14 * 864e5);
      while (next.getTime() < ctx.now.getTime()) next = new Date(next.getTime() + 14 * 864e5);
      const date = kstDate(next);
      const round = ctx.db.insert("order_rounds", { id: newId("rnd"), name: nextRoundName(date, ctx.db.all("order_rounds")), deadline_at: date, status: "open" });
      prefillColumns(ctx, round.id);
      log.push(`created ${round.name}`);
    }
    const cur = currentRound(ctx.db.all("order_rounds"), ctx.now);
    if (cur && dday(cur.deadline_at, ctx.now) === 1) {
      const users = ctx.db.all("users").filter((u) => u.active && u.enrollment !== "graduated").map((u) => u.id);
      broadcast(ctx, users, "deadline", `${cur.name} 주문 마감이 내일입니다`, `${cur.name} 주문 요청은 내일(${cur.deadline_at}) 자정까지 승인 요청해 주세요.`, st.deadline_reminder_email);
      log.push("deadline notice");
      const pending = ctx.db.all("order_items").filter((i) => i.status === "pending");
      deliver(ctx, pending.map((it) => ({ userIds: approverIdsOf(ctx.db, it), kind: "deadline_pending", title: "승인 대기 중인 품목이 있습니다", lines: [`${it.product_name} × ${it.quantity}`] })), st.deadline_pending_reminder);
      log.push(`pending reminder ${pending.length}`);
    }
    return log;
  }

  // server/gas/entry.ts
  var props = () => PropertiesService.getScriptProperties();
  var SESSION_TTL = 6 * 3600;
  var sessions = {
    get: (t) => CacheService.getScriptCache().get(`sess:${t}`),
    put: (t, uid) => CacheService.getScriptCache().put(`sess:${t}`, uid, SESSION_TTL),
    remove: (t) => CacheService.getScriptCache().remove(`sess:${t}`)
  };
  var mailer = {
    quota: () => MailApp.getRemainingDailyQuota(),
    send: (m) => {
      var _a;
      const to = m.to && m.to.length ? m.to.join(",") : Session.getEffectiveUser().getEmail();
      MailApp.sendEmail({ to, bcc: (_a = m.bcc) == null ? void 0 : _a.join(","), subject: m.subject, body: m.body, name: "물품 관리" });
    }
  };
  function verifyIdToken(idToken) {
    const clientId = props().getProperty("GOOGLE_CLIENT_ID");
    if (!clientId) throw new Error("스크립트 속성 GOOGLE_CLIENT_ID가 없습니다.");
    const res = UrlFetchApp.fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    const info = JSON.parse(res.getContentText());
    if (info.aud !== clientId) return null;
    if (info.email_verified !== "true" && info.email_verified !== true) return null;
    if (!["accounts.google.com", "https://accounts.google.com"].includes(info.iss)) return null;
    if (Number(info.exp) * 1e3 < Date.now()) return null;
    return String(info.email || "").toLowerCase() || null;
  }
  var SLIP_FOLDER = "물품관리 거래명세서";
  function ocrImage(b64, mime, name) {
    const D = globalThis.Drive;
    if (!D) throw new Error("Apps Script에서 Drive 서비스가 켜져 있지 않습니다. 새 appsscript.json을 붙여넣고 권한을 허용해 주세요.");
    const blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, name);
    const it = DriveApp.getFoldersByName(SLIP_FOLDER);
    const folder = it.hasNext() ? it.next() : DriveApp.createFolder(SLIP_FOLDER);
    const photo = folder.createFile(blob);
    let docId = "";
    try {
      if (D.Files.create) docId = D.Files.create({ name: `OCR_${name}`, mimeType: "application/vnd.google-apps.document", parents: [folder.getId()] }, blob, { ocrLanguage: "ko" }).id;
      else docId = D.Files.insert({ title: `OCR_${name}`, parents: [{ id: folder.getId() }] }, blob, { ocr: true, ocrLanguage: "ko" }).id;
      const res = UrlFetchApp.fetch(`https://www.googleapis.com/drive/v3/files/${docId}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` }, muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw new Error(`글자 인식 결과를 읽지 못했습니다 (${res.getResponseCode()}).`);
      return { text: res.getContentText("UTF-8").replace(/^\uFEFF/, ""), fileId: photo.getId(), url: photo.getUrl() };
    } finally {
      if (docId) try {
        DriveApp.getFileById(docId).setTrashed(true);
      } catch {
      }
    }
  }
  function env() {
    const db = new SheetsDb();
    db.prefetch();
    return { db, mailer, sessions, verifyIdToken, now: () => /* @__PURE__ */ new Date(), appUrl: props().getProperty("APP_URL") || "", ocr: ocrImage };
  }
  function json(o) {
    return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  }
  function doPost(e) {
    let req;
    try {
      req = JSON.parse(e.postData.contents);
    } catch {
      return json({ ok: false, error: { code: "bad_request", message: "잘못된 요청입니다." } });
    }
    return json(handle(env(), req));
  }
  function doGet() {
    return json({ ok: true, data: { service: "물품 관리 API", time: (/* @__PURE__ */ new Date()).toISOString() } });
  }
  function setup() {
    const made = SheetsDb.ensureSheets();
    SheetsDb.clearCache();
    const db = new SheetsDb();
    db.transact(() => seedBase(db, props().getProperty("FIRST_ADMIN_EMAIL") || "", /* @__PURE__ */ new Date()));
    installTriggers();
    const msg = `준비 완료. 새로 만든 탭: ${made.join(", ") || "없음"}`;
    Logger.log(msg);
    return msg;
  }
  function installTriggers() {
    for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === "dailyJobs") ScriptApp.deleteTrigger(t);
    ScriptApp.newTrigger("dailyJobs").timeBased().everyDays(1).atHour(9).inTimezone("Asia/Seoul").create();
  }
  function dailyJobs2() {
    SheetsDb.clearCache();
    const e = env();
    const system = {
      id: "system",
      name: "물품 관리",
      email: "",
      roles: ["site_admin"],
      team_id: "",
      work_site_id: "",
      enrollment: "enrolled",
      active: true,
      registered_by: "",
      registered_at: "",
      last_login_at: ""
    };
    const log = e.db.transact(() => dailyJobs({ db: e.db, mailer, now: /* @__PURE__ */ new Date(), user: system, scope: computeScope(e.db, system), appUrl: e.appUrl }));
    Logger.log(log.join("\n"));
  }
  function clearCache() {
    SheetsDb.clearCache();
  }
  function onEdit(e) {
    try {
      const name = e.range.getSheet().getName();
      if (TABLES.includes(name)) CacheService.getScriptCache().remove(`v:${name}`);
    } catch {
    }
  }
  function authorize() {
    const it = DriveApp.getFoldersByName(SLIP_FOLDER);
    const folder = it.hasNext() ? it.next() : DriveApp.createFolder(SLIP_FOLDER);
    Logger.log(`권한 확인 완료 · 거래명세서 사진 폴더: ${folder.getUrl()}`);
    return folder.getUrl();
  }
  return __toCommonJS(entry_exports);
})();

function doPost(e) { return LabApp.doPost(e); }
function doGet(e) { return LabApp.doGet(e); }
function setup(e) { return LabApp.setup(e); }
function installTriggers(e) { return LabApp.installTriggers(e); }
function dailyJobs(e) { return LabApp.dailyJobs(e); }
function clearCache(e) { return LabApp.clearCache(e); }
function onEdit(e) { return LabApp.onEdit(e); }
function authorize(e) { return LabApp.authorize(e); }
