import { requestApi, ApiError } from "./api.js";
import { getVisitorId, buildVisitorUrl, formatDisplayValue, getTodayJst, isValidDate, normalizeOptionalValue, getTextError, bindCharacterCounter, clearFieldError, clearFormErrors, renderFormErrors, beginFormSubmission } from "./common.js";

async function initFollowupForm() {
    const el=id=>document.getElementById(id);
    const form=el("followup-form"),save=el("save-button"),formError=el("form-error");
    const keys=["contact_date","contact_method","staff_name","content"];
    const field=key=>el(key.replaceAll("_","-"));
    const targets=new Map(keys.map(key=>[key,{controls:[field(key)],errorElement:el(`${key.replaceAll("_","-")}-error`)}]));
    bindCharacterCounter(field("content"),el("content-count"),1000);
    try {
        const visitorId=getVisitorId();
        if(visitorId===null) throw new Error("見学者IDが必要です。");
        const {visitor}=await requestApi(`/api/visitors/${visitorId}`);
        if(!visitor) throw new Error("詳細情報の形式が正しくありません。");
        const returnUrl=buildVisitorUrl("/visitor-detail.html",visitorId,{tab:"followup"});
        el("summary-id").textContent=visitorId;
        el("summary-name").textContent=formatDisplayValue(visitor.name);
        el("summary-date").textContent=formatDisplayValue(visitor.actual_visit_date);
        el("summary-extra").textContent=formatDisplayValue(visitor.next_followup_date);
        el("visitor-summary").hidden=false;
        field("contact_date").min=visitor.actual_visit_date;
        field("contact_date").max=getTodayJst();
        for(const [,target] of targets) target.controls[0].addEventListener("input",()=>clearFieldError(target));
        el("cancel-button").addEventListener("click",()=>window.location.assign(returnUrl));
        form.addEventListener("submit",async event=>{
            event.preventDefault();
            if(save.disabled) return;
            clearFormErrors(form,formError);
            const data=Object.fromEntries(keys.map(key=>[key,normalizeOptionalValue(field(key).value)]));
            const errors={};
            for(const [key,label,maxLength] of [["staff_name","対応担当者",50],["content","対応内容",1000]]) {
                const message=getTextError(data[key],{label,maxLength});
                if(message) errors[key]=message;
            }
            if(field("contact_date").validity.badInput || (data.contact_date!==null &&
                (!isValidDate(data.contact_date)||data.contact_date<visitor.actual_visit_date||data.contact_date>getTodayJst()))) {
                errors.contact_date="対応日は見学日以降・当日以前の正しい日付を入力してください。";
            }
            if(data.contact_method!==null && !["電話","メール","対面","その他"].includes(data.contact_method)) errors.contact_method="対応方法を正しく選択してください。";
            if(Object.keys(errors).length) {
                renderFormErrors(form,formError,{fieldErrors:errors,targets});
                return;
            }
            if(Object.values(data).every(value=>value===null)) {
                renderFormErrors(form,formError,{message:"対応日・対応方法・対応担当者・対応内容のいずれかを入力してください。"});
                return;
            }
            const release=beginFormSubmission(form,save);
            if(!release) return;
            let failure;
            let navigating = false;
            try {
                const result=await requestApi(`/api/visitors/${visitorId}/followup-histories`,{method:"POST",body:data});
                window.alert(result.message);
                window.location.assign(returnUrl);
                navigating = true;
            } catch(e) {failure=e;}
            finally { if (!navigating) release(); }
            if(failure) {
                const uncertain=!(failure instanceof ApiError)||["network","invalid_response"].includes(failure.kind);
                renderFormErrors(form,formError,{fieldErrors:failure instanceof ApiError?failure.fieldErrors:undefined,targets,
                    message:uncertain?"登録結果を確認できませんでした。詳細の追客情報で登録状況を確認してください。":failure.message});
            }
        });
        el("load-back-link").hidden = true;
        form.hidden=false;
        save.disabled=false;
    } catch(e) {
        el("load-error").textContent=e instanceof ApiError?e.message:"対象の見学者情報を読み込めませんでした。IDを確認してください。";
        el("load-error").focus();
    } finally {el("load-status").textContent="";}
}

// ブラウザの戻る操作で保存前のフォームを復元しない。
window.addEventListener("pageshow", event => {
    if (event.persisted) window.location.reload();
});

initFollowupForm();
