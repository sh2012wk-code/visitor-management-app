let visitors = [];

const tbody = document.getElementById("visitor-table-body");
const visitorCount = document.getElementById("visitor-count");
const searchForm = document.getElementById("search-form");
const keywordInput = document.getElementById("keyword");
const errorMessage = document.getElementById("error-message");

function renderVisitors(visitors) {
    tbody.innerHTML = "";

    visitorCount.textContent = `全${visitors.length}件`;

    if (visitors.length === 0) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");

        td.colSpan = 9;
        td.textContent = "該当する見学者が見つかりませんでした。";
        td.classList.add("empty-message");

        tr.appendChild(td);
        tbody.appendChild(tr);

        return;
    }

    for (const visitor of visitors) {
        const tr = document.createElement("tr"); //空のtrを生成

        const values = [
            visitor.id,
            visitor.name,
            visitor.visitDate,
            visitor.staff,
            visitor.visitStatus,
            visitor.intention,
            visitor.followupStatus,
            visitor.nextFollowupDate,
            visitor.notes
        ];

        for (const value of values) { //要素を取り出す
            const td = document.createElement("td");
            td.textContent = value;
            tr.appendChild(td); //子要素を生成 
        }

        tbody.appendChild(tr);
    }
}

async function loadVisitors() {
    errorMessage.textContent = "";

    try {
        const response = await fetch("/api/visitors");
        
        if (!response.ok) {
            throw new Error(`HTTP Error: ${response.status}`);
        }
        visitors = await response.json(); //jsonをjsデータに変換

        renderVisitors(visitors);

    } catch(error) {
        console.log(error);
        errorMessage.textContent = "情報の取得に失敗しました";
        tbody.innerHTML = "";
        visitorCount.textContent = "";
    }
}
loadVisitors();


searchForm.addEventListener("submit", (event) => {
    event.preventDefault(); //再読み込み停止 /type="submit"の為

    const keyword = keywordInput.value.trim();

    const filteredVisitors = visitors.filter((visitor) => {
        return visitor.name.includes(keyword)
            || visitor.staff.includes(keyword)
            || visitor.notes.includes(keyword);
    });

    renderVisitors(filteredVisitors);
});

searchForm.addEventListener("reset", () => {
    renderVisitors(visitors);
});

const createButton = document.getElementById("create-button");

createButton.addEventListener("click", () => {
    window.location.href = "/visitor-form.html";
});