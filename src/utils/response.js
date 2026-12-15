// 詳細設計書に準拠した正常レスポンス
function sendSuccess(res, data, status = 200) {
    return res.status(status).json({
        success: true,
        data
    });
}

module.exports = { sendSuccess };
