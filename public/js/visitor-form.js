const cancelButton = document.getElementById("cancel-button");
const visitorForm = document.getElementById("visitor-form");

cancelButton.addEventListener("click", () => { //キャンセルボタンをクリックしたときの処理
    window.location.href = "/";
});

const nameInput = document.getElementById("name");
const staffNameInput = document.getElementById("staff-name");
const visitStatusInput = document.getElementById("visit-status");
const actualVisitDateInput = document.getElementById("actual-visit-date");
const formError = document.getElementById("form-error");

visitorForm.addEventListener("submit", (event) => {
    event.preventDefault(); //ブラウザ標準の処理を停止

    console.log("submitイベント発生"); // 今回追加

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
});

const remarksInput = document.getElementById("remarks");
const remarksCount = document.getElementById("remarks-count");

function updateRemarksCount() { //備考記入時の処理
    const count = remarksInput.value.length;

    remarksCount.textContent = `${count} / 500文字`;
}

remarksInput.addEventListener("input", updateRemarksCount); //備考記入時に文字数を表示

updateRemarksCount();