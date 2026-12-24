import { requestApi, ApiError } from "./api.js";
import { getVisitorId, buildVisitorUrl, getTodayJst, getCurrentMonthJst, normalizeOptionalValue, getTextError, isValidDate, isValidMonth, bindCharacterCounter, clearFormErrors, clearFieldError, renderFormErrors, beginFormSubmission } from "./common.js";

async function initVisitorForm() {
    const el = id => document.getElementById(id);
    const form = el("visitor-form"), save = el("save-button"), formError = el("form-error");
    const names = ["name","name_kana","gender","birth_date","address","phone","email","disability_name","medication","seizure","disability_history","actual_visit_date","staff_name","next_followup_date","remarks"];
    const limits = { name: ["氏名",50,true], name_kana:["フリガナ",100], gender:["性別",30], address:["住所",300], phone:["電話番号",20], email:["メールアドレス",254], disability_name:["障害名",200], disability_history:["障害経緯及び現在の状況",500], staff_name:["担当者",50,true], remarks:["備考",500] };
    const field = key => el(key.replaceAll("_","-"));
    const radio = key => [...form.querySelectorAll(`input[name="${key}"]`)];
    const types = ["身体障害者手帳","療育手帳","精神障害者保健福祉手帳"];
    const certs = types.map((type, i) => ({
        type, selected: el(`cert-${i}-selected`), grade: el(`cert-${i}-grade`),
        month: el(`cert-${i}-month`), details: el(`cert-${i}-details`),
        error: el(`cert-${i}-error`), gradeError: el(`cert-${i}-grade-error`), monthError: el(`cert-${i}-month-error`)
    }));
    const baseTargets = new Map(names.map(key => [key, {
        controls: ["medication","seizure"].includes(key) ? radio(key) : [field(key)],
        errorElement: el(`${key.replaceAll("_","-")}-error`)
    }]));
    const groupTarget = { controls: certs.map(c => c.selected), errorElement: el("certificates-error") };
    const updateCounters = ["disability_history","remarks"].map(key => bindCharacterCounter(field(key), el(`${key.replaceAll("_","-")}-count`),500));
    let visitorId = null;
    let returnUrl = "/";
    let submitting = false;

    // フォーム外の戻るボタンも送信中は共通処理で無効化する。
    const backButton = el("load-back-link");
    backButton.addEventListener("click", () => {
        if (!submitting) window.location.assign(returnUrl);
    });

    function toggleCertificate(cert) {
        cert.details.hidden = !cert.selected.checked;
        cert.grade.disabled = !cert.selected.checked;
        cert.month.disabled = !cert.selected.checked;
    }

    function updateHistoryRequired() {
        const required = ["medication","seizure"].some(key => radio(key).some(c => c.checked && c.value === "有り"));
        field("disability_history").required = required;
        field("disability_history").setAttribute("aria-required", String(required));
    }

    // 配列を作るタイミングで表示先も確定する。
    function collect() {
        const data = {};
        const targets = new Map(baseTargets);
        const errors = {};
        for (const key of names) {
            const raw = ["medication","seizure"].includes(key) ? (radio(key).find(c => c.checked)?.value ?? "") : field(key).value;
            data[key] = normalizeOptionalValue(raw);
        }
        for (const [key,[label,maxLength,required]] of Object.entries(limits)) {
            const requiredNow = required === true || (key === "disability_history" && field(key).required);
            const message = getTextError(data[key], { label, maxLength, required: requiredNow });
            if (message) errors[key] = message;
        }
        if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = "メールアドレスの形式が正しくありません。";
        const today = getTodayJst();
        for (const [key,label,required,max] of [["birth_date","生年月日",false,today],["actual_visit_date","見学日",true,today],["next_followup_date","次回対応予定日",false,null]]) {
            if (field(key).validity.badInput || (data[key] !== null && (!isValidDate(data[key]) || (max && data[key] > max)))) errors[key] = `${label}は正しい日付${max?"（当日以前）":""}で入力してください。`;
            else if (required && data[key] === null) errors[key] = `${label}を入力してください。`;
        }
        data.certificates = [];
        targets.set("certificates", groupTarget);
        for (const cert of certs.filter(c => c.selected.checked)) {
            const path = `certificates[${data.certificates.length}]`;
            const target = { controls:[cert.selected], errorElement:cert.error };
            targets.set(path, target);
            targets.set(`${path}.certificate_type`, target);
            targets.set(`${path}.certificate_grade`, { controls:[cert.grade], errorElement:cert.gradeError });
            targets.set(`${path}.certificate_acquired_month`, { controls:[cert.month], errorElement:cert.monthError });
            const grade = normalizeOptionalValue(cert.grade.value);
            const month = normalizeOptionalValue(cert.month.value);
            const gradeError = getTextError(grade, {label:"等級",maxLength:20});
            if (gradeError) errors[`${path}.certificate_grade`] = gradeError;
            if (cert.month.validity.badInput || (month !== null && (!isValidMonth(month) || month > getCurrentMonthJst()))) errors[`${path}.certificate_acquired_month`] = "取得年月は正しい年月（当月以前）で入力してください。";
            data.certificates.push({ certificate_type:cert.type, certificate_grade:grade, certificate_acquired_month:month });
        }
        return { data, targets, errors };
    }

    async function submit(event) {
        event.preventDefault();
        if (submitting || save.disabled) return;
        clearFormErrors(form, formError);
        updateHistoryRequired();
        const { data, targets, errors } = collect();
        if (Object.keys(errors).length) {
            renderFormErrors(form, formError, {fieldErrors:errors, targets});
            return;
        }
        const release = beginFormSubmission(form, save);
        if (!release) return;
        submitting = true;
        let result, failure;
        let navigating = false;
        const path = visitorId === null ? "/api/visitors" : `/api/visitors/${visitorId}`;
        const method = visitorId === null ? "POST" : "PUT";
        try {
            try {
                result = await requestApi(path, {method, body:data});
            } catch (e) {
                if (!(e instanceof ApiError) || e.code !== "DUPLICATE_VISITOR") throw e;
                if (!window.confirm(`${e.message}\n同じ内容で保存しますか？`)) return;
                result = await requestApi(path, {method, body:{...data, confirm_duplicate:true}});
            }
            const url = buildVisitorUrl("/visitor-detail.html", result.id);
            window.alert(result.message);
            window.location.assign(url);
            navigating = true;
        } catch (e) {
            failure = e;
        } finally {
            if (!navigating) {
                release();
                submitting = false;
            }
        }
        if (failure) {
            const uncertain = !(failure instanceof ApiError) || ["network","invalid_response"].includes(failure.kind);
            renderFormErrors(form, formError, {
                fieldErrors: failure instanceof ApiError ? failure.fieldErrors : undefined,
                targets,
                message: uncertain ? "保存結果を確認できませんでした。一覧・詳細で登録状況を確認してください。" : failure.message
            });
        }
    }

    try {
        visitorId = getVisitorId();
        const today = getTodayJst();
        field("birth_date").max = today;
        field("actual_visit_date").max = today;
        certs.forEach(c => { c.month.max = getCurrentMonthJst(); });
        if (visitorId !== null) {
            const { visitor } = await requestApi(`/api/visitors/${visitorId}`);
            if (!visitor || !Array.isArray(visitor.certificates)) throw new Error("詳細情報の形式が正しくありません。");
            returnUrl = buildVisitorUrl("/visitor-detail.html", visitorId);
            backButton.textContent = "詳細へ戻る";
            el("page-title").textContent = "見学者編集";
            el("edit-id").textContent = `見学者ID：${visitorId}`;
            el("edit-id").hidden = false;
            save.textContent = "更新";
            for (const key of names) {
                if (["medication","seizure"].includes(key)) radio(key).forEach(c => { c.checked = c.value === (visitor[key] ?? ""); });
                else field(key).value = visitor[key] ?? "";
            }
            for (const cert of certs) {
                const existing = visitor.certificates.find(c => c.certificate_type === cert.type);
                cert.selected.checked = Boolean(existing);
                cert.grade.value = existing?.certificate_grade ?? "";
                cert.month.value = existing?.certificate_acquired_month ?? "";
            }
        } else {
            field("actual_visit_date").value = today;
        }
        for (const [key,target] of baseTargets) {
            for (const control of target.controls) {
                control.addEventListener("input", () => {
                    clearFieldError(target);
                    if (["medication","seizure"].includes(key)) {
                        updateHistoryRequired();
                        clearFieldError(baseTargets.get("disability_history"));
                    }
                });
            }
        }
        for (const cert of certs) {
            toggleCertificate(cert);
            cert.selected.addEventListener("change", () => {
                toggleCertificate(cert);
                clearFieldError(groupTarget);
                clearFieldError({controls:[cert.selected],errorElement:cert.error});
                clearFieldError({controls:[cert.grade],errorElement:cert.gradeError});
                clearFieldError({controls:[cert.month],errorElement:cert.monthError});
            });
            cert.grade.addEventListener("input", () => clearFieldError({controls:[cert.grade],errorElement:cert.gradeError}));
            cert.month.addEventListener("input", () => clearFieldError({controls:[cert.month],errorElement:cert.monthError}));
        }
        updateHistoryRequired();
        updateCounters.forEach(update => update());
        el("cancel-button").addEventListener("click", () => window.location.assign(returnUrl));
        form.addEventListener("submit", submit);
        form.hidden = false;
        save.disabled = false;
    } catch (e) {
        el("load-error").textContent = e instanceof ApiError ? e.message : "見学者情報を読み込めませんでした。IDを確認してください。";
        el("load-error").focus();
    } finally {
        el("load-status").textContent = "";
    }
}

// ブラウザの戻る操作で保存前のフォームを復元しない。
window.addEventListener("pageshow", event => {
    if (event.persisted) window.location.reload();
});

initVisitorForm();
