# Visitor Management App｜見学者管理Webアプリ

見学者情報・アンケート情報・追客履歴を一元管理する、障がい者支援組織向けの業務支援Webアプリケーションです。職業訓練での学習・ポートフォリオ制作として、業務課題の整理、要件定義、設計、実装、テストを進めています。

**2026年12月24日現在：新仕様の5画面・全10 APIを実装。開発ブランチで提出前の最終動作確認を行う段階です。**

> この開発は架空データ専用です。実際の個人情報・障害関連情報を入力しないでください。実運用に必要な認証・権限管理・通信保護等は初期開発の対象外です。

## 制作背景・目的

Excel等で管理していた見学者情報、アンケート結果、見学後の対応履歴について、検索・集計・共有の負担を軽減するために開発しました。仕様変更に伴い、見学予定・ステータス中心の管理から、見学者を中心とした情報管理に変更し、DBを3テーブルから5テーブルへ再設計しました。

## 主な機能・画面

| 画面 | 主な機能 |
|---|---|
| SC-001 見学者一覧 | 一覧、氏名・フリガナ・担当者の部分一致、見学日絞り込み、独立した全件・当月集計 |
| SC-002 見学者登録・編集 | 基本情報、障害関連情報、複数手帳、条件付き必須、重複候補の確認 |
| SC-003 見学者詳細 | 基本情報・アンケート・追客の3タブ、編集・削除、次回予定日更新・解除 |
| SC-004 アンケート登録・編集 | 就労希望、希望雇用形態の複数選択、認知経路の自由記述 |
| SC-005 追客履歴登録 | 対応日・方法・担当者・内容の登録、詳細タブへの復帰 |

一覧には住所・連絡先・障害関連情報などを表示せず、詳細画面に限定します。

```mermaid
flowchart TD
    A[見学者一覧] -->|新規登録| B[見学者登録・編集]
    A -->|詳細| C[見学者詳細]
    B -->|保存・編集取消| C
    B -->|新規取消| A
    C -->|編集| B
    C -->|削除・戻る| A
    C --> D[アンケート登録・編集]
    C --> E[追客履歴登録]
    D -->|保存・取消| C
    E -->|保存・取消| C
```

## 技術構成

| 分類 | 技術 |
|---|---|
| フロントエンド | HTML / CSS / JavaScript（ES Modules）/ Fetch API |
| バックエンド | Node.js / Express / CommonJS |
| DB | SQLite（Node.js標準 node:sqlite） |
| テスト | node:assert/strict、インメモリDB、ブラウザ画面テスト |
| 開発管理 | Git / GitHub / Codespaces / VS Code / Notion |

ブラウザ → Routes → Controller → Service / Validation → Repository → SQLite の責務分離を行っています。フロントエンドもAPI通信、共通画面処理、画面別JavaScript、HTML、CSSに分離しています。

## DB設計

```mermaid
erDiagram
    VISITORS ||--o| SURVEYS : has
    VISITORS ||--o{ FOLLOWUP_HISTORIES : has
    VISITORS ||--o{ VISITOR_CERTIFICATES : has
    SURVEYS ||--o{ SURVEY_EMPLOYMENT_TYPES : has
```

| テーブル | 役割 |
|---|---|
| visitors | 見学者情報 |
| visitor_certificates | 手帳情報（最大3種類） |
| surveys | 見学者ごとのアンケート（最大1件） |
| survey_employment_types | 複数の希望雇用形態 |
| followup_histories | 追客履歴 |

外部キー・UNIQUE・CHECK制約とトランザクションでデータ整合性を確保します。見学者削除時は関連情報を連鎖削除します。

## API仕様

| ID | メソッド | パス |
|---|---|---|
| 001 | GET | /api/visitors |
| 002 | GET | /api/visitors/:id |
| 003 | POST | /api/visitors |
| 004 | PUT | /api/visitors/:id |
| 005 | DELETE | /api/visitors/:id |
| 006 | POST | /api/visitors/:id/survey |
| 007 | PUT | /api/visitors/:id/survey |
| 008 | PATCH | /api/visitors/:id/followup |
| 009 | POST | /api/visitors/:id/followup-histories |
| 010 | GET | /api/summary |

成功時は `{ "success": true, "data": ... }`、異常時は `{ "success": false, "error": { "code": "...", "message": "...", "field_errors": {...} } }` を返します。項目エラーの配列キーは `certificates[0].certificate_grade` のような形式です。

## ディレクトリ構成

```text
public/
  index.html
  visitor-form.html
  visitor-detail.html
  survey-form.html
  followup-form.html
  css/common.css
  css/pages.css
  js/api.js
  js/common.js
  js/visitor-list.js
  js/visitor-form.js
  js/visitor-detail.js
  js/survey-form.js
  js/followup-form.js
src/
  routes/
  controllers/
  services/
  repositories/
  database/
  middlewares/
  utils/
tests/
  helpers/
  manual/
  （バックエンド自動テスト10ファイル）
app.js
server.js
package.json
```

## 起動方法（架空データで確認する場合）

Node.js v24.24.0、npm 11.21.3での開発を基準としています。

```bash
git clone https://github.com/sh2012wk-code/visitor-management-app.git
cd visitor-management-app
git switch feature/visitor-information-redesign
npm ci
node tests/manual/startFrontendTestServer.js
```

ブラウザで http://localhost:3001 を開きます。Codespacesではポート3001をPrivateで転送してください。サーバー停止（Ctrl+C）・再起動で架空データ3名（当月2名）を再生成します。通常のDBファイルを使用しないため、登録・編集・削除を安全に確認できます。

### 永続DBを利用する場合

**新規の開発用DBを作る場合のみ** 初期化します。既存DBを持っている場合は構造とバックアップを確認し、初期化やseedをむやみに再実行しないでください。

```bash
node src/database/init.js
# 空の新仕様DBへの架空データ登録（任意）
node src/database/seed.js
npm start
```

http://localhost:3000 で起動します。保存先は `data/visitors.db` です。旧DBからの自動移行は行いません。

## テスト

```bash
npm test
```

バックエンドの10テストファイル（共通基盤・DB制約・API）を実行します。前工程の確認実績は以下のとおりです。

| 分類 | 前工程の成功実績 |
|---|---:|
| バックエンド共通基盤 | 全6分類 |
| DB制約 | 77/77件 |
| 機能別API | 241/241グループ |
| フロントエンド共通基盤 | 56/56項目 |

集計単位が異なるため合算しません。今回の5画面実装後については、実行結果を別途確認します。

### ブラウザでの画面連携テスト

独立画面テストサーバーを再起動した直後に、http://localhost:3001/__test/frontend を開き、「画面テストを実行」を押します。Codespacesでは転送先URLの末尾に `/__test/frontend` を付けます。

初期一覧・検索・集計、入力エラー、連続検索、通信失敗の模擬、新規登録・編集、手帳、アンケート、追客履歴、予定日の更新と解除、削除、IDエラーを確認します。画面操作中に生成された架空のテストレコードは終了時に後片付けします。実行に失敗した場合はログを確認し、サーバーを再起動してください。

## 技術的な工夫

- 依存性注入によって通常DBとテストDBを分離。
- APIの共通レスポンスと項目エラーを画面の入力欄に対応付ける。
- JST基準の日付、Unicodeコードポイント基準の文字数、未入力値のnullを統一。
- 送信中の入力固定・二重送信防止、検索リクエストの連番管理。
- 失敗を正常0件として表示しない。書き込み通信の自動再送を行わない。
- DOMへのデータ表示は原則textContentで行い、利用者入力をHTMLとして挿入しない。
- 共通CSSによる統一と、狭い画面幅でのレイアウト調整。

## 開発状況と残確認

バックエンド・フロントエンド共通基盤は前工程で正式完了。新仕様の5画面は実装済みで、提出前に実ブラウザ・実APIとの連携と全回帰テストを確認します。負荷、同時更新、障害耐性、実運用向け認証・アクセス制御等は未保証です。

旧画面のスクリーンショットはGit履歴に残しています。新画面の実際のスクリーンショットやテスト実績は動作確認後に更新します。

開発・テストには架空データのみを使用し、DB、バックアップ、環境変数、認証情報はGitへ登録しません。

### 設計上の確認事項

電話番号欄は電話番号用入力・20文字以内とし、現行APIにない独自の形式制約は追加していません。電話番号形式の厳密な扱いは設計担当の確認事項です。全5画面を共通CSSへ切り替え、参照のなくなった旧画面CSSは整理しています。
