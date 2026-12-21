const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
process.chdir(path.join(__dirname,'..'));
const icons = vm.runInNewContext(fs.readFileSync('js/icons.js','utf8')+'\nICONS');
assert.equal(icons.events.length,80);
assert.equal(icons.weight.length,8);
const items = [...icons.events,...icons.weight,icons.mascot];
assert.equal(new Set(items.map(i=>i.id)).size,89);
assert.equal(new Set(items.map(i=>i.src)).size,89);
for(const item of items){
  assert.match(item.id,/^[a-z0-9-]+$/);
  const image=fs.readFileSync(item.src);
  assert.equal(image.subarray(1,4).toString(),'PNG');
  assert.equal(image.readUInt32BE(16),item===icons.mascot?320:160);
  assert.equal(image.readUInt32BE(20),item===icons.mascot?320:160);
  assert(item.label);
}
assert.equal(fs.readdirSync('assets/icons').length,89);
const html=fs.readFileSync('index.html','utf8');
assert(html.indexOf('js/icons.js')<html.indexOf('js/dashboard.js'));
assert(!fs.readFileSync('css/dashboard.css','utf8').includes('daydesk-mock.png'));
console.log('89 unique asset IDs, files, dimensions, script order: OK');
