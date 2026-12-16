# 教学方法来源

[市场目录](../server/skills.json) 收录 22 个方法，选取 5 个开源项目中的 15 份教学资料，并保留原文、原始 Git blob 摘要和各项目的许可。每项的原始链接和摘要见[来源清单](../agent/sources/index.json)。测试会逐项重算摘要。市场中的中文名称、介绍与示例为本项目整理，演示榜单不代表上游作者或项目的实际表现。

| 来源 | 采用的教学内容 | 许可 |
| --- | --- | --- |
| [human-skill-tree](https://github.com/24kchengYe/human-skill-tree) | 语言、学习策略、理工科、音乐和设计教学 | [原始许可](../agent/sources/human-skill-tree/LICENSE) 明确允许 skills/ 目录的 SKILL.md 选择 MIT。本项目采用该选项，未引入其应用代码。 |
| [grimoire-core](https://github.com/jeffreytse/grimoire-core) | 人物比例、动态速写、音乐练习安排 | [MIT](../agent/sources/grimoire-core/LICENSE) |
| [music-skills](https://github.com/Vocaler-AI/music-skills) | 用熟悉乐器解释乐理 | [MIT](../agent/sources/music-skills/LICENSE) |
| [english-skill](https://github.com/nexaforgelab/english-skill) | 每日口语、语境词汇、复习 | [Apache-2.0](../agent/sources/english-skill/LICENSE) |
| [lang-tutor](https://github.com/hamsamilton/lang-tutor) | 西班牙语、日语课程和分级辅导 | [MIT](../agent/sources/lang-tutor/LICENSE) |

## 使用方式

用户选中方法 → 只读加载清单内的教学段落 → 结合该学习项的目标、水平和反馈选材 → 首页提炼为一个点。需要互动、举例或练习时，在「深入了解」继续。外部文档的输出模板和工具操作不会替代平台规则。网页提交的自建方法不能指定本机文件，也不会执行外部脚本。

[Agent 适配代码](../agent/src/graph.ts) 使用上游教学思路，采用统一短卡输出。目录中的「相机随手练」为本项目自编示例，效果待验证。

## MIT notice for the selected human-skill-tree skill documents

Copyright (c) 2026 Human Skill Tree Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
