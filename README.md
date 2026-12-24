# Visitor Management App｜見学者管理Webアプリ

見学者情報・アンケート情報・追客履歴を一元管理する、障がい者支援組織向けの業務支援Webアプリケーションです。職業訓練での学習・ポートフォリオ制作として、業務課題の整理、要件定義、設計、実装、テストを進めています。

**2026年12月24日現在：新仕様の5画面・全10 APIを実装し、提出対象の主要機能について全回帰テスト・ブラウザ連携テスト・目視操作確認を完了しました。**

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
# mainへの統合前に確認する場合のみ、以下のブランチへ切り替える
# git switch feature/visitor-information-redesign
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

バックエンドの10テストファイル（共通基盤・DB制約・API）を実行します。2026年12月24日の提出前確認では、実装基準コミット [`d39fc85`](https://github.com/sh2012wk-code/visitor-management-app/commit/d39fc856da917cd4ade26625a2a773a6f29f99c9) で `npm test` と自動画面テストの成功、全5画面の目視・操作確認、開発用DBと旧HTMLの保全が報告されています。

| 分類 | 確認実績 |
|---|---:|
| バックエンド共通基盤 | 全6分類成功 |
| DB制約 | 77/77件 |
| 機能別API | 241/241グループ |
| フロントエンド共通基盤（07-2） | 56/56項目 |
| 自動画面連携テスト（最終版） | 10/10グループ |
| 最終目視・操作確認 | 5/5画面 |

集計単位が異なるため合算しません。フロントエンド共通基盤56項目は前工程の検証実績です。自動画面テスト10グループにはUI修正後の入力欄整列・戻る操作・詳細リンク表示の確認を含みます。結果は開発者本人の実行報告に基づき、網羅的な品質保証やコードカバレッジを示すものではありません。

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

提出対象の5画面・10 APIの実装と主要操作の確認が完了しています。今回のUI改善では入力欄の位置・高さを統一し、登録・編集画面の戻る操作、一覧の詳細リンク、管理者向けアンケートの案内表示を改善しました。

負荷・同時更新・実ネットワーク障害・複数ブラウザでの網羅的な検証は未実施または未確認です。実運用向けの認証・アクセス制御・通信保護等は対象外であり、実際の個人情報を扱う運用には使用しないでください。

既存の旧画面スクリーンショットは履歴資料として保持しており、新仕様の画面としては掲載していません。

開発・テストには架空データのみを使用し、DB、バックアップ、環境変数、認証情報はGitへ登録しません。

### 設計上の確認事項

電話番号欄は電話番号用入力・20文字以内とし、現行APIにない独自の形式制約は追加していません。厳密な形式制約は設計上の継続確認事項です。

アンケートは管理者による入力を想定し、2026年12月24日の利用者確認に基づき、希望収入・認知経路の入力例と認知経路のプレースホルダーを削除しました。入力項目、文字数制限、API・DB構造は維持しています。関連する設計資料への反映は残作業です。

### 開発支援ツールの利用

要件・設計の検討、バックエンド・共通基盤の開発ではChatGPTを学習・レビュー支援に利用しました。提出前の残りのフロントエンド実装、画面テストコード、UI改善、README整備はChatGPT主導で実施し、開発者本人がCodespaces上でテストと目視操作確認を行いました。
