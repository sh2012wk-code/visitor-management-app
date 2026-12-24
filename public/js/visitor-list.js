import { requestApi, ApiError } from "./api.js";
import { buildVisitorUrl, formatDisplayValue, getTextError, isValidDate, normalizeOptionalValue, clearFieldError, clearFormErrors, renderFormErrors } from "./common.js";

async function initVisitorList() {
    const el = id => document.getElementById(id);
    const form = el("search-form"), tbody = el("visitor-table-body");
    const keyword = el("keyword"), visitDate = el("visit-date");
    const count = el("visitor-count"), status = el("list-status"), error = el("error-message");
    const formError = el("search-error"), listSection = el("list-section");
    const targets = new Map([
        ["keyword", { controls: [keyword], errorElement: el("keyword-error") }],
        ["visit_date", { controls: [visitDate], errorElement: el("visit-date-error") }]
    ]);
    let latestRequestId = 0;
    el("create-button").href = buildVisitorUrl("/visitor-form.html");

    function resetList() {
        tbody.replaceChildren();
        count.textContent = "検索結果：―";
        status.textContent = "";
        error.textContent = "";
    }

    // APIの返却順をそのまま使用し、表示する項目を限定する。
    function render(data) {
        if (!Array.isArray(data.items) || !Number.isSafeInteger(data.count) || data.count !== data.items.length) {
            throw new Error("一覧の応答形式が正しくありません。");
        }
        const fragment = document.createDocumentFragment();
        if (data.count === 0) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = 7;
            cell.className = "empty-message";
            cell.textContent = "該当する見学者が見つかりませんでした。";
            row.append(cell);
            fragment.append(row);
        }
        for (const visitor of data.items) {
            const row = document.createElement("tr");
            for (const key of ["id", "name", "name_kana", "actual_visit_date", "staff_name", "next_followup_date"]) {
                const cell = document.createElement("td");
                cell.textContent = formatDisplayValue(visitor[key]);
                row.append(cell);
            }
            const cell = document.createElement("td");
            const link = document.createElement("a");
            link.href = buildVisitorUrl("/visitor-detail.html", visitor.id);
            link.className = "button detail-link";
            link.textContent = "詳細";
            link.setAttribute("aria-label", `${visitor.name}の詳細`);
            cell.append(link);
            row.append(cell);
            fragment.append(row);
        }
        tbody.replaceChildren(fragment);
        count.textContent = `検索結果：${data.count}件`;
    }

    // 成功・失敗・finallyのいずれも最新の検索だけが画面を更新する。
    async function search() {
        const requestId = ++latestRequestId;
        resetList();
        clearFormErrors(form, formError);
        const fieldErrors = {};
        const keywordError = getTextError(keyword.value, { label: "キーワード", maxLength: 100 });
        if (keywordError) fieldErrors.keyword = keywordError;
        if (visitDate.validity.badInput || (visitDate.value && !isValidDate(visitDate.value))) {
            fieldErrors.visit_date = "見学日は正しい日付で入力してください。";
        }
        if (Object.keys(fieldErrors).length) {
            listSection.removeAttribute("aria-busy");
            renderFormErrors(form, formError, { fieldErrors, targets });
            return;
        }
        const params = new URLSearchParams();
        const normalized = normalizeOptionalValue(keyword.value);
        if (normalized !== null) params.set("keyword", normalized);
        if (visitDate.value) params.set("visit_date", visitDate.value);
        const query = params.toString();
        status.textContent = "見学者情報を取得しています。";
        listSection.setAttribute("aria-busy", "true");
        try {
            const data = await requestApi(`/api/visitors${query ? `?${query}` : ""}`);
            if (requestId !== latestRequestId) return;
            render(data);
        } catch (e) {
            if (requestId !== latestRequestId) return;
            resetList();
            if (e instanceof ApiError && e.code === "VALIDATION_ERROR") {
                renderFormErrors(form, formError, { fieldErrors: e.fieldErrors, message: e.message, targets });
            } else {
                error.textContent = "見学者情報の取得に失敗しました。検索またはリセットで再取得してください。";
            }
        } finally {
            if (requestId === latestRequestId) {
                status.textContent = "";
                listSection.removeAttribute("aria-busy");
            }
        }
    }

    async function loadSummary() {
        const total = el("total-count"), monthly = el("monthly-visit-count");
        try {
            const data = await requestApi("/api/summary");
            if (![data.total_count, data.monthly_visit_count].every(n => Number.isSafeInteger(n) && n >= 0) ||
                data.monthly_visit_count > data.total_count) throw new Error("集計の応答形式が不正です。");
            total.textContent = `${data.total_count}名`;
            monthly.textContent = `${data.monthly_visit_count}名`;
        } catch {
            total.textContent = "―";
            monthly.textContent = "―";
            el("summary-error").textContent = "集計を取得できませんでした。ページを再読み込みしてください。";
        } finally {
            el("summary-status").textContent = "";
        }
    }

    form.addEventListener("submit", event => { event.preventDefault(); void search(); });
    form.addEventListener("reset", event => {
        event.preventDefault();
        keyword.value = "";
        visitDate.value = "";
        void search();
    });
    for (const [key, target] of targets) {
        target.controls[0].addEventListener("input", () => clearFieldError(target));
    }
    void search();
    void loadSummary();
}

// 戻る操作時に以前のデータを表示し続けない。
window.addEventListener("pageshow", event => {
    if (event.persisted) window.location.reload();
});

initVisitorList();
