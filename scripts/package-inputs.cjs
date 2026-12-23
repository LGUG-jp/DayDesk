// Explicit source-controlled allowlist. Never discover distributable files by
// copying a source directory, evaluating its JS, or relying on git-ignore rules.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const allowed = Object.freeze(require('./package-inputs.json'));
const excludedRuntime = new Set(['assets/completion/README.md','assets/welcome/README.md','assets/growth/README.md']); // provenance/development notes; not an app dependency
const runtimeRoots = ['assets','css','js'];
// A future root license/notice requires explicit manifest approval, never an
// implicit extension-based copy (and never silent loss of its attribution).
const rootNotice = name => /^(?:licen[cs]e|copying|notice|copyright)(?:\.[a-z0-9_-]+)?$/i.test(name);
const fail = message => { throw Error('配布対象の検証: '+message); };
const must = (condition,message) => { if (!condition) fail(message); };
const sorted = values => [...values].sort();
const equalSet = (actual, expected, label) => {
  const missing = expected.filter(x=>!actual.includes(x));
  const extra = actual.filter(x=>!expected.includes(x));
  must(!missing.length && !extra.length, label+' の一覧不一致（不足: '+missing.join(', ')+' / 余分: '+extra.join(', ')+'）');
};

function collectInputs(root) {
  root=path.resolve(root);
  const files=new Set(allowed), dirs=new Set();
  must(files.size===allowed.length,'許可リストに重複があります');
  for(const file of allowed) {
    must(/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(file) &&
      !file.split('/').some(x=>x==='.'||x==='..'), '許可リストに不正なパス: '+file);
    must(file==='index.html' || rootNotice(file) || file==='docs/holidays.md' || runtimeRoots.includes(file.split('/')[0]),
      '許可リストに非配布領域を指定: '+file);
    for(let d=path.posix.dirname(file);d!=='.';d=path.posix.dirname(d)) dirs.add(d);
  }
  const names=new Map();
  const readNames=dir=>{
    if(!names.has(dir)) {
      try { names.set(dir,fs.readdirSync(path.join(root,dir))); }
      catch(e) { fail(dir+' を確認できません: '+e.message); }
    }
    return names.get(dir);
  };
  // lstat every component, not just the final file: a symlinked directory could
  // otherwise reach an unrelated folder. readdir enforces spelling on Windows.
  function checkPath(relative, directory=false) {
    let parent='.';
    const parts=relative.split('/');
    for(let i=0;i<parts.length;i++){
      const part=parts[i];
      must(readNames(parent).includes(part),'必須ファイルが欠損、または大文字小文字が不一致: '+relative);
      parent=parent==='.'?part:parent+'/'+part;
      const stat=fs.lstatSync(path.join(root,parent));
      must(!stat.isSymbolicLink() && ((directory||i<parts.length-1)?stat.isDirectory():stat.isFile()),
        '通常の '+((directory||i<parts.length-1)?'ディレクトリ':'ファイル')+' ではありません: '+parent);
    }
  }
  for(const file of allowed) checkPath(file);
  for(const name of readNames('.').filter(rootNotice))
    must(files.has(name),'ライセンス・著作権表示を許可リストへ明示してください: '+name);
  // All files under a runtime directory must be either an exact approved file
  // or an explicitly excluded, known source-only note. Do not open unknown files.
  function checkRuntime(dir) {
    for(const name of readNames(dir)) {
      const child=dir+'/'+name;
      if(files.has(child)) continue;
      if(excludedRuntime.has(child)) { checkPath(child); continue; }
      must(dirs.has(child),'未承認の実行領域ファイル・ディレクトリ: '+child);
      checkPath(child,true);
      checkRuntime(child);
    }
  }
  runtimeRoots.forEach(checkRuntime);
  const read=file=>fs.readFileSync(path.join(root,file),'utf8');
  function reference(value, from, base=path.posix.dirname(from)) {
    const raw=value.trim();
    if(raw.startsWith('#')) return null;
    must(raw && !/^[a-z][a-z\d+.-]*:|^\/|\\/i.test(raw),
      from+' に配布外・外部の参照: '+raw);
    let plain;
    try { plain=decodeURIComponent(raw.split(/[?#]/,1)[0]); }
    catch { fail(from+' に不正な参照: '+raw); }
    must(plain && !plain.startsWith('/') && !plain.includes('\\'),'不正な参照: '+from+' → '+raw);
    const resolved=path.posix.join(base,plain);
    must(files.has(resolved),from+' からの参照が未解決または許可リスト外: '+raw+' ('+resolved+')');
    return resolved;
  }

  function cssReferences(css,from,base=path.posix.dirname(from)) {
    css=css.replace(/\/\*[\s\S]*?\*\//g,'');
    for(const m of css.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi))
      reference(m[1]??m[2]??m[3],from,base);
    for(const m of css.matchAll(/@import\s+(?:"([^"]*)"|'([^']*)')/gi)) reference(m[1]??m[2],from,base);
  }
  const html=read('index.html').replace(/<!--[\s\S]*?-->/g,'');
  const direct=[];
  for(const tag of html.matchAll(/<[a-z](?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    must(!/^<base\b/i.test(tag[0]),'index.html に base 要素は使用できません');
    for(const m of tag[0].matchAll(/\s(src|href|poster|srcset|style)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      const attr=m[1].toLowerCase(), value=m[2]??m[3]??m[4];
      if(attr==='style') { cssReferences(value,'index.html','.'); continue; }
      if(attr==='srcset') {
        for(const candidate of value.split(',')) {
          const resolved=reference(candidate.trim().split(/\s+/)[0],'index.html','.');
          if(resolved) direct.push(resolved);
        }
        continue;
      }
      const resolved=reference(value,'index.html','.');
      if(resolved) direct.push(resolved);
    }
  }
  for(const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) cssReferences(m[1],'index.html','.');
  const linkedRequired=allowed.filter(x=>/^css\/|^js\//.test(x) || ['assets/holidays/japan.js','assets/TaskPalette.ico','assets/taskpalette.png'].includes(x));
  for(const file of linkedRequired) must(direct.includes(file),'index.html の実行時参照が不足: '+file);
  for(const file of allowed.filter(x=>x.endsWith('.css'))) cssReferences(read(file),file);

  // Validate the two dynamic registries explicitly, without executing application
  // JS. The icon registry is generated JSON; the scene registry is a fixed object
  // literal whose motion/still fields must remain literal paths.
  const iconFile='js/icons.js';
  const iconMatch=read(iconFile).match(/(?:^|\n)const ICONS\s*=\s*([\s\S]*);\s*$/);
  must(iconMatch,'予定・重さ・ぴよちくの素材台帳を読み取れません');
  let icons;
  try { icons=JSON.parse(iconMatch[1]); } catch(e) { fail(iconFile+' の素材台帳が正しいJSONではありません: '+e.message); }
  must(icons && Array.isArray(icons.events) && icons.events.length===80 &&
    Array.isArray(icons.weight) && icons.weight.length===8 && icons.mascot,
    '予定80点・重さ8点・マスコット1点の素材台帳が必要です');
  const ids=new Set(), iconPaths=[];
  for(const item of [...icons.events,...icons.weight,icons.mascot]) {
    must(item && typeof item.id==='string' && typeof item.src==='string' &&
      /^[a-z0-9-]+$/.test(item.id) && !ids.has(item.id),'アイコンID・パスが不正、または重複しています');
    const prefix=icons.events.includes(item)?'event-':icons.weight.includes(item)?'weight-':'mascot-';
    must(item.id.startsWith(prefix),'素材の分類とIDが不一致: '+item.id);
    ids.add(item.id);
    const actual=reference(item.src,iconFile,'.');
    must(actual==='assets/icons/'+item.id+'.png','アイコンIDとファイル名が一致しません: '+item.id);
    iconPaths.push(actual);
  }
  equalSet(iconPaths,allowed.filter(x=>x.startsWith('assets/icons/')),'アイコン素材');
  const sceneFile='js/completion-ui.js', sceneSource=read(sceneFile);
  const sceneRoot=sceneSource.match(/\bconst root\s*=\s*(['"])([^'"]+)\1\s*;/);
  must(sceneRoot?.[2]==='assets/completion/','完了演出の素材ルートが不正です');
  const table=sceneSource.match(/\bconst scenes\s*=\s*Object\.freeze\(\{([\s\S]*?)\}\s*\);/);
  must(table,'完了演出素材台帳が見つかりません');
  const sceneIds=[], scenePaths=[];
  for(const m of table[1].matchAll(/\b([a-zA-Z0-9]+)\s*:\s*\{([^{}]*)\}/g)) {
    const id=m[1], content=m[2];
    must(!sceneIds.includes(id),'完了演出IDが重複しています: '+id);
    sceneIds.push(id);
    const motion=content.match(/\bmotion\s*:\s*(['"])([^'"]+)\1\s*(?=,|$)/);
    const still=content.match(/\bstill\s*:\s*(?:null|(['"])([^'"]+)\1)\s*(?=,|$)/);
    must(motion && still && (id==='normal'?!still[2]:!!still[2]),'完了演出の動画・静止画の指定が不足: '+id);
    for(const filename of [motion[2],still[2]].filter(Boolean)) {
      must(/^[a-zA-Z0-9-]+\.webp$/.test(filename),'完了演出の素材パスが不正: '+filename);
      scenePaths.push(reference(sceneRoot[2]+filename,sceneFile,'.'));
    }
  }
  equalSet(sceneIds,['normal','milestone3','milestone5','milestone10','gold','legend'],'完了演出6種類');
  must(new Set(scenePaths).size===scenePaths.length,'完了演出素材の重複');
  equalSet(scenePaths,allowed.filter(x=>x.startsWith('assets/completion/')),'完了演出素材11点');

  const welcomeFile='js/welcome-model.js', welcomeSource=read(welcomeFile);
  const welcomeTable=welcomeSource.match(/\bconst ASSETS\s*=\s*Object\.freeze\(\{([\s\S]*?)\}\s*\);/);
  must(welcomeTable,'初回案内素材台帳が見つかりません');
  const welcomeMotion=welcomeTable[1].match(/\bmotion\s*:\s*(['"])(assets\/welcome\/[a-zA-Z0-9-]+\.webp)\1/);
  const welcomeStill=welcomeTable[1].match(/\bstill\s*:\s*(['"])(assets\/welcome\/[a-zA-Z0-9-]+\.webp)\1/);
  must(welcomeMotion && welcomeStill,'初回案内の動画・静止画の指定が不足しています');
  const welcomePaths=[reference(welcomeMotion[2],welcomeFile,'.'),reference(welcomeStill[2],welcomeFile,'.')];
  must(new Set(welcomePaths).size===welcomePaths.length,'初回案内素材の重複');
  equalSet(welcomePaths,allowed.filter(x=>x.startsWith('assets/welcome/')),'初回案内素材2点');

  // Growth uses an independently validated literal JSON registry. Completion
  // scene aliases delegate to the already-validated completion registry.
  const growthFile='js/growth-assets.js', growthSource=read(growthFile);
  const growthTable=growthSource.match(/\bconst GROWTH_ASSETS\s*=\s*([\s\S]*?);/);
  must(growthTable,'成長演出素材台帳が見つかりません');
  let growth;
  try {growth=JSON.parse(growthTable[1]);} catch(e) {fail(growthFile+' の素材台帳が正しいJSONではありません: '+e.message);}
  must(growth?.book==='assets/growth/piyochiku-book.webp' && growth.scenes && typeof growth.scenes==='object','成長記録・演出の素材台帳が不正');
  const growthPaths=[reference(growth.book,growthFile,'.')];
  equalSet(Object.keys(growth.scenes),['pointer','star','trophy','crown','divine'],'成長演出5種類');
  for(const [id,scene] of Object.entries(growth.scenes)) {
    must(scene?.motion==='assets/growth/piyochiku-'+id+'.webp' && scene?.still==='assets/growth/piyochiku-'+id+'-still.webp', '成長演出IDと素材パスが不一致: '+id);
    must(Number.isInteger(scene.cycle)&&scene.cycle>0,'成長演出尺が不正: '+id);
    growthPaths.push(reference(scene.motion,growthFile,'.'),reference(scene.still,growthFile,'.'));
  }
  equalSet(growthPaths,allowed.filter(x=>x.startsWith('assets/growth/')),'成長演出・手帳素材11点');

  // Current runtime convention: static asset strings are document-relative;
  // CommonJS test/module paths are file-relative. The browser QA independently
  // checks dynamically computed URLs and actual requests (not statically enumerable).
  for(const file of allowed.filter(x=>x.startsWith('js/'))) {
    const source=read(file);
    for(const m of source.matchAll(/\b(?:require|import)\(\s*(['"])([^'"]+)\1\s*\)/g)) reference(m[2],file);
    for(const m of source.matchAll(/(['"])(assets\/[^'"\n]+)\1/g)) {
      if (file===sceneFile && m[2]===sceneRoot[2]) continue;
      reference(m[2],file,'.');
    }
    for(const m of source.matchAll(/(?:\.(?:src|href|poster)\s*=|\bfetch\(\s*)\s*(['"])([^'"]+)\1/g)) reference(m[2],file,'.');
  }
  return sorted(allowed);
}

module.exports={collectInputs};
