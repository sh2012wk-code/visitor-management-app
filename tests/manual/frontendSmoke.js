async function initFrontendSmoke() {
    const runButton=document.getElementById("run"), frame=document.getElementById("frame"), log=document.getElementById("log"), result=document.getElementById("result");
    const check=(condition,message)=>{if(!condition)throw new Error(message);};
    const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    async function waitFor(test,message,timeout=10000) {
        const start=Date.now();
        while(Date.now()-start<timeout) {
            try {if(test())return;} catch { /* 遷移中のDOMは次の周期で確認する */ }
            await pause(30);
        }
        throw new Error(message);
    }
    const doc=()=>frame.contentDocument;
    const win=()=>frame.contentWindow;
    const el=id=>doc().getElementById(id);
    function set(id,value) {
        const input=el(id);
        check(input,`${id} が存在しません。`);
        input.value=value;
        input.dispatchEvent(new (win().Event)("input",{bubbles:true}));
    }
    // 2列表示時に左右の入力欄の上端と高さが揃っているか確認する。
    function checkAligned(leftId,rightId) {
        if (doc().documentElement.clientWidth <= 700) return;
        const left=el(leftId).getBoundingClientRect();
        const right=el(rightId).getBoundingClientRect();
        check(left.height>0&&right.height>0&&Math.abs(left.top-right.top)<=1&&Math.abs(left.height-right.height)<=1,
            `入力欄の位置・高さが不一致: ${leftId} / ${rightId}`);
    }
    function choose(id,checked) {
        const input=el(id);
        input.checked=checked;
        input.dispatchEvent(new (win().Event)("change",{bubbles:true}));
    }
    function dialogs(confirmResult=true) {
        win().alert=()=>{};
        win().confirm=()=>confirmResult;
    }
    async function api(path,options={}) {
        const response=await fetch(path,{cache:"no-store",...options});
        const body=await response.json();
        if(!response.ok||body.success!==true)throw new Error(`${path}: ${body.error?.code??response.status}`);
        return body.data;
    }
    const visible=id=>el(id)&&!el(id).hidden;
    async function go(path,ready) {
        const old=doc();
        frame.src=path;
        await waitFor(()=>doc()!==old&&doc().readyState==="complete"&&ready(),"画面遷移または読み込みに失敗: "+path);
        dialogs();
    }
    const countText=()=>el("visitor-count")?.textContent;
    const listReady=()=>countText()?.match(/検索結果：\d+件/)&&!el("list-status").textContent;
    async function search(keyword,date,expected) {
        set("keyword",keyword);set("visit-date",date);
        el("search-form").requestSubmit();
        await waitFor(()=>countText()===`検索結果：${expected}件`&&!el("list-status").textContent,`検索結果不一致: ${keyword}/${date}`);
    }
    async function detailReady(id,tab) {
        await waitFor(()=>win().location.pathname==="/visitor-detail.html"&&el("visitor-id")?.textContent===String(id)&&visible("detail-content")&&visible(`${tab}-panel`),`${tab}タブへの復帰に失敗`);
        dialogs();
    }
    async function formReady(id) {
        await waitFor(()=>visible(id)&&!el("save-button").disabled,`${id} が表示されません。`);
        dialogs();
    }
    runButton.addEventListener("click",async()=>{
        runButton.disabled=true;log.textContent="";result.textContent="実行中...";
        result.classList.remove("is-success");
        let passed=0, createdId=null;
        const testName="自動画面テスト<em>架空</em>";
        let allowed=false;
        const pass=message=>{passed++;log.textContent+=`OK ${String(passed).padStart(2,"0")}: ${message}\n`;};
        try {
            // テストサーバーの専用ページからのみ実行し、初期状態を厳密に確認する。
            check(location.pathname==="/__test/frontend","独立テストサーバー専用です。");
            const initial=await api("/api/summary");
            const seed=await api("/api/visitors");
            check(initial.total_count===3&&initial.monthly_visit_count===2&&seed.count===3&&seed.items.map(v=>v.id).join(",")==="2,1,3"&&seed.items.every(v=>["テスト利用者A","テスト利用者B","テスト利用者C"].includes(v.name)),"サーバーを停止・再起動し、初期データに戻してください。");
            allowed=true;
            const today=seed.items[0].actual_visit_date,previous=seed.items[2].actual_visit_date;
            await go("/",listReady);
            check(countText()==="検索結果：3件","初期件数");
            await waitFor(()=>el("total-count").textContent==="3名"&&el("monthly-visit-count").textContent==="2名","簡易集計");
            check([...el("visitor-table-body").rows].map(r=>r.cells[0].textContent).join(",")==="2,1,3","一覧順");
            check(el("visitor-table").tHead.rows[0].cells.length===7,"表示列");
            check(el("create-button").getAttribute("href")==="/visitor-form.html","新規URL");
            check(el("visitor-table-body").rows[0].querySelector("a").getAttribute("href")==="/visitor-detail.html?id=2","詳細URL");
            check(el("visitor-table-body").rows[0].cells[5].textContent==="―","未入力の表示");
            checkAligned("keyword","visit-date");
            const detailLink=el("visitor-table-body").rows[0].querySelector("a");
            check(detailLink.classList.contains("detail-link")&&win().getComputedStyle(detailLink).textDecorationLine==="none","詳細リンクのボタン表示");
            pass("一覧・集計・順序・7列・リンク・未入力・入力欄整列");
            await search("利用者A","",1);
            await search("テストリヨウシャビー","",1);
            await search("テスト担当者A","",2);
            await search("",today,2);
            await search("",previous,1);
            await search("テスト担当者A",today,1);
            check(el("total-count").textContent==="3名"&&el("monthly-visit-count").textContent==="2名","集計が検索で変化");
            await search("該当しない文字列","",0);
            check(el("visitor-table-body").textContent.includes("見つかりません"),"0件メッセージ");
            el("search-form").reset();
            await waitFor(()=>countText()==="検索結果：3件"&&!el("keyword").value&&!el("visit-date").value,"リセット");
            pass("キーワード・日付・AND・0件・リセット・集計独立");
            set("keyword","あ".repeat(101));el("search-form").requestSubmit();
            await waitFor(()=>el("keyword-error").textContent.includes("100"),"100文字制限");
            check(countText()==="検索結果：―","不正検索の件数");
            const originalFetch=win().fetch.bind(win());
            let resolveOld;
            try {
                // 実際のAPI応答を遅らせ、先行応答が後から到着する状況を作る。
                win().fetch=async(path,options)=>{
                    const response=await originalFetch(path,options);
                    if(String(path).includes("keyword=A"))await new Promise(resolve=>{resolveOld=resolve;});
                    return response;
                };
                set("keyword","A");set("visit-date","");el("search-form").requestSubmit();
                await waitFor(()=>typeof resolveOld==="function","先行リクエスト待機");
                await search("B","",1);
                check(el("visitor-table-body").rows[0].cells[0].textContent==="2","新しい検索結果");
                resolveOld();await pause(150);
                check(el("visitor-table-body").rows[0].cells[0].textContent==="2","古い検索結果の上書き");
                win().fetch=async()=>{throw new TypeError("通信失敗の模擬");};
                set("keyword","A");el("search-form").requestSubmit();
                await waitFor(()=>el("error-message").textContent.includes("取得に失敗"),"通信エラー");
                check(countText()==="検索結果：―","通信失敗を0件にした");
            } finally {resolveOld?.();win().fetch=originalFetch;}
            await search("","",3);
            pass("検索エラー・連続検索・通信失敗模擬・再取得");
            await go("/visitor-form.html",()=>visible("visitor-form")&&!el("save-button").disabled);
            checkAligned("gender","birth-date");
            checkAligned("actual-visit-date","staff-name");
            check(visible("load-back-link")&&el("load-back-link").form===el("visitor-form"),"新規登録画面の戻るボタン");
            el("load-back-link").click();
            await waitFor(()=>win().location.pathname==="/"&&listReady(),"上部の一覧へ戻る操作");
            await go("/visitor-form.html",()=>visible("visitor-form")&&!el("save-button").disabled);
            el("visitor-form").requestSubmit();
            await waitFor(()=>el("name-error").textContent!=="","必須入力");
            set("name",testName);set("staff-name","自動テスト担当者");
            check(el("actual-visit-date").value===today,"JST初期日付");
            choose("cert-1-selected",true);
            set("cert-1-grade","あ".repeat(21));el("visitor-form").requestSubmit();
            await waitFor(()=>el("cert-1-grade-error").textContent.includes("20"),"手帳等級文字数");
            set("cert-1-grade","B");
            const med=[...doc().querySelectorAll('input[name="medication"]')].find(c=>c.value==="有り");
            med.click();el("visitor-form").requestSubmit();
            await waitFor(()=>el("disability-history-error").textContent!=="","条件付き必須");
            set("disability-history","画面確認用の架空データ");
            set("remarks","<b>タグ</b>\n改行");
            el("visitor-form").requestSubmit();
            await waitFor(()=>win().location.pathname==="/visitor-detail.html"&&visible("detail-content"),"新規登録後の詳細");
            createdId=Number(el("visitor-id").textContent);
            check(Number.isSafeInteger(createdId)&&createdId>3,"テストID");
            dialogs();
            const saved=await api(`/api/visitors/${createdId}`);
            check(saved.visitor.name===testName&&saved.visitor.certificates.length===1&&saved.visitor.certificates[0].certificate_type==="療育手帳","新規保存内容");
            check(el("visitor-name").textContent===testName&&!el("visitor-name").querySelector("em"),"HTMLが実行された");
            pass("見学者登録・戻る操作・入力欄整列・必須・手帳・安全な表示");
            await go("/visitor-form.html",()=>visible("visitor-form")&&!el("save-button").disabled);
            set("name",testName);set("staff-name","自動テスト担当者");
            dialogs(false);el("visitor-form").requestSubmit();
            await waitFor(()=>!el("save-button").disabled,"重複中止後の解除");
            check(win().location.pathname==="/visitor-form.html"&&el("name").value===testName&&(await api("/api/summary")).total_count===4,"重複中止・入力保持");
            pass("重複候補中止・入力保持");
            await go(`/visitor-form.html?id=${createdId}`,()=>visible("visitor-form")&&!el("save-button").disabled);
            check(el("name").value===testName&&el("cert-1-selected").checked&&el("cert-1-grade").value==="B","編集初期値");
            set("staff-name","変更後の担当者");choose("cert-1-selected",false);
            el("visitor-form").requestSubmit();
            await detailReady(createdId,"basic");
            const edited=await api(`/api/visitors/${createdId}`);
            check(edited.visitor.staff_name==="変更後の担当者"&&edited.visitor.certificates.length===0,"更新内容");
            pass("見学者編集・復元・手帳解除");
            el("survey-tab").click();
            check(visible("survey-panel")&&el("basic-panel").hidden,"アンケートタブ");
            el("survey-link").click();
            await formReady("survey-form");
            checkAligned("response-date","desired-income");
            check(el("response-date").value===today,"回答日初期値");
            choose("employment-0",true);choose("employment-2",true);
            set("referral-source","紹介");set("desired-income","月給20万円");
            el("survey-form").requestSubmit();
            await detailReady(createdId,"survey");
            let detail=await api(`/api/visitors/${createdId}`);
            check(detail.survey.employment_types.length===2&&detail.survey.referral_source==="紹介","アンケート登録");
            el("survey-link").click();await formReady("survey-form");
            check(el("employment-0").checked&&el("employment-2").checked,"雇用形態の復元");
            choose("employment-2",false);set("referral-source","");el("survey-form").requestSubmit();
            await detailReady(createdId,"survey");
            detail=await api(`/api/visitors/${createdId}`);
            check(detail.survey.employment_types.join(",")==="正社員"&&detail.survey.referral_source===null,"アンケート更新");
            pass("アンケート登録・入力欄整列・更新・タブ復帰");
            el("followup-tab").click();
            check(visible("followup-panel")&&el("survey-panel").hidden,"追客タブ");
            set("next-followup-date",today);el("followup-date-form").requestSubmit();
            await waitFor(()=>el("followup-date-status").classList.contains("is-success"),"次回予定日更新");
            check((await api(`/api/visitors/${createdId}`)).visitor.next_followup_date===today,"予定日保存");
            el("followup-link").click();await formReady("followup-form");
            check(["contact-date","contact-method","staff-name","content"].every(id=>el(id).value===""),"履歴の初期値");
            el("followup-form").requestSubmit();
            await waitFor(()=>el("form-error").textContent.includes("いずれか"),"履歴全空欄拒否");
            set("contact-method","電話");set("content","画面確認用の架空履歴");
            el("followup-form").requestSubmit();await detailReady(createdId,"followup");
            detail=await api(`/api/visitors/${createdId}`);
            check(detail.followup_histories.length===1&&detail.visitor.next_followup_date===today,"履歴と予定日不変");
            set("next-followup-date","");el("followup-date-form").requestSubmit();
            await waitFor(()=>el("followup-date-status").classList.contains("is-success"),"次回予定日解除");
            check((await api(`/api/visitors/${createdId}`)).visitor.next_followup_date===null,"予定日null");
            pass("追客予定日・履歴登録・空欄拒否・タブ復帰・解除");
            el("basic-tab").click();dialogs(false);el("delete-button").click();
            await pause(100);
            check((await api(`/api/visitors/${createdId}`)).visitor.id===createdId,"削除中止");
            dialogs(true);el("delete-button").click();
            await waitFor(()=>win().location.pathname==="/"&&listReady(),"削除後の一覧");
            check((await api("/api/summary")).total_count===3,"削除後集計");
            const missing=await fetch(`/api/visitors/${createdId}`);
            check(missing.status===404,"削除後の詳細");
            createdId=null;
            pass("削除確認・中止・削除・一覧復帰");
            await go("/visitor-detail.html?id=0",()=>el("load-error")?.textContent);
            check(el("detail-content").hidden,"不正ID時に詳細が表示される");
            await go("/visitor-detail.html?id=999999",()=>el("load-error")?.textContent);
            check(el("detail-content").hidden,"存在しないIDの表示");
            pass("不正ID・不存在時のエラー表示");
            await go("/",listReady);
            result.textContent=`画面テスト成功: ${passed}/10グループ`;
            result.classList.add("is-success");
        } catch(error) {
            result.textContent=`画面テスト失敗: ${passed}グループ完了`;
            log.textContent+=`FAIL: ${error.message}\n`;
        } finally {
            if(allowed) {
                // この実行で用意した固有名の架空レコードだけを後片付けする。
                try {
                    const rows=await api("/api/visitors");
                    for(const row of rows.items.filter(v=>v.id>3&&v.name===testName)) await api(`/api/visitors/${row.id}`,{method:"DELETE"});
                    log.textContent+="後片付け: テスト用レコードの削除完了。再実行前にサーバーを再起動してください。\n";
                } catch(error){log.textContent+=`後片付け未確認: ${error.message}。サーバーを再起動してください。\n`;}
            }
            runButton.disabled=false;
        }
    });
}

initFrontendSmoke();
