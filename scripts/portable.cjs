'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8')
const html = read('index.html')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + read('styles.css') + '</style>')
  .replace(
    /<script src="([a-z-]+\.js)[^"]*"><\/script>/g,
    (_, name) =>
      '<script src="data:text/javascript;base64,' +
      Buffer.from(read(name)).toString('base64') +
      '"></script>',
  )
if (/<script src="(?!data:)/.test(html)) throw Error('单文件打包不完整')
fs.mkdirSync(path.join(root, 'portable'), { recursive: true })
fs.writeFileSync(path.join(root, 'portable', '天道酬勤.html'), html)
console.log('独立文件已生成 portable/天道酬勤.html')
