// HTTPリクエスト・レスポンス処理
const { sendSuccess } = require("../utils/response");

// 外部からServiceを受け取り、Controllerを作成する
function createVisitorController(
    visitorService,
    surveyService,
    followupService
) {

    // 見学者一覧・検索リクエストを処理する。
    function getVisitors(req, res, next) {
        try {
            // 検索条件をServiceへ渡し、取得結果を受け取る
            const data = visitorService.getAllVisitors(req.query);

            // 共通形式で正常レスポンスを返す(response.js)
            return sendSuccess(res, data);

        } catch (error) {
            // 共通エラーハンドラーへ処理を委譲する
            next(error);
        }
    }

    // 簡易集計の取得リクエストを処理する
    function getSummary(req, res, next) {
        try {
            const data = visitorService.getSummary(
                req.query
            );

            return sendSuccess(res, data);

        } catch (error) {
            next(error);
        }
    }

    // 見学者詳細取得リクエストを処理する
    function getVisitorDetail(req, res, next) {
        try {
            // パスパラメーターのIDをServiceへ渡す
            const data = visitorService.getVisitorDetail(req.params.id);

            return sendSuccess(res, data);

        } catch(error) {
            // 共通エラーハンドラーへ処理を委譲する
            next(error);
        }
    }

    // 見学者情報の新規登録リクエストを処理する
    function createVisitor(req, res, next) {
        try {
            const id = visitorService.createVisitor(req.body);

            return sendSuccess(res, {
                id,
                message: "見学者情報を登録しました。"
            }, 201);

        } catch (error) {
            next(error);
        }
    }

    // 指定された見学者の情報を更新する
    function updateVisitor(req, res, next) {
        try {
            const id = visitorService.updateVisitor(
                req.params.id,
                req.body
            );

            return sendSuccess(res, {
                id,
                message: "見学者情報を更新しました。"
            });
        } catch (error) {
            next(error);
        }
    }

    // 指定された見学者の削除リクエストを処理する
    function deleteVisitor(req, res, next) {
        try {
            const id = visitorService.deleteVisitor(
                req.params.id
            );

            return sendSuccess(res, {
                id,
                message: "見学者情報を削除しました。"
            });
        } catch (error) {
            next(error);
        }
    }

    // アンケートの新規登録リクエストを処理する
    function createSurvey(req, res, next) {
        try {
            const data = surveyService.createSurvey(
                req.params.id,
                req.body
            );

            return sendSuccess(res, {
                ...data,
                message: "アンケートを登録しました。"
            }, 201);

        } catch (error) {
            next(error);
        }
    }

    // アンケートの更新リクエストを処理する
    function updateSurvey(req, res, next) {
        try {
            const data = surveyService.updateSurvey(
                req.params.id,
                req.body
            );

            return sendSuccess(res, {
                ...data,
                message: "アンケートを更新しました。"
            });

        } catch (error) {
            next(error);
        }
    }

    // 次回対応予定日の更新リクエストを処理する
    function updateFollowupDate(req, res, next) {
        try {
            const data = followupService.updateFollowupDate(
                req.params.id,
                req.body
            );

            return sendSuccess(res, {
                ...data,
                message: "次回対応予定日を更新しました。"
            });

        } catch (error) {
            next(error);
        }
    }

    // 追客履歴の登録リクエストを処理する
    function createFollowupHistory(req, res, next) {
        try {
            const data = followupService.createFollowupHistory(
                req.params.id,
                req.body
            );

            return sendSuccess(res, {
                ...data,
                message: "追客履歴を登録しました。"
            }, 201);

        } catch (error) {
            next(error);
        }
    }

    return {
        getVisitors,
        getVisitorDetail,
        createVisitor,
        updateVisitor,
        deleteVisitor,
        createSurvey,
        updateSurvey,
        updateFollowupDate,
        createFollowupHistory,
        getSummary
    };
}
module.exports = { createVisitorController };
