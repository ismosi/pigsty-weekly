import test from 'node:test'
import assert from 'node:assert/strict'
import md from '../src/shared/markdown-it.js'

const render = text => md.render(text)

test('表格单元格内 <br> 渲染为真换行，三种写法与大小写均支持', () => {
  const rows = ['a<br>b', 'a<br/>b', 'a<br />b', 'a<BR>b']
  for (const cell of rows) {
    const html = render(`| 栏目 |\n| --- |\n| ${cell} |`)
    assert.ok(html.includes('<br>'), `应输出 <br>：${cell}`)
    assert.ok(!html.includes('&lt;br'), `不应转义为文字：${cell}`)
  }
})

test('单元格内每个反斜杠都换行（Pandoc 风格），末尾反斜杠不产生尾随空行', () => {
  const html = render('| 栏目 |\n| --- |\n| 1\\ 2 \\ 3\\ |')
  assert.ok(html.includes('<td>1<br>2<br>3</td>'))
})

test('单行末尾反斜杠视为分隔符习惯，无后续内容时不产生换行', () => {
  const html = render('| 栏目 |\n| --- |\n| 第一行 \\ |')
  assert.ok(html.includes('<td>第一行</td>'))
})

test('反斜杠后紧跟非空白时不视为换行，保留转义写法空间', () => {
  const html = render('| 栏目 |\n| --- |\n| a\\b |')
  assert.ok(!html.includes('<br>'))
})

test('正文段落里 <br> 同样放行（与 GitHub 行为一致）', () => {
  const html = render('第一行<br>第二行')
  assert.ok(html.includes('第一行<br>第二行'))
})

test('表格外的行尾反斜杠不触发换行（由 CommonMark 原生规则处理）', () => {
  const html = render('a \\')
  assert.ok(!html.includes('<br>'))
})

test('行内代码与代码块内的 <br> 保持字面量', () => {
  const inline = render('行内 `<br>` 代码')
  assert.ok(inline.includes('&lt;br&gt;'))
  assert.ok(!/<br>/.test(inline))

  const block = render('```\n<br>\n```')
  assert.ok(block.includes('&lt;br&gt;'))
})

test('转义管道 \\| 不受影响，其余 HTML 标签仍转义', () => {
  const html = render('| 栏目 |\n| --- |\n| a \\| b |')
  assert.ok(html.includes('a | b'))

  const div = render('<div>文字</div>')
  assert.ok(div.includes('&lt;div&gt;'))
})

test('标题里的 <br> 转为换行，不污染锚点 id 与目录纯文本', () => {
  const tokens = md.parse('# 甲<br>乙', {})
  const heading = tokens.find(t => t.type === 'heading_open')
  assert.equal(heading.attrGet('id'), '甲-乙')

  const html = render('## 标题<br>副题')
  assert.ok(html.includes('标题<br>副题'))
  assert.ok(html.includes('id="标题-副题"'))
})

test('单元格内既有加粗又有 <br> 时正常拆分', () => {
  const html = render('| 栏目 |\n| --- |\n| 1.**要点** <br />2. 集成 |')
  assert.ok(html.includes('<strong>要点</strong>'))
  assert.ok(html.includes('1.<strong>要点</strong> <br>2. 集成'))
})
