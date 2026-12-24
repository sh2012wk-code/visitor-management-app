/**
 * フロントエンド共通画面処理
 *
 * 日付・入力値・表示値・URLパラメータなど、
 * 複数の画面で使用する処理を共通化する。
 */

// ========================================
// 日付・年月の共通処理
// ========================================

const jstFormatter = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
});

// 日本時間の当日を取得する
export function getTodayJst(now = new Date()) {
    const parts = jstFormatter.formatToParts(now);

    const year = parts.find(
        part => part.type === "year"
    ).value.padStart(4, "0");

    const month = parts.find(
        part => part.type === "month"
    ).value;

    const day = parts.find(
        part => part.type === "day"
    ).value;

    return `${year}-${month}-${day}`;
}

// 日本時間の当月を取得する
export function getCurrentMonthJst(now = new Date()) {
    return getTodayJst(now).slice(0, 7);
}

// 実在する日付か確認する
export function isValidDate(value) {
    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        value.startsWith("0000-")
    ) {
        return false;
    }

    const date = new Date(
        `${value}T00:00:00.000Z`
    );

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
}

// 実在する年月か確認する
export function isValidMonth(value) {
    return (
        typeof value === "string" &&
        /^\d{4}-\d{2}$/.test(value) &&
        isValidDate(`${value}-01`)
    );
}

// ========================================
// 入力値・表示値の共通処理
// ========================================

// 任意項目の入力値を正規化する
export function normalizeOptionalValue(value) {
    if (value === null) {
        return null;
    }

    if (typeof value !== "string") {
        throw new TypeError(
            "入力値は文字列またはnullを指定してください。"
        );
    }

    const text = value.trim();

    return text === "" ? null : text;
}

// バックエンドと同じ基準で文字数を取得する
export function countCharacters(value) {
    return [...value].length;
}

// 未入力の値を画面表示用に変換する
export function formatDisplayValue(
    value,
    fallback = "―"
) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return fallback;
    }

    return String(value);
}

// ========================================
// URLパラメータ・画面遷移の共通処理
// ========================================

const detailTabs = [
    "basic",
    "survey",
    "followup"
];

const visitorPages = [
    "/visitor-form.html",
    "/visitor-detail.html",
    "/survey-form.html",
    "/followup-form.html"
];

// 見学者IDを検証し、文字列に統一する
function normalizeVisitorId(value) {
    if (
        typeof value !== "string" &&
        typeof value !== "number"
    ) {
        throw new Error("見学者IDが正しくありません。");
    }

    const id = String(value);

    if (
        !/^[1-9]\d*$/.test(id) ||
        !Number.isSafeInteger(Number(id))
    ) {
        throw new Error("見学者IDが正しくありません。");
    }

    return id;
}

// URLから見学者IDを取得する
export function getVisitorId(
    search = window.location.search
) {
    const params = new URLSearchParams(search);
    const ids = params.getAll("id");

    // IDの指定がない場合は新規登録等に利用する
    if (ids.length === 0) {
        return null;
    }

    // 同一パラメータの重複指定は許可しない
    if (ids.length !== 1) {
        throw new Error("見学者IDが正しくありません。");
    }

    return normalizeVisitorId(ids[0]);
}

// URLから詳細画面の表示タブを取得する
export function getDetailTab(
    search = window.location.search
) {
    const params = new URLSearchParams(search);
    const tabs = params.getAll("tab");

    if (
        tabs.length === 1 &&
        detailTabs.includes(tabs[0])
    ) {
        return tabs[0];
    }

    // 未指定・不正なタブは基本情報を表示する
    return "basic";
}

// 見学者に関連する画面のURLを生成する
export function buildVisitorUrl(
    path,
    visitorId = null,
    { tab } = {}
) {
    if (!visitorPages.includes(path)) {
        throw new Error("遷移先が正しくありません。");
    }

    const params = new URLSearchParams();

    if (visitorId !== null) {
        params.set(
            "id",
            normalizeVisitorId(visitorId)
        );
    } else if (path !== "/visitor-form.html") {
        throw new Error("見学者IDが必要です。");
    }

    // タブ指定は詳細画面でのみ使用する
    if (tab !== undefined) {
        if (
            path !== "/visitor-detail.html" ||
            !detailTabs.includes(tab)
        ) {
            throw new Error("タブ指定が正しくありません。");
        }

        if (tab !== "basic") {
            params.set("tab", tab);
        }
    }

    const query = params.toString();

    return query === ""
        ? path
        : `${path}?${query}`;
}

// ========================================
// 項目エラー・フォームエラーの共通処理
// ========================================

// 指定した項目のエラー表示を解除する
export function clearFieldError(target) {
    target.errorElement.textContent = "";

    for (const control of target.controls) {
        const ids = (
            control.getAttribute("aria-describedby") ?? ""
        ).split(/\s+/).filter(Boolean);

        // 同じ入力欄に別のエラーが残っていないか確認する
        const hasOtherError = ids.some(id => {
            const element = control.ownerDocument
                .getElementById(id);

            return (
                element?.classList.contains("field-error") &&
                element.textContent !== ""
            );
        });

        if (!hasOtherError) {
            control.removeAttribute("aria-invalid");
        }
    }
}

// フォーム内のエラー表示をすべて解除する
export function clearFormErrors(form, formError) {
    for (const element of form.querySelectorAll(".field-error")) {
        element.textContent = "";
    }

    for (const control of form.querySelectorAll(
        '[aria-invalid="true"]'
    )) {
        control.removeAttribute("aria-invalid");
    }

    formError.textContent = "";
}

// 入力欄へフォーカスできる状態か確認する
function canFocus(control) {
    return (
        !control.matches(":disabled") &&
        control.getClientRects().length > 0 &&
        getComputedStyle(control).visibility === "visible"
    );
}

// 項目または入力グループのエラーを表示する
function showFieldError(target, message, controls) {
    const { errorElement } = target;

    // 同じ表示領域に複数のエラーがある場合も保持する
    errorElement.textContent = [
        errorElement.textContent,
        message
    ].filter(Boolean).join("\n");

    for (const control of controls) {
        control.setAttribute("aria-invalid", "true");

        const ids = new Set(
            (control.getAttribute("aria-describedby") ?? "")
                .split(/\s+/)
                .filter(Boolean)
        );

        // 既存の説明文との関連付けを維持する
        ids.add(errorElement.id);

        control.setAttribute(
            "aria-describedby",
            [...ids].join(" ")
        );
    }
}

// 項目エラーとフォーム全体のエラーを表示する
export function renderFormErrors(
    form,
    formError,
    {
        fieldErrors = {},
        targets = new Map(),
        message = "入力内容を確認してください。"
    } = {}
) {
    clearFormErrors(form, formError);

    const unmatchedMessages = [];
    const invalidControls = new Set();

    for (const [key, fieldMessage] of Object.entries(
        fieldErrors
    )) {
        const target = targets.get(key);

        // 対応する入力欄がないエラーはフォーム下部へ表示する
        if (
            !target ||
            !form.contains(target.errorElement) ||
            !target.errorElement.id
        ) {
            unmatchedMessages.push(fieldMessage);
            continue;
        }

        const controls = target.controls.filter(
            control =>
                form.contains(control) &&
                canFocus(control)
        );

        if (controls.length === 0) {
            unmatchedMessages.push(fieldMessage);
            continue;
        }

        showFieldError(
            target,
            fieldMessage,
            controls
        );

        for (const control of controls) {
            invalidControls.add(control);
        }
    }

    if (unmatchedMessages.length > 0) {
        formError.textContent = [
            ...new Set(unmatchedMessages)
        ].join("\n");

    } else if (invalidControls.size === 0) {
        formError.textContent = message;
    }

    // 画面上で最初のエラー入力欄へ移動する
    const firstInvalidControl = [...form.elements].find(
        control => invalidControls.has(control)
    );

    if (firstInvalidControl) {
        firstInvalidControl.focus();

    } else if (formError.textContent !== "") {
        formError.focus();
    }
}

// ========================================
// 共通入力検証・文字数カウンター
// ========================================

// 文字列の必須・文字数・使用不可文字を確認する
export function getTextError(
    value,
    {
        label = "入力値",
        required = false,
        maxLength = Infinity
    } = {}
) {
    const text = normalizeOptionalValue(value);

    if (text === null) {
        return required
            ? `${label}を入力してください。`
            : "";
    }

    if (text.includes("\0")) {
        return `${label}に使用できない文字があります。`;
    }

    if (countCharacters(text) > maxLength) {
        return `${label}は${maxLength}文字以内で入力してください。`;
    }

    return "";
}

// 入力欄と文字数カウンターを関連付ける
export function bindCharacterCounter(
    input,
    counter,
    maxLength
) {
    function updateCounter() {
        // サーバーの文字数検証と同じ基準で数える
        const count = countCharacters(
            input.value.trim()
        );

        counter.textContent =
            `${count} / ${maxLength}文字`;
    }

    input.addEventListener(
        "input",
        updateCounter
    );

    updateCounter();

    // 編集時に値を復元した後にも更新できるようにする
    return updateCounter;
}

// ========================================
// 送信状態管理・二重送信防止
// ========================================

// 送信中のフォームを管理する
const submittingForms = new WeakSet();

// フォームを送信中の状態に切り替える
export function beginFormSubmission(
    form,
    submitButton,
    message = "保存中..."
) {
    // 同一フォームの二重送信を防止する
    if (submittingForms.has(form)) {
        return null;
    }

    if (
        submitButton.form !== form ||
        submitButton.disabled
    ) {
        throw new Error(
            "送信ボタンの状態が正しくありません。"
        );
    }

    const controls = [...form.elements].filter(
        control => control.matches(
            "input, select, textarea, button"
        )
    );

    // 各入力要素の元の無効化状態を保存する
    const originalStates = new Map(
        controls.map(control => [
            control,
            control.disabled
        ])
    );

    const originalText = submitButton.textContent;
    const originalBusy = form.getAttribute("aria-busy");

    submittingForms.add(form);

    for (const control of controls) {
        control.disabled = true;
    }

    submitButton.textContent = message;
    form.setAttribute("aria-busy", "true");

    let released = false;

    // 処理終了時に元の状態へ戻す関数を返す
    return function endFormSubmission() {
        if (released) {
            return;
        }

        released = true;

        for (const [control, disabled] of originalStates) {
            control.disabled = disabled;
        }

        submitButton.textContent = originalText;

        if (originalBusy === null) {
            form.removeAttribute("aria-busy");
        } else {
            form.setAttribute("aria-busy", originalBusy);
        }

        submittingForms.delete(form);
    };
}
