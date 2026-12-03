/**
 * 見学者登録・編集画面の制御
 *
 * 【主な処理】
 * ・フォームの入力チェック
 * ・入力エラーの表示・解除
 * ・備考欄の文字数カウント
 * ・新規登録APIとの通信
 * ・登録ボタンの状態管理
 * ・一覧画面への画面遷移
 */

const cancelButton = document.getElementById("cancel-button");
const visitorForm = document.getElementById("visitor-form");

cancelButton.addEventListener("click", () => { //キャンセルボタンをクリックしたときの処理
    window.location.href = "/"; //見学者一覧画面に戻る
});

const visitStatusInput = document.getElementById("visit-status");
const actualVisitDateInput = document.getElementById("actual-visit-date");
const formError = document.getElementById("form-error");
const saveButton = document.getElementById("save-button");

/**
 * 指定した入力項目のエラーを表示する。
 *
 * @param {string} fieldId - 入力欄のID
 * @param {string} message - エラーメッセージ
 */
function showFieldError(fieldId, message) {
    const field = document.getElementById(fieldId);
    const errorElement = document.getElementById(`${fieldId}-error`);

    // 入力欄をエラー状態にする
    field.setAttribute("aria-invalid", "true");

    // 対応するエラー表示領域にメッセージを設定する
    errorElement.textContent = message;
}

/**
 * 指定した入力項目のエラー表示を解除する。
 *
 * @param {string} fieldId - 入力欄のID
 */
function clearFieldError(fieldId) {
    const field = document.getElementById(fieldId);
    const errorElement = document.getElementById(`${fieldId}-error`);

    // 入力欄のエラー状態を解除する
    field.removeAttribute("aria-invalid");

    // エラーメッセージを消去する
    errorElement.textContent = "";
}

/**
 * フォーム内のすべての入力項目のエラー表示を解除する。
 */
function clearAllFieldErrors() {
    // フォーム内の入力要素をすべて取得する
    const fields = visitorForm.querySelectorAll(
        "input, select, textarea"
    );

    // 各入力要素のエラー表示を解除する
    for (const field of fields) {
        clearFieldError(field.id);
    }
}

/**
 * 指定した入力項目のバリデーションを行う。
 *
 * @param {HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement} field - チェック対象の入力要素
 * @returns {string} エラーメッセージ、正常時は空文字
 */
function getFieldError(field) {
    const value = field.value.trim();

    // label要素から項目名を取得する
    const label = field.labels[0].textContent
        .replace("＊", "").trim();

    // 不正な日付などの入力チェック
    if (field.validity.badInput) {
        return `${label}に正しい値を入力してください。`;
    }

    // 必須入力チェック
    if (field.required && value === "") {
        if (field.tagName === "SELECT") {
            return `${label}を選択してください。`;
        }

        return `${label}を入力してください。`;
    }

    // 最大文字数チェック
    if (field.validity.tooLong) {
        return `${label}は${field.maxLength}文字以内で入力してください。`;
    }

    // メールアドレスの形式チェック
    if (field.id === "email" && value !== "") {
        if (
            field.validity.typeMismatch ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
        ) {
            return "メールアドレスの形式が正しくありません。";
        }
    }

    // 日付の形式チェック
    if (field.type === "date" && value !== "") {
        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
            value.startsWith("0000-")
        ) {
            return `${label}に正しい日付を入力してください。`;
        }
    }

    // 見学済の場合は実際の見学日を必須とする
    if (
        field.id === "actual-visit-date" &&
        visitStatusInput.value === "見学済" &&
        value === ""
    ) {
        return "見学済の場合は、実際の見学日を入力してください。";
    }

    // 入力エラーがない場合
    return "";
}

/**
 * フォーム内のすべての入力項目をチェックする。
 *
 * @returns {boolean} すべて正常な場合はtrue、エラーがある場合はfalse
 */
function validateForm() {
    // 前回のエラー表示を解除する
    clearAllFieldErrors();

    // フォーム内のすべての入力要素を取得する
    const fields = visitorForm.querySelectorAll(
        "input, select, textarea"
    );

    // 最初にエラーが発生した入力要素を保持する
    let firstInvalidField = null;

    for (const field of fields) {
        // 入力値をチェックし、エラーメッセージを取得する
        const message = getFieldError(field);

        if (message !== "") {
            showFieldError(field.id, message);

            // 最初のエラー項目のみ保持する
            if (firstInvalidField === null) {
                firstInvalidField = field;
            }
        }
    }

    // エラーが存在する場合は最初の入力欄へ移動する
    if (firstInvalidField !== null) {
        firstInvalidField.focus();
        return false;
    }

    return true;
}

// エラー表示中の入力項目を変更した際に再チェックする
visitorForm.addEventListener("input", (event) => {
    const field = event.target; // 標準プロパティ

    // エラー表示中の項目のみ再チェックする
    if (field.getAttribute("aria-invalid") === "true") {
        const message = getFieldError(field);

        if (message === "") {
            clearFieldError(field.id);
        } else {
            showFieldError(field.id, message);
        }
    }

    // 見学ステータス変更時は実際の見学日も再チェックする
    if (
        field.id === "visit-status" &&
        actualVisitDateInput.getAttribute("aria-invalid") === "true"
    ) {
        const message = getFieldError(actualVisitDateInput);

        if (message === "") {
            clearFieldError(actualVisitDateInput.id);
        } else {
            showFieldError(actualVisitDateInput.id, message);
        }
    }
});

visitorForm.addEventListener("submit", async (event) => {
    event.preventDefault(); //ブラウザ標準の処理を停止

    // 登録処理中の再実行を防止する
    if (saveButton.disabled) {
        return;
    }

    formError.textContent = "";

    // 入力エラーがある場合はAPIへの送信を中止する(boolean)
    if (!validateForm()) {
        return;
    }

    // フォーム内の入力データを取得する
    const formData = new FormData(visitorForm);

    // API送信用のオブジェクトに変換する
    const visitorData = Object.fromEntries(formData.entries());

    // 登録処理中の二重送信を防止する
    saveButton.disabled = true;
    saveButton.textContent = "登録中...";

    // 登録成功後は画面遷移までボタンを無効にしておく
    let registered = false;

    try {
        // 新規登録APIへ見学者情報を送信する
        const response = await fetch("/api/visitors", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(visitorData)
        });
    
        // レスポンスボディをオブジェクトに変換する
        const result = await response.json();
    
        // HTTPエラーの場合は画面にメッセージを表示する
        if (!response.ok) {
            formError.textContent =
                result.message || "見学者情報の登録に失敗しました。";
            return;
        }
    
        // 登録成功を利用者に通知する
        alert(result.message);

        // 登録成功後は見学者一覧画面へ遷移する
        window.location.href = "/";
        registered = true;
    
    } catch (error) {
        // 通信やレスポンスの解析に失敗した場合
        console.error(error);
    
        formError.textContent =
            "登録結果を確認できませんでした。一覧画面で登録状況を確認してください。";
    } finally {
        // 登録に成功しなかった場合はボタンの状態を元に戻す
        if (!registered) {
            saveButton.disabled = false;
            saveButton.textContent = "登録";
        }
    }
});



const remarksInput = document.getElementById("remarks");
const remarksCount = document.getElementById("remarks-count");

function updateRemarksCount() { //備考記入時の処理
    const count = remarksInput.value.length;

    remarksCount.textContent = `${count} / 500文字`;
}

remarksInput.addEventListener("input", updateRemarksCount); //備考記入時に文字数を表示

updateRemarksCount();