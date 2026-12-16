import { enabled } from './config.js'
import { complete, safety } from './llm.js'
import { methodData, type Context, type History } from './graph.js'

interface Chat extends Context {
  card: History
  messages: { role: string; text: string }[]
  question: string
}

function localAnswer({ card, question }: Chat) {
  if (card.title === '问比分') {
    if (/结束|过去|最终|最后|赛后/.test(question))
      return '比赛已经结束，可以问 **What was the final score?**（最后几比几？）\n\nwas 表示过去，final 强调最终结果。'
    return '比赛还在进行时，用 **What’s the score?** 问当前比分。What’s 是 What is 的缩写。\n\n如果现在 2 比 1，朋友可能回答 “It’s two–one.”'
  }
  if (card.title === '扳平比分')
    return 'equalise 表示让比分重回平局。例如从 0 比 1 变成 1 比 1，就可以说 **They’ve equalised.** 美式拼写是 equalize。'
  if (card.title === '让电脑说你好')
    return 'print 是 Python 内置的输出函数。引号里的文字会原样显示。\n\n试试把它换成 `print("今天看球")`，运行就会看到「今天看球」。'
  if (card.title === '二分查找')
    return '想象在 1 到 100 之间猜数。先猜 50，如果答案更大，就只在 51 到 100 里继续猜。每次排除一半，前提是候选项已经有序。'
  return (
    '当前无法连接模型，可以先这样练习。\n\n**' +
    card.main +
    '**\n\n' +
    card.detail +
    '\n\n遮住原卡，试着换一个场景说出「' +
    card.title +
    '」。恢复连接后就可以继续追问。'
  )
}

export async function answer(input: Chat, onText: (s: string) => void, signal: AbortSignal) {
  let received = false
  if (enabled) {
    try {
      const { topic: t, card: c, methods, question, messages } = input
      const context = {
        subject: t.name,
        goal: t.goal,
        level: t.level,
        interest: t.interest,
        preference: t.preference,
        material: t.material,
        point: [c.title, c.main, c.detail],
        methods: methodData(methods),
        messages: messages.slice(-10),
        question: question || '结合这张卡讲得再深入一点，给一个具体的场景或例子。',
      }
      await complete(
        safety +
          `
你在学生点击「深入了解」后的私密对话里。围绕卡片、对话和学生的最新问题直接回答。说自然的简体中文，根据水平用一个例子讲懂。优先回答最新问题，保持对话的指代关系，语言类保留必要的外语原句。采用选定方法的教学思路，学生明确要求优先。默认控制在 160 字以内，必要时分段，可使用简单 Markdown。不要重复卡片三行，不要说无关的开场白，不得声称已替用户在外部执行操作或更改记录。`,
        JSON.stringify(context),
        {
          signal,
          onText: (s) => {
            received = true
            onText(s)
          },
          timeout: 35000,
        },
      )
      return 'model'
    } catch {
      if (signal.aborted || received) throw new Error('stream interrupted')
    }
  }
  onText(localAnswer(input))
  return 'library'
}
