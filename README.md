<p align="center">
  <br/>
  <strong><i>Data = F(Input)</i></strong><br/>
  <br/>
</p>

<h1 align="center">react-pure-db</h1>

<p align="center">
  <a href="https://react-pure-db.vercel.app/">デモ</a>
</p>

【たぶん世界初】Reactを使ってデータベースを操作するライブラリ

JSXで書いた内容とデータベースの中身を比べて、必要な`INSERT`、`UPDATE`、`DELETE`だけを実行します。

```tsx
await db.commit(
  <List name="買い物">
    <Todo title="牛乳" />
    <Todo title="卵" />
  </List>,
);
```

Contextや`use`も？もちろん？利用できます

> [!WARNING]
> ジョークライブラリです。モデルを変更するとデータベースはすべて消えます。
> 本番環境で使ってすべてを破壊しませんか？

## 使い方

使わないでください。

### 1. モデルを定義する

テーブルの構造をJSXで書きます。定義したモデルは、そのままコンポーネントとして使えます。

```tsx
// models.tsx
import { Column, defineModel, Index, Table } from "react-pure-db";

export const List = defineModel(
  "lists",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" unique />
  </Table>,
);

export const Todo = defineModel(
  "todos",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column
      name="list_id"
      type="INTEGER"
      references="lists.id"
      onDelete="cascade"
    />
    <Column name="title" type="TEXT" />
    <Column name="done" type="BOOLEAN" default={false} />
    <Column name="position" type="INTEGER" default={0} />
    <Column name="due_on" type="TEXT" nullable />
    <Column name="photo" type="FILE" nullable />
    <Index columns={["list_id"]} />
  </Table>,
);
```

列はデフォルトで`NOT NULL`になります。`NULL`を許可する列には`nullable`を付けてください。

### 2. 型を生成する

```bash
react-pure-db generate models.tsx rows.gen.d.ts
```

行の型が生成され、`Rows["todos"]`のように使えます。モデルを変更したら、もう一度実行してください。

### 3. DBに接続する

```ts
// db.ts
import { DatabaseSync } from "node:sqlite";
import { Database, mount } from "react-pure-db";
import { DiskStorage } from "react-pure-db/node";
import * as models from "./models";

const connection = new DatabaseSync("app.db");
mount(connection, models);

export const db = new Database({
  connection,
  models,
  storage: new DiskStorage("files"),
});
```

`mount`はモデルに合わせてテーブルを作ります。`storage`は[ファイル](#ファイル)の保存先です。

### 4. 読み書きする

書き込みには`commit`、読み取りには`find`か`first`を使います。

```tsx
await db.commit(<Todo id={1} done />);

const todos: Rows["todos"][] = db.find(
  <Todo.Query where={{ done: false }} orderBy={{ position: "asc" }} />,
);
const milk: Rows["todos"] | undefined = db.first(
  <Todo.Query where={{ title: "牛乳" }} />,
);
const all = db.find(Todo);
```

`orderBy`で順番が決まらない行は、主キーの昇順で返します。

## 書き込み

| JSX                                  | 動作                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| `<Todo title="牛乳" />`              | 主キーがないので`INSERT`する                                                      |
| `<Todo id={1} done />`               | 行があれば変わった列だけ`UPDATE`し、なければ`INSERT`する                          |
| `<List id={1}><Todo … /></List>`     | 親の行を参照する外部キーを自動で設定する                                          |
| `<Unmount><Todo id={1} /></Unmount>` | `DELETE`する                                                                      |
| `<Collection of={Todo} where={…}>`   | `where`に一致する行のうち、子要素にない行を`DELETE`する                           |
| `<Transaction fallback={…}>`         | `SAVEPOINT`を作る。失敗したらそこまでロールバックし、代わりに`fallback`を書き込む |

`<Collection of={Todo} />`のように`where`も子要素も指定しないと、全行を削除します。

書き込みはJSXに書いた順に実行します。ただし、`Collection`では`DELETE`を先に実行します。

### 複数の行をまとめて変更する

完了したタスクをすべて削除します。

```tsx
await db.commit(<Collection of={Todo} where={{ list_id: 1, done: true }} />);
```

今の行を読んでから変更するときは、`Todo.Query`の中に関数を書きます。

```tsx
// すべてのタスクを完了にする
await db.commit(
  <Todo.Query where={{ list_id: 1, done: false }}>
    {(todos) => todos.map(({ id }) => <Todo key={id} id={id} done />)}
  </Todo.Query>,
);
```

複数の結果を組み合わせるときは、コンポーネントの中で`useRows`に渡します。

```tsx
const todos: Rows["todos"][] = useRows(<Todo.Query where={{ list_id: 1 }} />);
```

並べ替えるときは、並び順を保存する列に`map`のインデックスを渡してください。

### Contextで値を渡す

離れた行に同じ値を入れるときに使います。

```tsx
const DueOn = createContext<string | null>(null);

function Task({ title }: { title: string }) {
  return <Todo title={title} due_on={useContext(DueOn)} />;
}

await db.commit(
  // 2つのタスクに同じ期限が入る
  <DueOn value="2026-12-31">
    <List name="大掃除">
      <Task title="窓を拭く" />
      <Task title="換気扇を洗う" />
    </List>
  </DueOn>,
);
```

### 非同期のデータを書き込む

`use`にPromiseを渡すと、データが届いてから書き込みます。

```tsx
const title = fetch("https://example.com/title").then((response) =>
  response.text(),
);

function ImportedTodo() {
  return <Todo title={use(title)} />;
}

await db.commit(
  <List id={1}>
    <ImportedTodo />
  </List>,
);
```

Promiseはコンポーネントの外で作ってください。中で作ると、例外を投げます。

`Suspense`で囲むと、届くまでの間は`fallback`の行が入ります。

```tsx
await db.commit(
  <List id={1}>
    <Suspense fallback={<Todo title="読み込み中" />}>
      <ImportedTodo />
    </Suspense>
  </List>,
);
```

- 先に`fallback`をコミットします。データが届いたら、もう一度コミットして置き換えます。
  - 1回のコミットにまとめるときは、全体を`Transaction`で囲みます。`fallback`は書き込みません。
- 読み込みに失敗すると、`commit`が例外を投げます。`fallback`の行は残ります。
- `Collection`の中で待っている間は、元の行を消しません。

### エラーのときに別の行を書き込む

書き込みの失敗は`Transaction`で受け取ります。

```tsx
await db.commit(
  // 「大掃除」がすでにあれば「大掃除(2回目)」を追加する
  <Transaction fallback={<List name="大掃除(2回目)" />}>
    <List name="大掃除" />
  </Transaction>,
);
```

エラーバウンダリで受け取れるのは、コンポーネントが投げた例外だけです。

### 論理削除する

モデルに`softDelete`の列を追加します。

```tsx
<Column name="deleted_at" type="TEXT" nullable softDelete />
```

Reactの`Activity`で隠した行は、データを残したまま読み取りの対象から外れます。

```tsx
import { Activity } from "react";

// 論理削除する。deleted_atに現在時刻が入る
await db.commit(
  <Activity mode="hidden">
    <Todo id={1} />
  </Activity>,
);

// 元に戻す
await db.commit(
  <Activity mode="visible">
    <Todo id={1} />
  </Activity>,
);

// ゴミ箱の中を読む
const trash: Rows["todos"][] = db.find(<Todo.Query mode="hidden" />);

// ゴミ箱を空にする
await db.commit(
  <Activity mode="hidden">
    <Collection of={Todo} />
  </Activity>,
);
```

- `mode="hidden"`の外にある`Collection`は、論理削除した行を消しません。
- 隠した行も`UNIQUE`の対象です。同じ値の行は追加できません。

### 変更された行を受け取る

`onChange`に、変更後と変更前の行が渡ります。

```tsx
await db.commit(
  <Todo
    id={1}
    done
    onChange={(todo, previous) => console.log(previous, todo)}
  />,
);
```

- 追加では`previous`が、削除では`todo`が`null`になります。
- 値が変わらなかった行では呼ばれません。
- `Collection`に付けると、中のすべての行の変更を受け取れます。
- `ON DELETE CASCADE`で消えた行と、ほかのプログラムによる変更は受け取れません。

### 乱数と現在時刻

`Math.random()`や`Date.now()`をコンポーネントの中で使うと、例外を投げます。
コンポーネントは、書き込みのたびに2回実行されます。

- 現在時刻は`useNow()`で取ってください。同じトランザクションの中では、常に同じ時刻を返します。
- 乱数はpropsで渡してください。
- `useId`も使えません。

## トランザクション

`commit`は、渡されたJSXの書き込みを1つのトランザクションで実行します。途中で失敗すると、すべてロールバックします。
[`Suspense`](#非同期のデータを書き込む)で待つときだけ、複数のトランザクションに分かれます。

書き込んだ結果をその場で使う場合は、`transaction`を使います。

```tsx
const listId = await db.transaction(({ write }) => {
  const { rows } = write(<List name="仕事" />);
  return rows[0].row.id; // 追加したリストのID
});
```

コールバックには同期関数だけを渡せます。ファイルの保存や`use`の待機が終わると、コールバックをもう一度実行します。そのため、コールバックの中に副作用を書かないでください。

実行されるSQLを事前に確認したい場合は、`plan`を使います。最後に必ずロールバックするので、DBの中身は変わりません。

```tsx
const { statements } = await db.plan(<Todo id={2} title="うずらの卵" />);
```

### COMMITの前後に処理を実行する

`useLayoutEffect`は`COMMIT`の前、`useEffect`は`COMMIT`の後に実行します。

```tsx
function TodoLimit() {
  useLayoutEffect(() => {
    // 例外を投げるとロールバックする
    if (db.find(Todo).length > 100) throw new Error("タスクが多すぎます");
  });
  useEffect(() => {
    console.log("保存しました");
  });
  return null;
}

await db.commit(
  <>
    <Todo list_id={1} title="牛乳" />
    <TodoLimit />
  </>,
);
```

- `useEffect`と`onChange`は、ロールバックすると呼ばれません。
  - 中で例外を投げると`commit`も失敗しますが、書き込みは取り消されません。
- effectの中で変えたstateは、DBに書き込まれません。
- effectのクリーンアップ関数は呼ばれません。

## ファイル

型が`FILE`の列に`File`や`Blob`を渡すと、中身をディスクに保存します。

```tsx
await db.commit(<Todo id={2} photo={file} />);

const todo: Rows["todos"] = db.first(<Todo.Query where={{ id: 2 }} />)!;
const blob = await db.storage.get(todo.photo.key);
```

- 保存先は`DiskStorage`に渡したフォルダです。
  - ファイル名は内容のSHA-256です。同じ内容のファイルは1つにまとまります。
  - DBにはキー、元のファイル名、MIMEタイプ、サイズだけが入ります。
  - 保存に失敗したときは、行も書き込みません。
- 使われなくなったファイルは自動で消えます。
  - 対象は、ロールバック、行の削除、ファイルの差し替えで不要になったものです。
  - プロセスが途中で終了すると残ることがあります。`db.sweep()`で削除できます。
- S3などに保存するときは、`FileStorage`を実装して`storage`に渡します。

  ```ts
  interface FileStorage {
    put(key: string, content: Blob): Promise<void>;
    get(key: string): Promise<Blob>;
    delete(key: string): Promise<void>;
    list(): Promise<string[]>;
  }
  ```

  - `put`は、保存済みのキーでも成功させてください。同じ内容のファイルは同じキーになります。
  - `list`は、react-pure-dbが保存したキーだけを返してください。`db.sweep()`は、返されたキーのうち未使用のものを削除します。

## マイグレーション

全テーブルを削除して作り直します。

DBの構造がモデルと一致していれば、`mount`は何もしません。少しでも違う場合は、全テーブルを作り直します。

おかしいと思いますか？いいえ、Reactでの一般的な習慣を考えてみましょう。

- stateが変わるとUIを描画し直します。
  スキーマが変わったらテーブルを作り直します
- Reactでは`key`が変わるとコンポーネントのstateがリセットされます。
  モデルが変わったら、テーブルの中身もリセットします。
- Reactでは、stateをできるだけ減らすことが推奨されています。
  stateを減らすように、テーブルも最小限に保ちます。
- コンポーネントは、いつアンマウントされても問題ないように作ることが推奨されます
  消えて困る行があるなら、そのテーブルは純粋ではなかったのです。
- Reactの公式ドキュメントには「そのエフェクトは不要かも」というページがあります。
  そのデータも不要かもしれません。

完全にReactのメンタルモデルに従っており、`ALTER TABLE`は不純な操作です。

## ブラウザで使う

SQLiteのWebAssembly版で動きます。DBとファイルは、ブラウザ内の保存領域のOPFSに入ります。

```bash
pnpm add @sqlite.org/sqlite-wasm
```

DBを開くコードは、Web Workerの中に書いてください。

```tsx
// worker.tsx
import { Database, mount } from "react-pure-db";
import { openOpfsDatabase, OpfsStorage } from "react-pure-db/browser";
import * as models from "./models";

const connection = await openOpfsDatabase("app.db");
mount(connection, models);

const db = new Database({
  connection,
  models,
  storage: new OpfsStorage("files"),
});

await db.commit(<models.List name="買い物" />);
```

- 画面とのやり取りには`postMessage`を使います。
  - JSXは`postMessage`で送れません。`commit`もWorkerの中で呼んでください。
- 同じDBを開けるのは、1つのタブだけです。2つ目のタブではエラーになります。
- ブラウザがデータを消すことがあります。消されたくないときは`navigator.storage.persist()`を呼んでください。

Workerと画面をつなぐコードは、[サンプルアプリ](#サンプルアプリ)を参考にしてください。

## 差分更新の仕組み

JSXに書いた行のうち、DBと違う部分だけを書き込みます。

たとえば、`todos`に次の2件があるとします。

| id  | list_id | title | done  |
| --- | ------- | ----- | ----- |
| 1   | 1       | 牛乳  | false |
| 2   | 1       | 卵    | false |

このJSXを書き込むと、3つのSQLを実行します。

```tsx
await db.commit(
  <List id={1}>
    <Collection of={Todo}>
      <Todo id={1} title="牛乳" done />
      <Todo title="パン" />
    </Collection>
  </List>,
);
```

```sql
-- 卵: Collectionの中に書いていない行は削除する
DELETE FROM "todos" WHERE "list_id" = 1 AND NOT ("id" = 1);
-- 牛乳: 主キーが同じ行は、変わった列だけを更新する
UPDATE "todos" SET "done" = 1 WHERE "id" = 1;
-- パン: 主キーを書いていない行は追加する
INSERT INTO "todos" ("title", "list_id") VALUES ('パン', 1);
```

## サンプルアプリ

react-pure-dbで作ったTODOアプリを、[デモ](https://react-pure-db.vercel.app/)で試せます。データは使っているブラウザの中だけに保存します。

- 「SQL履歴」に、操作ごとに実行したSQLが出ます。
- 削除したタスクは「ゴミ箱」に入ります。[論理削除](#論理削除する)を使っています。

コードは`pkgs/example`にあります。

- `db/transactions.tsx`: DBに書き込むコンポーネント
- `db/browser-worker.ts`: ブラウザの中でDBを開くWorker
- `db/browser-client.ts`: 画面からWorkerを呼ぶ関数

手元で動かすときは、pnpmを使います。

```bash
pnpm install
pnpm dev
```

http://localhost:3000 で開きます。手元では、保存先に「サーバー」も選べます。Node.jsのSQLiteに保存します。

## 開発

ライブラリ本体は`pkgs/react-pure-db`にあります。テストは`pnpm test`、lintは`pnpm lint`、型チェックは`pnpm typecheck`で実行します。

## ライセンス

[WTFPL](LICENSE)
