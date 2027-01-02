## おやまだいベース 会員アプリ

尾山台３丁目の「おやまだいベース」会員向けフロントエンド。

### 構成

- Next.js (App Router + TypeScript)
- Tailwind CSS v4
- Firebase Authentication / Firestore

### セットアップ

1. 依存パッケージをインストール  
   ```bash
   npm install
   ```

2. `.env.example` を参考に `.env.local` を作成し、Firebase プロジェクトの値を設定します。

3. `firebase` プロジェクトには、会員メールの事前登録用として `memberContracts` コレクションを用意し、ドキュメント ID にメールアドレスを設定してください（例：`test@example.com`）。

4. 開発サーバーを起動  
   ```bash
   npm run dev
   ```

5. ブラウザで [http://localhost:3000/login](http://localhost:3000/login) を開き、Google ログインボタンから認証を確認してください。正常にログインすると `/`（ホーム）へ遷移します。

### 実装済み (Step 1)

- Firebase クライアント初期化 (`src/lib/firebaseConfig.ts`)
- Google ログイン画面 (`/login`)
  - ロゴ表示「おやまだいベース」
  - Google ログインボタン
  - 事前登録が無いメールアドレスでログインした際の警告表示
  - 認証成功時は `/` に遷移
- 認証状態管理
  - `AuthProvider` でグローバルにログイン状態を監視
  - `ProtectedRoute` によりログイン済みユーザのみ `/` を閲覧可能
- Firestore 初期登録
  - ログイン時に `users/{uid}` ドキュメントを自動生成（存在しない場合）
  - `isAdmin` は `false` で作成。管理者にする場合は、Firebase コンソールで `users/{uid}.isAdmin` を `true` に変更

### 実装済み (Step 2)

- 週間利用予定カレンダー (`src/app/(protected)/page.tsx`)
  - 縦軸：時間帯（午前／午後1〈13:00-16:00〉／午後2〈16:00-19:00〉／夜）
  - 横軸：曜日（月〜日）
  - 部屋タブ：手前の部屋・奥の部屋・リビング（管理者が優先部屋を設定した会員には、その部屋を先頭に並べて最初に表示）
  - 予約トグル：自分の予約は「○」、リビングは他会員が入ると灰色表示で操作不可
  - 手前・奥の部屋は複数人予約可能（人数が表示され、他会員と重複して予約可能）
  - 予約者の表示はプロフィール画像を使用（未設定の場合は名前の頭文字を表示）
  - 予約者アイコンをクリックするとコメントを閲覧／編集（本人のみ編集・削除可）
  - ヘッダー直下に本日の利用者一覧を表示し、クリックで該当メンバーの時間帯を表示
  - 週送り：前週・次週ボタンで切り替え
- Firestore 連携
  - 予約データは `reservations` コレクションに `YYYY-MM-DD_space_slot[_uid]` 形式で保存（手前/奥は `uid` 付き）
  - 週次で自動購読し、リアルタイムに UI へ反映
- プロフィール
  - 画面右上にログイン中ユーザのメールアドレスとプロフィール画像を表示
  - `画像変更` ボタンから画像をアップロード（Firebase Storage。中央を256px四方に縮小）し、`users/{uid}` と予約履歴に反映

- コモンズの新着バッジ
  - 他の会員の投稿のうち、まだ見ていない件数を上部メニューに表示（10件以上は「9+」）
  - コモンズの一覧を読み込むと既読になる

- ヒストリー (`/history`)
  - 拠点の出来事を年表で表示（新しい日付が上）。年月日・コメント・写真（任意、複数枚。自動で切り替わる）を登録
  - 会員全員が登録でき、編集と削除は登録した本人と管理者のみ
  - 写真は、ほかの会員の記録にも追加できる。写真を消せるのは、追加した人・記録を登録した人・管理者
  - 10件ずつ読み込み、下までスクロールすると続きを自動で読み込む。一覧には幅480pxの小さい写真を出し、原寸は写真を開いたときだけ読み込む
  - ほかの会員の変更は、ページを読み込み直すと反映される
  - `historyEntries` コレクションに保存。`date` は `YYYY-MM-DD` 形式の文字列。写真は `historyPhotos` に1枚1件で保存し、`entryId` で記録と結び付ける

### データモデル補足

- `users/{uid}.commonsLastSeenAt` は、コモンズで見た中で最も新しい投稿の `createdAt` です（新着バッジの計算に使用）
- `users/{uid}` ドキュメントはプロフィール情報のみを保持します（優先部屋は含みません）
- `memberContracts/{email}` が存在するメールアドレスのみログイン可能
- `reservations/{id}` ドキュメント例
  ```json
  {
    "date": "2024-08-18",
    "space": "front",
    "timeSlot": "morning",
    "userId": "UID",
    "userName": "表示名",
    "userAvatarUrl": "https://...",
    "createdAt": <serverTimestamp>
  }
  ```

### テスト

```bash
npm test
```

画面のテストです。Firebase には接続しません。

```bash
npm run test:emulator
```

権限ルールとデータ操作のテストです。Firebase CLI と Java が必要で、手元のエミュレーターだけに接続します。

### 備考

`npm run lint` で ESLint を実行できます。`functions/` ディレクトリ内の未使用コードについては Firebase Function 実装時に調整してください。

### Firestore セキュリティルール

`firestore.rules` では以下を許可しています。
「会員」は `memberContracts` に登録されたメールアドレスでログインした人です。未登録の人は、自分の登録確認以外の読み書きができません。
- `memberContracts`: 会員が読み取り可、管理者のみ編集可
- `users/{uid}`: 会員が閲覧可能、本人と管理者が編集可能。`isAdmin` を付与できるのは管理者のみ
- `reservations/{id}`: 会員が閲覧可能、自分の予約のみ作成・更新・削除可能
- `historyEntries/{id}`: 会員が閲覧・作成可能、本人と管理者が更新・削除可能
- `historyPhotos/{id}`: 会員が閲覧・追加可能、追加した人・記録を登録した人・管理者が削除可能

### Storage ルール

`storage.rules` では以下を許可しています。
- `avatars/{uid}`: 誰でも閲覧可能、会員本人のみ保存・削除可能
- `activityLogs/{uid}`: 会員が閲覧可能、会員本人と管理者のみ保存・削除可能
- `historyEntries/{記録を登録した人}/{写真を追加した人}`: 会員が閲覧可能。保存は追加する本人のみ、削除は両者と管理者が可能

会員と管理者の判定に Firestore を参照します。初回のデプロイで Storage から Firestore を読む権限の付与を確認されたら、許可してください。許可しないと写真を保存できません。

```bash
firebase deploy --only storage
```

### preferredRoom 移行手順

旧実装で `users/{uid}.preferredRoom` に保存していた優先部屋は、現在 `memberContracts/{email}.preferredRoom` で管理しています。過去データを移す場合は、Firebase Admin SDK などで以下のようなスクリプトを実行してください。

```ts
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

initializeApp({
  credential: cert(process.env.GOOGLE_APPLICATION_CREDENTIALS!),
});

const db = getFirestore();

async function migratePreferredRooms() {
  const snapshot = await db.collection("users").get();
  const batch = db.batch();

  snapshot.forEach((doc) => {
    const data = doc.data();
    if (data.email && data.preferredRoom) {
      batch.set(
        db.collection("memberContracts").doc(data.email),
        {
          preferredRoom: data.preferredRoom,
          email: data.email,
          displayName: data.nickname ?? data.displayName ?? data.email,
        },
        { merge: true },
      );
      batch.update(doc.ref, { preferredRoom: FieldValue.delete() });
    }
  });

  await batch.commit();
}

migratePreferredRooms().catch(console.error);
```

実行後は `firebase deploy --only firestore:rules` で最新ルールを反映し、`users` コレクションには優先部屋フィールドが残らないようにしてください。
