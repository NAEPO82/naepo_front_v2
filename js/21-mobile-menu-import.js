/* ============================================================
 * 모바일 메뉴 토글, 텍스트/백업 미리보기 가져오기, 재고표 행 체크 보조
 * (원본 app.js 5421~6463행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* 2026-06-27 UI only: 모바일 사이드바 토글 보조 로직
   - 저장/수정/삭제/조회/인쇄/엑셀/API 로직은 변경하지 않음
   - 기존 탭 버튼 ID와 이벤트는 유지하고, 모바일에서 메뉴 열기/닫기 class만 토글 */
(() => {
  document.addEventListener("DOMContentLoaded", () => {
    const main = document.getElementById("main-content");
    const toggle = document.getElementById("mobile-menu-toggle");
    const floatingToggle = document.getElementById("mobile-menu-floating");
    const backdrop = document.getElementById("mobile-menu-backdrop");
    if (!main || (!toggle && !floatingToggle)) return;

    const closeMenu = () => main.classList.remove("mobile-nav-open");
    const toggleMenu = () => main.classList.toggle("mobile-nav-open");

    [toggle, floatingToggle].filter(Boolean).forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleMenu();
      });
    });

    backdrop && backdrop.addEventListener("click", closeMenu);

    document.querySelectorAll("#main-content nav .tab").forEach((btn) => {
      btn.addEventListener("click", closeMenu);
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeMenu();
    });
  });


  // ===== easy text/backup preview import =====
  let easyImportMode = "";
  let easyImportPreviewData = null;

  function importNotify(title, message) {
    if (typeof window !== "undefined") {
      window.alert(`${title || "알림"}\n\n${message || ""}`);
    }
  }

  function importGetToken() {
    try {
      return sessionStorage.getItem("npo_session_token") || "";
    } catch (_) {
      return "";
    }
  }

  async function importApi(path, options) {
    options = options || {};
    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    const token = importGetToken();
    if (token) headers.Authorization = "Bearer " + token;
    let response;
    try {
      response = await window.NAEPO.http(window.NAEPO.config.apiBase + path, Object.assign({}, options, { headers }));
    } catch (_) {
      throw new Error("서버에 연결할 수 없습니다. 인터넷 연결 또는 서버 상태를 확인해주세요.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error((data && data.error) || `서버 오류 (${response.status})`);
    return data;
  }

  function importAdminPassword() {
    const input = document.getElementById("admin-pw");
    const v = input && input.value ? input.value.trim() : "";
    if (v) return v;
    try {
      return sessionStorage.getItem("naepo_admin_password") || "";
    } catch (_) {
      return "";
    }
  }

  function importMoney(value) {
    const n = Number(String(value == null ? 0 : value).replace(/[,원\s]/g, ""));
    return (Number.isFinite(n) ? n : 0).toLocaleString("ko-KR");
  }


  function importNotify(title, message) {
    const text = `${title || "알림"}\n\n${message || ""}`;
    if (typeof window !== "undefined" && window.alert) window.alert(text);
  }

  function importMoney(value) {
    const n = Number(String(value == null ? 0 : value).replace(/[,원\s]/g, ""));
    return (Number.isFinite(n) ? n : 0).toLocaleString("ko-KR");
  }


  function parseEasyKeyValueLine(line) {
    const obj = {};
    String(line || "")
      .split("/")
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((part) => {
        const idx = part.indexOf(":");
        if (idx < 0) return;
        const key = part.slice(0, idx).trim().replace(/^\d+\./, "");
        let value = part.slice(idx + 1).trim();
        if (/^(공란|빈칸|없음|skip|넘어감)$/i.test(value)) value = "";
        obj[key] = value;
      });
    return obj;
  }

  function toNumberLoose(value) {
    if (value === null || value === undefined) return 0;
    const n = Number(String(value).replace(/[,원\s]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }

  function normalizeEasyBlank(value) {
    const v = String(value == null ? "" : value).trim();
    if (!v || /^(공란|빈칸|없음|skip|넘어감|x)$/i.test(v)) return "";
    return v;
  }

  function parseEasySupplier(value) {
    const v = normalizeEasyBlank(value).replace(/\s/g, "");
    if (!v || v === "1" || /내포/.test(v)) return "naepo";
    if (v === "2" || /동아|아세아/.test(v)) return "donga";
    return "naepo";
  }

  function formatDateForInput(value) {
    const raw = normalizeEasyBlank(value);
    const today = new Date();
    const fallback = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    if (!raw) return fallback;
    const nums = raw.match(/\d+/g);
    if (!nums || nums.length < 3) return fallback;
    const y = nums[0].length === 2 ? "20" + nums[0] : nums[0];
    const m = String(nums[1]).padStart(2, "0");
    const d = String(nums[2]).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseEasyBoolean(value) {
    const v = normalizeEasyBlank(value).replace(/\s/g, "").toLowerCase();
    if (!v) return false;
    if (/^(false|n|no|0|아니오|미사용|해제|해당없음)$/i.test(v)) return false;
    if (/^(true|y|yes|1|예|사용|선택|급유기)$/i.test(v)) return true;
    return /농협|중앙회|중부|자재|유통|급유/.test(v);
  }

  function normalizeEasyMajor(value) {
    const v = normalizeEasyBlank(value);
    if (!v) return "";
    if (/급유기/.test(v)) return "급유기";
    if (/일반/.test(v)) return "일반";
    if (/계통/.test(v)) return "계통";
    if (/자체/.test(v)) return "자체";
    return v;
  }

  function normalizeEasyOilOption(value) {
    const v = normalizeEasyBlank(value).replace(/\s/g, "");
    if (!v) return "농협중앙회";
    if (/해당없음|없음|무/.test(v)) return "해당없음";
    if (/중부|자재|유통/.test(v)) return "중부자재유통";
    if (/농협|중앙회/.test(v)) return "농협중앙회";
    return v;
  }

  function parseEasyCategoryFromFields(majorValue, subValue, oilValue, oilOptionValue) {
    let major = normalizeEasyMajor(majorValue);
    let sub = normalizeEasyBlank(subValue);
    const oilOptionText = normalizeEasyBlank(oilOptionValue);
    let oil = parseEasyBoolean(oilValue) || major === "급유기" || !!oilOptionText;
    let oilOption = normalizeEasyOilOption(oilOptionText || (oil ? sub : ""));

    if (oil) {
      // 빠른입력에서 급유기는 일반/계통/자체 소분류가 아니라
      // 실제 화면의 급유기 옵션 3개(농협중앙회/중부자재유통/해당없음)를 따릅니다.
      // 기존 거래내역 필터 안정성을 위해 cat은 "계통"으로 저장하고,
      // 화면 표시용 part에는 급유기 옵션을 명확히 남깁니다.
      return {
        major: "계통",
        sub: oilOption,
        oil: true,
        oilOption,
        label: `급유기 [${oilOption}]`,
      };
    }

    if (!major || major === "급유기") major = "일반";
    if (!sub) {
      if (major === "일반") sub = "판매";
      else if (major === "계통") sub = "중앙회";
      else if (major === "자체") sub = "자체구매";
      else sub = "판매";
    }

    return {
      major,
      sub,
      oil: false,
      oilOption: "",
      label: `${major} [${sub}]`,
    };
  }

  function parseEasyCategory(value) {
    const raw = normalizeEasyBlank(value) || "일반-판매";
    const parts = raw.split(/[:\-\/>]+/).map((x) => x.trim()).filter(Boolean);
    if (parts[0] && /급유기/.test(parts[0])) {
      return parseEasyCategoryFromFields("급유기", "", "true", parts[1] || parts[2] || "농협중앙회");
    }
    return parseEasyCategoryFromFields(parts[0] || "일반", parts[1] || "", "", "");
  }

  function parseEasyPayMethod(value) {
    const v = normalizeEasyBlank(value).replace(/\s/g, "");
    if (/현금/.test(v)) return "현금";
    if (/카드/.test(v)) return "카드";
    if (/계좌|이체/.test(v)) return "계좌이체";
    if (/외상|미수/.test(v)) return "외상";
    return v || "미기재";
  }

  function splitEasyTableLine(line) {
    if (line.includes("\t")) return line.split("\t").map((x) => x.trim());
    if (line.includes("|")) return line.split("|").map((x) => x.trim());
    if (line.includes(",")) {
      const cells = [];
      let cur = "";
      let quote = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (quote && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            quote = !quote;
          }
        } else if (ch === "," && !quote) {
          cells.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    }
    return [line.trim()];
  }

  function normalizeEasyHeaderName(name) {
    return String(name || "")
      .replace(/\s/g, "")
      .replace(/[()［］\[\]{}]/g, "")
      .replace(/ㆍ/g, "")
      .toLowerCase();
  }

  function easyHeaderKey(name) {
    const h = normalizeEasyHeaderName(name);
    if (/^(번호|no|num|명세서번호|순번)$/.test(h)) return "no";
    if (/공급자/.test(h)) return "supplier";
    if (/작성일자|작성날짜|거래일자|날짜|일자/.test(h)) return "date";
    if (/작성자|담당작성자|담당자/.test(h)) return "author";
    if (/거래대분류|대분류|분류대/.test(h)) return "major";
    if (/거래소분류|소분류|분류소/.test(h)) return "sub";
    if (/급유기옵션|급유기분류|급유기구분|급유기선택|급유기소분류/.test(h)) return "oilOption";
    if (/급유기/.test(h)) return "oil";
    if (/상호|법인명|거래처|업체명/.test(h)) return "company";
    if (/고객명|고객성명|성명|이름/.test(h)) return "name";
    if (/전화번호|연락처|휴대폰|전화|연락/.test(h)) return "phone";
    if (/관할지역|지역/.test(h)) return "region";
    if (/결제수단|결제방법|결제/.test(h)) return "payMethod";
    if (/품목비고|품목메모/.test(h)) return "note";
    if (/품목명|품명|품목|item/.test(h)) return "item";
    if (/규격사항|규격|spec/.test(h)) return "spec";
    if (/수량|qty/.test(h)) return "qty";
    if (/단가|price/.test(h)) return "price";
    if (/공급가액|공급액|금액|amount/.test(h)) return "amount";
    if (/세액|tax/.test(h)) return "tax";
    if (/비고|메모|note/.test(h)) return "note";
    return "";
  }

  function isEasyTableInput(text) {
    const lines = String(text || "").split(/\r?\n/).filter((line) => line.trim());
    if (!lines.length) return false;
    if (lines.some((line) => line.includes("\t") || line.includes("|"))) return true;
    const first = splitEasyTableLine(lines[0]);
    return first.length >= 8 && first.map(easyHeaderKey).filter(Boolean).length >= 4;
  }

  function tableRowToObject(row, keys) {
    const obj = {};
    keys.forEach((key, idx) => {
      if (!key) return;
      obj[key] = row[idx] == null ? "" : row[idx];
    });
    return obj;
  }

  function createEasyRecordGroup(no) {
    return {
      no: String(no || ""),
      meta: {
        supplier: "naepo",
        date: formatDateForInput(""),
        author: "",
        company: "",
        name: "x",
        phone: "",
        region: "미지정",
        category: parseEasyCategoryFromFields("일반", "판매", "", ""),
        payMethod: "미기재",
      },
      items: [],
    };
  }

  function updateEasyRecordMeta(group, row) {
    if (!group || !row) return;
    const supplier = normalizeEasyBlank(row.supplier);
    const date = normalizeEasyBlank(row.date);
    const author = normalizeEasyBlank(row.author);
    const major = normalizeEasyBlank(row.major);
    const sub = normalizeEasyBlank(row.sub);
    const oil = normalizeEasyBlank(row.oil);
    const oilOption = normalizeEasyBlank(row.oilOption);
    const company = normalizeEasyBlank(row.company);
    const name = normalizeEasyBlank(row.name);
    const phone = normalizeEasyBlank(row.phone);
    const region = normalizeEasyBlank(row.region);
    const pay = normalizeEasyBlank(row.payMethod);

    if (supplier) group.meta.supplier = parseEasySupplier(supplier);
    if (date) group.meta.date = formatDateForInput(date);
    if ("author" in row) group.meta.author = author;
    if (major || sub || oil || oilOption) {
      group.meta.category = parseEasyCategoryFromFields(
        major || group.meta.category.major,
        sub || group.meta.category.sub,
        oil || (group.meta.category.oil ? "true" : ""),
        oilOption || group.meta.category.oilOption || ""
      );
    }
    if ("company" in row) group.meta.company = company;
    if ("name" in row) group.meta.name = name || "x";
    if ("phone" in row) group.meta.phone = phone;
    if (region) group.meta.region = region;
    if (pay) group.meta.payMethod = parseEasyPayMethod(pay);
  }

  function addEasyRecordItem(group, row) {
    const itemName = normalizeEasyBlank(row.item);
    if (!group || !itemName) return false;
    const qty = toNumberLoose(row.qty || 1) || 1;
    const amountRaw = normalizeEasyBlank(row.amount);
    const priceRaw = normalizeEasyBlank(row.price);
    const amount = amountRaw ? toNumberLoose(amountRaw) : 0;
    const price = priceRaw ? toNumberLoose(priceRaw) : (qty ? Math.round(amount / qty) : 0);
    const tax = normalizeEasyBlank(row.tax) ? toNumberLoose(row.tax) : 0;

    group.items.push({
      item: itemName,
      spec: normalizeEasyBlank(row.spec) || "-",
      qty,
      price,
      amount: amount || price * qty,
      tax,
      note: normalizeEasyBlank(row.note) || "",
    });
    return true;
  }

  function parseEasyRecordTable(text) {
    const rawLines = String(text || "").replace(/\r/g, "").split("\n").filter((line) => line.trim());
    const rows = rawLines.map(splitEasyTableLine);
    if (!rows.length) return [];

    const fixedKeys = ["no", "supplier", "date", "author", "major", "sub", "oil", "oilOption", "company", "name", "region", "payMethod", "phone", "item", "spec", "qty", "price", "amount", "tax", "note"];
    const headerKeys = rows[0].map(easyHeaderKey);
    const hasHeader = headerKeys.filter(Boolean).length >= 4 && headerKeys.includes("item");
    const keys = hasHeader ? headerKeys : fixedKeys;
    const dataRows = hasHeader ? rows.slice(1) : rows;

    const groups = [];
    const groupMap = new Map();
    let current = null;
    let autoNo = 1;

    dataRows.forEach((cells) => {
      if (!cells.some((cell) => normalizeEasyBlank(cell))) return;
      const row = tableRowToObject(cells, keys);
      let no = normalizeEasyBlank(row.no);

      if (!no && current) no = current.no;
      if (!no) no = String(autoNo++);

      let group = groupMap.get(no);
      if (!group) {
        group = createEasyRecordGroup(no);
        groupMap.set(no, group);
        groups.push(group);
        current = group;
      } else {
        current = group;
      }

      updateEasyRecordMeta(group, row);
      addEasyRecordItem(group, row);
    });

    return groups.filter((g) => g.items.length);
  }

  function parseEasyRecordKeyValue(text) {
    const groups = [];
    let current = null;
    String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .forEach((line) => {
        const match = line.match(/^(\d+)\.\s*(.*)$/);
        if (match) {
          current = createEasyRecordGroup(match[1]);
          groups.push(current);
          line = match[2].trim();
        }
        if (!current) {
          current = createEasyRecordGroup(String(groups.length + 1));
          groups.push(current);
        }

        const data = parseEasyKeyValueLine(line);
        const row = {
          supplier: data["공급자"],
          date: data["작성일자"] || data["날짜"],
          author: data["작성자"] || data["담당자"],
          major: data["거래대분류"] || data["대분류"],
          sub: data["거래소분류"] || data["소분류"],
          oil: data["급유기"],
          oilOption: data["급유기옵션"] || data["급유기분류"] || data["급유기구분"] || data["급유기선택"],
          company: data["상호"] || data["거래처"] || data["업체명"] || data["법인명"],
          name: data["고객명"] || data["고객성명"] || data["성명"] || data["이름"],
          region: data["지역"] || data["관할지역"],
          payMethod: data["결제수단"] || data["결제"],
          phone: data["전화번호"] || data["연락처"] || data["전화"] || data["휴대폰"],
          item: data["품목"] || data["품목명"] || data["item"],
          spec: data["규격"] || data["규격사항"] || data["spec"],
          qty: data["수량"] || data["qty"],
          price: data["단가"] || data["price"],
          amount: data["공급가액"] || data["금액"] || data["amount"],
          tax: data["세액"] || data["tax"],
          note: data["품목비고"] || data["비고"] || data["note"],
        };

        updateEasyRecordMeta(current, row);
        addEasyRecordItem(current, row);
      });
    return groups.filter((g) => g.items.length);
  }

  function parseEasyRecordText(text) {
    return isEasyTableInput(text) ? parseEasyRecordTable(text) : parseEasyRecordKeyValue(text);
  }

  
function parseEasyInventoryText(text) {
    return String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        line = line.replace(/^\d+\.\s*/, "");
        const data = parseEasyKeyValueLine(line);
        const name = data["품목"] || data["품목명"] || data["재고명"] || data["name"] || "";
        if (!name) return null;
        return {
          name,
          spec: data["규격"] || data["규격사항"] || data["spec"] || "",
          unitPrice: toNumberLoose(data["단가"] || data["가격"] || data["unitPrice"]),
          stock: toNumberLoose(data["재고"] || data["수량"] || data["stock"]),
          minStock: toNumberLoose(data["최소재고"] || data["최소"] || data["minStock"]),
          note: data["비고"] || data["메모"] || data["note"] || "",
        };
      })
      .filter(Boolean);
  }

  function safeText(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function openEasyImport(mode, payload) {
    easyImportMode = mode;
    easyImportPreviewData = null;
    const modal = document.getElementById("easy-import-modal");
    const title = document.getElementById("easy-import-title");
    const desc = document.getElementById("easy-import-desc");
    const text = document.getElementById("easy-import-text");
    const result = document.getElementById("easy-import-result");
    const apply = document.getElementById("easy-import-apply");
    if (!modal) return;
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");
    if (result) result.innerHTML = "";
    if (apply) apply.disabled = true;
    if (mode === "records") {
      title.innerHTML = '<i class="fa-solid fa-table-cells"></i> 명세서 빠른입력';
      desc.innerHTML = "엑셀에서 표를 작성한 뒤 그대로 복사해서 붙여넣으세요. <br><b>같은 번호는 같은 명세서</b>로 묶이고, 두 번째 품목부터는 기본정보를 비워도 위 명세서 정보를 따라갑니다. <br><b>공급자 1=내포농기계, 2=동아아세아농기계 / 전화번호 열 지원</b><br><b>급유기=Y인 경우 거래소분류가 아니라 급유기옵션(농협중앙회/중부자재유통/해당없음)을 사용합니다.</b>";
      text.style.display = "";
      text.value = payload || "";
      setTimeout(() => text.focus(), 50);
    } else if (mode === "inventory") {
      title.innerHTML = '<i class="fa-solid fa-boxes-stacked"></i> 텍스트 재고 가져오기';
      desc.innerHTML = "한 줄에 한 품목씩 입력합니다. <br><b>양식: 품목명:부품명/규격:규격/재고:현재고/단가:금액/최소재고:숫자/비고:메모</b>";
      text.style.display = "";
      text.value = payload || "";
      setTimeout(() => text.focus(), 50);
    } else if (mode === "inventory-excel") {
      title.innerHTML = '<i class="fa-solid fa-file-excel"></i> 엑셀 재고 일괄등록';
      desc.innerHTML = "엑셀의 <b>ERP_재고등록</b> 시트를 읽어 품목과 그룹을 한 번에 등록합니다. 기존 재고와 같은 품목명은 덮어쓰지 않고 건너뜁니다.";
      text.value = "";
      text.style.display = "none";
      const sampleBtn = document.getElementById("easy-import-sample");
      const previewBtn = document.getElementById("easy-import-preview");
      if (sampleBtn) sampleBtn.style.display = "none";
      if (previewBtn) previewBtn.style.display = "none";
    } else if (mode === "backup") {
      title.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> 백업파일 미리보기';
      desc.textContent = "JSON/SQL 백업 파일 내용을 바로 복원하지 않고 먼저 미리보기합니다.";
      text.value = "";
      text.style.display = "none";
      easyImportPreviewData = payload;
      renderBackupPreview(payload);
      if (apply) apply.disabled = false;
    }
  }

  function closeEasyImport() {
    const modal = document.getElementById("easy-import-modal");
    if (!modal) return;
    if (document.activeElement && modal.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
    const text = document.getElementById("easy-import-text");
    if (text) text.style.display = "";
    const sampleBtn = document.getElementById("easy-import-sample");
    const previewBtn = document.getElementById("easy-import-preview");
    if (sampleBtn) sampleBtn.style.display = "";
    if (previewBtn) previewBtn.style.display = "";
    easyImportMode = "";
    easyImportPreviewData = null;
  }

  function renderRecordImportPreview(groups) {
    const totalItems = groups.reduce((sum, g) => sum + g.items.length, 0);
    const supplierLabel = (key) => key === "donga" ? "2 · 동아아세아농기계" : "1 · 내포농기계";
    document.getElementById("easy-import-result").innerHTML = `
      <div class="import-summary">명세서 ${groups.length}건 · 품목 ${totalItems}줄을 미리보기했습니다. 같은 번호는 같은 명세서로 묶였습니다. 적용하면 거래내역에 저장됩니다.</div>
      <div class="import-preview-list">
        ${groups.map((g, idx) => `
          <div class="import-preview-card">
            <strong>명세서 #${idx + 1}</strong>
            <div class="import-meta-line">
              <span>공급자: ${supplierLabel(g.meta.supplier)}</span>
              <span>작성일자: ${safeText(g.meta.date)}</span>
              <span>작성자: ${safeText(g.meta.author || "공란")}</span>
              <span>고객명: ${safeText(g.meta.name)}</span>
              ${g.meta.phone ? `<span>전화번호: ${safeText(g.meta.phone)}</span>` : ""}
              <span>분류: ${safeText(g.meta.category.label)}</span>${g.meta.category.oil ? `<span>급유기옵션: ${safeText(g.meta.category.oilOption)}</span>` : ""}
              <span>결제: ${safeText(g.meta.payMethod)}</span>
            </div>
            <table><thead><tr><th>품목</th><th>규격</th><th>수량</th><th>단가</th><th>공급가액</th><th>세액</th><th>비고</th></tr></thead>
            <tbody>${g.items.map((it) => `<tr><td>${safeText(it.item)}</td><td>${safeText(it.spec)}</td><td>${it.qty}</td><td>${importMoney(it.price)}</td><td>${importMoney(it.amount)}</td><td>${importMoney(it.tax)}</td><td>${safeText(it.note)}</td></tr>`).join("")}</tbody></table>
          </div>`).join("")}
      </div>`;
  }

  function renderInventoryImportPreview(parts) {
    document.getElementById("easy-import-result").innerHTML = `
      <div class="import-summary">재고 ${parts.length}건을 미리보기했습니다. 적용하면 재고현황에 등록됩니다.</div>
      <div class="import-preview-card">
        <table><thead><tr><th>품목명</th><th>규격</th><th>단가</th><th>재고</th><th>최소재고</th><th>비고</th></tr></thead>
        <tbody>${parts.map((p) => `<tr><td>${safeText(p.name)}</td><td>${safeText(p.spec)}</td><td>${importMoney(p.unitPrice)}</td><td>${importMoney(p.stock)}</td><td>${importMoney(p.minStock)}</td><td>${safeText(p.note)}</td></tr>`).join("")}</tbody></table>
      </div>`;
  }

  function renderBackupPreview(data) {
    const records = Array.isArray(data.records) ? data.records : Array.isArray(data) ? data : [];
    const parts = Array.isArray(data.parts) ? data.parts : [];
    const customers = Array.isArray(data.customers) ? data.customers : [];
    const groups = Array.isArray(data.groups) ? data.groups : [];
    const orderLog = Array.isArray(data.orderLog) ? data.orderLog : [];
    const repairLog = Array.isArray(data.repairLog) ? data.repairLog : [];
    const inventoryLog = Array.isArray(data.inventoryLog) ? data.inventoryLog : [];
    const printLog = Array.isArray(data.printLog) ? data.printLog : [];
    document.getElementById("easy-import-result").innerHTML = `
      <div class="import-summary">백업파일 미리보기: 거래내역 ${records.length}건 · 재고 ${parts.length}건 · 거래처 ${customers.length}건 · 부품그룹 ${groups.length}건 · 입출고 ${inventoryLog.length}건 · 발주서 ${orderLog.length}건 · 접수대장 ${repairLog.length}건 · 인쇄기록 ${printLog.length}건</div>
      <div class="import-preview-grid">
        <div class="import-preview-card"><strong>거래내역 샘플</strong><table><tbody>${records.slice(0,5).map((r) => `<tr><td>${safeText(r.date)}</td><td>${safeText(r.company || r.name)}</td><td>${safeText(r.note || r.part)}</td><td class="tr">${importMoney(r.amount || 0)}</td></tr>`).join("") || '<tr><td>없음</td></tr>'}</tbody></table></div>
        <div class="import-preview-card"><strong>재고 샘플</strong><table><tbody>${parts.slice(0,5).map((p) => `<tr><td>${safeText(p.name)}</td><td>${safeText(p.spec)}</td><td class="tr">${importMoney(p.stock || 0)}</td></tr>`).join("") || '<tr><td>없음</td></tr>'}</tbody></table></div>
        <div class="import-preview-card"><strong>거래처 샘플</strong><table><tbody>${customers.slice(0,5).map((c) => `<tr><td>${safeText(c.company || c.name)}</td><td>${safeText(c.name)}</td><td>${safeText(c.region)}</td></tr>`).join("") || '<tr><td>없음</td></tr>'}</tbody></table></div>
        <div class="import-preview-card"><strong>발주서 샘플</strong><table><tbody>${orderLog.slice(0,5).map((o) => `<tr><td>${safeText(o.orderDate)}</td><td>${safeText(o.title)}</td><td class="tr">${importMoney(o.total || 0)}</td></tr>`).join("") || '<tr><td>없음</td></tr>'}</tbody></table></div>
      </div>`;
  }

  async function applyRecordImport(groups) {
    let saved = 0;
    for (const group of groups) {
      const amount = group.items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
      const tax = group.items.reduce((sum, it) => sum + (Number(it.tax) || 0), 0);
      const meta = group.meta || {};
      const catInfo = meta.category || parseEasyCategory("일반-판매");
      const rec = {
        id: "rec_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 9),
        date: meta.date || formatDateForInput(""),
        author: meta.author || "",
        supplier: meta.supplier || "naepo",
        company: meta.company || "-",
        name: meta.name || "-",
        phone: meta.phone || "",
        region: meta.region || "미지정",
        cat: catInfo.major || "일반",
        part: catInfo.label || "일반 [판매]",
        payMethod: meta.payMethod || "미기재",
        status: "done",
        note: group.items[0].item + (group.items.length > 1 ? ` 외 ${group.items.length - 1}건` : ""),
        amount,
        tax,
        items: group.items,
      };
      await importApi("/api/records", { method: "POST", body: JSON.stringify(rec) });
      saved++;
    }
    closeEasyImport();
    importNotify("텍스트 명세서 적용 완료", `${saved}건의 명세서를 거래내역에 저장했습니다. 화면을 새로고침합니다.`);
    setTimeout(() => location.reload(), 200);
  }

  async function applyInventoryImport(parts) {
    let created = 0;
    let updated = 0;
    let failed = 0;
    let existingParts = [];
    try {
      const loaded = await importApi("/api/parts?limit=500");
      existingParts = Array.isArray(loaded) ? loaded : Array.isArray(loaded.items) ? loaded.items : [];
    } catch (_) {
      existingParts = [];
    }
    const findExisting = (name) =>
      existingParts.find((p) => String(p.name || "").trim() === String(name || "").trim());

    for (const part of parts) {
      try {
        const existing = findExisting(part.name);
        if (existing && existing.id) {
          await importApi("/api/parts/" + encodeURIComponent(existing.id), {
            method: "PUT",
            body: JSON.stringify({
              name: part.name,
              spec: part.spec,
              unitPrice: part.unitPrice,
              minStock: part.minStock,
              note: part.note,
            }),
          });
          if (Number.isFinite(Number(part.stock))) {
            await importApi("/api/parts/" + encodeURIComponent(existing.id) + "/adjust", {
              method: "POST",
              body: JSON.stringify({
                newStock: Number(part.stock) || 0,
                note: "텍스트 재고 가져오기 재고 보정",
              }),
            });
          }
          Object.assign(existing, part, { id: existing.id });
          updated++;
        } else {
          const saved = await importApi("/api/parts", { method: "POST", body: JSON.stringify(part) });
          existingParts.push(saved || part);
          created++;
        }
      } catch (error) {
        failed++;
      }
    }
    closeEasyImport();
    importNotify(
      "텍스트 재고 적용 완료",
      `신규 ${created}건, 기존수정 ${updated}건${failed ? `, 실패 ${failed}건` : ""} 처리했습니다. 화면을 새로고침합니다.`
    );
    setTimeout(() => location.reload(), 200);
  }



  function normalizeInventoryExcelHeader(value) {
    return String(value == null ? "" : value)
      .trim()
      .replace(/[\s_()\[\]·]/g, "")
      .toLocaleLowerCase("ko-KR");
  }

  function normalizeInventoryExcelName(value) {
    return String(value == null ? "" : value)
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("ko-KR");
  }

  function inventoryExcelNumber(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    const cleaned = String(value == null ? "" : value).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    return cleaned ? Number(cleaned[0]) || 0 : 0;
  }

  function splitInventoryGroupNames(value) {
    const source = Array.isArray(value) ? value : String(value == null ? "" : value).split(/[,，\n]+/);
    return [...new Set(source.map((v) => String(v || "").trim()).filter(Boolean))];
  }

  function parseInventoryExcelWorkbook(workbook) {
    if (!workbook || !Array.isArray(workbook.SheetNames) || !workbook.SheetNames.length) {
      throw new Error("엑셀 시트를 찾을 수 없습니다.");
    }
    const sheetName = workbook.SheetNames.includes("ERP_재고등록") ? "ERP_재고등록" : workbook.SheetNames[0];
    const ws = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false });
    let headerRow = -1;
    let headerMap = {};
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const candidate = {};
      (rows[r] || []).forEach((cell, c) => {
        const key = normalizeInventoryExcelHeader(cell);
        if (key) candidate[key] = c;
      });
      if (candidate["품목명"] !== undefined || candidate["이름"] !== undefined || candidate["재고명"] !== undefined) {
        headerRow = r;
        headerMap = candidate;
        break;
      }
    }
    if (headerRow < 0) throw new Error("품목명 헤더를 찾을 수 없습니다. ERP_재고등록 양식을 사용해주세요.");
    const col = (...aliases) => {
      for (const alias of aliases) {
        const idx = headerMap[normalizeInventoryExcelHeader(alias)];
        if (idx !== undefined) return idx;
      }
      return -1;
    };
    const indexes = {
      name: col("품목명", "이름", "재고명"),
      spec: col("규격", "품번", "모델명"),
      location: col("보관위치", "위치", "번호"),
      inventoryClass: col("물품구분", "구분", "분류"),
      unitPrice: col("단가", "기본단가", "가격"),
      stock: col("현재재고", "재고", "수량"),
      minStock: col("최소재고", "최소재고수량", "경고재고"),
      groupName: col("그룹명", "그룹", "품목그룹"),
      note: col("비고", "메모", "참고"),
    };
    const allowedClasses = new Set(["일반판매", "계통물품", "자체물품", "수리부품", "보조사업"]);
    const parts = [];
    const invalid = [];
    const seen = new Map();
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const name = indexes.name >= 0 ? String(row[indexes.name] || "").trim().replace(/\s+/g, " ") : "";
      if (!name) {
        if (row.some((v) => String(v || "").trim())) invalid.push({ row: r + 1, reason: "품목명 공란" });
        continue;
      }
      const key = normalizeInventoryExcelName(name);
      const part = {
        name,
        spec: indexes.spec >= 0 ? String(row[indexes.spec] || "").trim() : "",
        storageLocation: indexes.location >= 0 ? String(row[indexes.location] || "").trim() : "",
        inventoryClass: indexes.inventoryClass >= 0 ? String(row[indexes.inventoryClass] || "").trim() : "일반판매",
        unitPrice: indexes.unitPrice >= 0 ? inventoryExcelNumber(row[indexes.unitPrice]) : 0,
        stock: indexes.stock >= 0 ? Math.max(0, Math.trunc(inventoryExcelNumber(row[indexes.stock]))) : 0,
        minStock: indexes.minStock >= 0 ? Math.max(0, Math.trunc(inventoryExcelNumber(row[indexes.minStock]))) : 0,
        groupNames: indexes.groupName >= 0 ? splitInventoryGroupNames(row[indexes.groupName]) : [],
        note: indexes.note >= 0 ? String(row[indexes.note] || "").trim() : "",
        sourceRow: r + 1,
        sourceSheet: sheetName,
        fileDuplicate: false,
      };
      if (!allowedClasses.has(part.inventoryClass)) part.inventoryClass = "일반판매";
      if (seen.has(key)) {
        part.fileDuplicate = true;
        invalid.push({ row: r + 1, name, reason: `입력 파일 안에서 품목명 중복 (앞 행 ${seen.get(key)})` });
      } else {
        seen.set(key, r + 1);
      }
      parts.push(part);
    }
    return { sheetName, parts, invalid };
  }

  async function loadInventoryImportExisting() {
    const [partData, groupData] = await Promise.all([
      importApi("/api/parts?limit=500"),
      importApi("/api/groups?limit=500"),
    ]);
    return {
      parts: Array.isArray(partData) ? partData : Array.isArray(partData.items) ? partData.items : [],
      groups: Array.isArray(groupData) ? groupData : Array.isArray(groupData.items) ? groupData.items : [],
    };
  }

  async function prepareInventoryExcelPreview(parsed) {
    const current = await loadInventoryImportExisting();
    const existingMap = new Map(current.parts.map((p) => [normalizeInventoryExcelName(p.name), p]));
    const previewParts = parsed.parts.map((part) => {
      const existing = existingMap.get(normalizeInventoryExcelName(part.name));
      return Object.assign({}, part, {
        existingDuplicate: Boolean(existing),
        existingId: existing && existing.id,
        importStatus: part.fileDuplicate ? "파일중복" : existing ? "기존중복" : "신규",
      });
    });
    return Object.assign({}, parsed, { parts: previewParts, existingParts: current.parts, existingGroups: current.groups });
  }

  function renderInventoryExcelPreview(data) {
    const parts = Array.isArray(data.parts) ? data.parts : [];
    const created = parts.filter((p) => p.importStatus === "신규");
    const existing = parts.filter((p) => p.importStatus === "기존중복");
    const fileDup = parts.filter((p) => p.importStatus === "파일중복");
    const groups = [...new Set(created.flatMap((p) => p.groupNames || []).filter(Boolean))];
    const statusBadge = (p) => p.importStatus === "신규"
      ? '<span style="color:#047857;font-weight:800;">신규등록</span>'
      : p.importStatus === "기존중복"
        ? '<span style="color:#d97706;font-weight:800;">기존재고 중복 · 건너뜀</span>'
        : '<span style="color:#dc2626;font-weight:800;">파일 내부 중복 · 건너뜀</span>';
    document.getElementById("easy-import-result").innerHTML = `
      <div class="import-summary">
        읽은 시트: <b>${safeText(data.sheetName)}</b> · 전체 ${parts.length}건 · 신규 ${created.length}건 · 기존재고 중복 ${existing.length}건 · 파일 내부 중복 ${fileDup.length}건 · 생성/연결 그룹 ${groups.length}개<br>
        <b>중복 품목은 기존 재고를 덮어쓰지 않고 자동으로 건너뜁니다.</b>
      </div>
      ${existing.length ? `<div class="import-preview-card"><strong>현재 ERP와 중복된 품목명</strong><div style="margin-top:8px;line-height:1.7;">${existing.map((p) => safeText(p.name)).join(" · ")}</div></div>` : ""}
      ${data.invalid && data.invalid.length ? `<div class="import-preview-card"><strong>검토/제외 내역</strong><div style="margin-top:8px;line-height:1.7;">${data.invalid.slice(0,30).map((x) => `${x.row}행 ${safeText(x.name || "")}: ${safeText(x.reason)}`).join("<br>")}${data.invalid.length > 30 ? `<br>... 외 ${data.invalid.length - 30}건` : ""}</div></div>` : ""}
      <div class="import-preview-card" style="max-height:48vh;overflow:auto;">
        <table><thead><tr><th>상태</th><th>품목명</th><th>규격</th><th>보관위치</th><th>구분</th><th>재고</th><th>최소</th><th>그룹</th></tr></thead>
        <tbody>${parts.map((p) => `<tr><td>${statusBadge(p)}</td><td>${safeText(p.name)}</td><td>${safeText(p.spec)}</td><td>${safeText(p.storageLocation)}</td><td>${safeText(p.inventoryClass)}</td><td class="tr">${importMoney(p.stock)}</td><td class="tr">${importMoney(p.minStock)}</td><td>${safeText((p.groupNames || []).join(", "))}</td></tr>`).join("")}</tbody></table>
      </div>`;
  }

  async function applyInventoryExcelImport(data) {
    const parts = (Array.isArray(data.parts) ? data.parts : [])
      .filter((p) => p.importStatus === "신규")
      .map((p) => ({
        name: p.name,
        spec: p.spec,
        storageLocation: p.storageLocation,
        inventoryClass: p.inventoryClass,
        unitPrice: Number(p.unitPrice) || 0,
        stock: Number(p.stock) || 0,
        minStock: Number(p.minStock) || 0,
        groupNames: p.groupNames || [],
        note: p.note || "",
      }));
    if (!parts.length) return importNotify("등록할 품목 없음", "신규 등록 가능한 품목이 없습니다. 중복 내역을 확인해주세요.");
    const applyBtn = document.getElementById("easy-import-apply");
    if (applyBtn) {
      applyBtn.disabled = true;
      applyBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 등록 중...';
    }
    try {
      const result = await importApi("/api/parts/bulk-import", {
        method: "POST",
        body: JSON.stringify({ parts, duplicateMode: "skip" }),
      });
      closeEasyImport();
      const duplicateNames = Array.isArray(result.duplicates) ? result.duplicates : [];
      importNotify(
        "엑셀 재고 일괄등록 완료",
        `신규 ${result.created || 0}건 · 기존중복 건너뜀 ${result.skippedExisting || 0}건 · 파일중복 건너뜀 ${result.skippedFile || 0}건 · 그룹 ${result.groupsCreated || 0}개 생성 / ${result.groupsUpdated || 0}개 연결${duplicateNames.length ? `\n\n중복: ${duplicateNames.slice(0,30).join(", ")}` : ""}`
      );
      setTimeout(() => location.reload(), 350);
    } catch (error) {
      if (applyBtn) {
        applyBtn.disabled = false;
        applyBtn.innerHTML = '<i class="fa-solid fa-check"></i> 적용';
      }
      importNotify("엑셀 재고 등록 실패", error.message || "일괄등록 처리 중 오류가 발생했습니다.");
    }
  }

  async function applyBackupPreview(data) {
    const records = Array.isArray(data.records) ? data.records : Array.isArray(data) ? data : [];
    if (!Array.isArray(records)) return importNotify("복원 실패", "records 배열이 있는 JSON/SQL 백업만 복원할 수 있습니다.");
    try {
      const result = await importApi("/api/restore", {
        method: "POST",
        headers: { "X-Admin-Password": importAdminPassword() },
        body: JSON.stringify({
          records,
          parts: data.parts,
          inventoryLog: data.inventoryLog,
          orderLog: data.orderLog,
          customers: data.customers,
          groups: data.groups,
          printLog: data.printLog,
          repairLog: data.repairLog,
          subsidyProjects: data.subsidyProjects,
          subsidyProjectRegistry: data.subsidyProjectRegistry,
          dailySettlements: data.dailySettlements,
          restoreHistory: data.restoreHistory,
          mode: "merge",
        }),
      });
      closeEasyImport();
      importNotify("복원 완료", `${result.restored || records.length}건의 거래내역을 포함해 백업 데이터를 병합했습니다. 화면을 새로고침합니다.`);
      setTimeout(() => location.reload(), 200);
    } catch (error) {
      importNotify("복원 실패", error.message);
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    const byId = (id) => document.getElementById(id);
    byId("btn-easy-record-import") && byId("btn-easy-record-import").addEventListener("click", () => openEasyImport("records"));
    byId("btn-easy-inventory-import") && byId("btn-easy-inventory-import").addEventListener("click", () => openEasyImport("inventory"));
    byId("btn-inventory-excel-import") && byId("btn-inventory-excel-import").addEventListener("click", () => {
      const input = byId("inventory-excel-file");
      if (input) input.click();
    });
    byId("inventory-excel-file") && byId("inventory-excel-file").addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = "";
      if (!file) return;
      if (typeof XLSX === "undefined") return importNotify("엑셀 불러오기 실패", "엑셀 라이브러리를 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.");
      try {
        openEasyImport("inventory-excel");
        const result = byId("easy-import-result");
        if (result) result.innerHTML = '<div class="import-summary"><i class="fa-solid fa-spinner fa-spin"></i> 엑셀과 현재 재고를 비교하고 있습니다...</div>';
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
        const parsed = parseInventoryExcelWorkbook(workbook);
        easyImportPreviewData = await prepareInventoryExcelPreview(parsed);
        renderInventoryExcelPreview(easyImportPreviewData);
        byId("easy-import-apply").disabled = !easyImportPreviewData.parts.some((p) => p.importStatus === "신규");
      } catch (error) {
        importNotify("엑셀 불러오기 실패", error.message || "엑셀을 해석하지 못했습니다.");
        closeEasyImport();
      }
    });
    byId("easy-import-close") && byId("easy-import-close").addEventListener("click", closeEasyImport);
    byId("easy-import-sample") && byId("easy-import-sample").addEventListener("click", () => {
      const text = byId("easy-import-text");
      if (!text) return;
      if (easyImportMode === "inventory") {
        text.value = "품목명:DMC-800F 액제탱크 세트/규격:800F/재고:3/단가:60000/최소재고:1/비고:\n품목명:OT-20L 오성 분무기/규격:20L/재고:5/단가:100000/최소재고:1/비고:\n품목명:패킹/규격:/재고:10/단가:18000/최소재고:2/비고:";
      } else {
        text.value = "번호\t공급자\t작성일자\t작성자\t거래대분류\t거래소분류\t급유기\t급유기옵션\t상호\t고객명\t전화번호\t지역\t결제수단\t품목\t규격\t수량\t단가\t공급가액\t세액\t품목비고\n1\t2\t2026-06-26\t현장기사\t일반\t판매\tN\t\t\t안광주\t010-1111-2222\t미지정\t계좌이체\tDMC-800F 액제탱크 세트\t\t1\t60000\t60000\t0\t\n1\t\t\t\t\t\t\t\t\t\t\t\t\tOT-20L 오성 분무기\t\t1\t100000\t100000\t0\t\n2\t1\t\t\t일반\t수리\tN\t\t\t이회봉\t010-3333-4444\t홍성읍\t외상\t패킹\t\t1\t18000\t18000\t0\t\n3\t1\t2026-06-26\t현장기사\t급유기\t\tY\t농협중앙회\t농협\t김철수\t010-5555-6666\t갈산\t외상\t급유기 부품\t\t1\t50000\t50000\t0\t\n4\t1\t2026-06-26\t현장기사\t급유기\t\tY\t중부자재유통\t\t박영수\t010-7777-8888\t홍성읍\t계좌이체\t급유기 호스\t\t1\t70000\t70000\t0\t";
      }
    });
    byId("easy-import-preview") && byId("easy-import-preview").addEventListener("click", () => {
      const text = byId("easy-import-text").value;
      try {
        if (easyImportMode === "records") {
          const groups = parseEasyRecordText(text);
          if (!groups.length) return importNotify("미리보기 실패", "인식된 명세서 품목이 없습니다.");
          easyImportPreviewData = groups;
          renderRecordImportPreview(groups);
          byId("easy-import-apply").disabled = false;
        } else if (easyImportMode === "inventory") {
          const parts = parseEasyInventoryText(text);
          if (!parts.length) return importNotify("미리보기 실패", "인식된 재고 품목이 없습니다.");
          easyImportPreviewData = parts;
          renderInventoryImportPreview(parts);
          byId("easy-import-apply").disabled = false;
        }
      } catch (error) {
        importNotify("미리보기 실패", error.message || "텍스트를 해석하지 못했습니다.");
      }
    });
    byId("easy-import-apply") && byId("easy-import-apply").addEventListener("click", async () => {
      if (!easyImportPreviewData) return;
      if (easyImportMode === "records") return applyRecordImport(easyImportPreviewData);
      if (easyImportMode === "inventory") return applyInventoryImport(easyImportPreviewData);
      if (easyImportMode === "inventory-excel") return applyInventoryExcelImport(easyImportPreviewData);
      if (easyImportMode === "backup") return applyBackupPreview(easyImportPreviewData);
    });
    byId("list-body") && byId("list-body").addEventListener("click", (ev) => {
      if (ev.target.closest("button,a,input,label,.inline-record-preview-row")) return;
      const row = ev.target.closest("tr[data-record-id]");
      if (!row) return;
      const chk = row.querySelector(".chk-row");
      if (!chk) return;
      chk.checked = !chk.checked;
      chk.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });


  // ===== inventory/log row blank-area checkbox toggle v13 =====
  window.addEventListener("DOMContentLoaded", () => {
    const bindRowToggle = (containerSelector, checkboxSelector, skipSelector) => {
      document.querySelectorAll(containerSelector).forEach((container) => {
        if (container.dataset.rowToggleBound === "1") return;
        container.dataset.rowToggleBound = "1";
        container.addEventListener("click", (ev) => {
          if (ev.target.closest(skipSelector)) return;
          const row = ev.target.closest("tr");
          if (!row || !container.contains(row)) return;
          const chk = row.querySelector(checkboxSelector);
          if (!chk) return;
          chk.checked = !chk.checked;
          chk.dispatchEvent(new Event("change", { bubbles: true }));
        });
      });
    };

    bindRowToggle(
      "#parts-body, #inventory-body, #part-list-body, #stock-body",
      'input[type="checkbox"], .chk-part, .chk-parts, .chk-stock, .part-check',
      "button,a,input,label,select,textarea"
    );

    bindRowToggle(
      "#invlog-body, #inventory-log-body, #inout-body, #stock-log-body",
      'input[type="checkbox"], .chk-invlog, .chk-log, .invlog-check',
      "button,a,input,label,select,textarea"
    );
  });

})();
