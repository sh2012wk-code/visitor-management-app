const cancelButton = document.getElementById("cancel-button");
const visitorForm = document.getElementById("visitor-form");

cancelButton.addEventListener("click", () => { //キャンセルボタンをクリックしたときの処理
    window.location.href = "/"; //見学者一覧画面に戻る
});

const nameInput = document.getElementById("name");
const staffNameInput = document.getElementById("staff-name");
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

visitorForm.addEventListener("submit", async (event) => {
    event.preventDefault(); //ブラウザ標準の処理を停止

    // 登録処理中の再実行を防止する
    if (saveButton.disabled) {
        return;
    }

    formError.textContent = "";

    if (nameInput.value.trim() === "") {
        formError.textContent = "氏名を入力してください。";
        nameInput.focus();
        return;
    }

    if (staffNameInput.value.trim() === "") {
        formError.textContent = "担当者を入力してください。";
        staffNameInput.focus();
        return;
    }

    if (
        visitStatusInput.value === "見学済" &&
        actualVisitDateInput.value === ""
    ) {
        formError.textContent =
            "見学済の場合は、実際の見学日を入力してください。";

        actualVisitDateInput.focus();
        return;
    }

    console.log("入力チェックに成功しました。");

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