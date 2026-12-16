import { z } from 'zod'
import { enabled } from './config.js'
import { jsonResult, safety } from './llm.js'

export const draftSchema = z.object({
  name: z.string().trim().min(1).max(40),
  domain: z.string().trim().min(1).max(24),
  goal: z.string().trim().min(1).max(180),
  interest: z.string().max(120).default(''),
  level: z.string().max(120).default(''),
  tier: z.number().int().min(1).max(5).default(2),
})
export type Draft = z.infer<typeof draftSchema>
const names: [string, string, RegExp][] = [
  ['英语', '语言', /英文|英语|英語|雅思|托福|四六级|英语口语|english|ielts|toefl/i],
  ['西班牙语', '语言', /西班牙语|西语|西班牙文|西文|spanish|español/i],
  ['日语', '语言', /日语|日文|日本語|japanese|日常日语/i],
  ['法语', '语言', /法语|法文|french/i],
  ['韩语', '语言', /韩语|韩文|korean/i],
  ['德语', '语言', /德语|德文|german/i],
  ['Python', '计算机', /python|派森/i],
  ['SQL', '计算机', /sql|数据库/i],
  ['算法', '计算机', /算法|数据结构|刷题|leetcode/i],
  ['计算机网络', '计算机', /计算机网络|网络协议|http|tcp\/ip/i],
  ['机器学习', '计算机', /机器学习|深度学习|神经网络|大模型|人工智能|\bai\b/i],
  ['JavaScript', '计算机', /javascript|\bjs\b|前端|web 开发/i],
  ['Go', '计算机', /\bgo(lang)?\b|go语言/i],
  ['Java', '计算机', /java(?!script)/i],
  ['计算机', '计算机', /计算机|电脑科学|编程|写代码|程序设计/i],
  ['动漫绘画', '艺术', /动漫|漫画|二次元|动画绘画|厚涂|板绘/i],
  ['绘画', '艺术', /画画|画法|画人物|素描|速写|绘画|插画|水彩|美术|画人像/i],
  ['摄影', '艺术', /摄影|拍照|相机/i],
  ['设计', '艺术', /平面设计|视觉设计|UI设计|配色/i],
  ['钢琴', '音乐', /钢琴|piano/i],
  ['吉他', '音乐', /吉他|guitar/i],
  ['乐理', '音乐', /乐理|音乐|和弦|五线谱|识谱|作曲/i],
  ['心理学', '人文', /心理|从众|跟风|行为科学|认知偏差/i],
  ['历史', '人文', /历史|古代史|近代史|世界史/i],
  ['写作', '人文', /写作|写文章|写小说|文案/i],
  ['经济学', '社科', /经济学|宏观经济|微观经济|经济原理/i],
  ['数学', '科学', /数学|微积分|线性代数|概率论|统计学/i],
  ['物理', '科学', /物理|力学|光学/i],
  ['天文', '科学', /天文|宇宙|星系|星空/i],
  ['地理', '科学', /地理|地貌/i],
  ['生物', '科学', /生物学|生物知识/i],
  ['烹饪', '生活', /做菜|烹饪|做饭|厨艺|烘焙/i],
  ['咖啡', '生活', /咖啡|手冲/i],
  ['足球', '运动', /足球|踢球/i],
  ['国际象棋', '运动', /国际象棋|chess/i],
]
export function levelTier(level: string): number {
  if (/能看懂简单句|看懂简单句|会一点但不太会说/.test(level)) return 2
  if (
    !level.trim() ||
    /零基础|0基础|从零|零起点|刚开始|刚接触|没(有)?学过|从来没学|啥也不|初级|完全不|刚学|略懂一点点|没(有)?基础|初学|新手|入门|小白|不会|完全不懂|不清楚|不知道|不确定|说不清|A1|N5/i.test(
      level,
    )
  )
    return 1
  if (/母语|资深|精通|专业级|专家|C2|N1/i.test(level)) return 5
  if (
    /流利|熟练|进阶|高级|地道|多年|能.{0,5}聊|日常交流没问题|自由交流|自在交流|能聊比赛|工作中用|做过多个|无障碍|独立.{0,4}项目|[BC][12]水平以上|B2|C1|N2/i.test(
      level,
    )
  )
    return 4
  if (/简单|会一点|懂一点|一点点|读懂|看懂|基础|不太会|A2|N4|词汇/i.test(level)) return 2
  if (/交流|日常|一般|中[等级]|六级|四级|对话|做过|能用|学过|能写|B1|N3/i.test(level)) return 3
  return 2
}
const mentionsLevel =
  /零基础|没有基础|没基础|从零|0基础|零起点|小白|刚开始|刚入门|刚接触|初学|新手|有.{0,5}经验|没(有)?学过|不会|不(太)?懂|不清楚|不确定|看得懂|(?:能|已经可以)(看|听|读|写|说|用|和|做|聊|进行|日常)|日常交流没问题|独立完成|学过几年|熟悉|基础不错|可以(读|写|聊|用|日常)|会(一|说|写|做|点)|有.{0,3}基础|学(了|过)|懂一点|基础(很差|还行|一般)|[初中高]级|流利|熟练|专业级|精通|[ABC][12]|[Nn][1-5]|过了?[四六]级/i
const clean = (s: string) => s.trim().replace(/^[，。！、；,\s]+|[，。！、；,\s]+$/g, '')
function target(s: string) {
  return clean(s)
    .replace(
      /^(?:(?:我|最近|也|再|还|另外|希望|打算|准备|想要|想|需要|开始|从零开始|零基础|先|请|帮我|添加|增加|加一项|加个|加|学一学|学习|练习|学学|学|练|了解|一下|点|些|一点|一些)\s*)+/,
      '',
    )
    .trim()
}
export function parseTopics(text: string): Draft[] {
  const sections = text
    .trim()
    .split(
      /[，。,；;！!\n]+|(?=(?:也想|还想|顺便学|另外想|还有|平时|我喜欢|我爱|兴趣是|爱好是|(?<!平时)(?<!我)喜欢(?:看|足球|音乐|电影|旅游|篮球|摄影)))/,
    )
    .map(clean)
    .filter(Boolean)
  const list: Draft[] = []
  let pendingLevel = ''
  let pendingInterest = ''
  for (const s of sections) {
    if (
      /^(我?平时|我?喜欢|我?爱[看听玩]|我?的?爱好|我?的?兴趣|也?对.+感兴趣|用.+举例|想去旅行|准备去.{0,10}旅游)/.test(
        s,
      ) &&
      !/想学/.test(s)
    ) {
      if (list.length)
        list.at(-1)!.interest = clean([list.at(-1)!.interest, s].filter(Boolean).join('，')).slice(0, 120)
      else pendingInterest = s.slice(0, 120)
      continue
    }
    const level =
      mentionsLevel.test(s) && !/想(要)?[能会]|希望(能|可以)|目标是(能|会)|想学会|想流利/.test(s)
        ? s.slice(0, 120)
        : ''
    const matches = names
      .map(([name, domain, regex]) => ({ name, domain, pos: s.search(regex) }))
      .filter((m) => m.pos >= 0)
      .filter(
        (match, _, all) =>
          !all.some(
            (m) =>
              m !== match && m.domain === match.domain && ['计算机', '绘画', '乐理'].includes(match.name),
          ),
      )
      .sort((a, b) => a.pos - b.pos)
    if (!matches.length) {
      const last = list.at(-1)
      if (level) {
        if (last) {
          last.level = [last.level, level].filter(Boolean).join('，').slice(0, 120)
          last.tier = levelTier(last.level)
        } else pendingLevel = level
      } else if (last) last.goal = (last.goal + '，' + s).slice(0, 180)
      continue
    }
    const separate = /(?:和|以及|、|并且|还要|与|加上|还有|同时|\+|及)/.test(s)
    // 足球英语、看电影学英语等表达里，学习项是语种，修饰成分仅用于选场景。
    if (!separate && matches.length > 1 && matches.some((m) => m.domain === '语言')) {
      matches.sort((a, b) => Number(b.domain === '语言') - Number(a.domain === '语言'))
      if (matches[0].domain === '语言' && matches[1].domain !== '语言' && !pendingInterest)
        pendingInterest = matches[1].name
    }
    for (const { name, domain } of separate ? matches : matches.slice(0, 1)) {
      const last = list.at(-1)
      // “学编程，特别是 Python”是细化同一目标，保留前一句给出的水平与兴趣。
      const qualifier = /^(尤其|特别|包括|具体|主要|比如|使用|用|优先|重点|希望用|想用)/.test(s)
      const broad = ['计算机', '绘画', '乐理']
      if (
        last &&
        matches.length === 1 &&
        last.domain === domain &&
        last.name !== name &&
        !/^(也想|还想|另外|还有|同时|再学)/.test(s) &&
        ((broad.includes(last.name) && (qualifier || last.name === '计算机')) ||
          (broad.includes(name) && !!level))
      ) {
        if (broad.includes(last.name)) {
          last.name = name
          last.goal = [last.goal, s].join('，').slice(0, 180)
        }
        if (level) {
          last.level = level
          last.tier = levelTier(level)
        }
        continue
      }
      const known = list.find((d) => d.name === name)
      if (known) {
        if (level) {
          known.level = level
          known.tier = levelTier(level)
        } else if (!known.goal.includes(s)) known.goal = (known.goal + '，' + s).slice(0, 180)
        continue
      }
      const current = level || pendingLevel
      const goal = matches.length > 1 && separate ? name : target(s) || name
      list.push({
        name,
        domain,
        goal: goal.slice(0, 180),
        interest: pendingInterest,
        level: current,
        tier: levelTier(current),
      })
      pendingLevel = ''
      pendingInterest = ''
    }
  }
  return list.slice(0, 10)
}

export async function intake(text: string, previous: Draft[] = [], mode = 'onboard') {
  const fast = parseTopics(text)
  const ambiguous =
    /换成|改[为成]|取消|删|去掉|不要|只保留|另外加|前一|第[一二两三123]|都想|不想|别学|除了/.test(text)
  if (
    fast.length &&
    !ambiguous &&
    !/(?:先|之后|除了|并不|别给|不爱|不喜欢|不需要|别再|不想学)/.test(text) &&
    previous.length === 0 &&
    mode === 'onboard' &&
    text.length <= 90
  )
    return fast
  if (enabled) {
    try {
      const data = await jsonResult(
        safety +
          `
从用户说的话中整理学习清单。返回 {"items":[{"name":"英语","domain":"语言","goal":"练英语口语","level":"","tier":2,"interest":"喜欢足球"}]}。
用简体中文。清单是待确认的草稿，对历史草稿做增删改，没要求删除的保留。明确说想学的方向才新增，兴趣、用来举例的场景不单独设目标。每个语种单列。name 是简短学科名，domain 是语言、计算机、音乐、艺术、科学、人文、生活等上级领域，goal 只写想做的事，interest 只写背景。level 只写明确说的当前水平，未说留空，不能从目标推测。tier 从 1 零基础、2 略懂、3 中等、4 进阶到 5 专家，默认 2。按提及顺序，最多十个，若无有效目标返回空数组。`,
        { previous, text },
        { timeout: 12000 },
      )
      return z.array(draftSchema).max(10).parse(data.items)
    } catch {
      /* 本地整理也能继续 */
    }
  }
  if (ambiguous && previous.length) {
    const rest = previous.filter((item) => !text.includes(item.name))
    if (/改[为成]|换成/.test(text)) return [...rest, ...fast.slice(-1)]
    return /只保留/.test(text) ? previous.filter((item) => text.includes(item.name)) : rest
  }
  const value = target(text)
  if (!fast.length && value && !/^(随便|不知道|不清楚|都行|还没想好|没有|[?？。]+)$/.test(value)) {
    fast.push({
      name: value.slice(0, 18),
      domain: '其他',
      goal: value.slice(0, 180),
      interest: '',
      level: '',
      tier: 2,
    })
  }
  return [...previous, ...fast.filter((f) => !previous.some((p) => p.name === f.name))].slice(0, 10)
}
