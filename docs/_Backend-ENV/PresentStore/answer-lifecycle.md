# 回答与会话推进

实现 Interface：`answerPresent()`、`readPresent()`

实现文件：`Backend ENV/src/PresentStore/store.ts`

Human 回答是推进会话的唯一写入口。过期题目、无效选项和空自定义答案都不能改变 session。

## 推进规则

回答必须命中当前 pending 会话的当前 questionId。预设选项记录人看到的 label，不记录内部 id；自定义选项固定处于末尾且要求非空文本。每次成功回答只推进一题。

## 完成行为

最后一题完成后先把 session 标记为 done，再生成最终 PresentView，并只释放属于该 session 的 waiter。

## 伪代码

```pseudo
answerPresent()
  $ 校验 session 仍 pending 且 questionId 是当前题 : store.ts
  $ 校验 choiceId；自定义答案必须含非空 customText : store.ts
  $ 记录问题全文与答案文案并推进 index : store.ts
  $ 最后一题完成时标记 done 并释放同 session waiter : store.ts
  App.out PresentView : store.ts

readPresent()
  $ 读取当前 session；无会话时返回空 PresentView : store.ts
  $ pending 时返回当前题与进度；done 时 current 为空并保留 resultText : store.ts
  App.out PresentView : store.ts
```
