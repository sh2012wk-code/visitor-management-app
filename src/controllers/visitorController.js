// HTTPリクエスト・レスポンス処理
const { ValidationError } = require("../services/visitorService");

const { sendSuccess } = require("../utils/response");

// 外部からServiceを受け取り、Controllerを作成する
function createVisitorController(visitorService) {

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
    /**
     * 見学者の新規登録リクエストを処理する。
     *
     * @param {object} req - HTTPリクエスト
     * @param {object} res - HTTPレスポンス
     */

    function createVisitor(req, res) {
        try {
            // リクエストボディをService層へ渡し、登録IDを取得
            const id = visitorService.createVisitor(req.body);

            res.status(201).json({
                id: id,
                message: "見学者情報を登録しました。"
            });

        } catch (error) {

            // 入力エラーの場合は400を返す
            if (error instanceof ValidationError) {
                return res.status(400).json({
                    message: error.message
                });
            }

            // 予期しないエラーの詳細はサーバー側に記録する
            console.error(error);

            res.status(500).json({
                message: "見学者情報の登録に失敗しました。"
            });
        }
    }
    return {
        getVisitors,
        getVisitorDetail,
        createVisitor
    };
}
module.exports = { createVisitorController };