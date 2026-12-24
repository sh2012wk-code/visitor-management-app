import { requestApi, ApiError } from "./api.js";
import { getVisitorId, buildVisitorUrl, formatDisplayValue, getTodayJst, isValidDate, normalizeOptionalValue, getTextError, bindCharacterCounter, clearFieldError, clearFormErrors, renderFormErrors, beginFormSubmission } from "./common.js";

async function initSurveyForm() {
    const el = id => document.getElementById(id);
    const form = el("survey-form"), save = el("save-button"), formError = el("form-error");
    const limits = {desired_income:["希望収入",100],desired_occupation:["希望職種",200],desired_work_location:["希望勤務地",200],current_concerns:["現状の不安",500],referral_source:["何を見て知ったか",200],comments:["自由記述",1000]};
    const keys = ["response_date", ...Object.keys(limits)];
    const field = key => el(key.replaceAll("_","-"));
    const choices = [...form.querySelectorAll('input[name="employment_types"]')];
    const baseTargets = new Map(keys.map(key => [key,{controls:[field(key)],errorElement:el(`${key.replaceAll("_","-")}-error`)}]));
    const group = {controls:choices,errorElement:el("employment-types-error")};
    const counters = ["current_concerns","referral_source","comments"].map(key=>bindCharacterCounter(field(key),el(`${key.replaceAll("_","-")}-count`),limits[key][1]));
    try {
        const visitorId = getVisitorId();
        if (visitorId === null) throw new Error("見学者IDが必要です。");
        const {visitor,survey} = await requestApi(`/api/visitors/${visitorId}`);
        if (!visitor || (survey !== null && (!survey || !Array.isArray(survey.employment_types)))) throw new Error("詳細情報の形式が正しくありません。");
        const editing = survey !== null;
        const returnUrl = buildVisitorUrl("/visitor-detail.html",visitorId,{tab:"survey"});
        el("summary-id").textContent = visitorId;
        el("summary-name").textContent = formatDisplayValue(visitor.name);
        el("summary-date").textContent = formatDisplayValue(visitor.actual_visit_date);
        el("summary-extra").textContent = formatDisplayValue(visitor.staff_name);
        el("visitor-summary").hidden = false;
        field("response_date").min = visitor.actual_visit_date;
        field("response_date").max = getTodayJst();
        for (const key of keys) field(key).value = editing ? (survey[key] ?? "") : (key === "response_date" ? getTodayJst() : "");
        choices.forEach(c => { c.checked = editing && survey.employment_types.includes(c.value); });
        counters.forEach(update => update());
        if (editing) { el("page-title").textContent = "アンケート編集"; save.textContent = "更新"; }
        for (const [,target] of baseTargets) target.controls[0].addEventListener("input",()=>clearFieldError(target));
        choices.forEach((control,i)=>control.addEventListener("change",()=>{
            clearFieldError(group);
            clearFieldError({controls:[control],errorElement:el(`employment-${i}-error`)});
        }));
        el("cancel-button").addEventListener("click",()=>window.location.assign(returnUrl));
        form.addEventListener("submit",async event=>{
            event.preventDefault();
            if (save.disabled) return;
            clearFormErrors(form,formError);
            const data = Object.fromEntries(keys.map(key=>[key,normalizeOptionalValue(field(key).value)]));
            const errors = {};
            for (const [key,[label,maxLength]] of Object.entries(limits)) {
                const message = getTextError(data[key],{label,maxLength});
                if (message) errors[key] = message;
            }
            if (field("response_date").validity.badInput || !isValidDate(data.response_date) ||
                data.response_date < visitor.actual_visit_date || data.response_date > getTodayJst()) {
                errors.response_date = "回答日は見学日以降・当日以前の正しい日付を入力してください。";
            }
            const selected = choices.filter(c=>c.checked);
            data.employment_types = selected.map(c=>c.value);
            const targets = new Map(baseTargets);
            targets.set("employment_types",group);
            selected.forEach((c,i)=>targets.set(`employment_types[${i}]`,{controls:[c],errorElement:el(`${c.id}-error`)}));
            if (Object.keys(errors).length) {
                renderFormErrors(form,formError,{fieldErrors:errors,targets});
                return;
            }
            const release = beginFormSubmission(form,save);
            if (!release) return;
            let failure;
            let navigating = false;
            try {
                const result = await requestApi(`/api/visitors/${visitorId}/survey`,{method:editing?"PUT":"POST",body:data});
                window.alert(result.message);
                window.location.assign(returnUrl);
                navigating = true;
            } catch(e) { failure=e; }
            finally { if (!navigating) release(); }
            if (failure) {
                const uncertain = !(failure instanceof ApiError) || ["network","invalid_response"].includes(failure.kind);
                const message = uncertain ? "保存結果を確認できませんでした。詳細画面で登録状況を確認してください。" :
                    failure.code==="SURVEY_ALREADY_EXISTS" ? `${failure.message} 詳細画面で現在の登録状況を確認してください。` : failure.message;
                renderFormErrors(form,formError,{fieldErrors:failure instanceof ApiError?failure.fieldErrors:undefined,message,targets});
            }
        });
        el("load-back-link").hidden = true;
        form.hidden=false;
        save.disabled=false;
    } catch(e) {
        el("load-error").textContent=e instanceof ApiError?e.message:"対象の見学者情報を読み込めませんでした。IDを確認してください。";
        el("load-error").focus();
    } finally { el("load-status").textContent=""; }
}

// ブラウザの戻る操作で保存前のフォームを復元しない。
window.addEventListener("pageshow", event => {
    if (event.persisted) window.location.reload();
});

initSurveyForm();
