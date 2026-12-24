import { requestApi, ApiError } from "./api.js";
import { getVisitorId, getDetailTab, buildVisitorUrl, formatDisplayValue, normalizeOptionalValue, isValidDate, clearFieldError, clearFormErrors, renderFormErrors, beginFormSubmission } from "./common.js";

async function initVisitorDetail() {
    const el=id=>document.getElementById(id);
    const tabs=["basic","survey","followup"];
    const form=el("followup-date-form"), dateInput=el("next-followup-date"), dateSave=el("followup-date-save"), deleteButton=el("delete-button");
    const formError=el("followup-date-error"), dateStatus=el("followup-date-status");
    const targets=new Map([["next_followup_date",{controls:[dateInput],errorElement:el("next-followup-date-error")}]]);
    let busy=false;
    function renderFields(container,data) {
        for(const element of container.querySelectorAll("[data-field]")) {
            const key=element.dataset.field;
            const value=data[key];
            element.textContent=Array.isArray(value)?formatDisplayValue(value.join("、")):
                formatDisplayValue(value,["medication","seizure"].includes(key)?"未確認":"―");
        }
    }
    function renderRows(body,rows,keys) {
        const fragment=document.createDocumentFragment();
        for(const rowData of rows) {
            const row=document.createElement("tr");
            for(const key of keys) {
                const cell=document.createElement("td");
                cell.className="multiline-text";
                cell.textContent=formatDisplayValue(rowData[key]);
                row.append(cell);
            }
            fragment.append(row);
        }
        body.replaceChildren(fragment);
    }
    try {
        const visitorId=getVisitorId();
        if(visitorId===null) throw new Error("見学者IDが必要です。");
        const {visitor,survey,followup_histories:histories}=await requestApi(`/api/visitors/${visitorId}`);
        if(!visitor||!Array.isArray(visitor.certificates)||!Array.isArray(histories)||(survey!==null&&!survey)) throw new Error("詳細情報の形式が正しくありません。");
        el("visitor-id").textContent=visitorId;
        el("visitor-name").textContent=formatDisplayValue(visitor.name);
        el("visitor-date").textContent=formatDisplayValue(visitor.actual_visit_date);
        renderFields(el("basic-panel"),visitor);
        renderRows(el("certificate-table-body"),visitor.certificates,["certificate_type","certificate_grade","certificate_acquired_month"]);
        el("certificates-empty").hidden=visitor.certificates.length!==0;
        el("certificates-table").hidden=visitor.certificates.length===0;
        el("survey-empty").hidden=survey!==null;
        el("survey-data").hidden=survey===null;
        if(survey!==null) renderFields(el("survey-data"),survey);
        dateInput.value=visitor.next_followup_date??"";
        renderRows(el("history-table-body"),histories,["contact_date","contact_method","staff_name","content"]);
        el("histories-empty").hidden=histories.length!==0;
        el("histories-table").hidden=histories.length===0;
        el("edit-button").href=buildVisitorUrl("/visitor-form.html",visitorId);
        el("survey-link").href=buildVisitorUrl("/survey-form.html",visitorId);
        el("survey-link").textContent=survey===null?"アンケート登録":"アンケート編集";
        el("followup-link").href=buildVisitorUrl("/followup-form.html",visitorId);
        function showTab(tab,focus=false) {
            for(const key of tabs) {
                const selected=key===tab;
                el(`${key}-tab`).setAttribute("aria-selected",String(selected));
                el(`${key}-tab`).tabIndex=selected?0:-1;
                el(`${key}-panel`).hidden=!selected;
            }
            history.replaceState(null,"",buildVisitorUrl("/visitor-detail.html",visitorId,{tab}));
            if(focus) el(`${tab}-tab`).focus();
        }
        tabs.forEach((key,index)=>{
            const button=el(`${key}-tab`);
            button.addEventListener("click",()=>showTab(key));
            button.addEventListener("keydown",event=>{
                const next=event.key==="ArrowRight"?(index+1)%tabs.length:event.key==="ArrowLeft"?(index+tabs.length-1)%tabs.length:event.key==="Home"?0:event.key==="End"?tabs.length-1:null;
                if(next!==null) {event.preventDefault();showTab(tabs[next],true);}
            });
        });
        for(const link of el("detail-content").querySelectorAll("a")) link.addEventListener("click",event=>{if(busy)event.preventDefault();});
        dateInput.addEventListener("input",()=>clearFieldError(targets.get("next_followup_date")));
        form.addEventListener("submit",async event=>{
            event.preventDefault();
            if(busy||dateSave.disabled) return;
            clearFormErrors(form,formError);
            dateStatus.textContent="";
            dateStatus.classList.remove("is-success");
            const next=normalizeOptionalValue(dateInput.value);
            if(dateInput.validity.badInput||(next!==null&&!isValidDate(next))) {
                renderFormErrors(form,formError,{fieldErrors:{next_followup_date:"正しい日付を入力してください。"},targets});
                return;
            }
            const release=beginFormSubmission(form,dateSave,"更新中...");
            if(!release) return;
            busy=true;
            deleteButton.disabled=true;
            let failure;
            try {
                const result=await requestApi(`/api/visitors/${visitorId}/followup`,{method:"PATCH",body:{next_followup_date:next}});
                dateInput.value=result.next_followup_date??"";
                dateStatus.textContent=result.message;
                dateStatus.classList.add("is-success");
            } catch(e) {failure=e;}
            finally {release();busy=false;deleteButton.disabled=false;}
            if(failure) {
                const uncertain=!(failure instanceof ApiError)||["network","invalid_response"].includes(failure.kind);
                renderFormErrors(form,formError,{fieldErrors:failure instanceof ApiError?failure.fieldErrors:undefined,targets,
                    message:uncertain?"更新結果を確認できませんでした。ページを再読み込みして確認してください。":failure.message});
            }
        });
        deleteButton.addEventListener("click",async()=>{
            if(busy||!window.confirm("見学者情報を削除します。関連する手帳情報・アンケート（希望雇用形態を含む）・追客履歴も削除されます。よろしいですか？"))return;
            busy=true;
            deleteButton.disabled=true;
            dateSave.disabled=true;
            deleteButton.textContent="削除中...";
            let navigating = false;
            el("delete-error").textContent="";
            try {
                const result=await requestApi(`/api/visitors/${visitorId}`,{method:"DELETE"});
                window.alert(result.message);
                window.location.assign("/");
                navigating = true;
            } catch(e) {
                el("delete-error").textContent=e instanceof ApiError&&e.kind==="api"?e.message:"削除結果を確認できませんでした。一覧画面で確認してください。";
                el("delete-error").focus();
            } finally {
                if (!navigating) {
                    busy=false;
                    deleteButton.disabled=false;
                    dateSave.disabled=false;
                    deleteButton.textContent="削除";
                }
            }
        });
        showTab(getDetailTab());
        el("detail-content").hidden=false;
    } catch(e) {
        el("load-error").textContent=e instanceof ApiError?e.message:"見学者情報を読み込めませんでした。IDを確認してください。";
        el("load-error").focus();
    } finally {el("load-status").textContent="";}
}

// 戻る操作時に以前のデータを表示し続けない。
window.addEventListener("pageshow", event => {
    if (event.persisted) window.location.reload();
});

initVisitorDetail();
